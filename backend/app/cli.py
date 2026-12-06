"""Data commands, run by hand from the backend folder:

    python -m app.cli sync
    python -m app.cli shortlist
    python -m app.cli shortlist --apply
"""

import argparse

from app.pipeline.shortlist_startups import apply_shortlist_csv, write_shortlist_csv
from app.pipeline.sync_startups import sync_startups


def main():
    parser = argparse.ArgumentParser(prog="python -m app.cli")
    commands = parser.add_subparsers(dest="command", required=True)
    commands.add_parser("sync", help="Load active YC startups in India from yc-oss")
    shortlist = commands.add_parser("shortlist", help="Write the shortlist CSV, or save it with --apply")
    shortlist.add_argument("--apply", action="store_true", help="Save my keep/drop choices from the CSV")

    args = parser.parse_args()
    if args.command == "sync":
        sync_startups()
    elif args.command == "shortlist":
        apply_shortlist_csv() if args.apply else write_shortlist_csv()


if __name__ == "__main__":
    main()
