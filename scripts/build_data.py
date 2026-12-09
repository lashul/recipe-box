#!/usr/bin/env python3
"""
Build the recipe library for the Recipe Finder app.

Sources
-------
* HTML files saved from NYT Cooking (schema.org Recipe JSON-LD).
* PDF files saved from NYT Cooking and a few other cooking sites.  Most of
  those PDFs are print-outs whose text is either nicely embeddable or
  scrambled by subset fonts.  For the NYT ones we recover the canonical URL
  from the file name, the PDF footer, or a NYT search, then pull the clean
  schema.org record from the live page.  Everything is cached so reruns are
  cheap and the whole build can run offline afterwards.

Outputs
-------
* data/recipes.json                     - full library
* frontend/public/recipes.json          - copy consumed by the web app
* frontend/public/images/<id>.jpg       - locally cached photos
* data/build_report.json                - source/match audit trail
"""

from __future__ import annotations

import argparse
import html as html_lib
import json
import os
import re
import sys
import time
import unicodedata
import urllib.error
import urllib.parse
import urllib.request
from dataclasses import dataclass, field
from difflib import SequenceMatcher
from pathlib import Path

# --------------------------------------------------------------------------
# Configuration
# --------------------------------------------------------------------------

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
DATA_DIR = ROOT / "data"
CACHE_DIR = DATA_DIR / "cache"
PUBLIC_DIR = ROOT / "frontend" / "public"
IMAGE_DIR = PUBLIC_DIR / "images"

SOURCE_DIR = Path(os.environ.get("RECIPE_SOURCE_DIR", r"G:\My Drive\recipes"))
USER_AGENT = (
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
    "(KHTML, like Gecko) Chrome/138.0.0.0 Safari/537.36"
)
REQUEST_DELAY = 0.35

# PDFs saved from non-NYT sites.  Map the source file to the article URL so we
# can pull structured data (or at least a photo) from the original page.
EXTERNAL_URLS = {
    "Baked Chicken Thighs (Crispy and Juicy!) _ Downshiftology.pdf":
        "https://downshiftology.com/recipes/crispy-baked-chicken-thighs/",
    "Creamy Tomato Sauce _ Martha Stewart.pdf":
        "https://www.marthastewart.com/1554300/creamy-tomato-sauce",
    "Firecracker Salmon 🧨 - GypsyPlate.pdf":
        "https://gypsyplate.com/firecracker-salmon/",
    "Garlic Butter Shrimp Scampi - Cafe Delites.pdf":
        "https://cafedelites.com/garlic-butter-shrimp-scampi/",
    "Thai Sweet Chili Chicken Buddha Bowls - Closet Cooking.pdf":
        "https://www.closetcooking.com/thai-sweet-chili-chicken-buddha-bowls/",
}

# Fallback search titles for PDFs whose embedded text or metadata is useless.
TITLE_OVERRIDES = {
    "cooking.nytimes.com (1).pdf": "Chicken Milanese With Tomato, Mozzarella and Basil Salad",
    "cooking.nytimes.com (2).pdf": "Original Plum Torte",
    "cooking.nytimes.com (6).pdf": "Cast-Iron Steak",
    "NYT Gnocchi.pdf": "Crispy Gnocchi With Burst Tomatoes and Mozzarella",
    "NYT Salmon.pdf": "Spiced Salmon With Sugar Snap Peas and Red Onion",
}

# Exact canonical pages for files where the footer URL is truncated, where a
# "more from" link was mistaken for the recipe, or where the saved print-out
# predates a title change.  These take priority over all guessing.
URL_OVERRIDES = {
    "cooking.nytimes.com (1).pdf":
        "https://cooking.nytimes.com/recipes/1019346-chicken-milanese-with-tomato-mozzarella-and-basil-salad",
    "cooking.nytimes.com (2).pdf":
        "https://cooking.nytimes.com/recipes/3783-original-plum-torte",
    "cooking.nytimes.com (6).pdf":
        "https://cooking.nytimes.com/recipes/1016334-cast-iron-steak",
    "cooking.nytimes.com (14).pdf":
        "https://cooking.nytimes.com/recipes/1020457-skillet-chicken-with-black-beans-rice-and-chiles",
    "cooking.nytimes.com (19).pdf":
        "https://cooking.nytimes.com/recipes/1022800-olive-oil-fried-egg",
    "Microwave Chocolate Pudding Cake Recipe - NYT Cooking.pdf":
        "https://cooking.nytimes.com/recipes/1024481-microwave-chocolate-pudding-cake",
    "Microwave Salmon Recipe - NYT Cooking.pdf":
        "https://cooking.nytimes.com/recipes/1025042-microwave-salmon",
    "No-Churn Olive Oil Ice Cream With Hot Fudge Recipe - NYT Cooking.pdf":
        "https://cooking.nytimes.com/recipes/1022955-no-churn-olive-oil-ice-cream-with-hot-fudge",
    "Oreo Icebox Cake Recipe.pdf":
        "https://cooking.nytimes.com/recipes/1027123-cookies-and-cream-icebox-cake",
    "Skillet Chicken With Tomatoes, Pancetta and Mozzarella Recipe - NYT Cooking.pdf":
        "https://cooking.nytimes.com/recipes/1017910-skillet-chicken-with-tomatoes-pancetta-and-mozzarella",
    "Cassoulet-Style Lamb Shanks and Beans Recipe - NYT Cooking.pdf":
        "https://cooking.nytimes.com/recipes/1023725-cassoulet-style-lamb-shanks-and-beans",
    "NYT Gnocchi.pdf":
        "https://cooking.nytimes.com/recipes/1022024-crispy-gnocchi-with-burst-tomatoes-and-mozzarella",
    "NYT Salmon.pdf":
        "https://cooking.nytimes.com/recipes/1022085-spiced-salmon-with-sugar-snap-peas-and-red-onion",
    "No-Bake Mango Lime Cheesecake Recipe - NYT Cooking.pdf":
        "https://cooking.nytimes.com/recipes/1021843-no-bake-mango-lime-cheesecake",
    "One-Pot French Onion Soup With Porcini Mushrooms Recipe - NYT Cooking.pdf":
        "https://cooking.nytimes.com/recipes/1020128-one-pot-french-onion-soup-with-porcini-mushrooms",
    "Pasta e Ceci (Italian Pasta and Chickpea Stew) Recipe - NYT Cooking.pdf":
        "https://cooking.nytimes.com/recipes/1020860-pasta-e-ceci-italian-pasta-and-chickpea-stew",
    "Gluten-Free Chocolate Chip Cookies.pdf":
        "https://cooking.nytimes.com/recipes/1026593-miso-chocolate-chip-cookies",
    "Pasta With Fresh Tomato Sauce Recipe.pdf":
        "https://cooking.nytimes.com/recipes/1013287-pasta-with-fresh-tomato-sauce",
}

# A few human decisions that the automatic classifier cannot make from tags
# alone.  Values: appetizer | main | side | dessert | drink
CATEGORY_OVERRIDES = {
    "Waffles": "main",
    "Perfect Buttermilk Pancakes": "main",
    "Extra-Creamy Scrambled Eggs": "main",
    "Scrambled Eggs for a Crowd": "main",
    "Spinach and Gruyère Breakfast Casserole": "main",
    "Bacon, Egg and Cheese Breakfast Casserole": "main",
    "Crustless Egg and Cheese Quiche": "main",
    "Indian-Spiced Tomato and Egg Casserole": "main",
    "Perfect Hash Browns": "side",
    "Baked Apple Cider Doughnuts": "dessert",
    "Easy Yogurt Muffins": "dessert",
    "Pumpkin-Ginger Oat Scones": "dessert",
    "Whipped Cream Scones With Chocolate and Cherries": "dessert",
    "Jordan Marsh's Blueberry Muffins": "dessert",
    "Lemon Sweet Rolls With Cream Cheese Icing": "dessert",
    "Garlic Bread": "side",
    "Classic Caprese Salad": "appetizer",
    "Joan Nathan's Matzo Ball Soup": "main",
    "One-Pot French Onion Soup With Porcini Mushrooms": "main",
    "Pasta e Ceci (Italian Pasta and Chickpea Stew)": "main",
    "Red Lentil Soup": "main",
    "Pure Potato Latkes": "side",
    "Pan-Fried Okra": "appetizer",
    "B.J. Dennis's Okra Stir-Fry With Rice": "main",
    "Chicken Milanese With Tomato, Mozzarella and Basil Salad": "main",
    "Skillet Chicken With Black Beans, Rice and Chiles": "main",
    "Homemade Protein Bars": "dessert",
    "Cassoulet-Style Lamb Shanks and Beans": "main",
    "Melissa Clark's Cassoulet": "main",
    "Szarlotka (Jewish Apple Cake)": "dessert",
    "Pasta With Fresh Tomato Sauce": "main",
    "Pasta With Fresh Tomato Sauce and Ricotta": "main",
    "Furikake Tomato Sandwich": "main",
    "Tuna Melt": "main",
    "Tuna-Salad Sandwich, Julia Child Style": "main",
    "Bean and Cheese Burritos": "main",
    "Olive Oil-Fried Egg": "main",
    "Ponche Crème": "drink",
    "Lambrusco Spritz": "drink",
    "Iced Einspänner": "drink",
    "Vietnamese Iced Coffee": "drink",
    "Frozen Irish Coffee": "drink",
    "NoMad Espresso Martini": "drink",
    "The Garibaldi": "drink",
    "Blueberry Syrup": "drink",
    "Steak Marinade": "main",
    "Creamy Tomato Sauce": "side",
}


# --------------------------------------------------------------------------
# Small helpers
# --------------------------------------------------------------------------

def log(msg: str) -> None:
    print(msg, flush=True)


def norm_title(value: str) -> str:
    value = value or ""
    for apostrophe in ("\u2019", "\u2018", "\u02bc", "'"):
        value = value.replace(apostrophe, "")
    value = unicodedata.normalize("NFKD", value)
    value = value.encode("ascii", "ignore").decode("ascii")
    value = value.lower().replace("&", " and ")
    value = re.sub(r"[^a-z0-9]+", " ", value)
    return re.sub(r"\s+", " ", value).strip()


def normalize_cuisine(value: str) -> str:
    value = clean_text(value or "")
    if not value:
        return ""
    small = {"and", "of", "the", "with"}
    parts = []
    for part in re.split(r"[,;/]", value):
        words = [word for word in part.split() if word]
        if not words:
            continue
        parts.append(
            " ".join(
                word if word.lower() in small else word[:1].upper() + word[1:].lower()
                for word in words
            )
        )
    return ", ".join(dict.fromkeys(parts))


def similarity(a: str, b: str) -> float:
    a, b = norm_title(a), norm_title(b)
    if not a or not b:
        return 0.0
    if a == b:
        return 1.0
    return SequenceMatcher(None, a, b).ratio()


def slugify(value: str) -> str:
    value = unicodedata.normalize("NFKD", value or "")
    value = value.encode("ascii", "ignore").decode("ascii")
    value = value.lower().replace("&", " and ")
    value = re.sub(r"[^a-z0-9]+", "-", value)
    return value.strip("-")[:80] or "recipe"


def clean_text(value: str) -> str:
    if not value:
        return ""
    value = re.sub(r"(?is)<(script|style).*?</\1>", " ", value)
    value = re.sub(r"(?s)<[^>]+>", " ", value)
    value = html_lib.unescape(value)
    value = value.replace("\u200b", "").replace("\xa0", " ")
    value = value.replace("\ufffd", "'")
    return re.sub(r"\s+", " ", value).strip()


def as_list(value) -> list[str]:
    if value is None:
        return []
    if isinstance(value, str):
        return [value] if value.strip() else []
    if isinstance(value, dict):
        return [json.dumps(value)]
    if isinstance(value, list):
        out: list[str] = []
        for item in value:
            if isinstance(item, str):
                out.append(item)
            elif isinstance(item, dict):
                for key in ("text", "name", "url"):
                    if item.get(key):
                        out.append(str(item[key]))
                        break
        return out
    return [str(value)]


def parse_iso_duration(value: str | None) -> int | None:
    if not value or not isinstance(value, str):
        return None
    m = re.fullmatch(
        r"P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?", value.strip()
    )
    if not m:
        return None
    days, hours, minutes, seconds = (int(g or 0) for g in m.groups())
    total = days * 1440 + hours * 60 + minutes + (1 if seconds >= 30 else 0)
    return total or None


def human_minutes(minutes: int | None) -> str:
    if not minutes:
        return ""
    if minutes < 60:
        return f"{minutes} min"
    hours, mins = divmod(minutes, 60)
    if not mins:
        return f"{hours} hr"
    return f"{hours} hr {mins} min"


def cache_path(kind: str, name: str) -> Path:
    safe = re.sub(r"[^A-Za-z0-9._-]+", "_", name)[:150]
    directory = CACHE_DIR / kind
    directory.mkdir(parents=True, exist_ok=True)
    return directory / safe


_last_request = 0.0


def http_get(url: str, cache_name: str, *, force: bool = False) -> str | None:
    """Fetch a URL with a polite delay and an on-disk cache."""
    global _last_request
    path = cache_path("pages", cache_name)
    if path.exists() and not force:
        return path.read_text(encoding="utf-8", errors="replace")

    for attempt in range(3):
        wait = REQUEST_DELAY - (time.time() - _last_request)
        if wait > 0:
            time.sleep(wait)
        try:
            request = urllib.request.Request(
                url,
                headers={
                    "User-Agent": USER_AGENT,
                    "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
                    "Accept-Language": "en-US,en;q=0.9",
                },
            )
            with urllib.request.urlopen(request, timeout=35) as response:
                body = response.read().decode("utf-8", "replace")
            _last_request = time.time()
            path.write_text(body, encoding="utf-8")
            return body
        except urllib.error.HTTPError as exc:
            _last_request = time.time()
            log(f"    HTTP {exc.code} for {url}")
            if exc.code in (404, 410):
                return None
        except Exception as exc:  # noqa: BLE001 - network is best effort
            _last_request = time.time()
            log(f"    request failed ({exc.__class__.__name__}) for {url}")
        time.sleep(1.2 * (attempt + 1))
    return None


# --------------------------------------------------------------------------
# Schema.org Recipe parsing
# --------------------------------------------------------------------------

def iter_json_objects(value):
    if isinstance(value, dict):
        yield value
        for child in value.values():
            yield from iter_json_objects(child)
    elif isinstance(value, list):
        for child in value:
            yield from iter_json_objects(child)


def find_recipe_object(html: str) -> dict | None:
    blocks = re.findall(
        r'(?is)<script[^>]*type\s*=\s*["\']application/ld\+json["\'][^>]*>(.*?)</script>',
        html,
    )
    for block in blocks:
        block = block.strip()
        if not block:
            continue
        try:
            parsed = json.loads(block)
        except json.JSONDecodeError:
            # Some pages embed trailing commas or stray characters.
            try:
                parsed = json.loads(block.replace("\n", " "))
            except json.JSONDecodeError:
                continue
        for obj in iter_json_objects(parsed):
            kind = obj.get("@type")
            kinds = kind if isinstance(kind, list) else [kind]
            if any(str(k).lower() == "recipe" for k in kinds):
                return obj
    return None


def parse_instruction_items(value) -> list[str]:
    out: list[str] = []

    def walk(node):
        if node is None:
            return
        if isinstance(node, str):
            text = clean_text(node)
            if text:
                out.append(text)
            return
        if isinstance(node, list):
            for child in node:
                walk(child)
            return
        if isinstance(node, dict):
            kind = str(node.get("@type", "")).lower()
            if kind in ("howtoSection",):
                walk(node.get("itemListElement"))
                return
            text = node.get("text") or node.get("name")
            if text:
                cleaned = clean_text(str(text))
                if cleaned:
                    out.append(cleaned)
                return
            walk(node.get("itemListElement"))

    walk(value)
    # Remove duplicates while preserving order.
    seen = set()
    unique = []
    for step in out:
        key = step.lower()
        if key not in seen:
            seen.add(key)
            unique.append(step)
    return unique


def first_image(value) -> str:
    if isinstance(value, str):
        return value
    if isinstance(value, list):
        for item in value:
            found = first_image(item)
            if found:
                return found
    if isinstance(value, dict):
        for key in ("url", "contentUrl"):
            if value.get(key):
                return str(value[key])
    return ""


def record_from_schema(obj: dict, *, source_url: str = "") -> dict:
    def joined(value) -> str:
        if isinstance(value, list):
            return ", ".join(clean_text(str(item)) for item in value if item)
        if isinstance(value, dict):
            return clean_text(str(value.get("name", "")))
        return clean_text(str(value or ""))

    title = clean_text(str(obj.get("name", "")))
    description = clean_text(str(obj.get("description", "")))
    author = obj.get("author")
    authors: list[str] = []
    if isinstance(author, dict):
        authors = as_list(author.get("name"))
    elif isinstance(author, list):
        for item in author:
            if isinstance(item, dict) and item.get("name"):
                authors.append(clean_text(str(item["name"])))
            elif isinstance(item, str):
                authors.append(clean_text(item))
    elif isinstance(author, str):
        authors = [clean_text(author)]

    rating = None
    rating_count = None
    aggregate = obj.get("aggregateRating")
    if isinstance(aggregate, dict):
        try:
            rating = round(float(aggregate.get("ratingValue")), 1)
        except (TypeError, ValueError):
            rating = None
        try:
            rating_count = int(float(str(aggregate.get("ratingCount", "")).replace(",", "")))
        except (TypeError, ValueError):
            rating_count = None

    categories = obj.get("recipeCategory")
    if isinstance(categories, list):
        categories = ", ".join(str(x) for x in categories)
    keywords = obj.get("keywords")
    if isinstance(keywords, list):
        keywords = ", ".join(str(x) for x in keywords)

    total = parse_iso_duration(obj.get("totalTime"))
    prep = parse_iso_duration(obj.get("prepTime"))
    cook = parse_iso_duration(obj.get("cookTime"))

    return {
        "title": title,
        "description": description,
        "authors": [a for a in authors if a],
        "image": first_image(obj.get("image")),
        "totalMinutes": total,
        "prepMinutes": prep,
        "cookMinutes": cook,
        "recipeYield": joined(obj.get("recipeYield")),
        "ingredients": [clean_text(x) for x in as_list(obj.get("recipeIngredient")) if clean_text(x)],
        "instructions": parse_instruction_items(obj.get("recipeInstructions")),
        "categoriesRaw": clean_text(str(categories or "")),
        "keywords": [k.strip() for k in re.split(r"[,;]", str(keywords or "")) if k.strip()],
        "cuisine": joined(obj.get("recipeCuisine")),
        "rating": rating,
        "ratingCount": rating_count,
        "sourceUrl": source_url,
    }


# --------------------------------------------------------------------------
# Source extraction
# --------------------------------------------------------------------------

def read_text(path: Path) -> str:
    return path.read_text(encoding="utf-8", errors="replace")


def source_from_html(path: Path) -> dict | None:
    raw = read_text(path)
    obj = find_recipe_object(raw)
    if not obj:
        return None
    canonical = re.search(
        r'<link[^>]+rel=["\']canonical["\'][^>]+href=["\']([^"\']+)', raw, re.I
    )
    url = canonical.group(1) if canonical else ""
    record = record_from_schema(obj, source_url=url)
    if not record.get("image"):
        record["image"] = og_image(raw)
    record["file"] = path.name
    record["kind"] = "html"
    return record


def pdf_metadata_and_text(path: Path) -> tuple[str, str, list[str], list[str]]:
    from pypdf import PdfReader

    reader = PdfReader(str(path))
    meta_title = str((reader.metadata or {}).get("/Title") or "")
    pages: list[str] = []
    for page in reader.pages:
        try:
            pages.append(page.extract_text() or "")
        except Exception:  # noqa: BLE001
            pages.append("")
    full_text = "\n".join(pages)
    urls = re.findall(
        r"cooking\.nytimes\.com/recipes/(\d+-[A-Za-z0-9\-]+)", full_text
    )
    # Keep the last occurrences: the article footer URL beats related links.
    urls = list(dict.fromkeys(urls))[-3:]
    # Also look for URLs in link annotations.
    annotations: list[str] = []
    for page in reader.pages:
        if "/Annots" in page:
            for annot in page["/Annots"]:
                try:
                    obj = annot.get_object()
                    uri = obj.get("/A", {}).get("/URI")
                except Exception:  # noqa: BLE001
                    continue
                if uri:
                    m = re.search(
                        r"cooking\.nytimes\.com/recipes/(\d+-[A-Za-z0-9\-]+)",
                        str(uri),
                    )
                    if m:
                        annotations.append(m.group(1))
    return meta_title, full_text, urls, list(dict.fromkeys(annotations))


def text_title(full_text: str) -> str:
    lines = [line.strip() for line in full_text.splitlines() if line.strip()]
    for line in lines[:6]:
        if re.match(r"^(ingredients|preparation|by |recipe from|updated |time |yield)", line, re.I):
            continue
        if len(line) < 3:
            continue
        if re.search(r"[A-Za-z]{3}", line) and not re.search(r"\d{2}/\d{2}/\d{2}", line):
            return line
    return ""


def clean_pdf_title(title: str) -> str:
    title = re.sub(r"\s*[-_]\s*NYT Cooking\s*$", "", title or "", flags=re.I)
    title = re.sub(r"\s*[-_]\s*Martha Stewart\s*$", "", title, flags=re.I)
    title = re.sub(r"\s*\(with Video\)\s*$", "", title, flags=re.I)
    title = re.sub(r"\s+Recipe\s*$", "", title, flags=re.I)
    return title.strip()


# --------------------------------------------------------------------------
# Web lookups
# --------------------------------------------------------------------------

def nyt_search(query: str, limit: int = 8) -> list[dict]:
    url = "https://cooking.nytimes.com/search?" + urllib.parse.urlencode({"q": query})
    cache_name = "search_" + slugify(query) + ".html"
    body = http_get(url, cache_name)
    if not body:
        return []
    results: list[dict] = []
    seen = set()
    for match in re.finditer(r'href="(/recipes/\d+-[a-z0-9-]+)"', body):
        href = match.group(1)
        if href in seen:
            continue
        window = body[match.start(): match.start() + 1600]
        title_match = re.search(r'<img[^>]+alt="([^"]*)"', window)
        if not title_match:
            continue
        title = html_lib.unescape(title_match.group(1)).strip()
        if not title:
            continue
        # Author: first link to /author or /ourcooks inside the card.
        author = ""
        author_match = re.search(
            r'href="/(?:author|ourcooks)/[^"]+"[^>]*>([^<]+)<', window
        )
        if author_match:
            author = html_lib.unescape(author_match.group(1)).strip()
        seen.add(href)
        results.append(
            {
                "url": "https://cooking.nytimes.com" + href,
                "title": title,
                "author": author,
            }
        )
        if len(results) >= limit:
            break
    return results


def fetch_nyt(url: str) -> dict | None:
    if not url:
        return None
    cache_name = "recipe_" + re.sub(r"[^A-Za-z0-9]+", "_", url)[-160:]
    body = http_get(url, cache_name)
    if not body:
        return None
    obj = find_recipe_object(body)
    if not obj:
        return None
    record = record_from_schema(obj, source_url=url)
    if not record.get("image"):
        record["image"] = og_image(body)
    return record


def record_from_microdata(body: str, url: str) -> dict | None:
    """Fallback for sites that use schema.org microdata instead of JSON-LD."""
    ingredients = [
        clean_text(x)
        for x in re.findall(
            r'(?is)<[^>]+itemprop=["\']recipeIngredient["\'][^>]*>(.*?)</(?:li|p|span|div)>',
            body,
        )
    ]
    instructions = [
        clean_text(x)
        for x in re.findall(
            r'(?is)<[^>]+itemprop=["\']recipeInstructions["\'][^>]*>(.*?)</(?:li|p|span|div)>',
            body,
        )
    ]
    ingredients = [x for x in ingredients if x]
    instructions = [x for x in instructions if x]
    if not ingredients:
        return None

    def meta_time(name: str) -> int | None:
        match = re.search(
            rf'(?is)<meta[^>]+itemprop=["\']{name}["\'][^>]+content=["\']([^"\']+)',
            body,
        )
        return parse_iso_duration(match.group(1)) if match else None

    title_match = re.search(
        r'(?is)<[^>]+itemprop=["\']name["\'][^>]*>(.*?)</[a-z0-9]+>', body
    )
    if not title_match:
        title_match = re.search(r"(?is)<h1[^>]*>(.*?)</h1>", body)
    title = clean_text(title_match.group(1)) if title_match else ""

    description = ""
    desc_match = re.search(
        r'(?is)<[^>]+itemprop=["\']description["\'][^>]*>(.*?)</(?:p|div|span)>',
        body,
    )
    if desc_match:
        description = clean_text(desc_match.group(1))
    if not description:
        desc_match = re.search(
            r'<meta[^>]+name=["\']description["\'][^>]+content=["\']([^"\']+)',
            body,
            re.I,
        )
        description = clean_text(html_lib.unescape(desc_match.group(1))) if desc_match else ""

    yield_match = re.search(
        r'(?is)<[^>]+itemprop=["\']recipeYield["\'][^>]*>(.*?)</[a-z0-9]+>', body
    )
    author = ""
    author_match = re.search(
        r'(?is)<[^>]+itemprop=["\']author["\'][^>]*>(.*?)</[a-z0-9]+>', body
    )
    if author_match:
        author = clean_text(author_match.group(1))

    return {
        "title": title,
        "description": description,
        "authors": [author] if author else [],
        "image": og_image(body),
        "totalMinutes": meta_time("totalTime"),
        "prepMinutes": meta_time("prepTime"),
        "cookMinutes": meta_time("cookTime"),
        "recipeYield": clean_text(yield_match.group(1)) if yield_match else "",
        "ingredients": ingredients,
        "instructions": instructions,
        "categoriesRaw": "",
        "keywords": [],
        "cuisine": "",
        "rating": None,
        "ratingCount": None,
        "sourceUrl": url,
    }


def fetch_external(url: str) -> dict | None:
    cache_name = "ext_" + re.sub(r"[^A-Za-z0-9]+", "_", url)[-160:]
    body = http_get(url, cache_name)
    if not body:
        return None
    obj = find_recipe_object(body)
    record = record_from_schema(obj, source_url=url) if obj else None
    if not record:
        record = record_from_microdata(body, url)
    if not record:
        return None
    if not record.get("description"):
        match = re.search(
            r'<meta[^>]+name=["\']description["\'][^>]+content=["\']([^"\']+)',
            body,
            re.I,
        )
        if match:
            record["description"] = clean_text(html_lib.unescape(match.group(1)))
    if not record.get("image"):
        record["image"] = og_image(body)
    return record


def og_image(html: str) -> str:
    m = re.search(
        r'<meta[^>]+(?:property|name)=["\']og:image["\'][^>]+content=["\']([^"\']+)',
        html,
        re.I,
    )
    if not m:
        m = re.search(
            r'<meta[^>]+content=["\']([^"\']+)["\'][^>]+(?:property|name)=["\']og:image["\']',
            html,
            re.I,
        )
    return html_lib.unescape(m.group(1)) if m else ""


# --------------------------------------------------------------------------
# PDF fallback parser (used only when no structured page is available)
# --------------------------------------------------------------------------

def parse_pdf_layout(path: Path) -> dict | None:
    try:
        import pdfplumber
    except ImportError:
        return None

    try:
        pdf = pdfplumber.open(str(path))
    except Exception:  # noqa: BLE001
        return None

    lines_by_page = []
    for page in pdf.pages:
        words = page.extract_words(extra_attrs=["fontname", "size"])
        buckets: dict[float, list] = {}
        for word in words:
            key = round(word["top"] * 2) / 2
            buckets.setdefault(key, []).append(word)
        lines = []
        for top in sorted(buckets):
            words_in_line = sorted(buckets[top], key=lambda w: w["x0"])
            text = " ".join(w["text"] for w in words_in_line).strip()
            if text:
                lines.append(
                    {
                        "top": top,
                        "x0": words_in_line[0]["x0"],
                        "size": words_in_line[0].get("size", 0),
                        "text": text,
                    }
                )
        lines_by_page.append((page.width, lines))

    # Title / byline / metadata from the first page.
    first = lines_by_page[0][1] if lines_by_page else []
    title = ""
    author = ""
    for line in first[:8]:
        text = line["text"]
        if text.upper() == "INGREDIENTS":
            continue
        if not title and re.search(r"[A-Za-z]{3}", text) and line["size"] >= 14:
            title = text
        if text.lower().startswith("by ") and not author:
            author = text[3:].strip()
        if text.lower().startswith("recipe from") and not author:
            author = text[len("recipe from"):].strip()

    # Ingredients: left column, from the INGREDIENTS header onward.
    ingredients: list[str] = []
    instructions: list[str] = []
    for page_index, (width, lines) in enumerate(lines_by_page):
        split = width * 0.45
        left_started = False
        right_started = False
        last_top = None
        current = ""
        for line in lines:
            text = line["text"].strip()
            upper = text.upper()
            if upper.startswith("INGREDIENTS"):
                left_started = True
                continue
            if upper.startswith("PREPARATION"):
                right_started = True
                continue
            if left_started and line["x0"] < split:
                if re.match(r"^(yield|time|rating)\b", text, re.I):
                    continue
                if line["size"] < 9:
                    continue
                gap = None if last_top is None else line["top"] - last_top
                if gap is not None and gap > 17.2 and current:
                    ingredients.append(current.strip())
                    current = text
                else:
                    current = (current + " " + text).strip() if current else text
                last_top = line["top"]
            if right_started and line["x0"] >= split:
                if re.match(r"^(private notes|leave a private|tip)\b", text, re.I):
                    right_started = False
                    continue
                if re.match(r"^step\s*\d+", text, re.I):
                    instructions.append("")
                    continue
                if instructions:
                    instructions[-1] = (instructions[-1] + " " + text).strip()
        if current:
            ingredients.append(current.strip())

    # If the title was not found visually, fall back to the metadata title.
    if not title:
        title = clean_pdf_title(str(path.stem))
    ingredients = [i for i in (x.strip(" .") for x in ingredients) if len(i) > 1]
    instructions = [x for x in instructions if len(x) > 2]
    if not ingredients:
        pdf.close()
        return None
    pdf.close()
    return {
        "title": title,
        "description": "",
        "authors": [author] if author else [],
        "image": "",
        "totalMinutes": None,
        "prepMinutes": None,
        "cookMinutes": None,
        "recipeYield": "",
        "ingredients": ingredients,
        "instructions": instructions,
        "categoriesRaw": "",
        "keywords": [],
        "cuisine": "",
        "rating": None,
        "ratingCount": None,
        "sourceUrl": "",
    }


# --------------------------------------------------------------------------
# Classification
# --------------------------------------------------------------------------

DESSERT_WORDS = {
    "cake": 6, "cookies": 6, "cookie": 5, "pie": 6, "tart": 3, "pudding": 6,
    "ice cream": 6, "sorbet": 6, "brownie": 6, "brownies": 6, "muffin": 4,
    "muffins": 4, "scone": 4, "scones": 4, "doughnut": 6, "doughnuts": 6,
    "beignet": 6, "beignets": 6, "shortbread": 5, "chocolate": 3, "caramel": 3,
    "custard": 5, "cobbler": 6, "crumble": 5, "trifle": 6, "cheesecake": 6,
    "fudge": 5, "candy": 5, "tiramisu": 6, "pavlova": 6, "meringue": 5,
    "chocoflan": 6, "sweet roll": 4, "cinnamon roll": 4, "pound cake": 6,
    "loaf cake": 5, "dessert": 8, "frosting": 4, "icing": 3, "compote": 4,
    "fruit fool": 6, "fool": 2, "summer pudding": 7, "icebox cake": 7,
    "self-saucing": 6, "sticky toffee": 6, "szarlotka": 6, "apple pie": 7,
}
APPETIZER_WORDS = {
    "appetizer": 8, "hors d'oeuvre": 8, "canape": 8, "crostini": 6,
    "bruschetta": 6, "dip": 4, "spread": 2, "deviled": 6, "meatball": 4,
    "meatballs": 4, "wings": 5, "salsa": 4, "hummus": 6, "caprese": 5,
    "snack": 3, "finger food": 6, "charcuterie": 7, "olives": 2,
}
SIDE_WORDS = {
    "side dish": 8, "salad": 4, "potato": 3, "potatoes": 3, "latkes": 5,
    "hash browns": 5, "stuffing": 6, "dressing": 2, "bread": 2, "rolls": 2,
    "rice": 2, "beans": 2, "slaw": 5, "gratin": 5, "vegetable": 3,
    "brussels sprouts": 5, "green beans": 5, "asparagus": 4, "broccoli": 4,
    "carrots": 4, "corn": 3, "okra": 3, "polenta": 3, "mashed": 4,
    "fries": 4, "biscuits": 3,
}
MAIN_WORDS = {
    "main course": 8, "dinner": 3, "chicken": 2, "beef": 2, "steak": 3,
    "salmon": 2, "fish": 2, "lamb": 2, "pork": 2, "turkey": 2, "shrimp": 2,
    "pasta": 3, "burger": 4, "burgers": 4, "sandwich": 3, "taco": 3,
    "tacos": 3, "burrito": 3, "casserole": 3, "stew": 4, "soup": 4,
    "chili": 4, "curry": 3, "kabab": 4, "katsu": 4, "meatloaf": 4,
    "gnocchi": 3, "pizza": 3, "quiche": 3, "frittata": 3, "egg": 1,
    "pancake": 3, "pancakes": 3, "waffle": 3, "waffles": 3, "brunch": 3,
    "breakfast": 3, "cutlet": 3, "cutlets": 3, "scampi": 3, "brisket": 4,
}
DRINK_WORDS = {
    "cocktail": 9, "spritz": 9, "martini": 9, "mocktail": 9, "punch": 6,
    "iced coffee": 8, "espresso": 6, "coffee": 4, "tea": 3, "smoothie": 7,
    "syrup": 4, "eggnog": 7, "ponche": 7, "garibaldi": 9, "einspanner": 9,
    "drink": 7, "beverage": 8, "wine": 4, "beer": 4,
}


def score_words(text: str, words: dict[str, int]) -> int:
    score = 0
    for word, weight in words.items():
        if re.search(r"\b" + re.escape(word) + r"\b", text):
            score += weight
    return score


def classify(record: dict) -> tuple[str, list[str]]:
    title = record.get("title", "")
    title_l = title.lower()
    categories = (record.get("categoriesRaw") or "").lower()
    keywords = " ".join(record.get("keywords") or []).lower()
    description = (record.get("description") or "").lower()
    ingredients = " ".join(record.get("ingredients") or []).lower()

    override = CATEGORY_OVERRIDES.get(title)
    if override is None:
        normalized = norm_title(title)
        for key, value in CATEGORY_OVERRIDES.items():
            if norm_title(key) == normalized:
                override = value
                break
    if override:
        return override, []

    # Dish-shape rules beat the loose NYT tags (soups are often tagged
    # "appetizer" even when they are served as a main).
    if re.search(r"\b(soup|stew|chili|cassoulet|ragu|braise)\b", title_l):
        return "main", []
    if re.search(r"\b(latkes?|hash browns?|garlic bread)\b", title_l):
        return "side", []

    # Explicit NYT categories are the strongest signal after that.
    explicit_map = [
        ("dessert", "dessert"),
        ("appetizer", "appetizer"),
        ("side dish", "side"),
        ("main course", "main"),
        ("drink", "drink"),
        ("cocktail", "drink"),
    ]
    for needle, category in explicit_map:
        if needle in categories:
            return category, []

    combined = f"{title_l} {keywords} {description}"
    scores = {
        "drink": score_words(combined, DRINK_WORDS),
        "dessert": score_words(combined, DESSERT_WORDS),
        "appetizer": score_words(combined, APPETIZER_WORDS),
        "side": score_words(combined, SIDE_WORDS),
        "main": score_words(combined, MAIN_WORDS),
    }

    # Desserts win ties against savoury categories.
    if scores["dessert"] >= 5 and scores["dessert"] >= scores["main"]:
        return "dessert", []
    if scores["drink"] >= 6:
        return "drink", []
    if scores["appetizer"] >= 5 and scores["appetizer"] >= scores["main"]:
        return "appetizer", []
    if scores["side"] >= 5 and scores["side"] > scores["main"]:
        return "side", []
    if scores["main"] >= 3:
        return "main", []

    # Last-resort heuristics.
    if re.search(r"\b(salad|slaw|potato|rice|bread)\b", title_l):
        return "side", []
    if re.search(r"\b(cake|cookie|pie|pudding|tart|ice cream)\b", title_l):
        return "dessert", []
    if re.search(r"\b(dip|spread|crostini|bruschetta)\b", title_l):
        return "appetizer", []
    if re.search(r"\b(coffee|martini|spritz|cocktail)\b", title_l):
        return "drink", []
    return "main", []


# --------------------------------------------------------------------------
# Image cache
# --------------------------------------------------------------------------

def image_variant(url: str) -> str:
    if not url:
        return ""
    if "static01.nyt.com" in url:
        url = re.sub(r"-articleLarge(\.\w+)", r"-mediumThreeByTwo440\1", url)
        url = re.sub(r"-facebookJumbo(\.\w+)", r"-mediumThreeByTwo440\1", url)
        url = re.sub(r"-master\d+(\.\w+)", r"-mediumThreeByTwo440\1", url)
    return url


CATEGORY_IDS = {"appetizer", "main", "side", "dessert", "drink"}


def finalize_recipe(
    record: dict,
    recipe_id: str,
    *,
    category: str | None = None,
    download_images: bool = True,
    source_files: list[str] | None = None,
    match: str = "",
    added_at: str | None = None,
) -> dict:
    """Turn a raw extracted record into the shape the frontend consumes."""
    title = re.sub(r"\s+Recipe$", "", record.get("title") or "").strip()
    title = title or "Untitled Recipe"
    record["title"] = title

    inferred, _ = classify(record)
    chosen = category if category in CATEGORY_IDS else inferred

    slug = slugify(title)
    image_url = record.get("image") or ""
    if "recipe-wallpaper" in image_url or image_url.startswith("data:"):
        image_url = ""
    local_image = ""
    if image_url and download_images:
        suffix = ".jpg"
        lowered = image_url.lower().split("?")[0].split("#")[0]
        if lowered.endswith(".png"):
            suffix = ".png"
        elif lowered.endswith(".webp"):
            suffix = ".webp"
        elif lowered.endswith(".gif"):
            suffix = ".gif"
        destination = IMAGE_DIR / f"{recipe_id}{suffix}"
        if download_image(image_url, destination):
            local_image = f"images/{recipe_id}{suffix}"

    total = record.get("totalMinutes")
    total_text = human_minutes(total)

    keywords = []
    for keyword in record.get("keywords") or []:
        keyword = keyword.strip()
        if keyword and keyword not in keywords:
            keywords.append(keyword)
    for raw_category in re.split(r"[,;]", record.get("categoriesRaw") or ""):
        raw_category = raw_category.strip()
        if raw_category and raw_category not in keywords:
            keywords.append(raw_category)

    tags: list[str] = []

    def add_tag(value: str) -> None:
        value = value.strip()
        if value and value not in tags:
            tags.append(value)

    keyword_lower = " ".join(keywords).lower()
    title_lower = title.lower()
    if "vegetarian" in keyword_lower:
        add_tag("Vegetarian")
    if "vegan" in keyword_lower:
        add_tag("Vegan")
    if "gluten-free" in keyword_lower or "gluten free" in keyword_lower:
        add_tag("Gluten-free")
    if "dairy-free" in keyword_lower or "dairy free" in keyword_lower:
        add_tag("Dairy-free")
    if "healthy" in keyword_lower:
        add_tag("Healthy")
    if total and total <= 30:
        add_tag("Quick")
    if total and total <= 15:
        add_tag("15 minutes or less")
    if re.search(
        r"\b(breakfast|brunch|pancake|waffle|egg|muffin|scone|doughnut)\b", title_lower
    ):
        add_tag("Breakfast")
    rating = record.get("rating")
    if rating and rating >= 4.5 and (record.get("ratingCount") or 0) >= 25:
        add_tag("Top rated")
    if re.search(
        r"\b(thanksgiving|christmas|hanukkah|passover|holiday)\b", keyword_lower
    ):
        add_tag("Holiday")
    if added_at:
        tags.insert(0, "Added by you")

    recipe = {
        "id": recipe_id,
        "title": title,
        "slug": slug,
        "category": chosen,
        "description": record.get("description") or "",
        "authors": record.get("authors") or [],
        "image": local_image,
        "imageRemote": image_url,
        "totalMinutes": total,
        "totalTime": total_text,
        "prepMinutes": record.get("prepMinutes"),
        "cookMinutes": record.get("cookMinutes"),
        "yield": record.get("recipeYield") or "",
        "ingredients": record.get("ingredients") or [],
        "instructions": record.get("instructions") or [],
        "keywords": keywords,
        "tags": tags,
        "cuisine": normalize_cuisine(record.get("cuisine") or ""),
        "rating": record.get("rating"),
        "ratingCount": record.get("ratingCount"),
        "sourceUrl": record.get("sourceUrl") or "",
        "sourceFiles": source_files or [],
        "match": match,
    }
    if added_at:
        recipe["addedAt"] = added_at
        recipe["userAdded"] = True
    return recipe


def download_image(url: str, destination: Path, *, force: bool = False) -> bool:
    if not url:
        return False
    if destination.exists() and destination.stat().st_size > 500 and not force:
        return True
    # Prefer the small card crop, but fall back to the original asset when a
    # publication does not have that exact variant.
    candidates = list(dict.fromkeys(filter(None, (image_variant(url), url))))
    for candidate in candidates:
        for attempt in range(2):
            try:
                request = urllib.request.Request(
                    candidate,
                    headers={
                        "User-Agent": USER_AGENT,
                        "Accept": "image/avif,image/webp,image/apng,image/*,*/*;q=0.8",
                    },
                )
                with urllib.request.urlopen(request, timeout=40) as response:
                    data = response.read()
                if len(data) < 500:
                    break
                destination.write_bytes(data)
                return True
            except Exception:  # noqa: BLE001
                time.sleep(0.5 * (attempt + 1))
    return False


# --------------------------------------------------------------------------
# Main build
# --------------------------------------------------------------------------

@dataclass
class Entry:
    record: dict
    files: list[str] = field(default_factory=list)
    nyt_id: str = ""
    match: str = ""

    @property
    def title(self) -> str:
        return self.record.get("title") or ""


def build(offline: bool = False, download_images: bool = True) -> None:
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    PUBLIC_DIR.mkdir(parents=True, exist_ok=True)
    IMAGE_DIR.mkdir(parents=True, exist_ok=True)

    entries: list[Entry] = []
    report: list[dict] = []

    html_files = sorted(SOURCE_DIR.glob("*.htm*"))
    pdf_files = sorted(SOURCE_DIR.glob("*.pdf"))

    log(f"Reading {len(html_files)} HTML files ...")
    for path in html_files:
        record = source_from_html(path)
        if not record:
            report.append({"file": path.name, "status": "html-no-jsonld"})
            continue
        nyt_id = ""
        m = re.search(r"/recipes/(\d+-[a-z0-9-]+)", record.get("sourceUrl", ""))
        if m:
            nyt_id = m.group(1)
        entries.append(Entry(record=record, files=[path.name], nyt_id=nyt_id, match="html"))
        report.append({"file": path.name, "status": "ok", "match": "html", "title": record["title"]})

    log(f"Processing {len(pdf_files)} PDF files ...")
    for index, path in enumerate(pdf_files, 1):
        log(f"  [{index}/{len(pdf_files)}] {path.name}")
        meta_title, full_text, footer_urls, _annotation_urls = pdf_metadata_and_text(path)
        meta_title = clean_pdf_title(meta_title)
        filename_title = clean_pdf_title(path.stem)
        url_in_filename = re.search(
            r"recipes-(\d+)-([a-z0-9-]+?)(?:_action|$)", path.stem
        )
        if url_in_filename:
            filename_title = url_in_filename.group(2).replace("-", " ").title()
        if filename_title.lower().startswith("cooking.nytimes.com") or filename_title.lower() in {
            "nyt gnocchi",
            "nyt salmon",
        }:
            filename_title = ""

        title_candidates = []
        for candidate in (
            TITLE_OVERRIDES.get(path.name),
            meta_title,
            filename_title,
            clean_pdf_title(text_title(full_text)),
        ):
            if candidate and len(candidate) > 6 and candidate not in title_candidates:
                title_candidates.append(candidate)
        guessed = title_candidates[0] if title_candidates else clean_pdf_title(path.stem)

        candidate_id = ""
        candidate_from_filename = False
        filename_id = re.search(
            r"(?:recipes-|recipes/)(\d+-[a-z0-9-]+)", path.name, re.I
        )
        if filename_id:
            candidate_id = filename_id.group(1)
            candidate_from_filename = True
        elif footer_urls:
            candidate_id = footer_urls[-1]
            # For anonymous Chrome print-outs ("cooking.nytimes.com (9).pdf")
            # the footer URL is the page's own URL and is very reliable.
            if path.stem.lower().startswith("cooking.nytimes.com"):
                candidate_from_filename = True

        record = None
        match_reason = ""

        if path.name in URL_OVERRIDES:
            record = fetch_nyt(URL_OVERRIDES[path.name])
            if record:
                match_reason = "explicit-url"

        if not record and candidate_id:
            candidate = fetch_nyt(
                f"https://cooking.nytimes.com/recipes/{candidate_id}"
            )
            if candidate and (
                candidate_from_filename
                or similarity(guessed, candidate.get("title", "")) >= 0.45
            ):
                record = candidate
                match_reason = "canonical-url"
            elif candidate:
                log(
                    f"    ignoring footer match '{candidate.get('title')}' "
                    f"(does not look like '{guessed}')"
                )

        if not record:
            external = EXTERNAL_URLS.get(path.name)
            if external:
                record = fetch_external(external)
                if record:
                    match_reason = "external"

        if not record and not offline:
            # Search NYT by each available title, keeping the strongest match.
            best = None
            best_score = 0.0
            best_guess = guessed
            for query in title_candidates[:3]:
                results = nyt_search(query)
                for result in results:
                    score = similarity(query, result["title"])
                    if score > best_score:
                        best_score = score
                        best = result
                        best_guess = query
                if best_score >= 0.9:
                    break
            if best and best_score >= 0.70:
                record = fetch_nyt(best["url"])
                if record:
                    match_reason = f"search:{best_score:.2f}"
            if not record and best:
                report.append(
                    {
                        "file": path.name,
                        "status": "search-rejected",
                        "guess": best_guess,
                        "best": best["title"],
                        "score": round(best_score, 3),
                    }
                )

        if record and not record.get("title"):
            record["title"] = guessed
        if record:
            record["file"] = path.name
            record["kind"] = "pdf"
            nyt_id = ""
            m = re.search(r"/recipes/(\d+-[a-z0-9-]+)", record.get("sourceUrl", ""))
            if m:
                nyt_id = m.group(1)
            entries.append(
                Entry(record=record, files=[path.name], nyt_id=nyt_id, match=match_reason)
            )
            report.append(
                {
                    "file": path.name,
                    "status": "ok",
                    "match": match_reason,
                    "title": record.get("title"),
                    "url": record.get("sourceUrl"),
                }
            )
            continue

        # Structured lookup failed entirely: parse the print layout.
        fallback = parse_pdf_layout(path)
        if fallback:
            fallback["file"] = path.name
            fallback["kind"] = "pdf"
            entries.append(Entry(record=fallback, files=[path.name], match="pdf-layout"))
            report.append(
                {
                    "file": path.name,
                    "status": "ok",
                    "match": "pdf-layout",
                    "title": fallback.get("title"),
                }
            )
        else:
            report.append({"file": path.name, "status": "unreadable", "guess": guessed})

    # ------------------------------------------------------------------
    # Merge duplicates (by NYT id, then by normalized title).
    # ------------------------------------------------------------------
    merged: list[Entry] = []
    by_id: dict[str, Entry] = {}
    by_title: dict[str, Entry] = {}
    for entry in entries:
        key_id = entry.nyt_id
        key_title = norm_title(entry.title)
        target = by_id.get(key_id) if key_id else None
        if target is None:
            target = by_title.get(key_title)
        if target is None:
            merged.append(entry)
            if key_id:
                by_id[key_id] = entry
            by_title[key_title] = entry
            continue
        target.files.extend(entry.files)
        target.match = target.match or entry.match
        # Prefer the record with richer data.
        old = target.record
        new = entry.record
        if (
            len(new.get("instructions") or []) > len(old.get("instructions") or [])
            or len(new.get("ingredients") or []) > len(old.get("ingredients") or [])
        ):
            new["file"] = old.get("file")
            target.record = new
        if entry.nyt_id and not target.nyt_id:
            target.nyt_id = entry.nyt_id
            by_id[entry.nyt_id] = target

    log(f"Merged to {len(merged)} unique recipes. Preparing output ...")

    # ------------------------------------------------------------------
    # Normalize, classify, download images.
    # ------------------------------------------------------------------
    recipes = []
    used_slugs: dict[str, int] = {}
    for entry in merged:
        record = entry.record
        title = re.sub(r"\s+Recipe$", "", record.get("title") or "").strip()
        title = title or "Untitled Recipe"

        if entry.nyt_id:
            recipe_id = entry.nyt_id
        else:
            base = slugify(title)
            count = used_slugs.get(base, 0)
            used_slugs[base] = count + 1
            recipe_id = base if not count else f"{base}-{count + 1}"

        used_slugs[slugify(title)] = used_slugs.get(slugify(title), 0) + 1

        recipes.append(
            finalize_recipe(
                record,
                recipe_id,
                download_images=download_images,
                source_files=entry.files,
                match=entry.match,
            )
        )

    order = {"main": 0, "appetizer": 1, "side": 2, "dessert": 3, "drink": 4}
    recipes.sort(key=lambda r: (order.get(r["category"], 9), norm_title(r["title"])))

    payload = {
        "generatedAt": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
        "count": len(recipes),
        "sourceFolder": str(SOURCE_DIR),
        "recipes": recipes,
    }

    (DATA_DIR / "recipes.json").write_text(
        json.dumps(payload, ensure_ascii=False, indent=1), encoding="utf-8"
    )
    (PUBLIC_DIR / "recipes.json").write_text(
        json.dumps(payload, ensure_ascii=False, separators=(",", ":")), encoding="utf-8"
    )
    (DATA_DIR / "build_report.json").write_text(
        json.dumps(report, ensure_ascii=False, indent=1), encoding="utf-8"
    )

    counts: dict[str, int] = {}
    for recipe in recipes:
        counts[recipe["category"]] = counts.get(recipe["category"], 0) + 1

    log("")
    log(f"Done: {len(recipes)} recipes -> {DATA_DIR / 'recipes.json'}")
    log("Categories: " + ", ".join(f"{k}={v}" for k, v in sorted(counts.items())))
    log(f"Images cached: {sum(1 for r in recipes if r['image'])}/{len(recipes)}")
    log(f"Audit trail: {DATA_DIR / 'build_report.json'}")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--offline", action="store_true", help="use cached pages only")
    parser.add_argument("--no-images", action="store_true", help="skip image download")
    parser.add_argument(
        "--source", default=None, help="override the source folder (default comes from $RECIPE_SOURCE_DIR)"
    )
    args = parser.parse_args()
    if args.source:
        SOURCE_DIR = Path(args.source)
    if not SOURCE_DIR.exists():
        sys.exit(f"Source folder not found: {SOURCE_DIR}")
    build(offline=args.offline, download_images=not args.no_images)
