import csv
import re
from pathlib import Path

from sqlalchemy import text

from app.db import engine
from app.pipeline.resolve_emails import check_address, save_candidate, save_check

# Addresses at these are personal. The app shows a founder's address to every user, so only work
# addresses are loaded; personal ones stay with whoever found them.
PERSONAL_EMAIL_DOMAINS = {"gmail.com", "googlemail.com", "yahoo.com", "yahoo.in", "outlook.com", "hotmail.com", "icloud.com", "proton.me"}
EMAIL_PATTERN = re.compile(r"[\w.+-]+@[\w-]+(?:\.[\w-]+)+")
# Not one of ours, but checked by our verifier before it is saved.
FOUND_BY = "signalhire"


def founder_id(db, full_name: str, startup_name: str) -> int | None:
    return db.execute(
        text("""
        select people.id from people
        join startups on startups.id = people.startup_id
        join organizations on organizations.id = startups.organization_id
        where lower(people.full_name) = lower(:full_name) and lower(organizations.name) = lower(:startup_name)
        """),
        {"full_name": full_name.strip(), "startup_name": startup_name.strip()},
    ).scalar()


# The CSV has full_name, startup and email columns; email may hold several addresses.
def import_found_emails(csv_path: str):
    with Path(csv_path).open(encoding="utf-8-sig") as sheet:
        rows = list(csv.DictReader(sheet))
    for row in rows:
        addresses = [address.lower() for address in EMAIL_PATTERN.findall(row.get("email") or "")]
        work_addresses = [address for address in addresses if address.split("@")[1] not in PERSONAL_EMAIL_DOMAINS]
        if not work_addresses:
            continue
        with engine.connect() as db:
            person_id = founder_id(db, row["full_name"], row["startup"])
        if not person_id:
            print(f"{row['full_name']} ({row['startup']}): not in the database, skipped")
            continue
        for priority, address in enumerate(work_addresses):
            verdict = check_address(address)
            with engine.begin() as db:
                save_check(db, save_candidate(db, person_id, address, FOUND_BY, priority), verdict, FOUND_BY)
            print(f"{row['full_name']}: {address} -> {verdict}")
