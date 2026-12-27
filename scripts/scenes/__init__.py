"""Original bilingual micro-scenarios. The three action lines are shared by
the listening passage, phrase cards, oral response and writing task.
Each file holds one scenario per category. Stable IDs do not depend on dates.
"""
from pathlib import Path
import re

from .frames import materials

CATEGORIES = ("tech", "environment", "education", "work", "health",
              "transport", "media", "science", "society", "life")


def _read():
    for path in sorted(Path(__file__).parent.glob("week*.txt")):
        week = int(path.stem[4:])
        for i, block in enumerate(path.read_text(encoding="utf-8").strip().split("\n\n")):
            head, *lines = block.splitlines()
            theme, title, query, task, zh, issue, reason = head.split("|")
            actions = [line.split("|") for line in lines]
            if len(actions) != 3 or any(len(a) != 4 for a in actions):
                raise ValueError(f"Bad phrase row in {theme}")
            yield dict(id=f"{CATEGORIES[i]}{week:02d}", category=CATEGORIES[i],
                       theme=theme, title=title, query=query, task=task, zh=zh,
                       issue=issue, reason=reason, actions=actions, index=(week-1)*10+i)


SCENES = list(_read())
LAUNCH = {}
for path in Path(__file__).parent.glob("launch*.txt"):
    for block in path.read_text(encoding="utf-8").strip().split("\n\n"):
        key, *lines = block.splitlines()
        LAUNCH[key] = [line.split("|") for line in lines]


def sound(phrase):
    words = phrase.split()
    for word, weak in (("to", "tə"), ("for", "fə"), ("and", "ən"), ("of", "əv"),
                       ("a", "ə"), ("the", "ðə"), ("an", "ən"), ("my", "mə")):
        if word in words:
            idx = words.index(word)
            if word == "the" and idx + 1 < len(words) and words[idx + 1][0] in "aeiou":
                return f"元音前的 the 常读 /ði/，注意它与 {words[idx+1]} 连在一起。"
            return f"非重读的 {word} 可弱读为 /{weak}/。慢放时先听清它，再连读整组。"
    for x, y in zip(words, words[1:]):
        if x[-1] in "bdgklmnprstvz" and y[0] in "aeiou":
            return f"试把 {x} 的尾辅音接到 {y} 的起始元音上，听辨 {x}‿{y} 的边界。"
    return f"跟读 {phrase} 时先抓住 {words[-1]} 的重读音节，回放确认没有在 {words[0]} 后插入额外元音。"


def _sentence(level, text, zh, phrase, structure):
    # A word-length proxy highlights potentially unfamiliar terms for preview.
    words = list(dict.fromkeys(re.findall(r"[a-z]+", text.lower())))
    hard = [w for w in words if len(w) >= 6]
    return dict(level=f"L{level}", text=text, zh=zh, keywords=[phrase], audio=None,
                structure=structure, newWords=sorted(hard, key=len, reverse=True)[:level-1])


def build_scene(scene):
    n = scene["index"]
    items = scene["actions"]
    targets = [x[0] for x in items]
    A, B, C = [x[1] for x in items]
    zh = scene["zh"]
    if scene["id"] in LAUNCH:
        lines = LAUNCH[scene["id"]]
        sentences, oral, written = lines[:5], lines[5], lines[6]
    else:
        sentences, oral, written = materials(scene, targets)
    listening = [_sentence(i + 1, text, translation,
                           next(p for p in targets if p in text.lower()), note)
                 for i, (text, translation, note) in enumerate(sentences)]
    cards = [dict(phrase=p, meaning=m, tip=tip, soundTip=sound(p),
                  example=s["text"], exampleZh=s["zh"],
                  upgrade={"basic":basic,"advanced":p},
                  kind="短语动词" if p.split()[1] in {"in","out","on","off","away","up","down","through","back"} else "搭配")
             for (p, m, basic, tip), s in zip(items, listening)]
    part, topic, sample = oral
    speaking = dict(part=int(part), topic=topic, sample=sample, chunks=targets,
                    points=[f"说清{zh}的背景", f"解释为什么要{A}并{B}", f"举例说明怎样{C}"])
    task_text, model = written
    writing = dict(task=task_text, sample=model, targets=targets,
                   checklist=["完整回应任务并交代具体情境", "用连接词交代步骤、对比或原因",
                              "三个目标词块都自然融入句子", "核对主谓一致、时态与单复数"])
    return dict(theme=scene["theme"], title=scene["title"], recommendedLevel=("L2","L1","L3")[n%3],
                phrases=cards, listening=listening, speaking=speaking, writing=writing)


def scenes():
    return [build_scene(s) for s in SCENES]
