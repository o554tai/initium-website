#!/usr/bin/env bash
# Daily scraper for INITIUM property tools.
# Runs Focus+ and Research+ scrapers with JSON fallback.

set -euo pipefail

cd "$(dirname "$0")/.."
source venv/bin/activate

# Focus+ new launches / units
python scripts/scrape_focus.py

# Research+ transactions / listings for all mapped Focus+ projects
# max-age-days 0.95 ensures a daily refresh while avoiding a double-run within the same day
python scripts/scrape_research.py --max-age-days 0.95 --sleep 0.5
