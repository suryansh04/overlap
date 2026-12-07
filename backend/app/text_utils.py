import re
from urllib.parse import urlparse


# Without this, C++, C# and C would all look like 'c'.
def spell_out_symbols(text: str) -> str:
    return text.lower().replace("+", " plus ").replace("#", " sharp ")


def make_slug(text: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", spell_out_symbols(text)).strip("-")


# Some startups list an app store or social page as their website. Guessing "name@play.google.com" is wrong.
NOT_COMPANY_SITES = {
    "play.google.com", "apps.apple.com", "linkedin.com", "twitter.com", "x.com", "facebook.com", "instagram.com",
    "linktr.ee", "github.com", "medium.com", "notion.site", "substack.com", "youtube.com",
}


def domain_from_website(website: str | None) -> str | None:
    if not website:
        return None
    # Some startups list two sites ("https://a.io, https://b.com"). We use the first.
    website = website.split(",")[0].strip()
    if "://" not in website:
        website = "https://" + website
    host = urlparse(website).netloc.lower().removeprefix("www.")
    return host if host and host not in NOT_COMPANY_SITES else None


# Only the paragraphs that name the person, so the AI reads less and can't mix people up.
def passages_mentioning(page_text: str, names: list[str], max_chars: int) -> str:
    lowered_names = [name.lower() for name in names if len(name) > 2]
    passages = [
        paragraph.strip() for paragraph in re.split(r"\n\s*\n", page_text)
        if any(name in paragraph.lower() for name in lowered_names)
    ]
    return "\n\n".join(passages)[:max_chars]


def first_and_last_name(full_name: str) -> list[str]:
    words = [word for word in full_name.lower().split() if not word.endswith(".")]
    return [words[0], words[-1]] if len(words) > 1 else words


def plain_company_name(name: str) -> str:
    return re.sub(r"\s*\(.*?\)", "", name).strip().lower()
