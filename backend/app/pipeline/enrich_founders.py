import httpx
from sqlalchemy import text

from app.config import settings
from app.db import engine
from app.pipeline.sources import kept_startups, save_source

FIRECRAWL_SCRAPE_URL = "https://api.firecrawl.dev/v2/scrape"
THIN_BIO_LENGTH = 80
# The About page first, then the home page. That caps the cost at 2 credits per startup.
PAGES_TO_TRY = ["/about", ""]


# A slow or unreachable page gives None, so one bad site skips that page instead of stopping the whole run.
def call_firecrawl(endpoint_url: str, request_body: dict) -> httpx.Response | None:
    try:
        return httpx.post(
            endpoint_url, headers={"Authorization": f"Bearer {settings.firecrawl_api_key}"}, json=request_body, timeout=120
        )
    except httpx.HTTPError:
        return None


def scrape_with_firecrawl(url: str) -> str | None:
    response = call_firecrawl(FIRECRAWL_SCRAPE_URL, {"url": url, "formats": ["markdown"], "onlyMainContent": True})
    if response is None or response.status_code != 200:
        return None
    page = response.json().get("data") or {}
    if (page.get("metadata") or {}).get("statusCode", 200) >= 400:
        return None
    return page.get("markdown")


def founder_names_with_thin_bios(db, startup_id: int) -> list[str]:
    return list(db.execute(
        text("select full_name from people where startup_id = :id and coalesce(length(bio), 0) < :length"),
        {"id": startup_id, "length": THIN_BIO_LENGTH},
    ).scalars())


def enrich_founders(origin: str | None = None):
    with engine.connect() as db:
        startups = [
            {**startup, "thin_founders": founder_names_with_thin_bios(db, startup["id"])}
            for startup in kept_startups(db, origin)
        ]
        # A rerun after a stop does not pay again for pages it already saved.
        saved_sites = set(db.execute(text("select url from sources where kind = 'firecrawl'")).scalars())
    startups_to_enrich = [
        startup for startup in startups
        if startup["thin_founders"] and startup["website"]
        and not any(url.startswith(startup["website"].rstrip("/")) for url in saved_sites)
    ]

    pages_saved = 0
    for index, startup in enumerate(startups_to_enrich, start=1):
        first_names = [name.split()[0].lower() for name in startup["thin_founders"]]
        for page_path in PAGES_TO_TRY:
            url = startup["website"].rstrip("/") + page_path
            markdown = scrape_with_firecrawl(url)
            if markdown and any(first_name in markdown.lower() for first_name in first_names):
                with engine.begin() as db:
                    save_source(db, url, "firecrawl", markdown)
                pages_saved += 1
                print(f"[{index}/{len(startups_to_enrich)}] {startup['name']}: saved {url}")
                break
        else:
            print(f"[{index}/{len(startups_to_enrich)}] {startup['name']}: no page names the founders")

    print(f"Saved {pages_saved} company pages for {len(startups_to_enrich)} startups with thin founder bios.")
 