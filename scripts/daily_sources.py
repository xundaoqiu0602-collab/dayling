"""Small, independent public-source adapters. No downloaded content is executed."""
import json
import re
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from urllib.parse import quote, urlencode
from urllib.request import Request, urlopen

RAW = "https://raw.githubusercontent.com/"
CET = RAW + "KyleBing/english-vocabulary/master/"
ATLAS = RAW + "designfuchen/word-atlas/main/data/word-atlas.json"
VERBS = RAW + "little-brother/english-phrasal-verbs/master/verbs.json"
LICENSES = {
    "CC BY 2.0 FR": "https://creativecommons.org/licenses/by/2.0/fr/",
    "CC BY 3.0": "https://creativecommons.org/licenses/by/3.0/",
    "CC BY 4.0": "https://creativecommons.org/licenses/by/4.0/",
    "CC0 1.0": "https://creativecommons.org/publicdomain/zero/1.0/",
}
LIMIT = 16 * 1024 * 1024


def clean(value, limit=220):
    if not isinstance(value, str) or len(value) > limit or re.search(r"[<>\x00-\x1f]", value):
        return ""
    return value.strip()


def fetch(url, *, limit=LIMIT, timeout=15, total=80):
    request = Request(url, headers={"User-Agent": "Dayling/1.5 (English study course sync)"})
    deadline = time.monotonic() + total
    body = bytearray()
    with urlopen(request, timeout=timeout) as response:
        while chunk := response.read1(65536):
            body.extend(chunk)
            if len(body) > limit or time.monotonic() > deadline:
                raise ValueError("来源过大或下载超时")
        if response.headers.get("Content-Length") and len(body) != int(response.headers["Content-Length"]):
            raise ValueError("来源未下载完整")
    return body.decode("utf-8-sig")


def cached(path, url, parse, offline):
    """Replace a good cache only after a complete response passes the adapter."""
    for online in ([False] if offline else [True, False]):
        try:
            if online:
                raw = fetch(url)
            else:
                if not path.is_file() or path.stat().st_size > LIMIT:
                    break
                raw = path.read_text(encoding="utf-8")
            rows = parse(raw)
            if not rows:
                raise ValueError("无可用授权条目或数据格式变更")
            if online:
                try:
                    path.parent.mkdir(parents=True, exist_ok=True)
                    part = path.with_suffix(".part")
                    part.write_text(raw, encoding="utf-8")
                    part.replace(path)
                except OSError:
                    print(path.name, "缓存写入失败，仍使用本次结果")
            print(path.name, "联网" if online else "本地缓存", len(rows))
            return rows
        except Exception as exc:  # Network, upstream schema and stale cache fail independently.
            print(path.name, "不可用", type(exc).__name__)
    return []


def vocab_rows(raw, atlas=False):
    rows = json.loads(raw) if atlas else (json.loads(s) for s in raw.splitlines() if s.strip())
    output = {}
    for row in rows:
        try:
            word = clean(row["w" if atlas else "word"])
            if not re.fullmatch("[a-z]{4,15}", word):
                continue
            phonetic = clean(row.get("uk") or row.get("us"), 60).strip("/")
            if atlas:
                if row.get("cefr") not in {"B1", "B2", "C1"}:
                    continue
                sense = row["senses"][0]
                meaning, pos = clean(sense["zh"]), clean(sense["pos"], 15)
                examples = [clean(ex["en"]) for ex in row["ex"]]
                cols = [clean(c).split("｜")[0] for c in row["col"]]
            else:
                sense = row["translations"][0]
                meaning, pos = clean(sense["translation"]), clean(sense["type"], 15)
                examples = [clean(ex["sentence"]) for ex in row["sentences"]]
                cols = [clean(c["phrase"]) for c in row["phrases"]]
            pattern = re.compile(r"\b" + word + r"\b", re.I)
            collocations = list(dict.fromkeys(c for c in cols if pattern.search(c)))[:3]
            example = next((ex for ex in examples if 5 <= len(ex.split()) <= 24
                            and pattern.search(ex) and ex[0].isupper() and ex[-1] in ".!?"), "")
            if not (re.search(r"[\u4e00-\u9fff]", meaning) and phonetic and example and collocations):
                continue
            output[word] = dict(word=word, phonetic=f"/{phonetic}/",
                                meaning=(pos.rstrip(".") + ". " if pos else "") + meaning,
                                example=example, collocations=collocations,
                                source="IELTS" if atlas else "CET-6")
        except (KeyError, IndexError, TypeError, AttributeError):
            continue
    return list(output.values())


def verb_index(raw):
    # The upstream repository has no explicit redistribution licence. Match public
    # word forms only. Definitions, examples and usage notes remain Dayling's own.
    return {f"{x['verb']} {x['prep']}".lower() for x in json.loads(raw)
            if isinstance(x, dict) and x.get("verb") and x.get("prep")}


def notice(raw):
    if "BSD 3-Clause License" in raw and "KyleBing" in raw and "DISCLAIMED" in raw:
        return raw
    return ""


def credit(name, author, url, license_name):
    return {"name": name, "author": author, "url": url,
            "license": license_name + " " + LICENSES.get(license_name, "")}


def approved(sentence, lang):
    return (isinstance(sentence, dict) and sentence.get("lang") == lang
            and type(sentence.get("id")) is int and sentence["id"] > 0
            and sentence.get("is_unapproved") is False and clean(sentence.get("owner"), 80)
            and sentence.get("license") in ("CC BY 2.0 FR", "CC0 1.0")
            and clean(sentence.get("text"), 420))


def tatoeba_rows(raw):
    candidates = []
    for s in json.loads(raw)["data"]:
        if not approved(s, "eng"):
            continue
        translation = next((t for t in s["translations"] if approved(t, "cmn")
                            and t.get("is_direct") and t.get("script") != "Hant"), None)
        if not translation:
            continue
        text = s["text"]
        words = re.findall(r"[A-Za-z]+(?:['’][A-Za-z]+)*", text)
        if not 5 <= len(words) <= 32 or not re.search(r"[\u4e00-\u9fff]", translation["text"]):
            continue
        # The static sentence URL is not tied to a particular recording ID.
        # Never guess which recording a multi-version endpoint will serve.
        audios = s.get("audios", [])
        if not isinstance(audios, list) or len(audios) > 1:
            continue
        sources = [credit("Tatoeba " + label + " #" + str(item["id"]), item["owner"],
                          f"https://tatoeba.org/en/sentences/show/{item['id']}", item["license"])
                   for label, item in [("原文", s), ("译文", translation)]]
        audio_url = None
        if audios:
            audio = audios[0]
            # v1 currently returns license; older documentation spells it licence.
            license_name = audio.get("license") or audio.get("licence")
            attribution = clean(audio.get("attribution_url"), 300)
            author = clean(audio.get("author"), 80)
            if license_name not in LICENSES or not author or not re.fullmatch(r"https://[\w./%-]+", attribution):
                continue
            audio_url = f"https://audio.tatoeba.org/sentences/eng/{s['id']}.mp3"
            sources.append(credit("Tatoeba 音频 #" + str(s["id"]), author, attribution, license_name))

        level = 1 + sum(len(words) > boundary for boundary in (8, 13, 19, 25))
        # Pick two separate gaps in sentence order. Avoid duplicate words.
        stop = {"that", "they", "them", "there", "were", "have", "this", "these",
                "those", "will", "with", "from", "many", "some", "when", "would"}
        unique = [w for w in words if len(w) >= 4 and words.count(w) == 1 and w.lower() not in stop]
        if not unique:
            continue
        item = dict(level=f"L{level}", text=text, zh=translation["text"],
                    keywords=unique[:2], audio=audio_url)
        candidates.append((item, sources))
    return candidates


def load_sources(cache: Path, query: str, offline: bool):
    params = {"lang": "eng", "include": "audios", "trans:lang": "cmn",
              "trans:is_direct": "yes", "is_unapproved": "no", "is_orphan": "no",
              "limit": 40, "q": query, "sort": "random", "word_count": "5-32"}
    api = "https://api.tatoeba.org/v1/sentences?"
    sources = {
        "cet": ("cet.jsonl", CET + quote("full_line_jsonl/sentence/正序/六级.jsonl"), vocab_rows),
        "notice": ("license.txt", CET + "LICENSE", notice),
        "atlas": ("words.json", ATLAS, lambda raw: vocab_rows(raw, True)),
        "verbs": ("verbs.json", VERBS, verb_index),
        "sentences": (query + ".json", api + urlencode(params), tatoeba_rows),
    }
    with ThreadPoolExecutor(max_workers=len(sources)) as pool:
        jobs = {k: pool.submit(cached, cache / file, url, parse, offline)
                for k, (file, url, parse) in sources.items()}
        return {k: job.result() for k, job in jobs.items()}
