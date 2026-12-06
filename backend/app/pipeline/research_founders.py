"""Finds more about each founder than their short YC bio:

1. The startup's YC launch posts (already on its YC page, free).
2. Its "Launch HN" / "Show HN" posts on Hacker News (free API, no key).
3. A web search for the founder's name and startup (Firecrawl, about 4 credits each).

Each page is linked to the founders it names. Those founders are then marked
so `extract` reads them again with the new pages.
"""

import html
import re
import time

import httpx
from sqlalchemy import text

from app.db import engine
from app.pipeline.enrich_founders import call_firecrawl
from app.pipeline.scrape_founders import SECONDS_BETWEEN_REQUESTS, fetch_yc_page_data
from app.pipeline.sources import kept_startups, save_source
from app.text_utils import domain_from_website, first_and_last_name, plain_company_name

HN_SEARCH_URL = "https://hn.algolia.com/api/v1/search"
FIRECRAWL_SEARCH_URL = "https://api.firecrawl.dev/v2/search"
SEARCH_RESULTS_PER_FOUNDER = 3
# Social sites don't allow scraping, and contact-data sites copy LinkedIn. We skip both.
SITES_TO_SKIP = [
    "linkedin.com", "x.com", "twitter.com", "facebook.com", "instagram.com",
    "rocketreach.co", "zoominfo.com", "contactout.com", "signalhire.com", "apollo.io",
    "scalelist.com", "easyleadz.com", "getlatka.com", "growjo.com", "lusha.com", "leadiq.com",
]


def founders_of_startup(db, startup_id: int) -> list[dict]:
    rows = db.execute(text("select id, full_name from people where startup_id = :id"), {"id": startup_id})
    return [dict(row._mapping) for row in rows]


def is_founder_named(page_text: str, founder: dict, startup_name: str, page_is_by_startup: bool) -> bool:
    """A startup's own post can say just "Arjun". A random web page must say "Arjun Paul" and the startup's name,
    so we don't pick up a different person with the same name."""
    lowered_page = page_text.lower()
    first_name, *rest = first_and_last_name(founder["full_name"])
    if page_is_by_startup:
        return first_name in lowered_page
    return all(name in lowered_page for name in [first_name, *rest, plain_company_name(startup_name)])


def link_page_to_founders(db, url: str, kind: str, content: str, founders: list[dict]) -> list[int]:
    if not founders:
        return []
    source_id = save_source(db, url, kind, content)
    for founder in founders:
        db.execute(
            text("insert into person_sources (person_id, source_id) values (:person_id, :source_id) on conflict do nothing"),
            {"person_id": founder["id"], "source_id": source_id},
        )
    return [founder["id"] for founder in founders]


def yc_launch_posts(yc_url: str) -> list[dict]:
    return [
        {"url": launch["url"], "content": f"{launch['title']}\n\n{launch.get('body') or ''}"}
        for launch in fetch_yc_page_data(yc_url).get("launches") or []
    ]


def hacker_news_launch_posts(startup_name: str) -> list[dict]:
    response = httpx.get(HN_SEARCH_URL, params={"query": startup_name, "tags": "story", "hitsPerPage": 20}, timeout=30)
    response.raise_for_status()
    posts = []
    for hit in response.json()["hits"]:
        title = (hit.get("title") or "").lower()
        # Only the startup's own post, e.g. "Launch HN: Zoko (YC S21) ...". A common word like "Swipe" matches too much else.
        if title.startswith((f"launch hn: {plain_company_name(startup_name)}", f"show hn: {plain_company_name(startup_name)}")):
            story_text = re.sub(r"<[^>]+>", "\n", html.unescape(hit.get("story_text") or ""))
            posts.append({
                "url": f"https://news.ycombinator.com/item?id={hit['objectID']}",
                "content": f"{hit['title']}\n\n{story_text}",
            })
    return posts


def web_pages_about(founder_name: str, startup_name: str) -> list[dict]:
    skipped_sites = " ".join(f"-site:{site}" for site in SITES_TO_SKIP)
    response = call_firecrawl(FIRECRAWL_SEARCH_URL, {
        "query": f'"{founder_name}" "{plain_company_name(startup_name)}" {skipped_sites}',
        "limit": SEARCH_RESULTS_PER_FOUNDER,
        "scrapeOptions": {"formats": ["markdown"], "onlyMainContent": True},
    })
    if response.status_code != 200:
        return []
    results = (response.json().get("data") or {}).get("web") or []
    # The search can still return a skipped site, so we check each result's address too.
    return [
        {"url": result["url"], "content": result["markdown"]}
        for result in results
        if result.get("markdown") and domain_from_website(result["url"]) not in SITES_TO_SKIP
    ]


def research_founders():
    with engine.connect() as db:
        startups = [{**startup, "founders": founders_of_startup(db, startup["id"])} for startup in kept_startups(db)]

    for index, startup in enumerate(startups, start=1):
        name, founders = startup["name"], startup["founders"]
        own_posts = [("yc_launch", post) for post in yc_launch_posts(startup["yc_url"])]
        own_posts += [("hacker_news", post) for post in hacker_news_launch_posts(name)]
        web_pages = [(founder, page) for founder in founders for page in web_pages_about(founder["full_name"], name)]

        with engine.begin() as db:
            linked_ids = set()
            for kind, post in own_posts:
                named = [founder for founder in founders if is_founder_named(post["content"], founder, name, True)]
                linked_ids.update(link_page_to_founders(db, post["url"], kind, post["content"], named))
            for founder, page in web_pages:
                if is_founder_named(page["content"], founder, name, False):
                    linked_ids.update(link_page_to_founders(db, page["url"], "web_search", page["content"], [founder]))
            # Their facts get extracted again, now with these pages.
            db.execute(text("update people set facts_extracted_at = null where id = any(:ids)"), {"ids": list(linked_ids)})

        print(f"[{index}/{len(startups)}] {name}: {len(own_posts)} own posts, {len(web_pages)} web pages, "
              f"{len(linked_ids)}/{len(founders)} founders got new pages")
        time.sleep(SECONDS_BETWEEN_REQUESTS)
