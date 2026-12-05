# New Launches Refresh Workflow

## Files

- `ecoprop_projects.json` — source data for all new launch pages
- `singmap_scraper.py` — fetches fresh data from SingMap/EcoProp API
- `scripts/refresh_new_launches.py` — regenerates pages, sitemap, and district tables from the JSON
- `scripts/templates/project_page.html` — template used for each `/new-launch/{slug}/index.html` page
- `seo-audit.py` — basic SEO checks run after refresh

## How to refresh

### 1. Refresh from existing JSON only
```bash
cd /home/hermes/initium-website
python scripts/refresh_new_launches.py --districts
```

### 2. Scrape fresh data, then refresh everything
```bash
cd /home/hermes/initium-website
python scripts/refresh_new_launches.py --scrape --districts
```

### 3. Preview changes without writing files
```bash
cd /home/hermes/initium-website
python scripts/refresh_new_launches.py --dry-run --districts
```

### 4. Remove old project pages not in the JSON
```bash
cd /home/hermes/initium-website
python scripts/refresh_new_launches.py --prune
```

## What it updates

- All `/new-launch/{slug}/index.html` pages (overwrites existing pages)
- `sitemap.xml`
- District guide tables (for guides that have an `Active Developments` table)
- Runs `seo-audit.py`

## Important notes

- **This overwrites existing project pages.** Any hand-written edits inside `/new-launch/` will be lost.
- The `singmap_scraper.py` already exists and auto-commits `ecoprop_projects.json` on success.
- `new-launches.html` reads `ecoprop_projects.json` directly in the browser, so it does not need regeneration.
- District guides without an `Active Developments in District X` table are skipped.
