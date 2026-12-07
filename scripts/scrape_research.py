#!/usr/bin/env python3
"""
scrape_research.py
------------------
Fetch public Research+ (SRI Polaris) project pages and extract:
- sales transactions (past caveats)
- rental transactions / listings
- sales/rental aggregates and chart data
- nearby projects / land lots / listings

Public endpoints used:
  Search:  GET https://plus.sri.sg/api/v1/search?q={name}
  Project: GET https://plus.sri.sg/projects/{uuid}

The project page embeds a large `self.__next_f.push([1, "N:{...}"])` script tag
containing the data payload as an escaped JSON string. We decode it and persist
the result.

Credentials are NOT stored in this file. The pages are public, so no auth is
required for the data currently scraped.
"""

from __future__ import annotations

import argparse
import codecs
import json
import os
import re
import sys
import time
from pathlib import Path
from typing import Any

import requests

# Allow imports from repo root
ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

try:
    import db
except Exception as exc:  # noqa: BLE001
    db = None  # type: ignore
    print(f"Warning: db.py not available: {exc}", file=sys.stderr)


DATA_DIR = ROOT / "data"
DATA_DIR.mkdir(exist_ok=True)

SEARCH_URL = "https://plus.sri.sg/api/v1/search"
PROJECT_URL = "https://plus.sri.sg/projects/{uuid}"

HEADERS = {
    "User-Agent": (
        "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 "
        "(KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36"
    ),
    "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
    "Accept-Language": "en-SG,en;q=0.9",
}


def _load_json(path: Path) -> Any:
    if not path.exists():
        return None
    with path.open(encoding="utf-8") as f:
        return json.load(f)


def _save_json(path: Path, data: Any) -> None:
    tmp = path.with_suffix(path.suffix + ".tmp")
    with tmp.open("w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False, default=str, indent=2)
    tmp.replace(path)


def search_project(name: str, session: requests.Session | None = None) -> dict | None:
    """Return the first matching Research+ project result for a project name."""
    sess = session or requests
    params = {"q": name}
    resp = sess.get(SEARCH_URL, params=params, headers=HEADERS, timeout=30)
    resp.raise_for_status()
    payload = resp.json()
    results = payload.get("results", []) if isinstance(payload, dict) else []
    for r in results:
        if r.get("type") == "project":
            source = r.get("source", r)
            return {
                "uuid": source.get("uuid") or r.get("uuid"),
                "name": source.get("project_name") or r.get("name"),
                "display_name": source.get("project_name_display")
                or r.get("displayName"),
                "district_id": source.get("district_id"),
                "region_code": source.get("region_code"),
                "completion_year": source.get("project_completion_year"),
                "num_units": source.get("project_num_units"),
                "tenure_from": source.get("project_tenure_from"),
                "photo_url": source.get("project_photo_url"),
                "street_display": source.get("project_street_display"),
                "planning_area": source.get("project_planning_area"),
            }
    return None


def fetch_project_page(uuid: str, session: requests.Session | None = None) -> dict:
    """Fetch and parse a Research+ project page, returning the embedded payload."""
    sess = session or requests
    url = PROJECT_URL.format(uuid=uuid)
    resp = sess.get(url, headers=HEADERS, timeout=60)
    resp.raise_for_status()
    return parse_project_payload(resp.text)


def parse_project_payload(html_text: str) -> dict:
    """Extract the `self.__next_f.push(...)` payload from the HTML."""
    # Find the last big inline script that contains sale_date_timestamp.
    scripts = re.findall(r"<script[^>]*>(.*?)</script>", html_text, re.DOTALL)
    target = None
    for s in reversed(scripts):
        if "sale_date_timestamp" in s:
            target = s
            break
    if target is None:
        raise ValueError("Could not find embedded project data in page")

    pushes = re.findall(r'self\.__next_f\.push\(\[\d+,\s*"(.*?)"\]\)', target, re.DOTALL)
    if not pushes:
        raise ValueError("Could not parse __next_f.push payload")

    payload_str = pushes[0]
    # Strip leading index prefix (e.g. "44:")
    m = re.match(r"^\d+:", payload_str)
    json_str = payload_str[m.end() :] if m else payload_str

    # The payload is a JS-string-literal-encoded JSON object.
    decoded = codecs.decode(json_str, "unicode_escape")
    return json.loads(decoded)


def slim_project(data: dict, meta: dict | None = None) -> dict:
    """Flatten payload into a storage-friendly record."""
    return {
        "uuid": data.get("sales", [{}])[0].get("project_uuid") if data.get("sales") else None,
        "project_id": data.get("sales", [{}])[0].get("project_id") if data.get("sales") else None,
        "name": data.get("sales", [{}])[0].get("project_name") if data.get("sales") else None,
        "meta": meta or {},
        "total_sales_count": data.get("totalSalesCount"),
        "sales": data.get("sales", []),
        "rentals": data.get("rentals", []),
        "sales_aggregate": data.get("salesAggregate"),
        "rentals_aggregate": data.get("rentalsAggregate"),
        "sales_chart_data": data.get("salesChartData"),
        "nearby_projects": data.get("nearbyProjects", []),
        "nearby_landlot": data.get("nearbyLandlot", []),
        "nearby": data.get("nearby", []),
        "initial_sales_listings": data.get("initialSalesListings", []),
        "initial_rentals_listings": data.get("initialRentalsListings", []),
        "listing_insights": data.get("listingInsights"),
        "has_bedroom_type": data.get("hasBedroomType"),
        "scraped_at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
    }


def run_batch(
    project_names: list[str],
    mapping_path: Path = DATA_DIR / "research_mapping.json",
    out_dir: Path = DATA_DIR / "research_projects",
    dry_run: bool = False,
    sleep: float = 0.5,
    max_age_days: float = 1.0,
) -> dict:
    """Search + fetch Research+ data for a list of project names."""
    session = requests.Session()
    mapping: dict[str, Any] = _load_json(mapping_path) or {}
    out_dir.mkdir(exist_ok=True)

    stats = {"searched": 0, "found": 0, "fetched": 0, "errors": 0, "records": []}

    for name in project_names:
        key = name.strip().lower()
        stats["searched"] += 1
        try:
            meta = mapping.get(key)
            if not meta:
                meta = search_project(name, session=session)
                if meta:
                    mapping[key] = meta
                    if not dry_run:
                        _save_json(mapping_path, mapping)
            if not meta:
                print(f"  not found: {name}")
                continue
            stats["found"] += 1

            uuid = meta["uuid"]
            out_path = out_dir / f"{uuid}.json"
            # Refresh if file older than max_age_days (for cron runs)
            if out_path.exists():
                age_days = (time.time() - out_path.stat().st_mtime) / 86400
                if age_days < max_age_days:
                    print(f"  cached ({age_days:.1f}d): {name}")
                    cached = _load_json(out_path)
                    stats["records"].append(
                        {
                            "uuid": cached.get("uuid"),
                            "name": cached.get("name"),
                            "sales_count": len(cached.get("sales", [])),
                            "scraped_at": cached.get("scraped_at"),
                        }
                    )
                    continue

            data = fetch_project_page(uuid, session=session)
            record = slim_project(data, meta=meta)
            stats["fetched"] += 1
            if not dry_run:
                _save_json(out_path, record)
            stats["records"].append(
                {
                    "uuid": record.get("uuid"),
                    "name": record.get("name"),
                    "sales_count": len(record.get("sales", [])),
                    "scraped_at": record.get("scraped_at"),
                }
            )
            print(f"  fetched {len(record.get('sales', []))} sales: {name}")
            time.sleep(sleep)
        except Exception as exc:  # noqa: BLE001
            stats["errors"] += 1
            print(f"  ERROR {name}: {exc}", file=sys.stderr)

    return stats


def build_focus_mapping(
    focus_path: Path = DATA_DIR / "focus_projects.json",
    mapping_path: Path = DATA_DIR / "research_mapping.json",
) -> None:
    """One-off helper: search Research+ for every Focus+ project name."""
    focus = _load_json(focus_path) or []
    names = [p.get("project_title") for p in focus if p.get("project_title")]
    print(f"Mapping {len(names)} Focus+ projects to Research+ UUIDs...")
    run_batch(names, mapping_path=mapping_path, dry_run=False, sleep=0.3)


def main() -> int:
    parser = argparse.ArgumentParser(description="Scrape Research+ project data")
    parser.add_argument(
        "--build-mapping",
        action="store_true",
        help="Map every Focus+ project name to a Research+ UUID",
    )
    parser.add_argument(
        "--names",
        nargs="+",
        help="Scrape specific project names",
    )
    parser.add_argument(
        "--uuids",
        nargs="+",
        help="Scrape specific Research+ project UUIDs",
    )
    parser.add_argument(
        "--limit",
        type=int,
        default=None,
        help="Limit number of Focus+ projects to process",
    )
    parser.add_argument(
        "--dry-run",
        action="store_true",
        help="Don't write files",
    )
    parser.add_argument(
        "--sleep",
        type=float,
        default=0.5,
        help="Seconds between requests",
    )
    parser.add_argument(
        "--max-age-days",
        type=float,
        default=1.0,
        help="Skip cached files newer than this many days",
    )
    args = parser.parse_args()

    if args.build_mapping:
        build_focus_mapping()
        return 0

    if args.uuids:
        session = requests.Session()
        for uuid in args.uuids:
            try:
                data = fetch_project_page(uuid, session=session)
                record = slim_project(data, meta={"uuid": uuid})
                out_path = DATA_DIR / "research_projects" / f"{uuid}.json"
                if not args.dry_run:
                    out_path.parent.mkdir(exist_ok=True)
                    _save_json(out_path, record)
                print(f"{uuid}: {len(record.get('sales', []))} sales")
            except Exception as exc:  # noqa: BLE001
                print(f"ERROR {uuid}: {exc}", file=sys.stderr)
        return 0

    if args.names:
        stats = run_batch(args.names, dry_run=args.dry_run, sleep=args.sleep)
        print(json.dumps(stats, indent=2, default=str))
        return 0

    # Default: process Focus+ projects
    focus = _load_json(DATA_DIR / "focus_projects.json") or []
    names = [p.get("project_title") for p in focus if p.get("project_title")]
    if args.limit:
        names = names[: args.limit]
    stats = run_batch(
        names,
        dry_run=args.dry_run,
        sleep=args.sleep,
        max_age_days=args.max_age_days,
    )
    print(json.dumps(stats, indent=2, default=str))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
