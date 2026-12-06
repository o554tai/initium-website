#!/usr/bin/env python3
"""
Daily Meta Ads performance summary for Realty Herald.
Runs at 01:00 SGT and sends a Telegram report via @Hearld_bot.
"""

import os
import sys
import json
import urllib.request
from datetime import datetime, timedelta, timezone
from pathlib import Path

# Load .env
ENV_PATH = Path(__file__).resolve().parent.parent / ".env"
if ENV_PATH.exists():
    for line in ENV_PATH.read_text().splitlines():
        if line.strip() and "=" in line and not line.startswith("#"):
            k, v = line.split("=", 1)
            os.environ.setdefault(k.strip(), v.strip())

META_ACCESS_TOKEN = os.environ.get("META_ACCESS_TOKEN", "")
META_AD_ACCOUNT_ID = os.environ.get("META_AD_ACCOUNT_ID", "act_318393445")
TELEGRAM_BOT_TOKEN = os.environ.get("TELEGRAM_BOT_TOKEN", "")
TELEGRAM_CHAT_ID = os.environ.get("TELEGRAM_CHAT_ID", "328460225")

GRAPH_API = "https://graph.facebook.com/v18.0"

# Campaigns to monitor (name + id)
CAMPAIGNS = {
    "TRV_TheRiverOpus_Launch_Dec2026": "52580879702569",
    "SLE_CentralHomeValue_Dec2026": "52581201968769",
    "LDE_LandedOffMarket_Dec2026": "52581202025569",
}


def api_get(endpoint: str, params: dict = None):
    url = f"{GRAPH_API}/{endpoint}"
    params = params or {}
    params["access_token"] = META_ACCESS_TOKEN
    query = urllib.parse.urlencode(params)
    req = urllib.request.Request(f"{url}?{query}")
    try:
        with urllib.request.urlopen(req, timeout=60) as resp:
            return json.loads(resp.read().decode("utf-8"))
    except urllib.error.HTTPError as e:
        body = e.read().decode("utf-8")
        raise RuntimeError(f"Meta API error: {body}")


def send_telegram(message: str):
    if not TELEGRAM_BOT_TOKEN or not TELEGRAM_CHAT_ID:
        print("Telegram credentials missing; skipping send.")
        return
    url = f"https://api.telegram.org/bot{TELEGRAM_BOT_TOKEN}/sendMessage"
    payload = {
        "chat_id": TELEGRAM_CHAT_ID,
        "text": message,
        "parse_mode": "HTML",
        "disable_web_page_preview": True,
    }
    req = urllib.request.Request(
        url,
        data=json.dumps(payload).encode("utf-8"),
        headers={"Content-Type": "application/json"},
    )
    try:
        with urllib.request.urlopen(req, timeout=30) as resp:
            print("Telegram response:", resp.status)
    except Exception as e:
        print(f"Telegram send failed: {e}")


def format_money(cents: int | None) -> str:
    if cents is None:
        return "SGD 0.00"
    return f"SGD {cents / 100:,.2f}"


def format_number(value: int | float | None) -> str:
    if value is None:
        return "0"
    return f"{value:,.0f}" if isinstance(value, (int, float)) else str(value)


def get_insights(campaign_id: str, date_str: str):
    params = {
        "fields": "campaign_id,campaign_name,spend,impressions,clicks,ctr,cpc,actions,action_values",
        "time_range": json.dumps({"since": date_str, "until": date_str}),
        "time_increment": "1",
        "level": "campaign",
    }
    data = api_get(f"{META_AD_ACCOUNT_ID}/insights", params)
    # Filter to the specific campaign
    for row in data.get("data", []):
        if row.get("campaign_id") == campaign_id:
            return row
    return None


def count_leads(actions: list | None) -> int:
    if not actions:
        return 0
    for action in actions:
        if action.get("action_type") in ("lead", "onsite_conversion.lead_grouped"):
            return int(action.get("value", 0))
    return 0


def main():
    if not META_ACCESS_TOKEN:
        print("META_ACCESS_TOKEN not set.")
        sys.exit(1)

    # Report for "yesterday" in SGT
    sgt = timezone(timedelta(hours=8))
    yesterday = datetime.now(sgt) - timedelta(days=1)
    date_str = yesterday.strftime("%Y-%m-%d")
    report_date = yesterday.strftime("%d %b %Y")

    lines = [
        f"<b>📊 Meta Ads Daily Report — {report_date}</b>",
        ""
    ]

    total_spend = 0
    total_leads = 0
    has_data = False

    for name, cid in CAMPAIGNS.items():
        try:
            row = get_insights(cid, date_str)
        except Exception as e:
            lines.append(f"<b>{name}</b>: error fetching insights")
            print(f"Error for {name}: {e}")
            continue

        if not row:
            lines.append(f"<b>{name}</b>: no data")
            continue

        has_data = True
        spend_cents = int(row.get("spend", "0").replace(".", ""))
        leads = count_leads(row.get("actions"))
        impressions = int(row.get("impressions", 0) or 0)
        clicks = int(row.get("clicks", 0) or 0)
        ctr = row.get("ctr", "0")
        cpc = row.get("cpc", "0")

        total_spend += spend_cents
        total_leads += leads

        lines.append(
            f"<b>{name}</b>\n"
            f"Spend: {format_money(spend_cents)} | Leads: {leads}\n"
            f"Impressions: {format_number(impressions)} | Clicks: {format_number(clicks)}\n"
            f"CTR: {ctr}% | CPC: SGD {cpc}"
        )

    lines.append("")
    lines.append(f"<b>Total spend:</b> {format_money(total_spend)}")
    lines.append(f"<b>Total leads:</b> {total_leads}")

    if not has_data:
        lines.append("\n<i>No Meta insights data found for the monitored campaigns yesterday.</i>")

    message = "\n".join(lines)
    print(message)
    send_telegram(message)


if __name__ == "__main__":
    main()
