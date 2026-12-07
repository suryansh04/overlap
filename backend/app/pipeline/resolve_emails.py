import re
import time
import unicodedata
import uuid

import dns.exception
import dns.resolver
import httpx
from sqlalchemy import text

from app.config import settings
from app.db import engine
from app.text_utils import first_and_last_name

VERIFY_URL = "https://client.myemailverifier.com/verifier/validate_single/{address}/{api_key}"
VERIFIER_NAME = "myemailverifier"
# The free plan allows 30 checks a minute.
SECONDS_BETWEEN_CHECKS = 2
RATE_LIMIT_RETRIES = 3
# Most common shape first, so we usually stop after one or two checks.
EMAIL_PATTERNS = [
    ("first", "{first}"),
    ("first.last", "{first}.{last}"),
    ("flast", "{f}{last}"),
    ("firstlast", "{first}{last}"),
    ("first_last", "{first}_{last}"),
    ("firstl", "{first}{l}"),
    ("last", "{last}"),
]
GITHUB_COMMIT_SEARCH = "https://api.github.com/search/commits"
# GitHub allows 10 searches a minute without a key.
SECONDS_BETWEEN_GITHUB_SEARCHES = 7


# Out of free checks for today (or a bad key): we stop and keep what we have.
class VerifierStopped(Exception):
    pass


# "José" -> "jose": accents become plain letters before anything else is dropped. Titles like "Dr." are left out.
def plain_name_words(full_name: str) -> list[str]:
    words = [word for word in full_name.lower().split() if not word.endswith(".")]
    plain = [unicodedata.normalize("NFKD", word).encode("ascii", "ignore").decode() for word in words]
    return [word for word in (re.sub(r"[^a-z]", "", word) for word in plain) if word]


def email_guesses(full_name: str, domain: str) -> list[tuple[str, str]]:
    names = plain_name_words(full_name)
    if not names:
        return []
    first, last = names[0], names[-1] if len(names) > 1 else ""
    name_parts = {"first": first, "last": last, "f": first[0], "l": last[:1]}
    addresses = [
        (pattern, f"{template.format(**name_parts)}@{domain}")
        for pattern, template in EMAIL_PATTERNS
        if last or ("{last}" not in template and "{l}" not in template)
    ]
    # Two-word first names are common in India: "Sri Teja Allaparthi" may be sriteja@ or teja@.
    if len(names) > 2:
        addresses += [("firstsecond", f"{first}{names[1]}@{domain}"), ("second", f"{names[1]}@{domain}")]
    return list(dict.fromkeys(addresses))


def domain_receives_email(domain: str) -> bool:
    try:
        return bool(dns.resolver.resolve(domain, "MX", lifetime=10))
    except dns.exception.DNSException:
        return False


def check_address(address: str) -> str:
    # The key sits in the URL, so we never print the URL or the raw httpx error.
    url = VERIFY_URL.format(address=address, api_key=settings.email_verifier_api_key)
    for attempt in range(1, RATE_LIMIT_RETRIES + 1):
        time.sleep(SECONDS_BETWEEN_CHECKS)
        try:
            response = httpx.get(url, timeout=30)
        except httpx.HTTPError as error:
            # One slow answer is worth another try; only a verifier that keeps failing stops the run.
            if attempt == RATE_LIMIT_RETRIES:
                raise VerifierStopped(f"network error ({type(error).__name__})") from None
            continue
        if response.status_code != 429:
            break
        # Too many checks in a short time: wait a minute, then try again.
        time.sleep(60)

    try:
        answer = response.json()
    except ValueError:
        answer = {}
    if not isinstance(answer, dict) or "Status" not in answer:
        message = answer.get("message") if isinstance(answer, dict) else None
        raise VerifierStopped(f"HTTP {response.status_code}: {message or 'no verdict (out of free checks?)'}")

    status = str(answer["Status"]).strip().lower()
    if status == "catch-all" or str(answer.get("catch_all")).lower() == "true":
        return "catch_all"
    return status if status in ("valid", "invalid") else "unknown"


# Founders with the richest profiles first: they are the ones most likely to match a user.
def founders_with_domains(db) -> list[dict]:
    rows = db.execute(text("""
        select people.id, people.full_name, people.startup_id, organizations.domain,
               (select count(*) from educations where person_id = people.id)
             + (select count(*) from experiences where person_id = people.id) as fact_count
        from people
        join startups on startups.id = people.startup_id
        join organizations on organizations.id = startups.organization_id
        where startups.selection in ('rule_in', 'user_added') and organizations.domain is not null
        order by fact_count desc, people.id
    """))
    return [dict(row._mapping) for row in rows]


def published_address(db, founder: dict, guesses: list[tuple[str, str]]) -> str | None:
    pages = db.execute(
        text("""
        select content from sources where url like '%' || :domain || '%' and kind = 'firecrawl'
        union all
        select sources.content from person_sources join sources on sources.id = person_sources.source_id
        where person_sources.person_id = :person_id
        """),
        {"domain": founder["domain"], "person_id": founder["id"]},
    ).scalars()
    guessed_addresses = {address for _, address in guesses}
    first_name = first_and_last_name(founder["full_name"])[0]
    address_pattern = re.compile(r"[a-z0-9._%+-]+@" + re.escape(founder["domain"]), re.IGNORECASE)
    for page in pages:
        for address in address_pattern.findall(page or ""):
            address = address.lower()
            # hello@ or team@ is not a person. Keep it only if it looks like this founder.
            # A very short first name ("J") would match inside other names, so it must match a guess exactly.
            local_part = address.split("@")[0]
            if address in guessed_addresses or (len(first_name) > 2 and local_part.startswith(first_name)):
                return address
    return None


# Developers' public commits carry the email they commit with. If it is at the company's domain, it is
# theirs: as good as a published address, and free.
def github_commit_address(founder: dict) -> str | None:
    time.sleep(SECONDS_BETWEEN_GITHUB_SEARCHES)
    try:
        response = httpx.get(
            GITHUB_COMMIT_SEARCH,
            params={"q": f'author-name:"{founder["full_name"]}"', "per_page": 100},
            headers={"Accept": "application/vnd.github+json"},
            timeout=30,
        )
    except httpx.HTTPError:
        return None
    if response.status_code != 200:
        return None
    for item in response.json().get("items", []):
        address = (((item.get("commit") or {}).get("author") or {}).get("email") or "").lower()
        if address.endswith("@" + founder["domain"]):
            return address
    return None


def save_candidate(db, person_id: int, address: str, pattern: str, priority: int) -> int:
    return db.execute(
        text("""
        insert into email_candidates (person_id, address, pattern, priority)
        values (:person_id, :address, :pattern, :priority)
        on conflict (person_id, address) do update set pattern = excluded.pattern, priority = excluded.priority
        returning id
        """),
        {"person_id": person_id, "address": address, "pattern": pattern, "priority": priority},
    ).scalar()


# One verdict per address, so running the command again pays for nothing new. An "unknown" answer
# (often a mail server asking us to try later) is replaced when a later check gives a real answer.
def save_check(db, candidate_id: int, verdict: str, provider: str):
    db.execute(text("delete from email_checks where candidate_id = :id and verdict = 'unknown'"), {"id": candidate_id})
    db.execute(
        text("""
        insert into email_checks (candidate_id, verdict, provider)
        select :id, :verdict, :provider where not exists (select 1 from email_checks where candidate_id = :id)
        """),
        {"id": candidate_id, "verdict": verdict, "provider": provider},
    )


def save_domain_check(db, domain: str, has_mx: bool | None = None, is_catch_all: bool | None = None):
    db.execute(
        text("""
        insert into domain_checks (domain, has_mx, is_catch_all) values (:domain, coalesce(:has_mx, true), :is_catch_all)
        on conflict (domain) do update set
            has_mx = coalesce(:has_mx, domain_checks.has_mx),
            is_catch_all = coalesce(:is_catch_all, domain_checks.is_catch_all),
            checked_at = now()
        """),
        {"domain": domain, "has_mx": has_mx, "is_catch_all": is_catch_all},
    )


def run_free_steps(founders: list[dict]):
    checked_domains = set()
    for founder in founders:
        guesses = email_guesses(founder["full_name"], founder["domain"])
        with engine.begin() as db:
            if founder["domain"] not in checked_domains:
                save_domain_check(db, founder["domain"], has_mx=domain_receives_email(founder["domain"]))
                checked_domains.add(founder["domain"])
            for priority, (pattern, address) in enumerate(guesses, start=1):
                save_candidate(db, founder["id"], address, pattern, priority)
            address = published_address(db, founder, guesses)
            if address:
                candidate_id = save_candidate(db, founder["id"], address, "published", 0)
                save_check(db, candidate_id, "published", "page")
                founder["published"] = address
            has_proof = has_proven_address(db, founder["id"])
        if not has_proof and (address := github_commit_address(founder)):
            with engine.begin() as db:
                candidate_id = save_candidate(db, founder["id"], address, "github", 0)
                save_check(db, candidate_id, "published", "github")
            founder["published"] = address


def has_proven_address(db, person_id: int) -> bool:
    return db.execute(
        text("""
        select exists (
            select 1 from email_candidates join email_checks on email_checks.candidate_id = email_candidates.id
            where email_candidates.person_id = :person_id and email_checks.verdict in ('valid', 'published')
        )"""),
        {"person_id": person_id},
    ).scalar()


def needs_verifier(db, founder: dict) -> bool:
    domain_cannot_tell = db.execute(
        text("select exists (select 1 from domain_checks where domain = :domain and (not has_mx or is_catch_all))"),
        {"domain": founder["domain"]},
    ).scalar()
    return not has_proven_address(db, founder["id"]) and not domain_cannot_tell


def domain_is_catch_all(domain: str) -> bool:
    with engine.connect() as db:
        known = db.execute(text("select is_catch_all from domain_checks where domain = :domain"), {"domain": domain}).scalar()
    if known is not None:
        return known
    verdict = check_address(f"no-such-person-{uuid.uuid4().hex[:8]}@{domain}")
    is_catch_all = verdict in ("valid", "catch_all")
    with engine.begin() as db:
        save_domain_check(db, domain, is_catch_all=is_catch_all)
    return is_catch_all


def verify_founder(founder: dict) -> str:
    if domain_is_catch_all(founder["domain"]):
        return "catch-all domain: keep the first guess"
    with engine.connect() as db:
        candidates = db.execute(
            text("""
            select email_candidates.id, email_candidates.address,
                   (select verdict from email_checks where candidate_id = email_candidates.id limit 1) as verdict
            from email_candidates where person_id = :person_id and priority > 0 order by priority
            """),
            {"person_id": founder["id"]},
        ).all()
    for candidate in candidates:
        verdict = candidate.verdict
        # A re-run never pays twice for the same address, except to retry an "unknown" answer.
        if verdict in (None, "unknown"):
            verdict = check_address(candidate.address)
            with engine.begin() as db:
                save_check(db, candidate.id, verdict, VERIFIER_NAME)
        if verdict == "valid":
            return f"valid: {candidate.address}"
        if verdict == "catch_all":
            return "catch-all answer: stopped"
    return "no guess was valid"


def resolve_emails(verify_limit: int):
    with engine.connect() as db:
        founders = founders_with_domains(db)
    run_free_steps(founders)
    print(f"Free steps done for {len(founders)} founders. Published addresses found: "
          f"{sum(1 for founder in founders if founder.get('published'))}.")

    if not settings.email_verifier_api_key or verify_limit == 0:
        return
    with engine.connect() as db:
        sample = [founder for founder in founders if needs_verifier(db, founder)][:verify_limit]
    for index, founder in enumerate(sample, start=1):
        try:
            result = verify_founder(founder)
        except VerifierStopped as reason:
            print(f"Verifier stopped: {reason}. Run again tomorrow to continue.")
            break
        print(f"[{index}/{len(sample)}] {founder['full_name']} ({founder['domain']}): {result}")
