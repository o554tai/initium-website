#!/usr/bin/env python3
"""Minimal SEO audit for initium.sg HTML files."""

import re
from html.parser import HTMLParser
from pathlib import Path

BASE = Path(__file__).resolve().parent
ISSUES = []


class ImgParser(HTMLParser):
    def __init__(self, rel):
        super().__init__()
        self.rel = rel
        self.in_script = False

    def handle_starttag(self, tag, attrs):
        attrs_dict = dict(attrs)
        if tag.lower() == "script":
            self.in_script = True
        if tag.lower() == "img" and not self.in_script:
            src = (attrs_dict.get("src") or "").strip()
            if not src:
                ISSUES.append(f"{self.rel}: empty image src")

    def handle_endtag(self, tag):
        if tag.lower() == "script":
            self.in_script = False


def audit_file(path: Path):
    text = path.read_text(encoding="utf-8", errors="ignore")
    rel = str(path.relative_to(BASE))

    title = re.search(r"<title>(.*?)</title>", text, re.IGNORECASE)
    if not title or not title.group(1).strip():
        ISSUES.append(f"{rel}: missing title")
    elif len(title.group(1)) > 70:
        ISSUES.append(f"{rel}: title too long ({len(title.group(1))} chars)")

    desc = re.search(r'<meta[^>]+(?:name=["\']description["\'][^>]+content=["\']([^"\']+)|content=["\']([^"\']+)["\'][^>]+name=["\']description["\'])', text, re.IGNORECASE)
    if not desc:
        ISSUES.append(f"{rel}: missing meta description")

    if "noindex" not in text.lower():
        canonical = re.search(r'<link[^>]+rel=["\']canonical["\']', text, re.IGNORECASE)
        if not canonical:
            ISSUES.append(f"{rel}: missing canonical (public page)")

    for m in re.finditer(r'href=["\'](tel:[^"\']*)["\']', text, re.IGNORECASE):
        href = m.group(1).lower().replace(" ", "")
        if not re.match(r'^tel:\+\d[\d\s-]+$', href):
            ISSUES.append(f"{rel}: malformed tel link ({m.group(1)})")

    parser = ImgParser(rel)
    try:
        parser.feed(text)
    except Exception as e:
        ISSUES.append(f"{rel}: parse error ({e})")


SKIP_DIRS = {".git", "venv", "node_modules", "dist", "build"}


def should_skip(path: Path) -> bool:
    parts = set(path.relative_to(BASE).parts)
    return bool(parts & SKIP_DIRS)


def main():
    html_files = [p for p in BASE.rglob("*.html") if not should_skip(p)]
    for path in html_files:
        audit_file(path)

    if ISSUES:
        print(f"Found {len(ISSUES)} SEO issues:")
        for issue in ISSUES[:50]:
            print(f"  - {issue}")
        if len(ISSUES) > 50:
            print(f"  ... and {len(ISSUES) - 50} more")
        return 1
    print("No SEO issues found.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
