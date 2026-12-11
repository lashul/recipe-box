"""Small local API for adding recipes to the box.

The app itself is a static Vite site. This server adds three things:

* POST /api/parse-url   - read a recipe from a web page
* POST /api/parse-file  - read a recipe from an uploaded HTML or PDF file
* POST /api/recipes     - save a parsed recipe into data/user_recipes.json
* POST /api/import      - restore recipes from an exported JSON file

Run it with ``python scripts/server.py`` (defaults to port 8000). The Vite dev
server proxies ``/api`` here, so ``npm run dev`` in ``frontend/`` is all you
need for development.
"""

from __future__ import annotations

import argparse
import base64
import hmac
import ipaddress
import json
import os
import re
import socket
import tempfile
import time
import urllib.error
import urllib.request
from pathlib import Path
from urllib.parse import unquote, urljoin, urlparse

from fastapi import FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles

import build_data as bd

DATA_USER = bd.DATA_DIR / "user_recipes.json"
PUBLIC_USER = bd.PUBLIC_DIR / "user-recipes.json"
DIST_DIR = bd.ROOT / "frontend" / "dist"

# Basic authentication. Set RECIPE_BOX_PASSWORD to turn it on; leave it empty
# for local development.
AUTH_USER = os.environ.get("RECIPE_BOX_USER", "recipe").strip()
AUTH_PASSWORD = os.environ.get("RECIPE_BOX_PASSWORD", "")

MAX_DOWNLOAD_BYTES = 12 * 1024 * 1024
CATEGORY_LABELS = {
    "appetizer": "Appetizer",
    "main": "Main course",
    "side": "Side dish",
    "dessert": "Dessert",
    "drink": "Drink",
}


class RecipeError(Exception):
    """A problem the person can fix (bad link, unreadable file, ...)."""


app = FastAPI(title="Recipe Box API", version="1.0.0")
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.middleware("http")
async def require_basic_auth(request: Request, call_next):
    """Require HTTP Basic auth for the site and API when a password is set."""
    if not AUTH_PASSWORD or request.method == "OPTIONS":
        return await call_next(request)

    authorization = request.headers.get("authorization", "")
    if authorization.lower().startswith("basic "):
        try:
            decoded = base64.b64decode(authorization[6:]).decode("utf-8")
        except (ValueError, UnicodeDecodeError):
            decoded = ""
        username, separator, password = decoded.partition(":")
        if separator and hmac.compare_digest(
            username.encode("utf-8"), AUTH_USER.encode("utf-8")
        ) and hmac.compare_digest(
            password.encode("utf-8"), AUTH_PASSWORD.encode("utf-8")
        ):
            return await call_next(request)

    return JSONResponse(
        {"detail": "Authentication required"},
        status_code=401,
        headers={"WWW-Authenticate": 'Basic realm="Recipe Box", charset="UTF-8"'},
    )


@app.exception_handler(RecipeError)
async def recipe_error_handler(_request: Request, exc: RecipeError) -> JSONResponse:
    return JSONResponse(status_code=422, content={"detail": str(exc)})


# --------------------------------------------------------------------------
# Storage
# --------------------------------------------------------------------------

def load_user_recipes() -> list[dict]:
    if not DATA_USER.exists():
        return []
    try:
        data = json.loads(DATA_USER.read_text(encoding="utf-8"))
    except (json.JSONDecodeError, OSError):
        return []
    recipes = data.get("recipes") if isinstance(data, dict) else data
    return recipes if isinstance(recipes, list) else []


def save_user_recipes(recipes: list[dict]) -> dict:
    payload = {
        "generatedAt": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
        "count": len(recipes),
        "recipes": recipes,
    }
    bd.DATA_DIR.mkdir(parents=True, exist_ok=True)
    bd.PUBLIC_DIR.mkdir(parents=True, exist_ok=True)
    DATA_USER.write_text(
        json.dumps(payload, ensure_ascii=False, indent=1), encoding="utf-8"
    )
    PUBLIC_USER.write_text(
        json.dumps(payload, ensure_ascii=False, separators=(",", ":")),
        encoding="utf-8",
    )
    return payload


def load_base_recipes() -> list[dict]:
    path = bd.DATA_DIR / "recipes.json"
    if not path.exists():
        return []
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
    except (json.JSONDecodeError, OSError):
        return []
    recipes = data.get("recipes") if isinstance(data, dict) else data
    return recipes if isinstance(recipes, list) else []


def base_recipe_ids() -> set[str]:
    return {str(r.get("id")) for r in load_base_recipes() if r.get("id")}


# --------------------------------------------------------------------------
# Fetching and extraction
# --------------------------------------------------------------------------

def _assert_public_url(url: str) -> None:
    parsed = urlparse(url)
    if parsed.scheme not in {"http", "https"} or not parsed.hostname:
        raise RecipeError("Enter a full http:// or https:// link.")
    if parsed.hostname.endswith(".local"):
        raise RecipeError("That link points to a local address.")
    try:
        infos = socket.getaddrinfo(parsed.hostname, None)
    except socket.gaierror as exc:
        raise RecipeError("That address could not be found.") from exc
    for info in infos:
        try:
            address = ipaddress.ip_address(info[4][0])
        except ValueError:
            continue
        if (
            address.is_private
            or address.is_loopback
            or address.is_link_local
            or address.is_reserved
            or address.is_multicast
        ):
            raise RecipeError("That link points to a private address.")


def _fetch_url(url: str) -> tuple[bytes, str, str, str]:
    _assert_public_url(url)
    request = urllib.request.Request(
        url,
        headers={
            "User-Agent": bd.USER_AGENT,
            "Accept": "text/html,application/xhtml+xml,application/pdf,application/xml;q=0.9,*/*;q=0.8",
            "Accept-Language": "en-US,en;q=0.9",
        },
    )
    try:
        with urllib.request.urlopen(request, timeout=35) as response:
            content_type = (response.headers.get_content_type() or "").lower()
            charset = response.headers.get_content_charset() or "utf-8"
            data = response.read(MAX_DOWNLOAD_BYTES + 1)
            final_url = response.geturl()
    except urllib.error.HTTPError as exc:
        if exc.code in {403, 401}:
            raise RecipeError(
                "That site blocked the request. Try saving the page as an HTML "
                "file and uploading it instead."
            ) from exc
        if exc.code == 404:
            raise RecipeError("That page could not be found (404).") from exc
        raise RecipeError(f"That page returned HTTP {exc.code}.") from exc
    except Exception as exc:  # noqa: BLE001 - network is best effort
        raise RecipeError("That link could not be reached right now.") from exc
    if len(data) > MAX_DOWNLOAD_BYTES:
        raise RecipeError("That page is too large to import.")
    return data, content_type, charset, final_url


def _decode(data: bytes, charset: str) -> str:
    for encoding in (charset, "utf-8", "cp1252"):
        if not encoding:
            continue
        try:
            return data.decode(encoding)
        except (LookupError, UnicodeDecodeError):
            continue
    return data.decode("utf-8", "replace")


def _canonical_url(html: str) -> str:
    match = re.search(
        r'<link[^>]+rel=["\']canonical["\'][^>]+href=["\']([^"\']+)', html, re.I
    )
    return match.group(1).strip() if match else ""


def _page_title(html: str) -> str:
    patterns = (
        r'<meta[^>]+property=["\']og:title["\'][^>]+content=["\']([^"\']+)',
        r"<title[^>]*>(.*?)</title>",
    )
    for pattern in patterns:
        match = re.search(pattern, html, re.I | re.S)
        if match:
            title = bd.clean_text(match.group(1))
            title = re.sub(r"\s*[|\-–]\s*[^|\-–]{1,40}$", "", title).strip()
            if title:
                return title
    return ""


def _absolute_image(url: str, base: str) -> str:
    url = (url or "").strip()
    if not url:
        return ""
    if url.startswith("//"):
        return "https:" + url
    if url.startswith("http://") or url.startswith("https://"):
        return url
    return urljoin(base, url)


def _clean_image(url: str) -> str:
    if not url or "recipe-wallpaper" in url or url.startswith("data:"):
        return ""
    return url


def _warnings_for(record: dict) -> list[str]:
    warnings: list[str] = []
    if not record.get("instructions"):
        warnings.append(
            "No cooking steps were found on the page. You can still save the "
            "ingredients and fill in the steps later."
        )
    if not record.get("totalMinutes"):
        warnings.append("No total time was listed.")
    return warnings


def draft_from_record(record: dict, *, origin: str, file_name: str = "") -> dict:
    title = bd.clean_text(record.get("title") or "")
    if not title:
        raise RecipeError("The title could not be read from this source.")
    ingredients = [bd.clean_text(x) for x in record.get("ingredients") or [] if bd.clean_text(x)]
    if not ingredients:
        raise RecipeError(
            "No ingredients were found. The page may not be a recipe, or it "
            "may hide its recipe data from readers."
        )
    instructions = [
        bd.clean_text(x) for x in record.get("instructions") or [] if bd.clean_text(x)
    ]
    image = _clean_image(_absolute_image(record.get("image") or "", record.get("sourceUrl") or ""))
    category, _ = bd.classify(record)
    total = record.get("totalMinutes")
    return {
        "title": title,
        "description": bd.clean_text(record.get("description") or ""),
        "authors": [a for a in record.get("authors") or [] if a],
        "image": image,
        "totalMinutes": total,
        "totalTime": bd.human_minutes(total),
        "prepMinutes": record.get("prepMinutes"),
        "cookMinutes": record.get("cookMinutes"),
        "yield": bd.clean_text(record.get("recipeYield") or ""),
        "ingredients": ingredients,
        "instructions": instructions,
        "cuisine": bd.normalize_cuisine(record.get("cuisine") or ""),
        "keywords": record.get("keywords") or [],
        "rating": record.get("rating"),
        "ratingCount": record.get("ratingCount"),
        "sourceUrl": record.get("sourceUrl") or "",
        "category": category,
        "categoryLabel": CATEGORY_LABELS.get(category, "Main course"),
        "origin": origin,
        "fileName": file_name,
        "warnings": _warnings_for({**record, "instructions": instructions}),
    }


def parse_html_recipe(html: str, url: str) -> dict:
    source_url = _canonical_url(html) or url
    obj = bd.find_recipe_object(html)
    record = None
    origin = "link"
    if obj:
        record = bd.record_from_schema(obj, source_url=source_url)
        record["sourceUrl"] = record.get("sourceUrl") or source_url
    if not record:
        record = bd.record_from_microdata(html, source_url)
        origin = "microdata"
    if not record:
        raise RecipeError(
            "This page does not expose a readable recipe. Try a link to the "
            "recipe itself, or save the page and upload the HTML file."
        )
    if not record.get("image"):
        record["image"] = bd.og_image(html)
    if not record.get("title"):
        record["title"] = _page_title(html)
    return draft_from_record(record, origin=origin)


def parse_pdf_bytes(data: bytes, file_name: str) -> dict:
    with tempfile.NamedTemporaryFile(suffix=".pdf", delete=False) as handle:
        handle.write(data)
        temp_path = Path(handle.name)
    try:
        meta_title, full_text, footer_urls, _annotations = bd.pdf_metadata_and_text(
            temp_path
        )
        candidate_ids: list[str] = []
        filename_id = re.search(
            r"(?:recipes-|recipes/)(\d+-[a-z0-9-]+)", file_name, re.I
        )
        if filename_id:
            candidate_ids.append(filename_id.group(1))
        candidate_ids.extend(reversed(footer_urls))
        for candidate_id in dict.fromkeys(candidate_ids):
            record = bd.fetch_nyt(
                f"https://cooking.nytimes.com/recipes/{candidate_id}"
            )
            if record:
                record["sourceUrl"] = record.get("sourceUrl") or (
                    f"https://cooking.nytimes.com/recipes/{candidate_id}"
                )
                draft = draft_from_record(record, origin="pdf", file_name=file_name)
                draft["warnings"].append(
                    "Matched this print-out to its original recipe page for the "
                    "full ingredients and steps."
                )
                return draft

        if not candidate_ids and re.search(
            r"cooking\.nytimes\.com|NYT Cooking|Rating \(\d", full_text
        ):
            guesses: list[str] = []
            for guess in (
                bd.clean_pdf_title(meta_title),
                bd.clean_pdf_title(Path(file_name).stem),
                bd.clean_pdf_title(bd.text_title(full_text)),
            ):
                guess = re.sub(r"\s+Recipe$", "", guess or "").strip()
                if len(guess) > 5 and guess not in guesses:
                    guesses.append(guess)
            best = None
            best_score = 0.0
            for guess in guesses[:2]:
                for result in bd.nyt_search(guess):
                    score = bd.similarity(guess, result["title"])
                    if score > best_score:
                        best, best_score = result, score
            if best and best_score >= 0.86:
                record = bd.fetch_nyt(best["url"])
                if record:
                    record["sourceUrl"] = best["url"]
                    draft = draft_from_record(
                        record, origin="pdf", file_name=file_name
                    )
                    draft["warnings"].append(
                        "Matched this print-out to its original recipe page for "
                        "the full ingredients and steps."
                    )
                    return draft

        record = bd.parse_pdf_layout(temp_path)
        if not record:
            raise RecipeError(
                "We could not read this PDF. If it is a scan or photo, try the "
                "original web page instead."
            )
        if not record.get("title"):
            record["title"] = bd.clean_pdf_title(meta_title) or Path(file_name).stem
        record["sourceUrl"] = (
            f"https://cooking.nytimes.com/recipes/{footer_urls[-1]}"
            if footer_urls
            else ""
        )
        draft = draft_from_record(record, origin="pdf-layout", file_name=file_name)
        draft["warnings"].append(
            "Read from the page layout, so give the ingredients and steps a "
            "quick look before saving."
        )
        return draft
    finally:
        try:
            temp_path.unlink(missing_ok=True)
        except OSError:
            pass


def parse_url_recipe(url: str) -> dict:
    url = url.strip()
    parsed = urlparse(url)
    if parsed.hostname in {"cooking.nytimes.com", "www.cooking.nytimes.com"}:
        match = re.search(r"/recipes/(\d+-[a-z0-9-]+)", parsed.path)
        if match:
            record = bd.fetch_nyt(
                f"https://cooking.nytimes.com/recipes/{match.group(1)}"
            )
            if record:
                record["sourceUrl"] = (
                    f"https://cooking.nytimes.com/recipes/{match.group(1)}"
                )
                return draft_from_record(record, origin="nytimes")

    data, content_type, charset, final_url = _fetch_url(url)
    if (
        "pdf" in content_type
        or data[:5] == b"%PDF-"
        or final_url.lower().endswith(".pdf")
    ):
        return parse_pdf_bytes(data, Path(urlparse(final_url).path).name or "recipe.pdf")
    html = _decode(data, charset)
    return parse_html_recipe(html, final_url)


# --------------------------------------------------------------------------
# API
# --------------------------------------------------------------------------

@app.get("/api/health")
def health() -> dict:
    return {
        "ok": True,
        "userRecipes": len(load_user_recipes()),
        "baseRecipes": len(base_recipe_ids()),
    }


@app.post("/api/parse-url")
def parse_url(payload: dict) -> dict:
    url = (payload.get("url") or "").strip()
    if not url:
        raise RecipeError("Paste a recipe link first.")
    try:
        return {"draft": parse_url_recipe(url)}
    except RecipeError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    except Exception as exc:  # noqa: BLE001 - report something useful
        raise HTTPException(
            status_code=500, detail=f"Could not read that link ({exc.__class__.__name__})."
        ) from exc


@app.post("/api/parse-file")
async def parse_file(request: Request) -> dict:
    file_name = unquote(request.headers.get("x-filename") or "recipe")
    content_type = (request.headers.get("content-type") or "").lower()
    data = await request.body()
    if not data:
        raise RecipeError("The file is empty.")
    if len(data) > MAX_DOWNLOAD_BYTES:
        raise RecipeError("That file is too large (12 MB maximum).")

    try:
        if "pdf" in content_type or data[:5] == b"%PDF-" or file_name.lower().endswith(".pdf"):
            return {"draft": parse_pdf_bytes(data, file_name)}
        if file_name.lower().endswith((".html", ".htm")) or "html" in content_type:
            html = _decode(data, request.headers.get("x-encoding") or "utf-8")
            return {"draft": parse_html_recipe(html, "")}
        raise RecipeError("Upload an HTML or PDF file.")
    except RecipeError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    except Exception as exc:  # noqa: BLE001
        raise HTTPException(
            status_code=500, detail=f"Could not read that file ({exc.__class__.__name__})."
        ) from exc


def _duplicate_of(record: dict, existing: list[dict]) -> dict | None:
    source = (record.get("sourceUrl") or "").rstrip("/").lower()
    title = bd.norm_title(record.get("title") or "")
    for recipe in existing:
        if source and (recipe.get("sourceUrl") or "").rstrip("/").lower() == source:
            return recipe
        if title and bd.norm_title(recipe.get("title") or "") == title:
            return recipe
    return None


@app.post("/api/recipes")
def create_recipe(payload: dict) -> dict:
    draft = payload.get("recipe") if isinstance(payload.get("recipe"), dict) else payload
    title = bd.clean_text(draft.get("title") or "")
    if not title:
        raise RecipeError("A recipe needs a title.")
    ingredients = [
        bd.clean_text(x) for x in draft.get("ingredients") or [] if bd.clean_text(x)
    ]
    if not ingredients:
        raise RecipeError("A recipe needs at least one ingredient.")
    instructions = [
        bd.clean_text(x) for x in draft.get("instructions") or [] if bd.clean_text(x)
    ]

    category = draft.get("category")
    if category not in CATEGORY_LABELS:
        category = None

    record = {
        "title": title,
        "description": bd.clean_text(draft.get("description") or ""),
        "authors": [a for a in draft.get("authors") or [] if a],
        "image": draft.get("image") or "",
        "totalMinutes": draft.get("totalMinutes"),
        "prepMinutes": draft.get("prepMinutes"),
        "cookMinutes": draft.get("cookMinutes"),
        "recipeYield": bd.clean_text(draft.get("yield") or ""),
        "ingredients": ingredients,
        "instructions": instructions,
        "categoriesRaw": "",
        "keywords": [k for k in draft.get("keywords") or [] if k],
        "cuisine": draft.get("cuisine") or "",
        "rating": draft.get("rating"),
        "ratingCount": draft.get("ratingCount"),
        "sourceUrl": (draft.get("sourceUrl") or "").strip(),
    }

    existing = load_user_recipes()
    base_path = bd.DATA_DIR / "recipes.json"
    existing_all = list(existing)
    if base_path.exists():
        try:
            existing_all += json.loads(base_path.read_text(encoding="utf-8")).get(
                "recipes", []
            )
        except (json.JSONDecodeError, OSError):
            pass
    duplicate = _duplicate_of(record, existing_all)
    if duplicate:
        return JSONResponse(
            status_code=409,
            content={
                "error": "duplicate",
                "message": f"“{duplicate.get('title')}” is already in the box.",
                "existingId": duplicate.get("id"),
            },
        )

    recipe_id = ""
    match = re.search(r"/recipes/(\d+-[a-z0-9-]+)", record["sourceUrl"])
    if match:
        recipe_id = match.group(1)
    if not recipe_id or recipe_id in base_recipe_ids() or any(
        r.get("id") == recipe_id for r in existing
    ):
        base = bd.slugify(title) or "recipe"
        recipe_id = base
        suffix = 2
        taken = base_recipe_ids() | {str(r.get("id")) for r in existing}
        while recipe_id in taken:
            recipe_id = f"{base}-{suffix}"
            suffix += 1

    added_at = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())
    try:
        recipe = bd.finalize_recipe(
            record,
            recipe_id,
            category=category,
            download_images=True,
            source_files=[draft.get("fileName")] if draft.get("fileName") else [],
            match="user",
            added_at=added_at,
        )
    except Exception as exc:  # noqa: BLE001
        raise HTTPException(
            status_code=500, detail=f"Could not save that recipe ({exc.__class__.__name__})."
        ) from exc

    existing.insert(0, recipe)
    save_user_recipes(existing)
    return {"recipe": recipe}


@app.post("/api/import")
def import_recipes(payload: dict) -> dict:
    incoming = payload.get("recipes")
    if not isinstance(incoming, list):
        raise RecipeError("That file does not contain a recipe list.")
    if len(incoming) > 2000:
        raise RecipeError("That file has too many recipes to import at once.")

    existing = load_user_recipes()
    known = list(existing) + load_base_recipes()
    taken_ids = base_recipe_ids() | {str(r.get("id")) for r in existing}
    added: list[dict] = []
    skipped: list[dict] = []
    errors: list[dict] = []

    for position, raw in enumerate(incoming, start=1):
        if not isinstance(raw, dict):
            errors.append(
                {"title": f"Recipe {position}", "message": "Not a recipe record."}
            )
            continue

        title = bd.clean_text(str(raw.get("title") or ""))
        raw_ingredients = raw.get("ingredients")
        raw_ingredients = (
            raw_ingredients if isinstance(raw_ingredients, list) else []
        )
        ingredients = [
            bd.clean_text(str(item))
            for item in raw_ingredients
            if bd.clean_text(str(item))
        ]
        if not title:
            errors.append(
                {"title": f"Recipe {position}", "message": "Missing a title."}
            )
            continue
        if not ingredients:
            errors.append({"title": title, "message": "Missing ingredients."})
            continue

        raw_instructions = raw.get("instructions")
        raw_instructions = (
            raw_instructions if isinstance(raw_instructions, list) else []
        )
        instructions = [
            bd.clean_text(str(item))
            for item in raw_instructions
            if bd.clean_text(str(item))
        ]
        raw_authors = raw.get("authors")
        authors = (
            [str(a) for a in raw_authors if a]
            if isinstance(raw_authors, list)
            else []
        )
        raw_keywords = raw.get("keywords")
        keywords = (
            [str(k) for k in raw_keywords if k]
            if isinstance(raw_keywords, list)
            else []
        )
        raw_files = raw.get("sourceFiles")
        source_files = (
            [str(f) for f in raw_files if f] if isinstance(raw_files, list) else []
        )

        image_local = str(raw.get("image") or "").strip()
        image_remote = str(raw.get("imageRemote") or "").strip()
        if not image_remote and image_local.startswith(("http://", "https://")):
            image_remote = image_local

        category = raw.get("category")
        if not isinstance(category, str) or category not in CATEGORY_LABELS:
            category = None

        record = {
            "title": title,
            "description": bd.clean_text(str(raw.get("description") or "")),
            "authors": authors,
            "image": image_remote,
            "totalMinutes": raw.get("totalMinutes"),
            "prepMinutes": raw.get("prepMinutes"),
            "cookMinutes": raw.get("cookMinutes"),
            "recipeYield": bd.clean_text(str(raw.get("yield") or "")),
            "ingredients": ingredients,
            "instructions": instructions,
            "categoriesRaw": "",
            "keywords": keywords,
            "cuisine": str(raw.get("cuisine") or ""),
            "rating": raw.get("rating"),
            "ratingCount": raw.get("ratingCount"),
            "sourceUrl": str(raw.get("sourceUrl") or "").strip(),
        }

        duplicate = _duplicate_of(record, known)
        if duplicate:
            skipped.append(
                {
                    "title": title,
                    "existingId": str(duplicate.get("id") or ""),
                }
            )
            continue

        incoming_id = str(raw.get("id") or "").strip()
        if (
            incoming_id
            and re.fullmatch(r"[a-z0-9][a-z0-9-]*", incoming_id)
            and incoming_id not in taken_ids
        ):
            recipe_id = incoming_id
        else:
            base_slug = bd.slugify(title) or "recipe"
            recipe_id = base_slug
            suffix = 2
            while recipe_id in taken_ids:
                recipe_id = f"{base_slug}-{suffix}"
                suffix += 1

        added_at = str(raw.get("addedAt") or "").strip() or time.strftime(
            "%Y-%m-%dT%H:%M:%SZ", time.gmtime()
        )
        try:
            recipe = bd.finalize_recipe(
                record,
                recipe_id,
                category=category,
                download_images=True,
                source_files=source_files,
                match="user",
                added_at=added_at,
            )
        except Exception as exc:  # noqa: BLE001
            errors.append(
                {
                    "title": title,
                    "message": f"Could not save ({exc.__class__.__name__}).",
                }
            )
            continue

        if not recipe.get("image") and image_local.startswith("images/"):
            candidate = bd.IMAGE_DIR / Path(image_local).name
            if candidate.exists():
                recipe["image"] = f"images/{candidate.name}"

        taken_ids.add(recipe_id)
        known.append(recipe)
        added.append(recipe)

    if added:
        save_user_recipes(added + existing)

    return {
        "added": added,
        "addedCount": len(added),
        "skipped": skipped,
        "skippedCount": len(skipped),
        "errors": errors,
        "errorCount": len(errors),
        "userRecipeCount": len(existing) + len(added),
    }


@app.delete("/api/recipes/{recipe_id}")
def delete_recipe(recipe_id: str) -> dict:
    existing = load_user_recipes()
    kept = [r for r in existing if r.get("id") != recipe_id]
    if len(kept) == len(existing):
        raise HTTPException(status_code=404, detail="That recipe was not added here.")
    removed = next(r for r in existing if r.get("id") == recipe_id)
    image = removed.get("image") or ""
    if image.startswith("images/"):
        (bd.PUBLIC_DIR / image).unlink(missing_ok=True)
    save_user_recipes(kept)
    return {"removed": recipe_id}


if bd.IMAGE_DIR.exists():
    app.mount(
        "/images",
        StaticFiles(directory=str(bd.IMAGE_DIR)),
        name="images",
    )


@app.get("/user-recipes.json", response_model=None)
def serve_user_recipes():
    """Serve the live user-recipe file, even after a production build.

    The built ``frontend/dist`` copy can be older than ``frontend/public``, so
    preference is given to the copy the API writes to.
    """
    if PUBLIC_USER.exists():
        return FileResponse(PUBLIC_USER, media_type="application/json")
    return JSONResponse({"generatedAt": "", "count": 0, "recipes": []})


if DIST_DIR.exists():
    app.mount("/", StaticFiles(directory=str(DIST_DIR), html=True), name="app")


def main() -> None:
    parser = argparse.ArgumentParser(description="Run the Recipe Box API")
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--port", type=int, default=8000)
    args = parser.parse_args()
    import uvicorn

    uvicorn.run(app, host=args.host, port=args.port, log_level="warning")


if __name__ == "__main__":
    main()
