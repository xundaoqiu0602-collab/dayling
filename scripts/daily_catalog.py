"""Date-aware curriculum selection. Only public course material goes into this index."""
import hashlib
import json
import random
import re
from datetime import date
from functools import lru_cache
from pathlib import Path

import lexicon
from scenes import SCENES, build_scene

START = date(2026, 12, 27)
WINDOW = 75
HINTS = {scene: set(words) for scene, *words in (
    line.split() for line in Path(__file__).with_name("vocabulary_hints.txt").read_text(encoding="utf-8").splitlines()
    if line.strip())}
INDEX_KEYS = ("date", "title", "theme", "recommendedLevel")
TOKEN = re.compile(r"[a-z]+(?:'[a-z]+)?")
OLD_CATEGORIES = dict(zip(("城市公园", "线上课程", "合租生活", "社区志愿服务", "专注学习", "减少食物浪费", "城市通勤"),
                          ("environment", "education", "life", "society", "education", "environment", "transport")))


def read(path):
    return json.loads(path.read_text(encoding="utf-8"))


def publish(path, content):
    path.parent.mkdir(parents=True, exist_ok=True)
    if path.is_file() and path.read_text(encoding="utf-8") == content:
        return
    tmp = path.with_suffix(".part")
    tmp.write_text(content, encoding="utf-8")
    tmp.replace(path)


def write_json(path, data):
    publish(path, json.dumps(data, ensure_ascii=False, indent=2) + "\n")


def sentence_id(text):
    normalized = " ".join(TOKEN.findall(text.replace("’", "'").lower()))
    return hashlib.sha256(normalized.encode()).hexdigest()[:20]


def all_sentences(day):
    return day["listening"] + day.get("extraPool", {}).get("listening", [])


def record(day):
    extra = day.get("extraPool", {})
    ids = [sentence_id(s["text"]) for s in all_sentences(day)]
    for source in day.get("sources", []):
        ref = re.search(r"tatoeba\.org/en/sentences/show/(\d+)", source["url"])
        if ref:
            ids.append("tatoeba:" + ref[1])
    return dict(theme=day["theme"], sceneId=day.get("sceneId", ""),
                category=day.get("category", OLD_CATEGORIES.get(day["theme"], "")),
                words=[v["word"].lower() for v in day["vocab"]],
                phrases=[p["phrase"].lower() for p in day["phrases"] + extra.get("phrases", [])],
                sentenceIds=ids)


def scan(data):
    # Rebuild from the read-only lesson files, so a lost, corrupt or stale history
    # never makes a rerun overwrite a previously published lesson.
    entries, days = [], {}
    for path in sorted((data / "days").glob("????-??-??.json")):
        day = read(path)
        if day["date"] != path.stem:
            raise ValueError("课程文件与日期不符 " + path.name)
        date.fromisoformat(path.stem)
        entries.append({key: day[key] for key in INDEX_KEYS})
        days[path.stem] = record(day)
    return entries, days


def manifest(data):
    entries, days = scan(data)
    write_json(data / "used_history.json", dict(version=1, windowDays=WINDOW, days=days))
    write_json(data / "manifest.json", entries)


class History:
    def __init__(self, when, records):
        self.when = when
        self.rng = random.Random(when.isoformat())
        self.words, self.phrases, self.sentences = {}, {}, {}
        self.themes, self.scenes, self.categories = {}, {}, {}
        for key, row in records.items():
            distance = abs((date.fromisoformat(key) - when).days)
            if not distance:
                continue
            for table, values in ((self.words, row["words"]), (self.phrases, row["phrases"]),
                                  (self.sentences, row["sentenceIds"]), (self.themes, [row["theme"]]),
                                  (self.scenes, [row["sceneId"]]), (self.categories, [row["category"]])):
                for value in values:
                    table[value] = min(distance, table.get(value, distance))

    def pick(self, rows, score, count):
        rows = list(rows)
        self.rng.shuffle(rows)
        rows.sort(key=score, reverse=True)
        if len(rows) < count:
            raise ValueError(f"本地课程库不足，需要 {count} 条，只剩 {len(rows)} 条")
        return rows[:count]

    def next_scene(self, signals):
        def rank(scene):
            age = min(self.scenes.get(scene["id"], 10**6), self.themes.get(scene["theme"], 10**6))
            category = self.categories.get(scene["category"], 10**6)
            return (age, min(10, category), signals.get(scene["query"].lower(), 0),
                    -scene["index"])
        return self.pick(SCENES, rank, 1)[0]


def topics(day):
    text = " ".join([day["title"], *(s["text"] for s in day["listening"]),
                     *day["writing"]["targets"]]).lower()
    return {w for w in TOKEN.findall(text) if len(w) >= 5 and w not in {
        "about", "while", "since", "always", "could", "would", "which", "first", "often",
        "rather", "people", "where", "their", "these", "there", "before", "should", "other",
        "given", "particularly", "effort", "helps", "makes", "whenever", "especially"}}


@lru_cache(maxsize=1)
def local_words():
    # These are immutable candidates. Always copy selected rows before editing.
    return {r["word"].lower(): r for r in lexicon.words()
            if len(r.get("family", [])) >= 2 and r.get("contrast")}


def select_vocab(day, history, sources, signals, data):
    bank = local_words()
    cet = {v["word"]: v for v in sources.get("cet", [])} if sources.get("notice") else {}
    atlas = {v["word"]: v for v in sources.get("atlas", [])}
    context = topics(day)
    preferred = HINTS.get(day["sceneId"], set())
    used = {x["phrase"].lower() for x in day["phrases"] + day.get("extraPool", {}).get("phrases", [])}
    candidates = [v for word, v in bank.items() if word not in used]

    def rank(v):
        word = v["word"].lower()
        age = history.words.get(word, 10**6)
        related = set(TOKEN.findall(" ".join([v["example"], *v["collocations"]]).lower()))
        match = (5 * (word in context) + 3 * (lexicon.topic(v) == day["category"]) +
                 2 * min(2, len(related & context)) +
                 min(2, signals.get(word, 0)))
        return (min(age, WINDOW), word in preferred, match, age == 10**6, word in cet or word in atlas)

    grouped = {exam: [x for x in candidates if x["source"] == exam]
               for exam in ("CET-6", "IELTS")}
    chosen, families = [], set()

    def take(rows, count):
        if not count:
            return
        for row in history.pick(rows, rank, len(rows)):
            family = {row["word"], *row["family"]}
            if family & families:
                continue
            chosen.append(row)
            families.update(family)
            count -= 1
            if not count:
                return

    for rows in grouped.values():
        fresh = [r for r in rows if history.words.get(r["word"].lower(), WINDOW) >= WINDOW]
        take(fresh, 6)
    if len(chosen) < 12:
        take([x for x in candidates if x not in chosen], 12 - len(chosen))
    output, used_cet = [], []
    for v in chosen:
        word = v["word"]
        # Keep tailored examples. For fallback cards, require a matching first
        # Chinese sense as well as a matching lemma and grammatical category.
        upstream = cet.get(word) if v["source"] == "CET-6" else atlas.get(word)
        sense = re.split("[，；、/;]", v["meaning"], maxsplit=1)[0].strip()
        if word not in preferred and upstream and upstream["meaning"].startswith(sense):
            v = {**v, "example": upstream["example"], "collocations": upstream["collocations"]}
            if v["source"] == "CET-6":
                used_cet.append(word)
        output.append(v)
    day["vocab"] = output
    if used_cet:
        publish(data / "licenses" / "KyleBing.txt", sources["notice"])
        day.setdefault("sources", []).append(dict(
            name="六级词库 · 搭配与例句 " + ", ".join(used_cet), author="KyleBing",
            url="https://github.com/KyleBing/english-vocabulary",
            license="BSD-3-Clause · data/licenses/KyleBing.txt"))


def phrase_pool(day, history, sources, signals, count):
    excluded = {x["phrase"].lower() for x in day["phrases"]} | {x["word"].lower() for x in day["vocab"]}
    context = topics(day)
    verbs = sources.get("verbs", set())

    def rank(p):
        key = p["phrase"].lower()
        age = history.phrases.get(key, 10**6)
        match = (2 * (lexicon.topic(p) == day["category"]) +
                 len(context & set(key.split())) + int(key in verbs) + min(2, signals.get(key, 0)))
        return (min(age, WINDOW), match)

    available = [p for p in lexicon.phrases() if p.get("exampleZh") and p["phrase"].lower() not in excluded]
    selected = history.pick(available, rank, count)
    if any(p["phrase"].lower() in verbs for p in selected):
        day.setdefault("sources", []).append(dict(
            name="短语动词词形核对", author="little-brother",
            url="https://github.com/little-brother/english-phrasal-verbs",
            license="仅比对词形，释义与例句由 Dayling 编写"))
    return selected


def add_pool(day, history, sources, signals, *, complete_main=True):
    need = max(0, 8 - len(day["phrases"])) if complete_main else 0
    selected = phrase_pool(day, history, sources, signals, need + 5)
    day["phrases"].extend(selected[:need])
    extra = selected[need:]
    # The English examples and their Chinese translations are authored in pairs.
    extra.sort(key=lambda p: history.sentences.get(sentence_id(p["example"]), 10**6), reverse=True)
    listening = []
    for p in extra[:3]:
        length = len(TOKEN.findall(p["example"].lower()))
        level = 1 + sum(length > n for n in (8, 13, 19, 25))
        listening.append(dict(level=f"L{level}", text=p["example"], zh=p["exampleZh"],
                              keywords=[p["phrase"]], audio=None))
    day["extraPool"] = dict(listening=listening, phrases=extra)


def add_tatoeba(day, history, sources):
    used = set(record(day)["sentenceIds"])
    rows = sorted(sources.get("sentences", []), key=lambda row: not row[0]["audio"])
    for sentence, refs in rows:
        ids = [sentence_id(sentence["text"]), "tatoeba:" + refs[0]["url"].split("/")[-1]]
        if not any(i in used or history.sentences.get(i, WINDOW) < WINDOW for i in ids):
            destination = day["extraPool"]["listening"]
            destination.append(sentence)
            credits = day.setdefault("sources", [])
            credits.extend(r for r in refs if r not in credits)
            used.update(ids)
            if len(destination) >= 5:
                break


def credit(day):
    refs = day.setdefault("sources", [])
    for item in lexicon.credits(day["vocab"]):
        if item not in refs:
            refs.append(item)
    if not refs:
        day.pop("sources")


def enrich_existing(data):
    """Explicit local migration. Neither personal progress nor audio is touched."""
    _, records = scan(data)
    for key in list(records):
        path = data / "days" / (key + ".json")
        lesson = read(path)
        lesson["vocab"] = [lexicon.enrich_word(v) for v in lesson["vocab"]]
        lesson["phrases"] = [lexicon.enrich_phrase(p) for p in lesson["phrases"]]
        lesson.setdefault("category", OLD_CATEGORIES.get(lesson["theme"], "life"))
        if "extraPool" not in lesson:
            add_pool(lesson, History(date.fromisoformat(key), records), {}, {}, complete_main=False)
        credit(lesson)
        records[key] = record(lesson)
        write_json(path, lesson)
    manifest(data)


def compose(scene, history, sources, signals, data):
    lesson = build_scene(scene)
    lesson.update(date=history.when.isoformat(), sceneId=scene["id"], category=scene["category"])
    select_vocab(lesson, history, sources, signals, data)
    add_pool(lesson, history, sources, signals)
    add_tatoeba(lesson, history, sources)
    credit(lesson)
    return lesson
