#!/usr/bin/env python3
"""
INITIUM Focus+ scraper
Pulls new-launch project + unit data from OnePoint public APIs and upserts to Supabase.
Run daily via cron.
"""
import os
import sys
import json
import time
import logging
import requests
from datetime import datetime, timezone
from pathlib import Path

# Add repo root to path so db.py can be imported
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
import db

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
logger = logging.getLogger("scrape_focus")

BASE_URL = "https://onepoint.sri.sg"
TYPES = [
    ("all", "list-all-projects"),
    ("top-selling-this-month", "list-top-selling-projects-this-month"),
    ("top-selling-7d", "list-top-selling-projects-in-last-seven-days"),
    ("upcoming", "list-upcoming-projects"),
]
SECTIONS = ["overseas", "industrial", "sold-out"]


def api_get(path, params=None):
    url = f"{BASE_URL}{path}" if path.startswith("/") else f"{BASE_URL}/{path}"
    r = requests.get(url, params=params, timeout=60)
    r.raise_for_status()
    return r.json()


def fetch_project_list(list_type, limit=500):
    params = {"type": list_type, "limit": limit}
    try:
        data = api_get("/api/focus/projects", params)
        return data.get("data", [])
    except Exception as e:
        logger.warning("list %s failed: %s", list_type, e)
        return []


def fetch_section_projects(section, limit=500):
    params = {"type": "list-projects-by-section", "section": section, "limit": limit}
    try:
        data = api_get("/api/focus/projects", params)
        return data.get("data", [])
    except Exception as e:
        logger.warning("section %s failed: %s", section, e)
        return []


def fetch_project_detail(project_id):
    try:
        data = api_get(f"/api/focus/projects/{project_id}", {"type": "get-project"})
        items = data.get("data", [])
        return items[0] if items else None
    except Exception as e:
        logger.warning("project detail failed for %s: %s", project_id, e)
        return None


def fetch_project_units(project_id, status="AVAILABLE", limit=2000):
    params = {
        "type": "list-units",
        "project_slugs": project_id,
        "purchase_status": status,
        "sortBy": "price",
        "disableUnitsWithNoPrice": "true",
        "limit": limit,
    }
    try:
        data = api_get("/api/focus/projects", params)
        return data.get("data", [])
    except Exception as e:
        logger.warning("units failed for %s: %s", project_id, e)
        return []


def clean_project(raw):
    """Map OnePoint project JSON to focus_projects row."""
    return {
        "project_id": raw.get("project_id"),
        "project_title": raw.get("project_title"),
        "project_type": raw.get("project_type"),
        "property_group": raw.get("property_group"),
        "country": raw.get("country"),
        "tenure": raw.get("tenure"),
        "district": raw.get("district"),
        "location": raw.get("location"),
        "project_area": raw.get("project_area"),
        "street_address": raw.get("street_address"),
        "developer": raw.get("developer"),
        "launch_date": raw.get("launch_date"),
        "preview_date": raw.get("preview_date"),
        "completion_date": raw.get("completion_date"),
        "completion_date_alt_text": raw.get("completion_date_alt_text"),
        "total_units": _int(raw.get("units_num")),
        "sold_count": _int(raw.get("sold_count")),
        "available_count": _int(raw.get("available_count")),
        "sales_ratio": raw.get("sales_ratio"),
        "sold_out": bool(raw.get("sold_out")),
        "is_sri_exclusive": bool(raw.get("is_sri_exclusive")),
        "min_price": _num(raw.get("min_price")),
        "max_price": _num(raw.get("max_price")),
        "min_area": _num(raw.get("min_area")),
        "max_area": _num(raw.get("max_area")),
        "min_bedroom": _int(raw.get("min_bedroom")),
        "max_bedroom": _int(raw.get("max_bedroom")),
        "min_bathroom": _int(raw.get("min_bathroom")),
        "max_bathroom": _int(raw.get("max_bathroom")),
        "main_image": raw.get("main_image"),
        "latitude": _num(raw.get("latitude")),
        "longitude": _num(raw.get("longitude")),
        "bedrooms_psf_stats": _json(raw.get("bedrooms_psf_stats")),
        "raw_json": raw,
        "scraped_at": datetime.now(timezone.utc).isoformat(),
        "updated_at": datetime.now(timezone.utc).isoformat(),
    }


def clean_unit(raw, project_id):
    return {
        "unit_id": raw.get("unit_id"),
        "project_id": project_id,
        "unit_name": raw.get("unit_name"),
        "floor": raw.get("floor"),
        "build_id": raw.get("build_id"),
        "build_name": raw.get("build_name"),
        "floor_plan_id": raw.get("floor_plan_id"),
        "floor_plan_name": raw.get("floor_plan_name"),
        "unit_type": raw.get("type"),
        "area": _num(raw.get("area")),
        "bedrooms": _int(raw.get("bedrooms")),
        "bathrooms": _int(raw.get("bathrooms")),
        "price_1": _num(raw.get("price_1")),
        "price_2": _num(raw.get("price_2")),
        "psf": _num(raw.get("psf")),
        "purchase_status": raw.get("purchase_status"),
        "direction": raw.get("direction"),
        "stack": raw.get("stack"),
        "transaction_price": _num(raw.get("transaction_price")),
        "transaction_date": raw.get("transaction_date"),
        "raw_json": raw,
        "scraped_at": datetime.now(timezone.utc).isoformat(),
        "updated_at": datetime.now(timezone.utc).isoformat(),
    }


def _int(v):
    try:
        return int(v)
    except (TypeError, ValueError):
        return None


def _num(v):
    try:
        return float(v)
    except (TypeError, ValueError):
        return None


def _json(v):
    if v is None:
        return None
    if isinstance(v, (dict, list)):
        return v
    try:
        return json.loads(v)
    except Exception:
        return {"value": str(v)}


def _save_json_fallback(table, rows, conflict_key):
    path = Path(__file__).parent.parent / f"data" / f"{table}.json"
    path.parent.mkdir(exist_ok=True)
    existing = []
    if path.exists():
        with open(path) as f:
            existing = json.load(f)
    by_key = {r[conflict_key]: r for r in existing}
    for r in rows:
        by_key[r[conflict_key]] = r
    with open(path, "w") as f:
        json.dump(list(by_key.values()), f, indent=2, default=str)
    logger.info("saved %d rows to %s", len(by_key), path)


def upsert_rows(table, rows, conflict_key, batch_size=500):
    """Upsert rows via Supabase REST on_conflict. Falls back to local JSON."""
    if not rows:
        return
    if db.USE_REST:
        url = f"{db.SUPABASE_URL}/rest/v1/{table}?on_conflict={conflict_key}"
        headers = dict(db.HEADERS)
        headers["Prefer"] = "resolution=merge-duplicates,return=representation"
        try:
            total_upserted = 0
            for i in range(0, len(rows), batch_size):
                batch = rows[i:i + batch_size]
                r = requests.post(url, headers=headers, json=batch, timeout=120)
                r.raise_for_status()
                total_upserted += len(r.json())
                logger.info("upserted %d/%d rows into %s", total_upserted, len(rows), table)
            return
        except requests.exceptions.RequestException as e:
            logger.warning("Supabase upsert failed for %s: %s. Using JSON fallback.", table, e)
    _save_json_fallback(table, rows, conflict_key)


def scrape():
    logger.info("starting Focus+ scrape")
    project_ids = set()
    projects_raw = []

    for label, list_type in TYPES:
        logger.info("fetching %s", label)
        items = fetch_project_list(list_type, limit=500)
        logger.info("  got %d projects", len(items))
        for it in items:
            if it.get("project_id") and it["project_id"] not in project_ids and it.get("country") == "Singapore":
                project_ids.add(it["project_id"])
                projects_raw.append(it)
        time.sleep(0.5)

    for section in SECTIONS:
        logger.info("fetching section %s", section)
        items = fetch_section_projects(section, limit=500)
        logger.info("  got %d projects", len(items))
        for it in items:
            if it.get("project_id") and it["project_id"] not in project_ids and it.get("country") == "Singapore":
                project_ids.add(it["project_id"])
                projects_raw.append(it)
        time.sleep(0.5)

    logger.info("total unique projects to detail: %d", len(project_ids))

    project_rows = []
    unit_rows = []
    for idx, raw in enumerate(projects_raw, 1):
        pid = raw.get("project_id")
        detail = fetch_project_detail(pid)
        src = detail if detail else raw
        project_rows.append(clean_project(src))

        # Only fetch available units by default. Optionally fetch SOLD too if needed.
        units = fetch_project_units(pid, status="AVAILABLE", limit=2000)
        logger.info("[%d/%d] %s: %d units", idx, len(projects_raw), src.get("project_title", pid), len(units))
        for u in units:
            unit_rows.append(clean_unit(u, pid))
        time.sleep(0.3)

    upsert_rows("focus_projects", project_rows, "project_id")
    upsert_rows("focus_units", unit_rows, "unit_id")
    logger.info("done. projects=%d units=%d", len(project_rows), len(unit_rows))


if __name__ == "__main__":
    scrape()
