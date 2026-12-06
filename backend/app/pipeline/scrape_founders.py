"""Reads each kept startup's YC page and saves its founders.

YC's robots.txt allows /companies/<slug>. The page carries its data as JSON in a
`data-page` attribute, so we read that instead of parsing the HTML layout.
"""

import html
import json
import re
import time

import httpx
from sqlalchemy import text

from app.db import engine
from app.pipeline.sources import kept_startups, save_source

SECONDS_BETWEEN_REQUESTS = 2
REQUEST_HEADERS = {"User-Agent": "Mozilla/5.0 (compatible; proofr-assignment-research/1.0)"}


def fetch_yc_page_data(yc_url: str) -> dict:
    """Everything YC shows on a company page: the company, its founders, its launch posts."""
    page = httpx.get(yc_url, headers=REQUEST_HEADERS, timeout=30, follow_redirects=True)
    page.raise_for_status()
    match = re.search(r'data-page="([^"]+)"', page.text)
    return json.loads(html.unescape(match.group(1)))["props"] if match else {}


def fetch_yc_founders(yc_url: str) -> list[dict]:
    return (fetch_yc_page_data(yc_url).get("company") or {}).get("founders") or []


def founder_page_text(founder: dict) -> str:
    """The text we keep as the source, so later fact checks can quote it."""
    return f"{founder['full_name']}, {founder.get('title') or ''}\n{founder.get('founder_bio') or ''}".strip()


def save_founder(db, startup_id: int, founder: dict, source_id: int):
    db.execute(
        text("""
        insert into people (startup_id, yc_user_id, full_name, title, bio, linkedin_url, twitter_url, avatar_url, source_id)
        values (:startup_id, :yc_user_id, :full_name, :title, :bio, :linkedin_url, :twitter_url, :avatar_url, :source_id)
        on conflict (yc_user_id) do update set
            startup_id = excluded.startup_id, full_name = excluded.full_name, title = excluded.title, bio = excluded.bio,
            linkedin_url = excluded.linkedin_url, twitter_url = excluded.twitter_url,
            avatar_url = excluded.avatar_url, source_id = excluded.source_id
        """),
        {
            "startup_id": startup_id,
            "yc_user_id": founder["user_id"],
            "full_name": founder["full_name"],
            "title": founder.get("title"),
            "bio": (founder.get("founder_bio") or "").strip() or None,
            "linkedin_url": founder.get("linkedin_url"),
            "twitter_url": founder.get("twitter_url"),
            "avatar_url": founder.get("avatar_thumb_url"),
            "source_id": source_id,
        },
    )


def scrape_founders():
    with engine.connect() as db:
        startups = kept_startups(db)

    founder_count = 0
    for index, startup in enumerate(startups, start=1):
        try:
            founders = [founder for founder in fetch_yc_founders(startup["yc_url"]) if founder.get("is_active", True)]
        except httpx.HTTPError as error:
            print(f"[{index}/{len(startups)}] {startup['name']}: skipped ({error})")
            continue

        page_text = "\n\n".join(founder_page_text(founder) for founder in founders)
        with engine.begin() as db:
            source_id = save_source(db, startup["yc_url"], "yc_page", page_text)
            for founder in founders:
                save_founder(db, startup["id"], founder, source_id)

        founder_count += len(founders)
        print(f"[{index}/{len(startups)}] {startup['name']}: {len(founders)} founders")
        time.sleep(SECONDS_BETWEEN_REQUESTS)

    print(f"Saved {founder_count} founders from {len(startups)} startups.")
