import re
from urllib.parse import urlparse


def spell_out_symbols(text: str) -> str:
    """'C++ and C#' -> 'c plus plus and c sharp'. Without this, C++, C# and C would all look like 'c'."""
    return text.lower().replace("+", " plus ").replace("#", " sharp ")


def make_slug(text: str) -> str:
    """'IIT Bombay (IITB)' -> 'iit-bombay-iitb'"""
    return re.sub(r"[^a-z0-9]+", "-", spell_out_symbols(text)).strip("-")


def domain_from_website(website: str | None) -> str | None:
    """'https://www.clear.in/about' -> 'clear.in'"""
    if not website:
        return None
    # Some startups list two sites ("https://a.io, https://b.com"). We use the first.
    website = website.split(",")[0].strip()
    if "://" not in website:
        website = "https://" + website
    host = urlparse(website).netloc.lower()
    return host.removeprefix("www.") or None


def passages_mentioning(page_text: str, names: list[str], max_chars: int) -> str:
    """Keeps only the paragraphs that name the person, so the AI reads less and can't mix people up."""
    lowered_names = [name.lower() for name in names if len(name) > 2]
    passages = [
        paragraph.strip() for paragraph in re.split(r"\n\s*\n", page_text)
        if any(name in paragraph.lower() for name in lowered_names)
    ]
    return "\n\n".join(passages)[:max_chars]


def first_and_last_name(full_name: str) -> list[str]:
    """'Dr. Sairam Reddy Palicherla' -> ['sairam', 'palicherla']. Titles like 'Dr.' are skipped."""
    words = [word for word in full_name.lower().split() if not word.endswith(".")]
    return [words[0], words[-1]] if len(words) > 1 else words


def plain_company_name(name: str) -> str:
    """'Pragmatic Leaders (Ankai Inc)' -> 'pragmatic leaders'"""
    return re.sub(r"\s*\(.*?\)", "", name).strip().lower()
