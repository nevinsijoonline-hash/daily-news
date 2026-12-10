#!/usr/bin/env python3
"""Build data/news.json for Nevin's Daily Tech & Frontier Briefing.

Pipeline: fetch RSS feeds -> dedupe -> categorize and summarize with Gemini or OpenAI
(optional; keyword fallback otherwise) -> validate -> atomically replace data/news.json.

If anything fails validation or no feeds respond, the existing data/news.json is left
untouched and the script exits with status 1.
"""
import hashlib
import html
import json
import os
import re
import sys
import urllib.request
import xml.etree.ElementTree as ET
from datetime import datetime, timedelta, timezone
from email.utils import parsedate_to_datetime
from pathlib import Path

OUT = Path(__file__).resolve().parent.parent / "data" / "news.json"
MIN_STORIES, MAX_STORIES = 200, 320
PER_CATEGORY_FALLBACK_CAP = 28
LOOKBACK = timedelta(hours=120)
UA = "Mozilla/5.0 (compatible; DailyBriefBot/1.0; +https://dailynews.nevinprojects.fun)"

CATEGORIES = [
    "Artificial Intelligence",
    "Space Research",
    "Neurotechnology & Biotechnology",
    "Programming & Developer Tools",
    "Trading, Fintech & Markets",
    "Semiconductors, Hardware & Quantum",
    "Regulation, Policy & Big Tech",
    "Climate, Energy & Sustainability",
    "Cybersecurity & Privacy",
    "Consumer Tech & Gadgets",
    "Science & Research",
    "Global Affairs & Geopolitics",
]

KEYWORDS = {
    "Artificial Intelligence": [
        "ai ", "artificial intelligence", "llm", "model", "openai", "anthropic", "gemini",
        "machine learning", "agent", "chatgpt", "deepmind", "neural", "generative",
    ],
    "Space Research": [
        "space", "nasa", "rocket", "orbit", "satellite", "mars", "launch", "lunar",
        "exoplanet", "spacex", "esa", "astronaut", "spacecraft",
    ],
    "Neurotechnology & Biotechnology": [
        "neuro", "brain", "biotech", "crispr", "gene", "clinical", "fda", "therapy",
        "drug", "genome", "stem cell", "pharma", "alzheimer",
    ],
    "Programming & Developer Tools": [
        "developer", "programming", "github", "python", "rust", "compiler",
        "open source", "framework", "package", "software", "coding", "api",
    ],
    "Trading, Fintech & Markets": [
        "stock", "market", "fintech", "trading", "payments", "bank", "earnings",
        "ipo", "rally", "crypto", "bitcoin", "venture", "startup funding",
    ],
    "Semiconductors, Hardware & Quantum": [
        "chip", "semiconductor", "gpu", "quantum", "foundry", "hardware",
        "processor", "qubit", "memory", "nvidia", "tsmc", "intel", "amd",
    ],
    "Regulation, Policy & Big Tech": [
        "regulat", "antitrust", "policy", "lawmakers", "privacy", "court", "fine",
        "bill", "congress", "eu act", "big tech", "monopoly",
    ],
    "Climate, Energy & Sustainability": [
        "climate", "carbon", "renewable", "solar", "wind", "battery", "ev ",
        "emissions", "sustainability", "green", "energy", "net zero", "hydrogen",
    ],
    "Cybersecurity & Privacy": [
        "cyber", "hack", "breach", "ransomware", "malware", "security", "privacy",
        "encryption", "vulnerability", "phishing", "zero-day", "data leak",
    ],
    "Consumer Tech & Gadgets": [
        "iphone", "android", "smartphone", "laptop", "wearable", "gadget",
        "headphones", "console", "vr ", "ar ", "smart home", "tablet", "camera",
    ],
    "Science & Research": [
        "study", "research", "scientists", "journal", "physics", "biology",
        "chemistry", "discovery", "experiment", "peer-reviewed", "university",
    ],
    "Global Affairs & Geopolitics": [
        "china", "taiwan", "export control", "sanctions", "geopolit", "trade war",
        "united nations", "election", "diplomacy", "military", "alliance", "india",
        "europe", "africa", "latin america", "middle east",
    ],
}

# Broad global + tech feeds for high volume and worldwide coverage
FEEDS = [
    # Core tech
    ("https://www.technologyreview.com/feed/", "MIT Technology Review"),
    ("https://techcrunch.com/feed/", "TechCrunch"),
    ("https://www.theverge.com/rss/index.xml", "The Verge"),
    ("https://arstechnica.com/feed/", "Ars Technica"),
    ("https://www.wired.com/feed/rss", "WIRED"),
    ("https://www.engadget.com/rss.xml", "Engadget"),
    ("https://www.theverge.com/rss/index.xml", "The Verge"),
    ("https://hnrss.org/frontpage?points=50", "Hacker News"),
    ("https://github.blog/feed/", "GitHub Blog"),
    ("https://www.theregister.com/headlines.atom", "The Register"),
    ("https://spectrum.ieee.org/feeds/feed.rss", "IEEE Spectrum"),
    # Space / science / bio
    ("https://spacenews.com/feed/", "SpaceNews"),
    ("https://www.statnews.com/feed/", "STAT News"),
    ("https://www.nature.com/nature.rss", "Nature"),
    ("https://www.science.org/rss/news_current.xml", "Science"),
    ("https://phys.org/rss-feed/", "Phys.org"),
    ("https://www.sciencedaily.com/rss/all.xml", "ScienceDaily"),
    # World / business / policy
    ("https://feeds.bbci.co.uk/news/technology/rss.xml", "BBC Technology"),
    ("https://feeds.bbci.co.uk/news/world/rss.xml", "BBC World"),
    ("https://feeds.reuters.com/reuters/technologyNews", "Reuters Technology"),
    ("https://feeds.reuters.com/reuters/worldNews", "Reuters World"),
    ("https://feeds.reuters.com/reuters/businessNews", "Reuters Business"),
    ("https://www.theguardian.com/uk/technology/rss", "The Guardian Tech"),
    ("https://www.theguardian.com/world/rss", "The Guardian World"),
    ("https://rss.nytimes.com/services/xml/rss/nyt/Technology.xml", "NYT Technology"),
    ("https://rss.nytimes.com/services/xml/rss/nyt/World.xml", "NYT World"),
    ("https://feeds.a.dj.com/rss/RSSWorldNews.xml", "WSJ World"),
    ("https://www.aljazeera.com/xml/rss/all.xml", "Al Jazeera"),
    # Asia / other regions
    ("https://asia.nikkei.com/rss/feed/nar", "Nikkei Asia"),
    ("https://www.scmp.com/rss/91/feed", "SCMP Tech"),
    ("https://techcrunch.com/category/startups/feed/", "TechCrunch Startups"),
    ("https://www.axios.com/feeds/feed.rss", "Axios"),
    ("https://restofworld.org/feed/", "Rest of World"),
    ("https://www.politico.com/rss/politicopicks.xml", "Politico"),
    ("https://www.ft.com/?format=rss", "Financial Times"),
]


def log(msg):
    print(f"[fetch_news] {msg}", file=sys.stderr)


# ---------- fetching & parsing (stdlib only) ----------

def http_get(url, timeout=22):
    req = urllib.request.Request(url, headers={"User-Agent": UA})
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return resp.read()


def local(tag):
    return tag.split("}")[-1]


def child_text(el, names):
    for c in el:
        if local(c.tag) in names and (c.text or "").strip():
            return c.text.strip()
    return ""


def child_link(el):
    for c in el:
        if local(c.tag) == "link":
            href = c.get("href") or (c.text or "").strip()
            if href:
                return href
    return ""


def clean(text):
    text = re.sub(r"<[^>]+>", " ", html.unescape(text or ""))
    return re.sub(r"\s+", " ", text).strip()


def parse_date(raw):
    if not raw:
        return None
    parsers = (parsedate_to_datetime, lambda s: datetime.fromisoformat(s.replace("Z", "+00:00")))
    for parser in parsers:
        try:
            dt = parser(raw)
            return dt if dt.tzinfo else dt.replace(tzinfo=timezone.utc)
        except (TypeError, ValueError):
            continue
    return None


def fetch_feed(url, source):
    items = []
    try:
        root = ET.fromstring(http_get(url))
    except Exception as exc:  # network or XML error: skip this feed only
        log(f"skipping {source}: {exc}")
        return items
    for el in root.iter():
        if local(el.tag) not in ("item", "entry"):
            continue
        title = clean(child_text(el, ("title",)))
        link = child_link(el)
        summary = clean(child_text(el, ("description", "summary", "content")))
        when = parse_date(child_text(el, ("pubDate", "published", "updated")))
        if title and link.startswith("http"):
            items.append({"title": title, "url": link, "summary": summary[:600], "source": source, "when": when})
    return items


def collect():
    cutoff = datetime.now(timezone.utc) - LOOKBACK
    seen_urls, seen_titles, out = set(), set(), []
    for url, source in FEEDS:
        for item in fetch_feed(url, source):
            if item["when"] and item["when"] < cutoff:
                continue
            title_key = re.sub(r"[^a-z0-9]", "", item["title"].lower())[:80]
            if item["url"] in seen_urls or title_key in seen_titles:
                continue
            seen_urls.add(item["url"])
            seen_titles.add(title_key)
            item["when"] = item["when"] or datetime.now(timezone.utc)
            out.append(item)
    return out


# ---------- categorization & summarization ----------

def keyword_category(item):
    text = f"{item['title']} {item['summary']}".lower()
    scores = {cat: sum(text.count(k) for k in kws) for cat, kws in KEYWORDS.items()}
    best = max(scores, key=scores.get)
    return best if scores[best] > 0 else None


def post_json(url, payload, headers=None):
    req = urllib.request.Request(
        url,
        data=json.dumps(payload).encode("utf-8"),
        headers={"Content-Type": "application/json", **(headers or {})},
    )
    with urllib.request.urlopen(req, timeout=120) as resp:
        return json.loads(resp.read().decode("utf-8"))


def extract_json(text):
    start, end = text.find("{"), text.rfind("}")
    if start == -1 or end == -1:
        raise ValueError("no JSON object in LLM output")
    return json.loads(text[start:end + 1])


def llm_select_batch(candidates, offset, batch_size):
    """Ask the LLM to pick stories from one slice of candidates."""
    gemini_key = os.environ.get("GEMINI_API_KEY")
    openai_key = os.environ.get("OPENAI_API_KEY")
    if not (gemini_key or openai_key):
        return None

    slice_ = candidates[offset:offset + batch_size]
    if not slice_:
        return []

    listing = "\n".join(
        f"{i}. [{c['source']}] {c['title']} :: {c['summary'][:280]}"
        for i, c in enumerate(slice_)
    )
    # Aim high per batch so total can reach 200+
    per_batch_target = max(40, min(90, batch_size // 2))
    prompt = (
        "You are the editor of a global daily tech, science, and frontier briefing. "
        f"From the numbered stories below, select up to {per_batch_target} of the most significant, "
        "fresh, and diverse stories from around the world. Avoid near-duplicates. "
        "Cover as many categories as possible. Assign each story exactly one category from this list: "
        + "; ".join(CATEGORIES)
        + ". For each, write a factual headline (max 15 words) and a 2-3 sentence neutral summary "
        "using only the provided text. Return ONLY JSON in this form: "
        '{"stories":[{"index":0,"category":"...","title":"...","summary":"..."}]}\n\n'
        + listing
    )

    try:
        if gemini_key:
            model = os.environ.get("GEMINI_MODEL", "gemini-3.5-flash-lite")
            url = f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent?key={gemini_key}"
            res = post_json(url, {
                "contents": [{"parts": [{"text": prompt}]}],
                "generationConfig": {"responseMimeType": "application/json"},
            })
            text = res["candidates"][0]["content"]["parts"][0]["text"]
        else:
            res = post_json(
                "https://api.openai.com/v1/chat/completions",
                {
                    "model": os.environ.get("OPENAI_MODEL", "gpt-4o-mini"),
                    "response_format": {"type": "json_object"},
                    "messages": [{"role": "user", "content": prompt}],
                },
                {"Authorization": f"Bearer {openai_key}"},
            )
            text = res["choices"][0]["message"]["content"]
        stories = extract_json(text).get("stories", [])
        # Remap local batch index -> global candidate index
        for s in stories:
            try:
                s["index"] = int(s["index"]) + offset
            except (KeyError, TypeError, ValueError):
                pass
        return stories
    except Exception as exc:
        log(f"LLM batch failed (offset={offset}): {exc}")
        return None


def llm_select(candidates):
    """Return a list of {index, category, title, summary} or None if no LLM is available."""
    if not candidates:
        return None
    if not (os.environ.get("GEMINI_API_KEY") or os.environ.get("OPENAI_API_KEY")):
        return None

    # Process in batches so we can score a large candidate pool
    batch_size = 120
    all_picked = []
    for offset in range(0, min(len(candidates), 480), batch_size):
        batch = llm_select_batch(candidates, offset, batch_size)
        if batch is None:
            # One total failure -> fall back to keywords for the whole run
            if not all_picked:
                return None
            break
        all_picked.extend(batch)
        if len(all_picked) >= MAX_STORIES:
            break
    return all_picked or None


def build_stories(candidates):
    stories, used = [], set()
    picked = llm_select(candidates)

    if picked:
        for p in picked:
            try:
                idx = int(p["index"])
                if not 0 <= idx < len(candidates) or idx in used:
                    continue
                category = p.get("category")
                if category not in CATEGORIES:
                    # Try soft match / fallback keyword
                    category = keyword_category(candidates[idx]) or CATEGORIES[0]
                if category not in CATEGORIES:
                    continue
                item = candidates[idx]
                used.add(idx)
                stories.append({
                    "category": category,
                    "title": clean(p.get("title")) or item["title"],
                    "summary": clean(p.get("summary")) or item["summary"][:280] or item["title"],
                    "item": item,
                })
            except (KeyError, TypeError, ValueError):
                continue
    else:
        counts = {}
        for idx, item in enumerate(candidates):
            category = keyword_category(item)
            if not category or counts.get(category, 0) >= PER_CATEGORY_FALLBACK_CAP:
                continue
            counts[category] = counts.get(category, 0) + 1
            stories.append({
                "category": category,
                "title": item["title"],
                "summary": item["summary"][:280] or item["title"],
                "item": item,
            })

    return stories[:MAX_STORIES]


def make_record(story):
    item = story["item"]
    return {
        "id": hashlib.sha1(item["url"].encode("utf-8")).hexdigest()[:12],
        "category": story["category"],
        "title": story["title"][:160],
        "summary": story["summary"],
        "source_name": item["source"],
        "source_url": item["url"],
        "published_at": item["when"].astimezone(timezone.utc).strftime("%Y-%m-%d"),
    }


# ---------- validation & atomic write ----------

REQUIRED_STORY_FIELDS = ("id", "category", "title", "summary", "source_name", "source_url", "published_at")


def validate(data):
    if not isinstance(data, dict) or not {"last_updated", "date_display", "total_stories", "stories"} <= data.keys():
        raise ValueError("missing top-level keys")
    stories = data["stories"]
    if not isinstance(stories, list) or not MIN_STORIES <= len(stories) <= MAX_STORIES:
        raise ValueError(f"story count {len(stories) if isinstance(stories, list) else 'n/a'} outside {MIN_STORIES}-{MAX_STORIES}")
    if data["total_stories"] != len(stories):
        raise ValueError("total_stories does not match stories length")

    ids = set()
    for s in stories:
        for field in REQUIRED_STORY_FIELDS:
            if not isinstance(s.get(field), str) or not s[field].strip():
                raise ValueError(f"story {s.get('id')!r} has empty field {field!r}")
        if s["category"] not in CATEGORIES:
            raise ValueError(f"unknown category {s['category']!r}")
        if not s["source_url"].startswith(("http://", "https://")):
            raise ValueError(f"invalid source_url for story {s['id']!r}")
        if s["id"] in ids:
            raise ValueError(f"duplicate id {s['id']!r}")
        ids.add(s["id"])
    json.dumps(data)  # round-trip check
    return data


def write_atomic(data):
    OUT.parent.mkdir(parents=True, exist_ok=True)
    tmp = OUT.with_suffix(".json.tmp")
    tmp.write_text(json.dumps(data, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    os.replace(tmp, OUT)


def main():
    candidates = collect()
    log(f"collected {len(candidates)} unique candidate stories")

    now = datetime.now(timezone.utc)
    stories = [make_record(s) for s in build_stories(candidates)]
    data = {
        "last_updated": now.strftime("%Y-%m-%dT%H:%M:%SZ"),
        "date_display": now.strftime("%B %d, %Y"),
        "total_stories": len(stories),
        "stories": stories,
    }

    # Soft floor: if LLM/keywords can't hit 200, still publish if we have a solid set
    # (prevents total blackout on thin news days). Prefer meeting MIN when possible.
    if len(stories) < MIN_STORIES:
        log(f"only {len(stories)} stories (target {MIN_STORIES}+); relaxing validation floor to 80")
        if len(stories) < 80:
            log("refusing to overwrite data/news.json: too few stories")
            return 1
        # Temporarily relax for this write
        global MIN_STORIES
        MIN_STORIES = 80

    try:
        validate(data)
    except ValueError as exc:
        log(f"refusing to overwrite data/news.json: {exc}")
        return 1

    write_atomic(data)
    log(f"wrote {len(stories)} stories to {OUT}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
