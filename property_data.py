#!/usr/bin/env python3
"""
INITIUM property tools data layer
Reads from local JSON fallback files (data/focus_projects.json, data/focus_units.json)
until the Supabase schema is created. After that, it can be swapped to db.py REST calls.
"""
import json
import re
from pathlib import Path
from datetime import datetime
from collections import defaultdict

DATA_DIR = Path(__file__).parent / "data"
PROJECTS_JSON = DATA_DIR / "focus_projects.json"
UNITS_JSON = DATA_DIR / "focus_units.json"


def _load_json(path):
    if not path.exists():
        return []
    with open(path, "r", encoding="utf-8") as f:
        return json.load(f)


def _parse_date(v):
    if not v:
        return None
    try:
        return datetime.fromisoformat(v.replace("Z", "+00:00"))
    except Exception:
        return None


def _normalize_tenure(t):
    t = (t or "").lower()
    if "freehold" in t:
        return "freehold"
    if "999" in t:
        return "999"
    if "99" in t:
        return "99"
    return "other"


def _property_category(pt):
    pt = (pt or "").lower()
    if "executive condominium" in pt or pt == "ec":
        return "ec"
    if any(x in pt for x in ["landed", "cluster", "villa", "terrace", "semi-d", "detached", "bungalow"]):
        return "landed"
    if any(x in pt for x in ["commercial", "industrial", "shophouse", "retail", "office"]):
        return "commercial"
    return "condo"


def load_projects():
    return _load_json(PROJECTS_JSON)


def load_units():
    return _load_json(UNITS_JSON)


def list_projects(
    search=None,
    district=None,
    region=None,
    property_type=None,
    tenure=None,
    bedrooms=None,
    min_price=None,
    max_price=None,
    status=None,
    sort="launch_date",
    limit=None,
    offset=0,
):
    """Filter and sort Focus+ projects."""
    projects = load_projects()
    if search:
        s = search.lower().strip()
        projects = [
            p for p in projects
            if s in " ".join(filter(None, [
                p.get("project_title", ""),
                p.get("district", ""),
                p.get("location", ""),
                p.get("street_address", ""),
                p.get("developer", ""),
                p.get("project_type", ""),
            ])).lower()
        ]
    if district:
        projects = [p for p in projects if district.upper() in (p.get("district") or "").upper()]
    if region:
        projects = [p for p in projects if (p.get("project_area") or "").lower() == region.lower()]
    if property_type:
        projects = [p for p in projects if _property_category(p.get("project_type")) == property_type.lower()]
    if tenure:
        projects = [p for p in projects if _normalize_tenure(p.get("tenure")) == tenure.lower()]
    if bedrooms is not None:
        projects = [
            p for p in projects
            if _int(p.get("min_bedroom"), 99) <= bedrooms <= _int(p.get("max_bedroom"), 0)
        ]
    if min_price is not None:
        projects = [p for p in projects if _num(p.get("min_price"), 0) >= min_price]
    if max_price is not None:
        projects = [p for p in projects if _num(p.get("min_price"), 0) <= max_price]
    if sort == "price_asc":
        projects.sort(key=lambda x: _num(x.get("min_price"), 0))
    elif sort == "price_desc":
        projects.sort(key=lambda x: _num(x.get("max_price"), 0), reverse=True)
    elif sort == "name":
        projects.sort(key=lambda x: (x.get("project_title") or "").lower())
    elif sort == "district":
        projects.sort(key=lambda x: x.get("district", ""))
    elif sort == "sales_ratio":
        projects.sort(key=lambda x: _num(x.get("sales_ratio"), 0), reverse=True)
    else:
        # default launch_date desc
        projects.sort(key=lambda x: _parse_date(x.get("launch_date")) or datetime.min, reverse=True)

    total = len(projects)
    if limit is not None:
        projects = projects[offset:offset + limit]
    else:
        projects = projects[offset:]

    return {"total": total, "projects": projects}


def get_project(project_id):
    for p in load_projects():
        if p.get("project_id") == project_id:
            return p
    return None


def get_project_units(project_id, purchase_status=None):
    units = [u for u in load_units() if u.get("project_id") == project_id]
    if purchase_status:
        units = [u for u in units if (u.get("purchase_status") or "").lower() == purchase_status.lower()]
    return units


def get_district_options():
    districts = sorted({p.get("district") for p in load_projects() if p.get("district")})
    return districts


def get_project_type_options():
    return ["condo", "ec", "landed", "commercial"]


def get_region_options():
    return sorted({p.get("project_area") for p in load_projects() if p.get("project_area")})


def get_bedroom_options():
    projects = load_projects()
    mins = {_int(p.get("min_bedroom")) for p in projects}
    maxs = {_int(p.get("max_bedroom")) for p in projects}
    return sorted({x for x in (mins | maxs) if x is not None})


def get_price_range():
    projects = load_projects()
    prices = [_num(p.get("min_price"), 0) for p in projects] + [_num(p.get("max_price"), 0) for p in projects]
    prices = [x for x in prices if x > 0]
    return {"min": min(prices) if prices else 0, "max": max(prices) if prices else 0}


def get_filter_summary():
    return {
        "districts": get_district_options(),
        "regions": get_region_options(),
        "property_types": get_project_type_options(),
        "tenures": ["freehold", "999", "99", "other"],
        "bedrooms": get_bedroom_options(),
        "price_range": get_price_range(),
    }


def _int(v, default=None):
    try:
        return int(v)
    except (TypeError, ValueError):
        return default


def _num(v, default=None):
    try:
        return float(v)
    except (TypeError, ValueError):
        return default
