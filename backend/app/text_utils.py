import re
from urllib.parse import urlparse


def make_slug(text: str) -> str:
    """'IIT Bombay (IITB)' -> 'iit-bombay-iitb'"""
    return re.sub(r"[^a-z0-9]+", "-", text.lower()).strip("-")


def domain_from_website(website: str | None) -> str | None:
    """'https://www.clear.in/about' -> 'clear.in'"""
    if not website:
        return None
    if "://" not in website:
        website = "https://" + website
    host = urlparse(website).netloc.lower()
    return host.removeprefix("www.") or None
