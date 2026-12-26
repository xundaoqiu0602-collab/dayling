"""Run from project root with python -m unittest discover -s tests -p 'test_daily*.py'."""
import json
import sys
import tempfile
import unittest
from datetime import timedelta
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
import daily_catalog as catalog
import daily_sources as sources
import inspiration
import sync_daily as sync


class DailyTests(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.root = Path(folder.name)
        self.data, self.cache = self.root / "data", self.root / "cache"

    def generate(self, offset, **options):
        day = sync.START + timedelta(days=offset)
        sync.generate(day, self.data, self.cache, **options)
        return sync.read(self.data / "days" / f"{day}.json")

    def check(self, day):
        self.assertTrue(12 <= len(day["vocab"]) <= 15)
        self.assertTrue(8 <= len(day["phrases"]) <= 10)
        self.assertEqual(set(sync.RATES), {s["level"] for s in day["listening"][:5]})
        terms = [v["word"] for v in day["vocab"]] + [v["phrase"] for v in day["phrases"]]
        self.assertEqual(len(terms), len(set(terms)))
        for target in day["writing"]["targets"]:
            self.assertIn(target, terms)
            self.assertIn(target, day["writing"]["sample"].lower())
        for item in day["listening"]:
            if item["audio"] and item["audio"].startswith("./"):
                self.assertTrue((self.root / item["audio"]).stat().st_size)

        roots = set()
        for v in day["vocab"]:
            self.assertTrue(2 <= len(v["family"]) <= 3)
            self.assertTrue(v["contrast"])
            family = {v["word"], *v["family"]}
            self.assertFalse(roots & family)
            roots.update(family)
        extra = day["extraPool"]
        self.assertTrue(3 <= len(extra["listening"]) <= 5)
        self.assertEqual(5, len(extra["phrases"]))
        cards = day["phrases"] + extra["phrases"]
        self.assertEqual(len(cards), len({row["phrase"].lower() for row in cards}))
        for row in cards:
            self.assertTrue(row["tip"] and row["soundTip"] and row["upgrade"]["basic"])
            self.assertTrue(row["upgrade"]["advanced"])
        for task in ("speaking", "writing"):
            for target in day["writing"]["targets"]:
                self.assertIn(target, day[task]["sample"].lower())
                self.assertTrue(any(target in s["text"].lower() for s in day["listening"]))

    def test_seven_topics_dec_jan_and_idempotence(self):
        with patch.object(sources, "fetch") as fetch:
            lessons = [self.generate(i, offline=True, no_sources=True) for i in [0, 5, 1, 4, 2, 3, 6]]
            for key in ("theme", "category", "sceneId"):
                self.assertEqual(len({d[key] for d in lessons}), 7)
            for day in lessons:
                self.check(day)
            (self.data / "used_history.json").write_text("bad JSON", encoding="utf-8")
            self.assertEqual(self.generate(4), lessons[3])
            fetch.assert_not_called()
        entries = sync.read(self.data / "manifest.json")
        history = sync.read(self.data / "used_history.json")
        dates = sorted(d["date"] for d in lessons)
        self.assertEqual([x["date"] for x in entries], dates)
        self.assertEqual(list(history["days"]), dates)
        for d in lessons:
            self.assertEqual(history["days"][d["date"]], catalog.record(d))
        self.assertEqual(len({v["word"] for d in lessons for v in d["vocab"]}), 7 * 12)

    def test_long_term_diversity_and_cross_module_repetition(self):
        records, themes, words, sentences = {}, set(), set(), set()
        self.assertGreaterEqual(len(catalog.SCENES), 60)
        self.assertEqual({s["id"] for s in catalog.SCENES}, set(catalog.HINTS))
        self.assertTrue(all(words <= catalog.local_words().keys() for words in catalog.HINTS.values()))
        for i in range(len(catalog.SCENES)):
            current = sync.START + timedelta(days=i)
            history = sync.History(current, records)
            scene = history.next_scene({})
            self.assertNotIn(scene["theme"], themes)
            themes.add(scene["theme"])
            lesson = sync.compose(scene, history, {}, {}, self.data)
            self.check(lesson)
            row = records[current.isoformat()] = catalog.record(lesson)
            self.assertTrue(set(row["words"]) & catalog.HINTS[scene["id"]] or i >= 10)
            self.assertFalse(words.intersection(row["words"]))
            words.update(row["words"])
            self.assertFalse(sentences.intersection(row["sentenceIds"][:5]))
            sentences.update(row["sentenceIds"][:5])
        current += timedelta(days=1)
        next_scene = sync.History(current, records).next_scene({})
        self.assertEqual(next_scene["id"], records[sync.START.isoformat()]["sceneId"])

    def test_enrich_existing_only_appends_optional_fields(self):
        date = "2026-12-26"
        path = self.data / "days" / (date + ".json")
        old = sync.read(sync.ROOT / "data" / "days" / path.name)
        for key in ("extraPool", "category"):
            old.pop(key, None)
        for row in old["vocab"] + old["phrases"]:
            for key in ("family", "contrast", "soundTip", "upgrade", "exampleZh"):
                row.pop(key, None)
        sync.write_json(path, old)
        sync.enrich_existing(self.data)
        result = sync.read(path)
        sync.enrich_existing(self.data)
        self.assertEqual(result, sync.read(path))
        for key in ("vocab", "phrases"):
            self.assertEqual(len(result[key]), len(old[key]))
            for a, b in zip(old[key], result[key]):
                self.assertEqual(a, {k: b[k] for k in a})
        for key in ("date", "title", "theme", "listening", "speaking", "writing"):
            self.assertEqual(result[key], old[key])
        self.assertEqual(5, len(result["extraPool"]["phrases"]))
        self.assertTrue(all("family" in v and "contrast" in v for v in result["vocab"]))
        self.assertTrue(all("soundTip" in p and "upgrade" in p for p in result["phrases"]))

    def test_mp3_and_srt_include_local_extra_pool(self):
        async def synthesize(text, level, dest):
            dest.write_bytes(b"audio" * 400)
            return [{"start": 0, "end": 1.43, "text": text}]

        with patch.object(sync, "synthesize", side_effect=synthesize) as engine:
            day = self.generate(2, no_sources=True)
            self.assertEqual(engine.call_count, 8)
            for i, s in enumerate(sync.all_sentences(day)):
                name = s["level"] if i < 5 else "extra" + str(i-4)
                self.assertEqual(s["audio"], f"./data/days/{day['date']}/audio/{name}.mp3")
                path = self.root / s["audio"]
                self.assertGreater(path.stat().st_size, 1024)
                self.assertIn(s["text"], path.with_suffix(".srt").read_text(encoding="utf-8"))
            dest = self.root / "L1.mp3"
            sync.reuse_recording(day["listening"][0], sync.START, self.data, dest)
            self.assertTrue(dest.exists())
            self.assertTrue(dest.with_suffix(".srt").exists())

    def test_cold_cache_inaccessible_sources_and_partial_tts(self):
        async def timeout(text, level, dest):
            dest.write_bytes(b"partial")
            raise TimeoutError()

        with patch.object(sources, "fetch", side_effect=TimeoutError()), \
             patch.object(sync, "synthesize", side_effect=timeout) as engine:
            day = self.generate(4)
            self.check(day)
            self.assertEqual(engine.call_count, 2)
            self.assertTrue(all(s["audio"] is None for s in sync.all_sentences(day)))
            self.assertFalse(list(self.data.rglob("*.mp3")))
            self.assertFalse(list(self.data.rglob("*.part")))

    def test_never_reuses_an_audio_for_different_text(self):
        sentence = dict(level="L1", text="This sentence has never been recorded.")
        dest = self.root / "L1.mp3"
        sync.reuse_recording(sentence, sync.START + timedelta(days=18), self.data, dest)
        self.assertFalse(dest.exists())

    def test_history_avoids_future_sentence_ids_and_prefers_licensed_audio(self):
        day = self.generate(0, offline=True, no_sources=True)
        record = catalog.record(day)
        record["sentenceIds"].extend(["tatoeba:3", catalog.sentence_id("Why is this old?")])
        history = sync.History(sync.START, {"2027-01-02": record})
        self.assertEqual(6, history.sentences["tatoeba:3"])

        def entry(i, text, audio=None):
            url = f"https://tatoeba.org/en/sentences/show/{i}"
            return (dict(text=text, audio=audio), [dict(url=url)])
        audio = "https://audio.tatoeba.org/sentences/eng/5.mp3"
        available = [entry(1, "A novel."), entry(2, "Another novel."),
                     entry(3, "Changed text, old ID.", audio), entry(4, "WHY is this old!", audio),
                     entry(5, "New text with audio.", audio)]
        catalog.add_tatoeba(day, history, {"sentences": available})
        extra = day["extraPool"]["listening"]
        self.assertEqual([s["text"] for s in extra[3:]], ["New text with audio.", "A novel."])
        self.assertIn("tatoeba:5", catalog.record(day)["sentenceIds"])

    def test_inspiration_stores_only_filtered_counts_and_falls_back(self):
        body = """<rss xmlns:content="urn:example"><channel><item>
           <title>Artificial intelligence</title><description>A robot can check the facts.</description>
           <content:encoded>Renewable energy. Do not copy this article.</content:encoded>
           </item></channel></rss>"""
        awl = "<td><a><b>analysis</b></a></td><td>1</td>"
        with patch.object(sources, "fetch", side_effect=lambda url, **kw:
                          awl if url == inspiration.FEEDS["awl"] else body):
            hints = inspiration.load_signals(self.cache, False)
        self.assertEqual(hints["robot"], 3)
        self.assertEqual(hints["check the facts"], 3)
        self.assertEqual(hints["analysis"], 1)
        self.assertNotIn("renewable", hints)
        for path in self.cache.glob("*"):
            self.assertTrue(all(type(v) is int for v in sync.read(path).values()))
            self.assertNotIn("article", path.read_text(encoding="utf-8"))
        with patch.object(sources, "fetch", side_effect=TimeoutError()) as request:
            self.assertEqual(inspiration.load_signals(self.cache, True), hints)
            request.assert_not_called()
            self.assertEqual(inspiration.load_signals(self.cache, False), hints)
            self.assertFalse(inspiration.load_signals(self.root / "empty", False))
        with self.assertRaises(ValueError):
            inspiration.feed_counts('<!DOCTYPE rss><rss/>', {"robot"})
        history = sync.History(sync.START, {})
        self.assertEqual(history.next_scene({"bus": 30})["query"], "bus")

    def test_verb_shapes_and_corrupt_network_do_not_poison_cache(self):
        path = self.root / "verbs.json"
        content = '[{"verb":"set","prep":"off","definition":"not copied"}]'
        path.write_text(content, encoding="utf-8")
        with patch.object(sources, "fetch", return_value="not JSON"):
            self.assertEqual(sources.cached(path, "", sources.verb_index, False), {"set off"})
        self.assertEqual(path.read_text(encoding="utf-8"), content)

    def test_cet_and_atlas_adapters(self):
        cet = {"word": "train", "uk": "treɪn", "translations": [{"translation": "火车", "type": "n"}],
               "phrases": [{"phrase": "take a train"}],
               "sentences": [{"sentence": "We take a train every day."}]}
        atlas = {"w": "travel", "us": "/ˈtrævəl/", "cefr": "B1",
                 "senses": [{"zh": "旅行", "pos": "v."}], "col": ["travel by bus｜乘车旅行"],
                 "ex": [{"en": "My parents travel by bus every weekend."}]}
        self.assertEqual(sources.vocab_rows(json.dumps(cet))[0]["word"], "train")
        self.assertEqual(sources.vocab_rows(json.dumps([atlas]), True)[0]["collocations"],
                         ["travel by bus"])

    def test_tatoeba_unambiguous_audio_and_direct_translations_only(self):
        audio = dict(author="A", license="CC BY 4.0", attribution_url="https://example.org/user")
        zh = dict(id=23, owner="B", lang="cmn", text="图书馆在公园旁边。", license="CC0 1.0",
                  is_direct=True, is_unapproved=False)
        s = dict(id=42, owner="C", lang="eng", text="The library is next to the park.",
                 license="CC BY 2.0 FR", is_unapproved=False, translations=[zh], audios=[audio])

        def parse():
            return sources.tatoeba_rows(json.dumps({"data": [s]}))

        item, credits = parse()[0]
        self.assertEqual(item["audio"], "https://audio.tatoeba.org/sentences/eng/42.mp3")
        self.assertEqual([c["author"] for c in credits], ["C", "B", "A"])
        s["audios"].append(dict(audio, license="CC BY-NC-ND 3.0"))
        self.assertEqual(parse(), [])
        s["audios"].pop(0)
        self.assertEqual(parse(), [])
        s["audios"] = []
        self.assertIsNone(parse()[0][0]["audio"])
        zh["is_direct"] = False
        self.assertEqual(parse(), [])
        zh["is_direct"] = True
        zh["license"] = "PROBLEM"
        self.assertEqual(parse(), [])


if __name__ == "__main__":
    unittest.main()
