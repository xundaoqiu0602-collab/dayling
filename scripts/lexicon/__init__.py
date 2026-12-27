"""Offline bilingual bank for Dayling. See NOTICE.md for dataset attribution."""
from copy import deepcopy
from functools import lru_cache
import json
from pathlib import Path

HERE = Path(__file__).resolve().parent
ATLAS = {
    "name": "Word Atlas · 词卡选编，节选例句、同根词及用法对照，调整字段并另行标注考试方向",
    "url": "https://github.com/designfuchen/word-atlas",
    "author": "Word Atlas contributors",
    "license": "CC BY 4.0 https://creativecommons.org/licenses/by/4.0/",
}


@lru_cache(maxsize=2)
def _bank(kind):
    field = "word" if kind == "words" else "phrase"
    rows, topics, credited = {}, {}, set()
    for line in (HERE / (kind + ".jsonl")).read_text(encoding="utf-8").splitlines():
        row = json.loads(line)
        key = row[field].lower()
        topics[key] = row.pop("_topic")
        if row.pop("_atlas", False):
            credited.add(key)
        rows[key] = row
    return rows, topics, credited


def words():
    return deepcopy(list(_bank("words")[0].values()))


def phrases():
    return deepcopy(list(_bank("phrases")[0].values()))


def topic(row):
    if "word" in row:
        return _bank("words")[1].get(row["word"].lower(), "")
    return _bank("phrases")[1].get(row["phrase"].lower(), "")


def enrich_word(v):
    enriched = deepcopy(v)
    word = _bank("words")[0].get(v["word"].lower())
    if word:
        for key in ("family", "contrast"):
            if word.get(key):
                enriched.setdefault(key, deepcopy(word[key]))
    return enriched


def enrich_phrase(p):
    enriched = deepcopy(p)
    original = _bank("phrases")[0].get(p["phrase"].lower())
    if original and original["example"] == p["example"]:
        for key in ("upgrade", "soundTip", "exampleZh"):
            if original.get(key):
                enriched.setdefault(key, deepcopy(original[key]))
    return enriched


def credits(rows):
    atlas = _bank("words")[2]
    if any(v.get("word", "").lower() in atlas for v in rows):
        return [dict(ATLAS)]
    return []
