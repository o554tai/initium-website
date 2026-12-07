"""
realvalue_client.py
-------------------
On-demand client for RealAgent RealValue (8prop GraphQL API).
Public; no credentials required.

Provides:
  - search_addresses(text) -> list of building/project suggestions
  - get_project_estimate(project_dwid) -> sale/rent value summary
  - get_unit_estimates(project_dwid) -> bedroom-level estimates

RealValue search uses 8prop's `searchSummaryAIByText` operation.
Project values come from `projectSummaries` / `unitGroupSummaries`.
"""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import requests

ROOT = Path(__file__).resolve().parent
DATA_DIR = ROOT / "data"
REALVALUE_DIR = DATA_DIR / "realvalue"
REALVALUE_DIR.mkdir(parents=True, exist_ok=True)

GRAPHQL_URL = "https://api.8prop.com/graphql"
HEADERS = {
    "accept": "*/*",
    "content-type": "application/json",
    "Language": "en-US",
    "Country-Code": "sgall",
    "Origin": "https://tech-rea.com",
    "Referer": "https://tech-rea.com/realValue",
    "Tenant": "8prop",
    "User-Agent": (
        "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 "
        "(KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36"
    ),
}


def _post(payload: dict) -> dict:
    resp = requests.post(GRAPHQL_URL, headers=HEADERS, json=payload, timeout=30)
    resp.raise_for_status()
    return resp.json()


def _cache_path(key: str) -> Path:
    return REALVALUE_DIR / f"{key}.json"


def _load_cache(key: str) -> Any:
    path = _cache_path(key)
    if not path.exists():
        return None
    with path.open(encoding="utf-8") as f:
        return json.load(f)


def _save_cache(key: str, data: Any) -> None:
    path = _cache_path(key)
    tmp = path.with_suffix(path.suffix + ".tmp")
    with tmp.open("w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False, default=str, indent=2)
    tmp.replace(path)


def search_addresses(text: str, limit: int = 5) -> list[dict]:
    """Return building/project suggestions for a free-text address query."""
    cache_key = f"search_{text.strip().lower().replace(' ', '_')[:80]}"
    cached = _load_cache(cache_key)
    if cached is not None:
        return cached

    query = """
    query searchSummaryAIByText($first: Int, $searchText: String, $searchTypeEnums: [searchTypeEnum!]!, $objectCategory: [String!]) {
      searchSummaryAiByText(first: $first, searchText: $searchText, searchTypeEnums: $searchTypeEnums, objectCategory: $objectCategory) {
        data {
          buildings {
            id
            objectId
            parentObjectId
            objectIdKey
            text
            postalCode
            objectType
            slug
            objectCategory
            objectSubcategory
            countryCode
            latitude
            longitude
            __typename
          }
          projects {
            id
            objectId
            parentObjectId
            objectIdKey
            text
            postalCode
            objectType
            slug
            objectCategory
            objectSubcategory
            countryCode
            latitude
            longitude
            __typename
          }
          __typename
        }
        __typename
      }
    }
    """
    payload = {
        "operationName": "searchSummaryAIByText",
        "variables": {
            "first": limit,
            "searchText": text,
            "searchTypeEnums": ["buildings", "projects"],
            "objectCategory": ["residential"],
        },
        "query": query,
    }
    data = _post(payload)
    results = []
    for item in data.get("data", {}).get("searchSummaryAiByText", []):
        for kind in ("buildings", "projects"):
            results.extend(item.get("data", {}).get(kind) or [])
    _save_cache(cache_key, results)
    return results


def get_project_estimate(project_dwid: str) -> dict | None:
    """Return project-level sale/rent value estimate."""
    cache_key = f"project_{project_dwid}"
    cached = _load_cache(cache_key)
    if cached is not None:
        return cached

    query = """
    query projectSummaries($filter: ProjectSummaryFilter, $first: Int) {
      projectSummaries(filter: $filter, first: $first) {
        nodes {
          projectDwid
          projectDisplayName
          addressDisplayText
          slug
          tenure
          tenureType
          projectStatus
          constructionStatus
          propertyType
          propertyTypeGroup
          projectPropertyTypes
          unitCount
          buildingCount
          latitude
          longitude
          launchDate
          buildDate
          expectedOccupancyDate
          saleValuePsf
          saleValuePrice
          saleMinValuePsf
          saleMaxValuePsf
          saleMonthlyValuePercentChange
          saleYearlyValuePercentChange
          rentValuePsf
          rentValuePrice
          rentMinValuePsf
          rentMaxValuePsf
          rentMonthlyValuePercentChange
          averageSaleListingPrice
          maxRentListingPrice
          minRentListingPrice
        }
      }
    }
    """
    payload = {
        "operationName": "projectSummaries",
        "variables": {"filter": {"projectDwid": {"equalTo": project_dwid}}, "first": 1},
        "query": query,
    }
    data = _post(payload)
    nodes = data.get("data", {}).get("projectSummaries", {}).get("nodes", [])
    if not nodes:
        return None
    result = nodes[0]
    _save_cache(cache_key, result)
    return result


def get_unit_estimates(project_dwid: str) -> list[dict]:
    """Return bedroom-level unit group value estimates."""
    cache_key = f"units_{project_dwid}"
    cached = _load_cache(cache_key)
    if cached is not None:
        return cached

    query = """
    query unitGroupSummaries($filter: UnitGroupSummaryFilter, $first: Int) {
      unitGroupSummaries(filter: $filter, first: $first) {
        nodes {
          unitGroupDwid
          unitMix
          unitTypeLabel
          unitSubtypeCode
          bedroomCount
          bathroomCount
          grossFloorAreaSqft
          unitCount
          saleValuePrice
          saleValuePsf
          minSaleValuePsf
          maxSaleValuePsf
          rentValuePrice
          rentValuePsf
          minRentValuePsf
          maxRentValuePsf
          monthlyRentYield
          launchPrice
          launchPsf
          lastSaleTransactionPrice
          lastSaleTransactionPsf
          lastSaleTransactionDate
          lastRentTransactionPrice
          lastRentTransactionPsf
          lastRentTransactionDate
        }
      }
    }
    """
    payload = {
        "operationName": "unitGroupSummaries",
        "variables": {"filter": {"projectDwid": {"equalTo": project_dwid}}, "first": 50},
        "query": query,
    }
    data = _post(payload)
    nodes = data.get("data", {}).get("unitGroupSummaries", {}).get("nodes", [])
    _save_cache(cache_key, nodes)
    return nodes


def estimate(text: str) -> dict | None:
    """High-level helper: search text -> project estimate + unit breakdown."""
    suggestions = search_addresses(text)
    if not suggestions:
        return None
    # Prefer a project result, otherwise fall back to building's parent project.
    choice = next((s for s in suggestions if s.get("objectType") == "commercial, private-stack"), suggestions[0])
    project_dwid = choice.get("parentObjectId") or choice.get("objectId")
    if not project_dwid:
        return None
    return {
        "query": text,
        "suggestion": choice,
        "project": get_project_estimate(project_dwid),
        "unit_estimates": get_unit_estimates(project_dwid),
    }
