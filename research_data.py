"""
research_data.py
----------------
JSON fallback data layer for Research+ (SRI Polaris) project pages.
Works with files produced by scripts/scrape_research.py.
"""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parent
DATA_DIR = ROOT / "data"
MAPPING_PATH = DATA_DIR / "research_mapping.json"
PROJECTS_DIR = DATA_DIR / "research_projects"


def _load_json(path: Path, default: Any = None) -> Any:
    if not path.exists():
        return default
    with path.open(encoding="utf-8") as f:
        return json.load(f)


def _save_json(path: Path, data: Any) -> None:
    tmp = path.with_suffix(path.suffix + ".tmp")
    with tmp.open("w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False, default=str, indent=2)
    tmp.replace(path)


def list_projects(limit: int | None = None, offset: int = 0) -> dict:
    """Return a lightweight list of Research+ projects we have cached."""
    mapping: dict[str, Any] = _load_json(MAPPING_PATH, {})
    items = []
    for key, meta in mapping.items():
        uuid = meta.get("uuid")
        if not uuid:
            continue
        record = _load_json(PROJECTS_DIR / f"{uuid}.json", {})
        items.append(
            {
                "uuid": uuid,
                "name": meta.get("name") or record.get("name"),
                "display_name": meta.get("display_name"),
                "district_id": meta.get("district_id"),
                "region_code": meta.get("region_code"),
                "completion_year": meta.get("completion_year"),
                "num_units": meta.get("num_units"),
                "sales_count": record.get("total_sales_count") or len(record.get("sales", [])),
                "scraped_at": record.get("scraped_at"),
            }
        )
    total = len(items)
    items = items[offset : (offset + limit) if limit else None]
    return {"total": total, "limit": limit, "offset": offset, "projects": items}


def get_project(uuid: str) -> dict | None:
    """Return the full cached Research+ record for a project UUID."""
    path = PROJECTS_DIR / f"{uuid}.json"
    record = _load_json(path)
    if record is None:
        return None
    mapping: dict[str, Any] = _load_json(MAPPING_PATH, {})
    meta = next((m for m in mapping.values() if m.get("uuid") == uuid), None)
    if meta:
        record.setdefault("meta", meta)
    return record


def get_transactions(uuid: str, limit: int | None = None, offset: int = 0) -> dict | None:
    """Return sales transactions for a project UUID."""
    record = get_project(uuid)
    if record is None:
        return None
    sales = record.get("sales", [])
    total = len(sales)
    sales = sales[offset : (offset + limit) if limit else None]
    return {
        "uuid": uuid,
        "project_name": record.get("name"),
        "total": total,
        "limit": limit,
        "offset": offset,
        "transactions": sales,
    }


def get_listings(uuid: str) -> dict | None:
    """Return cached sales/rental listings aggregates for a project UUID."""
    record = get_project(uuid)
    if record is None:
        return None
    return {
        "uuid": uuid,
        "project_name": record.get("name"),
        "sales_listings": record.get("initial_sales_listings"),
        "rentals_listings": record.get("initial_rentals_listings"),
        "sales_aggregate": record.get("sales_aggregate"),
        "rentals_aggregate": record.get("rentals_aggregate"),
        "listing_insights": record.get("listing_insights"),
    }


def get_nearby(uuid: str) -> dict | None:
    """Return nearby projects / land lots for a project UUID."""
    record = get_project(uuid)
    if record is None:
        return None
    return {
        "uuid": uuid,
        "project_name": record.get("name"),
        "nearby_projects": record.get("nearby_projects", []),
        "nearby_landlot": record.get("nearby_landlot", []),
        "nearby": record.get("nearby", []),
    }


def lookup_by_name(name: str) -> dict | None:
    """Look up a cached mapping entry by Focus+/project name."""
    mapping: dict[str, Any] = _load_json(MAPPING_PATH, {})
    return mapping.get(name.strip().lower())
