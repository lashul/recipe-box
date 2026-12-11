# The Recipe Box

A searchable, filterable home for a personal collection of saved recipes —
appetizers, mains, sides, desserts and drinks — built from the recipe folder in
Google Drive. Open any recipe and choose **Split view** to put the ingredients
on the left and the method on the right; the choice is remembered in your
browser. Ingredient names in the method are shown in bold — select one to jump
to and highlight it in the ingredient list.

## What's here

```
recipe-finder/
├─ frontend/               React + Vite app
│  ├─ public/recipes.json   the generated recipe library
│  ├─ public/user-recipes.json  recipes you add from the app
│  ├─ public/images/        locally cached recipe photos
│  └─ src/                  components, helpers, styles
├─ scripts/build_data.py    extraction + enrichment pipeline
├─ scripts/server.py        small API for adding, importing and removing recipes
├─ data/recipes.json        full generated library
├─ data/user_recipes.json   your added recipes (survives rebuilds)
├─ data/build_report.json   per-file match audit
└─ data/build.log           last pipeline run
```

## Run the app

```powershell
cd frontend
npm install
npm run dev
```

`npm run dev` starts both the Vite dev server and the small Python API that
powers “Add recipe” and “Import”. Vite prints a local URL (by default
`http://localhost:5173`). Python 3.11+ with `fastapi` and `uvicorn` is required
for the add and import flows; see `requirements.txt`.

For a production build, `python scripts/server.py` serves `frontend/dist` and
the API together on `http://127.0.0.1:8000`:

```powershell
cd frontend
npm run build
cd ..
python scripts\server.py
```

## Add a recipe

Use **Add recipe** in the header. There are two ways in:

- **From a link** — paste a recipe page URL. The API reads schema.org recipe
  data (JSON-LD or microdata). NYT Cooking links are fetched directly.
- **Upload a file** — drop a saved `.html` page or a `.pdf` print-out. NYT
  Cooking PDFs are matched back to their original page when the footer URL or
  title allows; otherwise the PDF layout is parsed.

You can review the title and course before saving. Recipes you add are written
to `data/user_recipes.json` and `frontend/public/user-recipes.json`, with the
photo cached in `frontend/public/images/`. They appear at the top of the
collection with an “Added by you” tag, and can be removed again from the recipe
drawer. Rebuilding from Google Drive with `build_data.py` leaves them untouched.

## Export the collection

Use **Export** in the header to download every recipe currently in the box as a
single JSON file named `recipe-box-YYYY-MM-DD.json`. The file contains the full
recipe records — ingredients, method, times, tags and source links — plus the
IDs of your saved favorites. Photos are not embedded, so the file stays small;
their `images/…` paths still point into `frontend/public/`.

## Import a backup

Use **Import** in the header to restore an exported JSON file. Choose (or drop)
the file, review the preview, then confirm:

- Recipes already in the box are skipped by ID, title or source link, so
  importing the same file twice is safe.
- New recipes are saved to `data/user_recipes.json` and
  `frontend/public/user-recipes.json`, just like recipes added from a link.
- Favorites listed in the file are merged into this browser’s saved set, as
  long as the recipe is present in the box.
- Remote photo URLs are cached locally during import. Recipes with only an
  `images/…` path keep that path when the file already exists.
- The export from an earlier version that is a plain array of recipes also
  works; favorites are simply not restored from it.

Importing needs the small Python API, so run the app with `npm run dev` or
`python scripts/server.py`.

## Live site

The collection is published with GitHub Pages at
<https://lashul.github.io/recipe-box/>. Every push to `main` builds the frontend
and deploys it through `.github/workflows/deploy.yml`.

The hosted copy is static: browsing, search, split view, ingredient links and
Export work, but Add recipe, Import and Remove need the local Python API and are
unavailable there. To update the hosted recipes, change them locally, commit the
refreshed JSON and images, and push.

## Run the full app locally with Docker

`compose.local.yaml` runs the complete app — frontend and API — in one container,
without Caddy. It uses the project folders directly, so added recipes and photos
appear in `data/` and `frontend/public/` just like the normal local workflow.

```bash
docker compose -f compose.local.yaml up -d --build
```

Open <http://localhost:8000>. If `RECIPE_BOX_PASSWORD` is set in `.env`, the
browser prompts for the username and password. Stop it with:

```bash
docker compose -f compose.local.yaml down
```

### Reach the app from other devices

The published host address comes from `RECIPE_BOX_BIND` in a local `.env`
(git-ignored). It defaults to `127.0.0.1` (this PC only), and the app is always
available at `http://localhost:8000`. To reach it over Tailscale, put the PC's
Tailscale address in `.env`:

```bash
RECIPE_BOX_BIND=100.98.219.121
```

Then restart and open the MagicDNS name from any device signed in to the same
tailnet:

```bash
docker compose -f compose.local.yaml up -d
```

```
http://recipe-box.taild4094c.ts.net:8000
```

Install Tailscale on the phone or laptop and sign in with the same account.
Access stays private to that tailnet; nothing is exposed publicly.

For HTTPS without the port number, enable Serve once in the Tailscale admin
console, then run:

```bash
tailscale serve --bg 8000
```

That serves `https://recipe-box.taild4094c.ts.net` to the tailnet only. At
that point you can set `RECIPE_BOX_BIND=127.0.0.1` again; Serve proxies to the
local port.

### Make it public with Funnel

The app supports HTTP Basic authentication. Set credentials in `.env`
(git-ignored) before exposing it:

```bash
RECIPE_BOX_USER=recipe
RECIPE_BOX_PASSWORD=choose-a-long-password
```

Recreate the container so the environment takes effect:

```bash
docker compose -f compose.local.yaml up -d
```

Then expose it with Tailscale Funnel:

```bash
tailscale funnel --bg 8000
```

The public URL is the same MagicDNS name:

```
https://recipe-box.taild4094c.ts.net
```

The name comes from this PC's Tailscale machine name. Rename it with
`tailscale set --hostname=recipe-box`, then reset Funnel so it uses the new
name: `tailscale funnel reset` and `tailscale funnel --bg 8000`.

Funnel is public on the internet, so the browser prompts for the username and
password. Switch the port back to tailnet-only with `tailscale serve --bg 8000`,
or turn it off with `tailscale funnel --https=443 off`.

Funnel is in beta and subject to bandwidth limits. The collection contains
copyrighted recipes and photos; anyone with the password can read them, so keep
the credentials private.

## Host the full app with Docker

The repository includes a multi-stage `Dockerfile`, a `compose.yaml`, and a
Caddy template in `deploy/Caddyfile.example` for running the complete app
(frontend + API) on a small VPS.

1. Point a DNS record at the server and open ports 80 and 443.
2. Copy the Caddy template and set your domain and email:

   ```bash
   cp deploy/Caddyfile.example deploy/Caddyfile
   nano deploy/Caddyfile
   ```

3. Build and start both containers:

   ```bash
   docker compose up -d --build
   ```

Caddy obtains an HTTPS certificate automatically. The API and site share the
same origin, so Add recipe, Import, and Remove work. Recipe state lives in the
named volumes `recipe-box-data` and `recipe-box-public`; back both up. Set
`RECIPE_BOX_USER` and `RECIPE_BOX_PASSWORD` for the app's built-in Basic auth,
or use the optional `basic_auth` block in the Caddyfile (not both).

## Refresh the recipe data

The source folder defaults to `G:\My Drive\recipes`. Override it with the
`RECIPE_SOURCE_DIR` environment variable or `--source`:

```powershell
cd recipe-finder
$env:PYTHONIOENCODING = "utf-8"
python scripts\build_data.py
python scripts\build_data.py --source "D:\another\folder" --offline
```

Requirements: Python 3.11+ and the packages in `requirements.txt`:

```powershell
pip install -r requirements.txt
```

Pages and images are cached under `data/cache/`, so `--offline` rebuilds from
the existing cache. Use `--no-images` to skip image downloads.

The pipeline:

1. Reads each HTML file's schema.org JSON-LD directly.
2. For PDFs, maps to the canonical NYT Cooking page using the filename URL,
   footer URL, or a title search, then pulls the clean JSON-LD recipe. A few
   known files have explicit URL overrides near the top of `build_data.py`.
3. Falls back to PDF text/layout parsing and schema.org microdata for external
   blogs.
4. Normalizes times, yields, ingredients and steps, classifies each recipe into
   a course, adds practical tags, and downloads a local card image.

Anything that could not be matched is listed in `data/build_report.json`.

## Notes

- Favorites are stored in the browser (`localStorage`), not on a server.
- Ingredient names in the method are linked to the ingredient list; selecting
  one scrolls to and highlights the matching ingredient.
- Browsing is fully static; only adding, importing or removing recipes needs
  `scripts/server.py`.
- Recipe text and photos belong to their original publications (mostly NYT
  Cooking plus a handful of food blogs). This is a personal archive.
