import re

import httpx
from sqlalchemy import text

from app.db import engine
from app.text_utils import domain_from_website

YC_OSS_COMPANIES_URL = "https://yc-oss.github.io/api/companies/all.json"


# A whole word, so "Indianapolis, IN, USA" is not taken for India.
def is_active_in_india(company: dict) -> bool:
    in_india = "India" in (company.get("regions") or []) or bool(re.search(r"\bIndia\b", company.get("all_locations") or ""))
    return in_india and company.get("status") == "Active"


def fetch_active_indian_yc_companies() -> list[dict]:
    response = httpx.get(YC_OSS_COMPANIES_URL, timeout=60)
    response.raise_for_status()
    return [company for company in response.json() if is_active_in_india(company)]


def save_startup(db, company: dict):
    organization_id = db.execute(
        text("""
        insert into organizations (name, slug, domain, kind)
        values (:name, :slug, :domain, 'startup')
        on conflict (slug) do update set name = excluded.name, domain = excluded.domain, kind = 'startup'
        returning id
        """),
        {"name": company["name"], "slug": company["slug"], "domain": domain_from_website(company.get("website"))},
    ).scalar()

    # On re-sync we refresh the YC fields but never touch "selection", which holds my keep/drop choice.
    db.execute(
        text("""
        insert into startups (organization_id, yc_id, yc_slug, yc_url, one_liner, description, website, batch,
                              team_size, industry, subindustry, tags, is_hiring, location, logo_url)
        values (:organization_id, :yc_id, :yc_slug, :yc_url, :one_liner, :description, :website, :batch,
                :team_size, :industry, :subindustry, :tags, :is_hiring, :location, :logo_url)
        on conflict (yc_id) do update set
            one_liner = excluded.one_liner, description = excluded.description, website = excluded.website,
            batch = excluded.batch, team_size = excluded.team_size, industry = excluded.industry,
            subindustry = excluded.subindustry, tags = excluded.tags, is_hiring = excluded.is_hiring,
            location = excluded.location, logo_url = excluded.logo_url
        """),
        {
            "organization_id": organization_id,
            "yc_id": company["id"],
            "yc_slug": company["slug"],
            "yc_url": company["url"],
            "one_liner": company.get("one_liner"),
            "description": (company.get("long_description") or "").strip() or None,
            "website": company.get("website"),
            "batch": company.get("batch"),
            "team_size": company.get("team_size"),
            "industry": company.get("industry"),
            "subindustry": company.get("subindustry"),
            "tags": company.get("tags") or [],
            "is_hiring": bool(company.get("isHiring")),
            "location": company.get("all_locations"),
            "logo_url": company.get("small_logo_thumb_url"),
        },
    )


def sync_startups():
    companies = fetch_active_indian_yc_companies()
    with engine.begin() as db:
        db.execute(
            text("insert into sources (url, kind) values (:url, 'yc_oss') on conflict (url) do update set fetched_at = now()"),
            {"url": YC_OSS_COMPANIES_URL},
        )
        for company in companies:
            save_startup(db, company)
    print(f"Synced {len(companies)} active YC startups in India.")
