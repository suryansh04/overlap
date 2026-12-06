"""Data commands, run by hand from the backend folder:

    python -m app.cli sync
    python -m app.cli shortlist
    python -m app.cli shortlist --apply
    python -m app.cli scrape
    python -m app.cli enrich
    python -m app.cli research
    python -m app.cli extract
    python -m app.cli resolve-emails --verify 40
"""

import argparse

from app.pipeline.enrich_founders import enrich_founders
from app.pipeline.extract_founder_facts import extract_founder_facts
from app.pipeline.research_founders import research_founders
from app.pipeline.resolve_emails import resolve_emails
from app.pipeline.scrape_founders import scrape_founders
from app.pipeline.shortlist_startups import apply_shortlist_csv, write_shortlist_csv
from app.pipeline.sync_startups import sync_startups


def main():
    parser = argparse.ArgumentParser(prog="python -m app.cli")
    commands = parser.add_subparsers(dest="command", required=True)
    commands.add_parser("sync", help="Load active YC startups in India from yc-oss")
    shortlist = commands.add_parser("shortlist", help="Write the shortlist CSV, or save it with --apply")
    shortlist.add_argument("--apply", action="store_true", help="Save my keep/drop choices from the CSV")
    commands.add_parser("scrape", help="Read founders from each kept startup's YC page")
    commands.add_parser("enrich", help="Read company About pages for founders with thin bios (Firecrawl)")
    commands.add_parser("research", help="Find launch posts, Hacker News posts and web pages about each founder")
    commands.add_parser("extract", help="Pull schools, employers and skills out of founder bios (AI)")
    emails = commands.add_parser("resolve-emails", help="Find founder emails: free steps for all, verifier for a sample")
    emails.add_argument("--verify", type=int, default=40, help="How many founders to check with the verifier")

    args = parser.parse_args()
    if args.command == "sync":
        sync_startups()
    elif args.command == "shortlist":
        apply_shortlist_csv() if args.apply else write_shortlist_csv()
    elif args.command == "scrape":
        scrape_founders()
    elif args.command == "enrich":
        enrich_founders()
    elif args.command == "research":
        research_founders()
    elif args.command == "extract":
        extract_founder_facts()
    elif args.command == "resolve-emails":
        resolve_emails(args.verify)


if __name__ == "__main__":
    main()
