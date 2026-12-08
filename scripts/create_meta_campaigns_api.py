#!/usr/bin/env python3
"""Create Seller Enquiry and Landed Enquiry Meta campaigns via Marketing API.

All created objects are set to PAUSED so Tasso can review before publishing.
"""

import json
import os
import sys
import time
from pathlib import Path

import requests

ENV_PATH = Path(__file__).resolve().parent.parent / ".env"
if ENV_PATH.exists():
    for line in ENV_PATH.read_text().splitlines():
        if line.strip() and "=" in line and not line.startswith("#"):
            key, value = line.split("=", 1)
            os.environ.setdefault(key.strip(), value.strip())

AD_ACCOUNT_ID = os.environ.get("META_AD_ACCOUNT_ID", "").strip()
ACCESS_TOKEN = os.environ.get("META_ACCESS_TOKEN", "").strip()
PAGE_ID = os.environ.get("META_PAGE_ID", "615454622276480").strip()

GRAPH_API = "https://graph.facebook.com/v18.0"
ASSETS_DIR = Path(__file__).resolve().parent.parent / "assets" / "lead_videos"


def api_post(endpoint: str, payload: dict) -> dict:
    url = f"{GRAPH_API}/{endpoint}"
    params = {"access_token": ACCESS_TOKEN}
    resp = requests.post(url, params=params, json=payload, timeout=120)
    data = resp.json()
    if resp.status_code != 200 or "error" in data:
        raise RuntimeError(f"API error ({endpoint}): {json.dumps(data, indent=2)}")
    return data


def api_get(endpoint: str, params: dict | None = None) -> dict:
    url = f"{GRAPH_API}/{endpoint}"
    p = {"access_token": ACCESS_TOKEN}
    if params:
        p.update(params)
    resp = requests.get(url, params=p, timeout=120)
    data = resp.json()
    if resp.status_code != 200 or "error" in data:
        raise RuntimeError(f"API error ({endpoint}): {json.dumps(data, indent=2)}")
    return data


def upload_video(ad_account_id: str, video_path: Path) -> str:
    url = f"{GRAPH_API}/{ad_account_id}/advideos"
    params = {"access_token": ACCESS_TOKEN}
    with video_path.open("rb") as f:
        files = {"file": (video_path.name, f, "video/mp4")}
        resp = requests.post(url, params=params, files=files, timeout=300)
    data = resp.json()
    if resp.status_code != 200 or "error" in data:
        raise RuntimeError(f"Video upload error: {json.dumps(data, indent=2)}")
    return data["id"]


def lookup_interest(name: str) -> dict:
    data = api_get("search", {"q": name, "type": "adinterest", "limit": 1})
    items = data.get("data", [])
    if not items:
        raise RuntimeError(f"Interest not found: {name}")
    return {"id": items[0]["id"], "name": items[0]["name"]}


def wait_for_video_processing(video_id: str) -> None:
    for _ in range(30):
        data = api_get(video_id, {"fields": "status"})
        status = data.get("status", {})
        if status.get("video_status") == "ready":
            return
        time.sleep(2)
    print(f"Warning: video {video_id} may still be processing")


def create_campaign(name: str, budget_cents: int) -> str:
    payload = {
        "name": name,
        "objective": "OUTCOME_LEADS",
        "status": "PAUSED",
        "special_ad_categories": ["HOUSING"],
        "regional_regulated_categories": ["SINGAPORE_UNIVERSAL"],
        "daily_budget": budget_cents,
        "bid_strategy": "LOWEST_COST_WITHOUT_CAP",
        "buying_type": "AUCTION",
    }
    data = api_post(f"{AD_ACCOUNT_ID}/campaigns", payload)
    return data["id"]


def create_ad_set(
    name: str,
    campaign_id: str,
    min_age: int,
    max_age: int,
    interests: list[dict],
    exclusions: list[dict] | None = None,
) -> str:
    targeting = {
        "geo_locations": {"countries": ["SG"], "location_types": ["home", "recent"]},
        "locales": [6, 24],  # English
        "age_min": min_age,
        "age_max": max_age,
        "flexible_spec": [{"interests": interests}],
        "targeting_automation": {"advantage_audience": 0, "creative_audience_pairing": 0},
        "brand_safety_content_filter_levels": ["FACEBOOK_RELAXED", "AN_RELAXED"],
    }
    if exclusions:
        targeting["exclusions"] = {"interests": exclusions}

    payload = {
        "name": name,
        "campaign_id": campaign_id,
        "status": "PAUSED",
        "billing_event": "IMPRESSIONS",
        "optimization_goal": "LEAD_GENERATION",
        "destination_type": "ON_AD",
        "promoted_object": {"page_id": PAGE_ID},
        "targeting": targeting,
        "regional_regulated_categories": ["SINGAPORE_UNIVERSAL"],
        "regional_regulation_identities": {
            "singapore_universal_beneficiary": "1788741506592329",
            "singapore_universal_payer": "1788741506592329",
        },
    }
    data = api_post(f"{AD_ACCOUNT_ID}/adsets", payload)
    return data["id"]


def create_lead_form(name: str, privacy_url: str, questions: list[dict]) -> str:
    unique_name = f"{name}_{int(time.time())}"
    payload = {
        "name": unique_name,
        "follow_up_action_url": "https://wa.me/6596452234",
        "privacy_policy": {"url": privacy_url, "link_text": "View Privacy Policy"},
        "questions": questions,
        "locale": "en_US",
        "question_page_custom_headline": unique_name,
    }
    data = api_post(f"{PAGE_ID}/leadgen_forms", payload)
    return data["id"]


def get_video_thumbnail_url(video_id: str) -> str:
    data = api_get(video_id, {"fields": "thumbnails"})
    thumbnails = data.get("thumbnails", {}).get("data", [])
    if not thumbnails:
        raise RuntimeError(f"No thumbnails for video {video_id}")
    return thumbnails[0]["uri"]


def create_ad_creative(
    name: str,
    page_id: str,
    video_id: str,
    image_url: str,
    primary_text: str,
    headline: str,
    cta: str,
    form_id: str,
) -> str:
    payload = {
        "name": name,
        "object_story_spec": {
            "page_id": page_id,
            "video_data": {
                "video_id": video_id,
                "image_url": image_url,
                "message": primary_text,
                "title": headline,
                "call_to_action": {
                    "type": cta,
                    "value": {"lead_gen_form_id": form_id},
                },
            },
        },
    }
    data = api_post(f"{AD_ACCOUNT_ID}/adcreatives", payload)
    return data["id"]


def create_ad(name: str, adset_id: str, creative_id: str) -> str:
    payload = {
        "name": name,
        "adset_id": adset_id,
        "creative": {"creative_id": creative_id},
        "status": "PAUSED",
    }
    data = api_post(f"{AD_ACCOUNT_ID}/ads", payload)
    return data["id"]


def build_campaign(config: dict) -> dict:
    print(f"\nBuilding: {config['campaign_name']}")
    video_path = ASSETS_DIR / config["video_file"]
    if not video_path.exists():
        raise FileNotFoundError(f"Video not found: {video_path}")

    interests = []
    seen_interest_ids = set()
    for name in config["interest_names"]:
        interest = lookup_interest(name)
        if interest["id"] not in seen_interest_ids:
            interests.append(interest)
            seen_interest_ids.add(interest["id"])

    exclusions = []
    seen_exclusion_ids = set()
    for name in config.get("exclusion_names", []):
        exclusion = lookup_interest(name)
        if exclusion["id"] not in seen_exclusion_ids:
            exclusions.append(exclusion)
            seen_exclusion_ids.add(exclusion["id"])

    campaign_id = create_campaign(config["campaign_name"], config["budget_cents"])
    print(f"  Campaign: {campaign_id}")

    print(f"  Interests ({len(interests)}): {[i['name'] for i in interests]}")
    print(f"  Exclusions ({len(exclusions)}): {[e['name'] for e in exclusions]}")
    adset_id = create_ad_set(
        config["adset_name"],
        campaign_id,
        config["min_age"],
        config["max_age"],
        interests,
        exclusions,
    )
    print(f"  Ad set: {adset_id}")

    form_id = create_lead_form(
        config["form_name"], config["privacy_url"], config["questions"]
    )
    print(f"  Lead form: {form_id}")

    video_id = upload_video(AD_ACCOUNT_ID, video_path)
    print(f"  Video: {video_id}")
    wait_for_video_processing(video_id)
    thumbnail_url = get_video_thumbnail_url(video_id)

    creative_id = create_ad_creative(
        config["creative_name"],
        PAGE_ID,
        video_id,
        thumbnail_url,
        config["primary_text"],
        config["headline"],
        config["cta"],
        form_id,
    )
    print(f"  Creative: {creative_id}")

    ad_id = create_ad(config["ad_name"], adset_id, creative_id)
    print(f"  Ad: {ad_id}")

    return {
        "campaign_id": campaign_id,
        "adset_id": adset_id,
        "form_id": form_id,
        "video_id": video_id,
        "creative_id": creative_id,
        "ad_id": ad_id,
    }


COMMON_QUESTIONS = [
    {"type": "FULL_NAME", "key": "full_name"},
    {"type": "PHONE", "key": "phone_number"},
    {"type": "EMAIL", "key": "email"},
]

PRIVACY_URL = "https://initium-video-studio.onrender.com/privacy-policy.html"

SELLER_CONFIG = {
    "campaign_name": "SLE_CentralHomeValue_Dec2026",
    "adset_name": "SLE_District9_10_11_Owners",
    "budget_cents": 2000,  # SGD 20
    "min_age": 35,
    "max_age": 60,
    "interest_names": [
        "Property investing",
        "Real estate investing",
        "Home improvement",
        "Luxury travel",
        "Parenting",
    ],
    "exclusion_names": [],
    "form_name": "SLE_CentralHomeValue_LeadForm",
    "privacy_url": PRIVACY_URL,
    "questions": COMMON_QUESTIONS
    + [
        {
            "type": "CUSTOM",
            "key": "property_address_district",
            "label": "Property address / district",
        },
        {
            "type": "CUSTOM",
            "key": "property_type",
            "label": "Property type (HDB / Condo / Landed)",
        },
        {
            "type": "CUSTOM",
            "key": "reason_for_selling",
            "label": "Reason for selling (Upgrading / Downsizing / Investment move / Relocation)",
        },
        {
            "type": "CUSTOM",
            "key": "timeline",
            "label": "Estimated timeline (Now / 3 months / 6 months / Just checking)",
        },
    ],
    "video_file": "seller_enquiry_video_v2.mp4",
    "creative_name": "SLE_CentralHomeValue_Creative",
    "ad_name": "SLE_WhatIsMyHomeWorth",
    "primary_text": "What is your home worth today?\n\nDistrict 9, 10, and 11 prices have shifted. If you've been wondering what your place could sell for — or whether now is the right time — get a no-obligation market estimate.\n\nFill in the form and I'll send you a personalised valuation.",
    "headline": "What's Your Home Worth?",
    "cta": "GET_QUOTE",
}

LANDED_CONFIG = {
    "campaign_name": "LDE_LandedOffMarket_Dec2026",
    "adset_name": "LDE_Serangoon_Namly_BukitTimah_BuyersSellers",
    "budget_cents": 3000,  # SGD 30
    "min_age": 40,
    "max_age": 65,
    "interest_names": [
        "Property investing",
        "Real estate investing",
        "Parenting",
        "Interior design",
        "Luxury travel",
    ],
    "exclusion_names": [],
    "form_name": "LDE_LandedOffMarket_LeadForm",
    "privacy_url": PRIVACY_URL,
    "questions": COMMON_QUESTIONS
    + [
        {
            "type": "CUSTOM",
            "key": "buy_or_sell",
            "label": "Looking to buy or sell? (Buy / Sell / Both)",
        },
        {
            "type": "CUSTOM",
            "key": "preferred_areas",
            "label": "Preferred areas (Serangoon Gardens / Kovan / Binjai / Namly / Bukit Timah / Others)",
        },
        {
            "type": "CUSTOM",
            "key": "property_type",
            "label": "Property type of interest (Terrace / Semi-D / Bungalow / GCB)",
        },
        {
            "type": "CUSTOM",
            "key": "budget_indication",
            "label": "Budget / price indication",
        },
        {
            "type": "CUSTOM",
            "key": "timeline",
            "label": "Timeline (Now / 3 months / 6 months / Just checking)",
        },
    ],
    "video_file": "landed_enquiry_video_v2.mp4",
    "creative_name": "LDE_LandedOffMarket_Creative",
    "ad_name": "LDE_OffMarketShortlist",
    "primary_text": "Landed deals are not listed online.\n\nThe best Serangoon Gardens, Binjai, Namly, and Bukit Timah transactions happen off-market. If you're serious about buying or selling landed, get the shortlist before it goes public.\n\nFill in the form and I'll send you the current off-market opportunities.",
    "headline": "Off-Market Landed Shortlist",
    "cta": "GET_QUOTE",
}


def main() -> int:
    if not AD_ACCOUNT_ID or not ACCESS_TOKEN:
        print("ERROR: META_AD_ACCOUNT_ID or META_ACCESS_TOKEN missing")
        return 1

    try:
        seller_results = build_campaign(SELLER_CONFIG)
        landed_results = build_campaign(LANDED_CONFIG)
    except Exception as e:
        print(f"\nFAILED: {e}")
        return 1

    print("\n\n=== CAMPAIGNS CREATED (PAUSED) ===")
    print("\nSeller Enquiry:")
    for k, v in seller_results.items():
        print(f"  {k}: {v}")
    print("\nLanded Enquiry:")
    for k, v in landed_results.items():
        print(f"  {k}: {v}")

    print("\nGo to Ads Manager, review, and publish when ready.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
