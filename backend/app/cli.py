import argparse

from app.pipeline.enrich_founders import enrich_founders
from app.pipeline.extract_founder_facts import extract_founder_facts
from app.pipeline.import_found_emails import import_found_emails
from app.pipeline.import_funded_startups import import_funded_startups
from app.pipeline.research_founders import research_founders
from app.pipeline.resolve_emails import resolve_emails
from app.pipeline.scrape_founders import scrape_founders
from app.pipeline.shortlist_startups import apply_shortlist_csv, write_shortlist_csv
from app.pipeline.sync_startups import sync_startups
from app.ranking import refresh_all_rankings


def main():
    parser = argparse.ArgumentParser(prog="python -m app.cli")
    commands = parser.add_subparsers(dest="command", required=True)
    commands.add_parser("sync", help="Load active YC startups in India from yc-oss")
    shortlist = commands.add_parser("shortlist", help="Write the shortlist CSV, or save it with --apply")
    shortlist.add_argument("--apply", action="store_true", help="Save my keep/drop choices from the CSV")
    commands.add_parser("scrape", help="Read founders from each kept startup's YC page")
    commands.add_parser("import-funded", help="Load the hand-picked funded startups from data/funded_startups.csv")
    enrich = commands.add_parser("enrich", help="Read company About pages for founders with thin bios (Firecrawl)")
    research = commands.add_parser("research", help="Find launch posts, Hacker News posts and web pages about each founder")
    for command in (enrich, research):
        command.add_argument("--funded", action="store_true", help="Only the startups from funding news")
    commands.add_parser("extract", help="Pull schools, employers and skills out of founder bios (AI)")
    emails = commands.add_parser("resolve-emails", help="Find founder emails: free steps for all, verifier for a sample")
    emails.add_argument("--verify", type=int, default=40, help="How many founders to check with the verifier")
    found = commands.add_parser("import-found-emails", help="Load work emails found elsewhere (e.g. SignalHire), after a check")
    found.add_argument("csv_path", help="A CSV with full_name, startup and email columns")
    commands.add_parser("rerank", help="Rank founders again for every user, after new founders are added")

    args = parser.parse_args()
    if args.command == "sync":
        sync_startups()
    elif args.command == "shortlist":
        apply_shortlist_csv() if args.apply else write_shortlist_csv()
    elif args.command == "scrape":
        scrape_founders()
    elif args.command == "import-funded":
        import_funded_startups()
    elif args.command == "enrich":
        enrich_founders("funded" if args.funded else None)
    elif args.command == "research":
        research_founders("funded" if args.funded else None)
    elif args.command == "extract":
        extract_founder_facts()
    elif args.command == "resolve-emails":
        resolve_emails(args.verify)
    elif args.command == "import-found-emails":
        import_found_emails(args.csv_path)
    elif args.command == "rerank":
        refresh_all_rankings()


if __name__ == "__main__":
    main()
