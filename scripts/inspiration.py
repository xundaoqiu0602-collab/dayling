"""Optional topic hints. Keep counts of known terms, not articles or snippets."""
import re
import xml.etree.ElementTree as ET
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
from html import unescape

import daily_sources
import lexicon
from daily_catalog import SCENES, TOKEN, local_words, read, write_json

FEEDS = {
    "bbc": "https://podcasts.files.bbci.co.uk/p02pc9tn.rss",
    "voa": "https://learningenglish.voanews.com/api/zbmroml-vomx-tpeqboo_",
    "science": "https://www.sciencedaily.com/rss/top/science.xml",
    "awl": "https://www.eapfoundation.com/vocab/academic/awllists/",
}


def term_index():
    return (set(local_words()) | {s["query"].lower() for s in SCENES}
            | {p["phrase"].lower() for p in lexicon.phrases()})


def awl_counts(body, terms):
    # AWL headwords in this table are bold, immediately before a sublist number.
    heads = re.findall(r"<b>([a-z]{3,25})</b>\s*</a>\s*</td>\s*<td>\s*(?:[1-9]|10)\s*</td>",
                       body.lower())
    return Counter({h: 1 for h in heads if h in terms})


def feed_counts(body, terms):
    if re.search(r"<!\s*(?:DOCTYPE|ENTITY)", body, re.I):
        raise ValueError("不处理 XML 外部定义")
    root = ET.fromstring(body)
    counts = Counter()
    seen = 0
    for item in root.iter():
        if item.tag.rsplit("}", 1)[-1] not in ("item", "entry"):
            continue
        seen += 1
        if seen > 40:
            break
        # Only inspect a title and a short blurb, never content:encoded,
        # article links, podcast audio or transcripts.
        for child in item:
            if child.tag.rsplit("}", 1)[-1] not in ("title", "description", "summary"):
                continue
            text = unescape((child.text or "")[:360])
            words = TOKEN.findall(re.sub("<[^>]*>", " ", text).lower())
            for n in range(1, 5):
                for i in range(len(words) - n + 1):
                    key = " ".join(words[i:i+n])
                    if key in terms:
                        counts[key] += 1
    return counts


def source_counts(name, cache, terms, offline):
    path = cache / f"frequencies-{name}.json"
    if not offline:
        try:
            body = daily_sources.fetch(FEEDS[name], limit=3 * 1024 * 1024, timeout=8, total=18)
            parser = awl_counts if name == "awl" else feed_counts
            counts = parser(body, terms)
            if not counts:
                raise ValueError("未取得有效关键词")
            try:
                write_json(path, counts)
            except OSError:
                print(name, "无法写入词频缓存")
            print(name, "联网取得关键词", len(counts))
            return counts
        except Exception as exc:
            print(name, "词频不可用，尝试缓存", type(exc).__name__)
    try:
        if path.is_file() and path.stat().st_size <= 250_000:
            return Counter({k: v for k, v in read(path).items()
                            if k in terms and type(v) is int and 0 < v <= 10000})
    except (OSError, ValueError, AttributeError, RecursionError):
        print(name, "词频缓存不可用")
    return Counter()


def load_signals(cache, offline):
    terms = term_index()
    with ThreadPoolExecutor(max_workers=len(FEEDS)) as pool:
        jobs = [pool.submit(source_counts, n, cache, terms, offline) for n in FEEDS]
        counts = Counter()
        for job in jobs:
            counts.update(job.result())
    return counts
