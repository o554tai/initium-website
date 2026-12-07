#!/usr/bin/env python3
"""
Refresh initium.sg new launch pages from ecoprop_projects.json.

Usage:
    cd /home/hermes/initium-website
    python scripts/refresh_new_launches.py

What it does:
    1. Reads ecoprop_projects.json
    2. Generates/updates /new-launch/{slug}/index.html pages
    3. Regenerates sitemap.xml with all project URLs
    4. Optionally updates district guide tables (--districts)
    5. Optionally deletes old project pages not in the data (--prune)
    6. Runs seo-audit.py at the end

Warning:
    This overwrites existing project pages. Any hand-written edits inside
    /new-launch/ will be lost. Keep custom content in the JSON or template.
"""

import argparse
import json
import os
import re
import subprocess
import sys
from datetime import datetime, timezone
from pathlib import Path
from urllib.parse import quote

BASE = Path(__file__).resolve().parent.parent
JSON_PATH = BASE / "ecoprop_projects.json"
TEMPLATE_PATH = BASE / "scripts" / "templates" / "project_page.html"
NEW_LAUNCH_DIR = BASE / "new-launch"
SITEMAP_PATH = BASE / "sitemap.xml"


def slugify(name: str) -> str:
    """Create a URL slug from a project name."""
    s = name.lower().strip()
    s = re.sub(r"[^a-z0-9\s-]", "", s)
    s = re.sub(r"[\s-]+", "-", s)
    return s.strip("-")


def load_projects():
    with open(JSON_PATH, "r", encoding="utf-8") as f:
        data = json.load(f)
    projects = data.get("projects", [])
    if not projects:
        print("ERROR: No projects found in ecoprop_projects.json")
        sys.exit(1)
    return data, projects


def format_price(p: dict) -> str:
    """Return a human-readable price range."""
    min_p = p.get("min_price")
    max_p = p.get("max_price")
    if p.get("sold_out"):
        return "Sold out"
    if (min_p is None or min_p == 0) and (max_p is None or max_p == 0):
        return "Price on enquiry"
    if min_p is not None and max_p is not None and min_p > 0 and max_p > 0:
        return f"${min_p/1e6:.2f}M \u2013 ${max_p/1e6:.2f}M"
    val = min_p if min_p else (max_p if max_p else 0)
    if val <= 0:
        return "Price on enquiry"
    return f"${val/1e6:.2f}M"


def price_display_cell(p: dict) -> str:
    """HTML table cell content for district guides."""
    if p.get("sold_out"):
        return "<em>Sold out \u2014 resale only</em>"
    return format_price(p)


def get_unit_types_text(p: dict) -> str:
    """Generate a default unit types description."""
    types = p.get("unit_types")
    if types:
        if isinstance(types, list):
            return ", ".join(types)
        return str(types)
    return "a mix of unit configurations"


def make_faq_schema(p: dict, slug: str) -> dict:
    project = p["project_name"]
    district = p.get("district", "")
    location = p.get("location", "")
    address = p.get("address", "")
    unit_types = get_unit_types_text(p)
    expected_top = p.get("expected_top") or p.get("completion_date") or "TBC"
    sold = bool(p.get("sold_out"))
    return {
        "@context": "https://schema.org",
        "@type": "FAQPage",
        "mainEntity": [
            {
                "@type": "Question",
                "name": f"Where is {project} located?",
                "acceptedAnswer": {
                    "@type": "Answer",
                    "text": f"{project} is located in {district} - {location}. The address is {address or 'Singapore'}."
                }
            },
            {
                "@type": "Question",
                "name": f"What unit types are available at {project}?",
                "acceptedAnswer": {
                    "@type": "Answer",
                    "text": f"{project} offers {unit_types}."
                }
            },
            {
                "@type": "Question",
                "name": f"When is {project} expected to TOP?",
                "acceptedAnswer": {
                    "@type": "Answer",
                    "text": f"{project} is expected to attain Temporary Occupation Permit (TOP) in {expected_top}."
                }
            },
            {
                "@type": "Question",
                "name": f"Is {project} sold out?",
                "acceptedAnswer": {
                    "@type": "Answer",
                    "text": f"{'Yes' if sold else 'Availability varies'}. Contact us for the latest status or similar launches in the area."
                }
            },
            {
                "@type": "Question",
                "name": f"How can I get floor plans and pricing for {project}?",
                "acceptedAnswer": {
                    "@type": "Answer",
                    "text": f"WhatsApp us for {project} floor plans, pricing sheets, and a personalised unit recommendation."
                }
            }
        ]
    }


def make_breadcrumb_schema(project: str, slug: str) -> dict:
    return {
        "@context": "https://schema.org",
        "@type": "BreadcrumbList",
        "itemListElement": [
            {"@type": "ListItem", "position": 1, "name": "Home", "item": "https://initium.sg/"},
            {"@type": "ListItem", "position": 2, "name": "New Launches", "item": "https://initium.sg/new-launches.html"},
            {"@type": "ListItem", "position": 3, "name": project, "item": f"https://initium.sg/new-launch/{slug}/"}
        ]
    }


def make_realestate_schema(p: dict, slug: str, description: str) -> dict:
    project = p["project_name"]
    price = format_price(p)
    return {
        "@context": "https://schema.org",
        "@type": "RealEstateListing",
        "name": project,
        "url": f"https://initium.sg/new-launch/{slug}/",
        "description": description,
        "image": p.get("cover_image", ""),
        "address": {
            "@type": "PostalAddress",
            "streetAddress": p.get("address", ""),
            "addressLocality": p.get("location", ""),
            "addressRegion": p.get("district", ""),
            "addressCountry": "SG"
        },
        "floorSize": {"@type": "QuantitativeValue", "value": p.get("size_range") or "Varies"},
        "price": price,
        "priceCurrency": p.get("currency", "SGD") or "SGD"
    }


def make_sold_badge(sold: bool) -> str:
    return '<span class="project-hero__badge sold">Sold Out</span>' if sold else '<span class="project-hero__badge">New Launch</span>'


def make_available_text(sold: bool) -> str:
    return "a fully subscribed development" if sold else "an opportunity worth exploring"


def make_unit_mix_section(p: dict) -> str:
    """Build pricing & unit mix section. Falls back to generic table."""
    types = p.get("unit_types")
    if not types:
        types = [
            {"name": "1 Bedroom", "size": "400 \u2013 600 sqft", "price": "Contact us"},
            {"name": "2 Bedroom", "size": "600 \u2013 900 sqft", "price": "Contact us"},
            {"name": "3 Bedroom", "size": "900 \u2013 1,300 sqft", "price": "Contact us"}
        ]
    if isinstance(types, dict):
        types = [{"name": k, "size": v.get("size", ""), "price": v.get("price", "Contact us")} for k, v in types.items()]

    rows = []
    cards = []
    for t in types:
        if isinstance(t, str):
            t = {"name": t, "size": "Contact us", "price": "Contact us"}
        name = t.get("name", "")
        size = t.get("size", "")
        price = t.get("price", "")
        rows.append(f"<tr><td><strong>{name}</strong></td><td>{size}</td><td>{price}</td><td>\u2014</td></tr>")
        short = name.split()[0] if name.split() else "?"
        cards.append(f'<div class="floorplan-card"><div class="type-icon">{short}</div><div class="type-name">{name}</div><div class="type-meta">{size}</div></div>')

    return f'''
  <section class="project-section">
    <h2 class="project-section__title">Pricing &amp; Unit Mix</h2>
    <table class="pricing-table"><thead><tr><th>Unit Type</th><th>Est. Size (sqft)</th><th>Indicative Price</th><th>Est. PSF</th></tr></thead><tbody>
    {''.join(rows)}
    </tbody></table>
    <p class="pricing-note">* Prices are indicative estimates based on available data. Contact us for confirmed pricing and availability.</p>
  </section>
  <section class="project-section">
    <h2 class="project-section__title">Unit Types</h2>
    <div class="unit-grid">
    {''.join(cards)}
    </div>
    <p class="pricing-note">Floor plans available upon request. Contact our team for detailed layouts and stack analysis.</p>
  </section>
'''


def make_availability_section(p: dict) -> str:
    if p.get("sold_out"):
        return ""
    return f'''
  <section class="project-section">
    <h2 class="project-section__title">Availability</h2>
    <div class="project-section__body">
      <p><strong>Limited units available.</strong> Availability changes quickly. WhatsApp us for real-time unit status, floor plans, and pricing.</p>
      <div class="project-hero__ctas" style="margin-top: var(--space-4);">
        <a href="https://wa.me/6596452234?text=Hi%20INITIUM%2C%20I%20am%20interested%20in%20{quote(p['project_name'])}." class="btn btn-primary" target="_blank" rel="noopener">Check availability on WhatsApp</a>
      </div>
    </div>
  </section>
'''


def make_map_section(p: dict) -> str:
    lat = p.get("latitude")
    lng = p.get("longitude")
    address = p.get("address", "")
    location = p.get("location", "")
    district = p.get("district", "")
    map_src = ""
    if lat and lng:
        map_src = f"https://www.google.com/maps/embed?pb=!1m18!1m12!1m3!1d100000!2d{lng}!3d{lat}!2m3!1f0!2f0!3f0!3m2!1i1024!2i768!4f13.1!3m3!1m2!1s0x0%3A0x0!2z{lat}%2C{lng}!5e0!3m2!1sen!2ssg!4v1700000000000!5m2!1sen!2ssg"
    elif address:
        q = quote(address)
        map_src = f"https://www.google.com/maps/embed?pb=!1m18!1m12!1m3!1d100000!2d103.851959!3d1.352083!2m3!1f0!2f0!3f0!3m2!1i1024!2i768!4f13.1!3m3!1m2!1s0x0%3A0x0!5e0!3m2!1sen!2ssg!4v1700000000000!5m2!1sen!2ssg&q={q}"
    else:
        return ""
    return f'''
  <section class="project-section">
    <h2 class="project-section__title">Location</h2>
    <div class="map-section__grid">
      <iframe class="map-frame" src="{map_src}" allowfullscreen="" loading="lazy" referrerpolicy="no-referrer-when-downgrade" title="Map of {p['project_name']}"></iframe>
      <div class="map-info">
        <div class="map-info__item">
          <div class="map-info__label">Address</div>
          <div class="map-info__value">{address or 'Singapore'}</div>
        </div>
        <div class="map-info__item">
          <div class="map-info__label">District</div>
          <div class="map-info__value">{district}</div>
        </div>
        <div class="map-info__item">
          <div class="map-info__label">Location</div>
          <div class="map-info__value">{location}</div>
        </div>
      </div>
    </div>
  </section>
'''


def make_sold_out_section(p: dict) -> str:
    if not p.get("sold_out"):
        return ""
    project = p["project_name"]
    district = p.get("district", "")
    return f'''
  <section class="project-section soldout-section">
    <h2 class="project-section__title">{project} is sold out. What now?</h2>
    <div class="project-section__body">
      <p>Being sold out does not mean the opportunity is gone. We track resale listings before they hit the portals and can alert you to similar upcoming launches in {district}.</p>
      <div class="sold-out-grid">
        <div class="sold-out-card">
          <div class="sold-out-card-title">1. Get resale alerts</div>
          <ul>
            <li><a href="https://wa.me/6596452234?text=Hi%20INITIUM%2C%20I%20am%20interested%20in%20resale%20units%20at%20{quote(project)}." target="_blank" rel="noopener">WhatsApp us</a></li>
            <li><a href="/contact.html?project={quote(project)}&amp;interest=resale">Contact form</a></li>
          </ul>
        </div>
        <div class="sold-out-card">
          <div class="sold-out-card-title">2. Search resale listings</div>
          <ul>
            <li><a href="https://www.propertyguru.com.sg/property-for-sale?freetext={quote(project)}" target="_blank" rel="noopener">PropertyGuru</a></li>
            <li><a href="https://www.99.co/singapore/sale?q={quote(project)}" target="_blank" rel="noopener">99.co</a></li>
          </ul>
        </div>
        <div class="sold-out-card">
          <div class="sold-out-card-title">3. Past transactions</div>
          <ul>
            <li><a href="https://www.edgeprop.sg/condo-apartment/{slugify(p['project_name'])}" target="_blank" rel="noopener">EdgeProp past transactions</a></li>
          </ul>
        </div>
        <div class="sold-out-card">
          <div class="sold-out-card-title">4. Similar launches in {district}</div>
          <ul>
            <li><a href="/new-launches.html?district={district}">View all in {district}</a></li>
          </ul>
        </div>
      </div>
    </div>
  </section>
'''


def make_faq_html(p: dict) -> str:
    project = p["project_name"]
    district = p.get("district", "")
    location = p.get("location", "")
    address = p.get("address", "")
    unit_types = get_unit_types_text(p)
    expected_top = p.get("expected_top") or p.get("completion_date") or "TBC"
    sold = "Yes" if p.get("sold_out") else "Availability varies"
    items = [
        (f"Where is {project} located?", f"{project} is located in {district} - {location}. The address is {address or 'Singapore'}."),
        (f"What unit types are available at {project}?", f"{project} offers {unit_types}."),
        (f"When is {project} expected to TOP?", f"{project} is expected to attain Temporary Occupation Permit (TOP) in {expected_top}."),
        (f"Is {project} sold out?", f"{sold}. Contact us for the latest status or similar launches in the area."),
        (f"How can I get floor plans and pricing for {project}?", f"WhatsApp us for {project} floor plans, pricing sheets, and a personalised unit recommendation.")
    ]
    return "\n".join(
        f'<div class="faq-item"><h3>{q}</h3><p>{a}</p></div>' for q, a in items
    )


def render_project_page(template: str, p: dict) -> str:
    slug = slugify(p["project_name"])
    project = p["project_name"]
    district = p.get("district", "")
    raw_location = p.get("location", "")
    # Avoid duplication when location already starts with district code
    if raw_location and district and raw_location.startswith(district):
        location = raw_location
    else:
        location = raw_location or district
    address = p.get("address", "") or location
    property_type = p.get("property_type", "Condominium") or "Condominium"
    tenure = p.get("tenure", "99 Years") or "99 Years"
    units = p.get("units", "TBC") or "TBC"
    expected_top = p.get("expected_top") or p.get("completion_date") or "TBC"
    raw_launch = p.get("launch_date")
    if isinstance(raw_launch, (list, tuple)) and len(raw_launch) >= 3:
        launch_date = f"{raw_launch[2]:02d} {['','Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'][raw_launch[1]]} {raw_launch[0]}"
    elif raw_launch:
        launch_date = str(raw_launch)
    else:
        launch_date = "TBC"
    cover_image = p.get("cover_image", "") or "/assets/images/og-default.jpg"
    sold = bool(p.get("sold_out"))

    # SEO description: keep under 160 chars without cutting mid-sentence
    raw_desc = f"Explore {project} in {location}. Floor plans, pricing, units and availability."
    if len(raw_desc) > 160:
        raw_desc = raw_desc[:157].rsplit(" ", 1)[0] + "..."
    description = raw_desc

    district_num = district.replace("D", "") if district.startswith("D") else ""
    district_guide_link = (
        f'<p>Read our <a href="/district-{district_num}-property-guide.html">{location} district guide</a> for schools, MRT connectivity and investment outlook.</p>'
        if district_num else ""
    )

    values = {
        "project_name": project,
        "project_name_escaped": quote(project),
        "slug": slug,
        "district": district,
        "location": location,
        "address": address,
        "property_type": property_type,
        "tenure": tenure,
        "units": units,
        "expected_top": expected_top,
        "launch_date": launch_date,
        "cover_image": cover_image,
        "description": description,
        "price_display": format_price(p),
        "sold_badge": make_sold_badge(sold),
        "available_text": make_available_text(sold),
        "district_guide_link": district_guide_link,
        "unit_mix_section": make_unit_mix_section(p),
        "map_section": make_map_section(p),
        "availability_section": make_availability_section(p),
        "sold_out_section": make_sold_out_section(p),
        "faq_html": make_faq_html(p),
        "faq_schema": json.dumps(make_faq_schema(p, slug), indent=2),
        "breadcrumb_schema": json.dumps(make_breadcrumb_schema(project, slug), indent=2),
        "realestate_schema": json.dumps(make_realestate_schema(p, slug, description), indent=2)
    }
    html = template
    for key, val in values.items():
        html = html.replace(f"[[{key}]]", str(val))
    return html


def generate_project_pages(projects: list, prune: bool = False, dry_run: bool = False) -> set:
    template = TEMPLATE_PATH.read_text(encoding="utf-8")
    slugs = set()
    if not dry_run:
        NEW_LAUNCH_DIR.mkdir(parents=True, exist_ok=True)

    for p in projects:
        slug = slugify(p["project_name"])
        slugs.add(slug)
        if dry_run:
            continue
        page_dir = NEW_LAUNCH_DIR / slug
        page_dir.mkdir(parents=True, exist_ok=True)
        html = render_project_page(template, p)
        (page_dir / "index.html").write_text(html, encoding="utf-8")

    if prune and not dry_run:
        for item in NEW_LAUNCH_DIR.iterdir():
            if item.is_dir() and item.name not in slugs:
                import shutil
                shutil.rmtree(item)
                print(f"  pruned old page: {item.name}")

    print(f"Generated {len(slugs)} project pages")
    return slugs


def regenerate_sitemap(slugs: set, dry_run: bool = False):
    """Regenerate sitemap.xml preserving non-project URLs."""
    if not SITEMAP_PATH.exists():
        print("WARNING: sitemap.xml not found, creating a minimal one")
        existing_urls = []
    else:
        text = SITEMAP_PATH.read_text(encoding="utf-8")
        existing_urls = re.findall(r'<loc>(https://initium\.sg/[^<]+)</loc>', text)

    # Keep non-project URLs, drop old /new-launch/ URLs
    keep = [u for u in existing_urls if not u.startswith("https://initium.sg/new-launch/")]
    project_urls = [f"https://initium.sg/new-launch/{slug}/" for slug in sorted(slugs)]
    all_urls = sorted(set(keep + project_urls))

    lines = ['<?xml version="1.0" encoding="UTF-8"?>', '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">']
    today = datetime.now(timezone.utc).strftime("%Y-%m-%d")
    for url in all_urls:
        lines.append("  <url>")
        lines.append(f"    <loc>{url}</loc>")
        lines.append(f"    <lastmod>{today}</lastmod>")
        lines.append("  </url>")
    lines.append("</urlset>")

    if dry_run:
        print(f"  would regenerate sitemap.xml with {len(all_urls)} URLs")
        return
    SITEMAP_PATH.write_text("\n".join(lines) + "\n", encoding="utf-8")
    print(f"Regenerated sitemap.xml with {len(all_urls)} URLs")


def update_district_guides(projects: list, dry_run: bool = False):
    """Rewrite project tables inside district guide pages."""
    from collections import defaultdict
    by_district = defaultdict(list)
    for p in projects:
        d = p.get("district", "")
        if d.startswith("D"):
            by_district[d].append(p)

    for district, district_projects in by_district.items():
        num = district.replace("D", "")
        path = BASE / f"district-{num}-property-guide.html"
        if not path.exists():
            continue
        html = path.read_text(encoding="utf-8")
        rows = []
        for p in sorted(district_projects, key=lambda x: x["project_name"]):
            slug = slugify(p["project_name"])
            rows.append(
                f"        <tr>\n"
                f"          <td><a href=\"/new-launch/{slug}/\">{p['project_name']}</a></td>\n"
                f"          <td>{p.get('property_type', '')}</td>\n"
                f"          <td>{p.get('tenure', '')}</td>\n"
                f"          <td>{price_display_cell(p)}</td>\n"
                f"        </tr>"
            )
        table_body = "\n".join(rows)
        # Replace content between <tbody> and </tbody> after the Active Developments heading
        pattern = re.compile(
            r'(<h2>Active Developments in District \d+</h2>.*?<table class="project-table">.*?<tbody>)(.*?)(</tbody>\s*</table>)',
            re.DOTALL
        )
        replacement = r"\1\n" + table_body + r"\n      \3"
        new_html, count = pattern.subn(replacement, html, count=1)
        if count:
            if dry_run:
                print(f"  would update district-{num}-property-guide.html ({len(rows)} projects)")
                continue
            path.write_text(new_html, encoding="utf-8")
            print(f"  updated district-{num}-property-guide.html ({len(rows)} projects)")
        else:
            print(f"  skipped district-{num}-property-guide.html (no Active Developments table found)")


def run_seo_audit():
    audit = BASE / "seo-audit.py"
    if audit.exists():
        print("\nRunning seo-audit.py...")
        subprocess.run([sys.executable, str(audit)], cwd=BASE)
    else:
        print("WARNING: seo-audit.py not found, skipping audit")


def run_scraper():
    scraper = BASE / "singmap_scraper.py"
    if not scraper.exists():
        print("ERROR: singmap_scraper.py not found. Cannot scrape fresh data.")
        sys.exit(1)
    print("Running singmap_scraper.py...")
    result = subprocess.run([sys.executable, str(scraper)], cwd=BASE)
    if result.returncode != 0:
        print("ERROR: Scraper failed. Aborting refresh.")
        sys.exit(1)


def main():
    parser = argparse.ArgumentParser(description="Refresh initium.sg new launch pages")
    parser.add_argument("--districts", action="store_true", help="Update district guide tables")
    parser.add_argument("--prune", action="store_true", help="Delete project pages not in the JSON")
    parser.add_argument("--dry-run", action="store_true", help="Preview changes without writing files")
    parser.add_argument("--scrape", action="store_true", help="Run singmap_scraper.py first to fetch fresh data")
    args = parser.parse_args()

    if args.dry_run:
        print("DRY RUN: no files will be written\n")

    if args.scrape and not args.dry_run:
        run_scraper()

    print(f"Loading {JSON_PATH.name}...")
    data, projects = load_projects()
    print(f"Source: {data.get('source')} | Scraped: {data.get('scraped_at')} | Projects: {len(projects)}")

    print("\nGenerating project pages...")
    slugs = generate_project_pages(projects, prune=args.prune, dry_run=args.dry_run)

    print("\nRegenerating sitemap.xml...")
    regenerate_sitemap(slugs, dry_run=args.dry_run)

    if args.districts:
        print("\nUpdating district guide tables...")
        update_district_guides(projects, dry_run=args.dry_run)

    if not args.dry_run:
        run_seo_audit()
    else:
        print("\nDRY RUN complete. No files were changed.")
    print("\nDone.")


if __name__ == "__main__":
    main()
