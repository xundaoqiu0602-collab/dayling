"""Generate a self-contained, dated Dayling lesson without an application server."""
import argparse
import asyncio
import re
import shutil
import tempfile
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

from daily_sources import load_sources

from daily_catalog import History, START, all_sentences, compose, enrich_existing, manifest, read, scan, write_json

ROOT = Path(__file__).resolve().parents[1]
RATES = {"L1": "-20%", "L2": "-10%", "L3": "+0%", "L4": "+5%", "L5": "+10%"}


async def synthesize(text, level, dest):
    import edge_tts

    voice = edge_tts.Communicate(text, "en-US-JennyNeural", rate=RATES[level],
                                 connect_timeout=6, receive_timeout=10, max_retries=0)
    cues = []
    with dest.open("wb") as output:
        async for chunk in voice.stream():
            if chunk["type"] == "audio":
                output.write(chunk["data"])
            elif chunk["type"] == "SentenceBoundary" and chunk["duration"] > 0:
                cues.append(dict(start=chunk["offset"] / 10_000_000,
                                 end=(chunk["offset"] + chunk["duration"]) / 10_000_000,
                                 text=chunk["text"]))
    if dest.stat().st_size < 1024:
        raise ValueError("未得到有效音频")
    return cues


def timestamp(seconds):
    minutes, remainder = divmod(round(seconds * 1000), 60000)
    h, m = divmod(minutes, 60)
    return f"{h:02d}:{m:02d}:{remainder // 1000:02d},{remainder % 1000:03d}"


def reuse_recording(sentence, when, data, dest):
    """Only accept equal plaintext, level and a known local filename."""
    for path in sorted((data / "days").glob("????-??-??.json"), reverse=True):
        expected = f"./data/days/{path.stem}/audio/{dest.name}"
        source = path.parent / path.stem / "audio" / dest.name
        if not source.is_file() or not source.stat().st_size:
            continue
        for old in all_sentences(read(path)):
            if (old["text"] == sentence["text"] and old["level"] == sentence["level"]
                    and old["audio"] == expected):
                shutil.copyfile(source, dest)
                if old.get("subtitles"):
                    sentence["subtitles"] = old["subtitles"]
                    srt = source.with_suffix(".srt")
                    if srt.is_file():
                        shutil.copyfile(srt, dest.with_suffix(".srt"))
                return


async def audio_files(lesson, when, data, tts):
    day = lesson["date"]
    target = data / "days" / day / "audio"
    failures = 0
    # Only trusted, first-party template sentences go to the TTS service.
    with tempfile.TemporaryDirectory(dir=data / "days") as temp:
        tracks = [(s["level"], s) for s in lesson["listening"][:5]]
        tracks.extend((f"extra{i}", s) for i, s in enumerate(lesson["extraPool"]["listening"][:3], 1))
        for track, sentence in tracks:
            level = sentence["level"]
            if level not in RATES:
                raise ValueError("听力等级不合法")
            mp3 = Path(temp) / (track + ".mp3")
            sentence["audio"] = None
            sentence.pop("subtitles", None)
            if tts and failures < 2:
                try:
                    cues = await asyncio.wait_for(synthesize(sentence["text"], level, mp3), timeout=24)
                    if cues:
                        sentence["subtitles"] = cues
                        srt = "\n".join(f"{n}\n{timestamp(c['start'])} --> {timestamp(c['end'])}\n{c['text']}\n"
                                        for n, c in enumerate(cues, 1))
                        mp3.with_suffix(".srt").write_text(srt, encoding="utf-8")
                    failures = 0
                except Exception as exc:
                    print(level, "TTS 不可用，尝试原课音频或浏览器朗读", type(exc).__name__)
                    mp3.unlink(missing_ok=True)
                    sentence.pop("subtitles", None)
                    failures += 1
            if not mp3.exists():
                reuse_recording(sentence, when, data, mp3)
            if mp3.is_file():
                sentence["audio"] = f"./data/days/{day}/audio/{mp3.name}"
        for file in Path(temp).iterdir():
            target.mkdir(parents=True, exist_ok=True)
            file.replace(target / file.name)


def generate(when, data, cache, offline=False, no_tts=False, no_sources=False, inspiration=False):
    day = when.isoformat()
    output = data / "days" / (day + ".json")
    output.parent.mkdir(parents=True, exist_ok=True)
    if output.exists():
        manifest(data)
        print(day, "已有课程，保留原文和音频")
        return
    history = History(when, scan(data)[1])
    signals = {}
    if inspiration and not no_sources:
        from inspiration import load_signals
        signals = load_signals(cache, offline)
    scene = history.next_scene(signals)
    sources = {} if no_sources else load_sources(cache, scene["query"], offline)
    lesson = compose(scene, history, sources, signals, data)
    samples = " ".join([s["text"] for s in lesson["listening"]] +
                       [lesson["speaking"]["sample"], lesson["writing"]["sample"]]).lower()
    if sum(row["phrase"].lower() in samples for row in lesson["phrases"]) < 3:
        raise ValueError("听说写的直接复现词块少于三个")
    if not (12 <= len(lesson["vocab"]) <= 15 and 8 <= len(lesson["phrases"]) <= 10):
        raise ValueError("每日词汇或短语数量不符合正式课标准")
    if {s["level"] for s in lesson["listening"][:5]} != set(RATES):
        raise ValueError("主课缺少分级听力")
    asyncio.run(audio_files(lesson, when, data, not (offline or no_tts)))
    write_json(output, lesson)
    manifest(data)
    print(day, lesson["theme"], len(lesson["vocab"]), "词", len(lesson["phrases"]), "短语",
          len(lesson["listening"]), "句，主课音频",
          sum(bool(s["audio"]) for s in lesson["listening"][:5]), "/ 5")


def parse_date(value):
    if not re.fullmatch(r"\d{4}-\d{2}-\d{2}", value):
        raise argparse.ArgumentTypeError("日期请使用 YYYY-MM-DD")
    return date.fromisoformat(value)


def main():
    tomorrow = datetime.now(timezone(timedelta(hours=8))).date() + timedelta(days=1)
    parser = argparse.ArgumentParser(description="生成 Dayling 每日课程，默认北京时间次日")
    parser.add_argument("--date", type=parse_date, default=tomorrow)
    parser.add_argument("--data-dir", type=Path, default=ROOT / "data")
    parser.add_argument("--cache-dir", type=Path, default=ROOT / ".cache" / "dayling")
    parser.add_argument("--offline", action="store_true", help="仅读缓存与本地场景、词库，禁用联网合成")
    parser.add_argument("--no-tts", action="store_true", help="不调用 edge-tts")
    parser.add_argument("--no-sources", action="store_true", help="只用本地场景和词库，跳过外部语料及缓存")
    parser.add_argument("--enrich-existing", action="store_true", help="仅补齐旧课程的词卡详情和加练池")
    parser.add_argument("--inspiration", action="store_true", help="启用 BBC、VOA、科普新闻与学术词频")
    args = parser.parse_args()
    if args.enrich_existing:
        enrich_existing(args.data_dir)
        return
    generate(args.date, args.data_dir, args.cache_dir, args.offline, args.no_tts, args.no_sources, args.inspiration)


if __name__ == "__main__":
    main()
