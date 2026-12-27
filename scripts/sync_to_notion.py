"""Optional course-only publishing. No third-party dependencies or secrets in the web app."""
import argparse
import datetime as dt
import json
import os
import sys
import urllib.error
import urllib.request
import uuid
from pathlib import Path

VERSION = "2025-09-03"  # Database containers with separately addressable data sources.
ROOT = Path(__file__).resolve().parents[1]


def rich(text):
    return [{"type": "text", "text": {"content": text}}]


def blocks(day):
    result = []

    def add(text, kind="paragraph"):
        # Keep each rich-text part comfortably below the API's per-part limit.
        for i in range(0, len(text), 900):
            content = {"rich_text": rich(text[i:i + 900])}
            if kind == "to_do":
                content["checked"] = False
            result.append({"object": "block", "type": kind, kind: content})

    add(f"{day['title']} · {day['recommendedLevel']} · CET-6 / IELTS")
    add("高频短语与搭配", "heading_2")
    for p in day["phrases"]:
        add(f"{p['phrase']}　{p['meaning']}\n{p['example']}\n{p['tip']}", "bulleted_list_item")
    add("核心词汇", "heading_2")
    for v in day["vocab"]:
        add(f"{v['word']} {v['phonetic']}　{v['meaning']}　{v['source']}\n"
            f"{v['example']}\n{' / '.join(v['collocations'])}", "bulleted_list_item")
    add("分级听力", "heading_2")
    for s in day["listening"]:
        add(f"{s['level']}　{s['text']}\n{s['zh']}\n{' / '.join(s['keywords'])}")
    s = day["speaking"]
    add(f"IELTS Speaking Part {s['part']}", "heading_2")
    add(s["topic"])
    add("\n".join(s["points"]))
    add(" / ".join(s["chunks"]))
    add(s["sample"])
    w = day["writing"]
    add("写作微练习", "heading_2")
    add(w["task"])
    add(" / ".join(w["targets"]))
    for item in w["checklist"]:
        add(item, "to_do")
    add(w["sample"])
    if day.get("sources"):
        add("资料与许可", "heading_2")
        for source in day["sources"]:
            add(" · ".join(source[k] for k in ("name", "author", "license", "url")))
    if len(result) > 100:
        raise ValueError("该课超过一次创建页面的 100 块限制，请拆分课程。")
    return result


def request(token, path, payload=None):
    body = None if payload is None else json.dumps(payload, ensure_ascii=False).encode("utf-8")
    req = urllib.request.Request(
        "https://api.notion.com/v1/" + path, data=body,
        headers={"Authorization": "Bearer " + token, "Notion-Version": VERSION,
                 "Content-Type": "application/json"},
    )
    with urllib.request.urlopen(req, timeout=25) as response:
        return json.load(response)


def publish(day, database_id, api, source_id=None):
    sources = api("databases/" + str(uuid.UUID(database_id)))["data_sources"]
    if source_id:
        sources = [s for s in sources if uuid.UUID(s["id"]) == uuid.UUID(source_id)]
    if len(sources) != 1:
        raise ValueError("请指定该数据库中唯一的 NOTION_DATA_SOURCE_ID，并检查连接权限。")
    sid = str(uuid.UUID(sources[0]["id"]))
    properties = api("data_sources/" + sid)["properties"]
    title = next((name for name, spec in properties.items() if spec["type"] == "title"), None)
    if not title:
        raise ValueError("数据源缺少标题属性。")
    prefix = "Dayling · " + day["date"] + " · "
    hits = api("data_sources/" + sid + "/query", {
        "filter": {"property": title, "title": {"starts_with": prefix}}, "page_size": 1,
    })
    if hits["results"]:
        return "已存在，保留原页面", hits["results"][0].get("url", "")
    page = api("pages", {
        "parent": {"type": "data_source_id", "data_source_id": sid},
        "properties": {title: {"title": rich(prefix + day["theme"])}},
        "children": blocks(day),
    })
    return "已创建", page.get("url", "")


def main():
    parser = argparse.ArgumentParser(description="将指定日期的只读课程创建为 Notion 页面。")
    parser.add_argument("lesson", help="YYYY-MM-DD 或 data/days/YYYY-MM-DD.json")
    parser.add_argument("--dry-run", action="store_true", help="仅检查课程，不联网")
    args = parser.parse_args()
    date = dt.date.fromisoformat(Path(args.lesson).stem).isoformat()
    file = ROOT / "data" / "days" / (date + ".json")
    day = json.loads(file.read_text(encoding="utf-8"))
    if day["date"] != date:
        raise ValueError("课程日期与文件名不一致。")
    if args.dry_run:
        print(date, day["theme"], len(blocks(day)), "个内容块，未联网")
        return
    token = os.getenv("NOTION_TOKEN")
    database_id = os.getenv("NOTION_DATABASE_ID")
    if not token or not database_id:
        raise ValueError("请通过环境变量设置 NOTION_TOKEN 和 NOTION_DATABASE_ID。")
    print(*publish(day, database_id, lambda *params: request(token, *params),
                   os.getenv("NOTION_DATA_SOURCE_ID")))


if __name__ == "__main__":
    try:
        main()
    except urllib.error.HTTPError as error:
        sys.exit(f"Notion 返回 HTTP {error.code}，请检查连接权限和数据库 ID，稍后重试。")
    except (OSError, KeyError, ValueError) as error:
        sys.exit(f"同步失败。{error}")
