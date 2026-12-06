#!/usr/bin/env python3
"""
Monitor whether Google has assigned a distinct Place ID to INITIUM.

Current GBP workaround uses an address-based Maps search URL in the LocalBusiness
schema `hasMap` field. This script checks whether that search URL now resolves to
a place-specific URL (containing a ChIJ... Place ID or cid) and optionally queries
the Google Places API when GOOGLE_PLACES_API_KEY is set.

Usage:
  python3 scripts/monitor_gbp_place_id.py           # silent unless found or key missing (first run)
  python3 scripts/monitor_gbp_place_id.py --verbose # print current status every time

Exit codes:
  0 = checked successfully, no distinct Place ID found yet
  1 = a distinct Place ID was detected (useful for cron alerting)
"""

import argparse
import json
import os
import re
import sys
from datetime import datetime, timezone
from pathlib import Path
from urllib.parse import urlencode, urlparse

# Support both requests and stdlib urllib
REQUESTS_AVAILABLE = False
try:
    import requests
    REQUESTS_AVAILABLE = True
except ImportError:
    from urllib import request, error


BASE_DIR = Path(__file__).resolve().parents[1]
STATUS_FILE = BASE_DIR / "logs" / "gbp_place_id_status.json"

QUERY = "INITIUM 1 Kim Seng Promenade Great World City Singapore 237994"
SEARCH_URL = "https://www.google.com/maps/search/?" + urlencode({"api": "1", "query": QUERY})
EXPECTED_NAME = "INITIUM"


def now_utc():
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def fetch(url, headers=None, timeout=20):
    headers = headers or {
        "User-Agent": (
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
            "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36"
        ),
        "Accept-Language": "en-SG,en;q=0.9",
        "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
    }
    if REQUESTS_AVAILABLE:
        r = requests.get(url, headers=headers, timeout=timeout, allow_redirects=True)
        return r.url, r.text, r.status_code
    else:
        req = request.Request(url, headers=headers)
        with request.urlopen(req, timeout=timeout) as resp:
            return resp.geturl(), resp.read().decode("utf-8", errors="ignore"), resp.status


def extract_place_id_from_text(text):
    """Look for ChIJ... Place IDs in arbitrary text."""
    return sorted(set(re.findall(r"ChIJ[\w-]+", text)))


def extract_cid_from_url(url):
    """Extract Google Maps cid or ftid parameters from a URL."""
    parsed = urlparse(url)
    qs = parsed.query
    matches = re.findall(r"(?:cid|ftid)=([\d]+)", qs)
    return matches


def find_hasmap_url():
    """Read the current hasMap URL from index.html schema."""
    index_path = BASE_DIR / "index.html"
    if not index_path.exists():
        return None
    text = index_path.read_text(encoding="utf-8")
    m = re.search(r'"hasMap":\s*"([^"]+)"', text)
    return m.group(1) if m else None


def load_status():
    if STATUS_FILE.exists():
        try:
            return json.loads(STATUS_FILE.read_text(encoding="utf-8"))
        except Exception:
            return {}
    return {}


def save_status(status):
    STATUS_FILE.parent.mkdir(parents=True, exist_ok=True)
    STATUS_FILE.write_text(json.dumps(status, indent=2), encoding="utf-8")


def query_places_api(api_key):
    """Use Places API Text Search to find a Place ID for INITIUM."""
    url = "https://maps.googleapis.com/maps/api/place/textsearch/json"
    params = {"query": QUERY, "key": api_key, "region": "sg"}
    try:
        final_url, text, code = fetch(url + "?" + urlencode(params), timeout=30)
        data = json.loads(text)
        results = data.get("results", [])
        for r in results:
            name = r.get("name", "")
            place_id = r.get("place_id")
            addr = r.get("formatted_address", "")
            if place_id and (EXPECTED_NAME.lower() in name.lower() or "kim seng" in addr.lower()):
                return {
                    "place_id": place_id,
                    "name": name,
                    "address": addr,
                    "source": "places_api",
                }
        return {"place_id": None, "api_status": data.get("status"), "results_count": len(results)}
    except Exception as e:
        return {"place_id": None, "error": str(e)}


def check_public_maps():
    """Check the public Maps search URL for any sign of a distinct place page."""
    try:
        final_url, text, code = fetch(SEARCH_URL, timeout=20)
        place_ids = extract_place_id_from_text(text)
        cids = extract_cid_from_url(final_url)
        cids += extract_cid_from_url(text)  # unlikely, but defensive
        # A place page URL usually contains /place/ and sometimes a ChIJ in the path
        is_place_page = "/place/" in final_url or bool(place_ids) or bool(cids)
        return {
            "final_url": final_url,
            "status_code": code,
            "is_place_page": is_place_page,
            "place_ids_in_page": place_ids,
            "cids": cids,
        }
    except Exception as e:
        return {"error": str(e)}


def main():
    parser = argparse.ArgumentParser(description="Monitor INITIUM GBP Place ID")
    parser.add_argument("--verbose", action="store_true", help="Print status every run")
    args = parser.parse_args()

    status = {
        "checked_at": now_utc(),
        "hasmap_url": find_hasmap_url(),
        "search_url": SEARCH_URL,
    }

    api_key = os.environ.get("GOOGLE_PLACES_API_KEY")
    found = None

    if api_key and not api_key.startswith("REPLACE_WITH"):
        found = query_places_api(api_key)
    else:
        previous = load_status()
        if not previous.get("api_key_missing_logged"):
            status["api_key_missing_logged"] = True
            status["note"] = (
                "GOOGLE_PLACES_API_KEY is not set. "
                "Public Maps scraping is unreliable; set a key for reliable detection."
            )
        status["api_key_missing"] = True

    public_check = check_public_maps()
    status["public_maps_check"] = public_check

    # If Places API returned a place_id, trust it
    if found and found.get("place_id"):
        status.update(found)
        status["distinct_place_id_found"] = True
        save_status(status)
        msg = (
            f"🟢 INITIUM GBP Place ID detected: {found['place_id']}\n"
            f"   Name: {found.get('name')}\n"
            f"   Address: {found.get('address')}\n"
            f"   Update index.html hasMap to: https://www.google.com/maps/place/?q=place_id:{found['place_id']}"
        )
        print(msg)
        return 1

    # If public check found a place page/place ID, report it
    if public_check.get("is_place_page"):
        pids = public_check.get("place_ids_in_page", [])
        status["distinct_place_id_found"] = bool(pids)
        status["place_ids_from_public_maps"] = pids
        save_status(status)
        if pids:
            print(f"🟢 Possible Place ID(s) seen on public Maps page: {', '.join(pids)}")
            print(f"   Final URL: {public_check.get('final_url')}")
            return 1

    status["distinct_place_id_found"] = False
    save_status(status)

    if args.verbose:
        print(f"🟡 No distinct INITIUM Place ID yet. Checked at {status['checked_at']}.")
        print(f"   Current hasMap: {status['hasmap_url']}")
        if status.get("api_key_missing"):
            print(f"   Note: {status['note']}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
