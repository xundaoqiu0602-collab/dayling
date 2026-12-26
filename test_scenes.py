"""Offline quality gates for the authored scenario pool."""
import sys
import unittest
from collections import Counter
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
from scenes import CATEGORIES, SCENES, LAUNCH, scenes
from scenes.frames import DETAILS


class SceneTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.days = scenes()

    def test_diverse_topics(self):
        count = len(SCENES)
        self.assertGreaterEqual(count, 70)
        for field in ("id", "theme", "title", "issue", "task"):
            self.assertEqual(count, len({scene[field] for scene in SCENES}), field)
        by_category = Counter(scene["category"] for scene in SCENES)
        self.assertEqual(set(CATEGORIES), set(by_category))
        self.assertGreaterEqual(min(by_category.values()), 7)
        self.assertEqual(set(LAUNCH) | set(DETAILS), {s["id"] for s in SCENES})
        self.assertFalse(set(LAUNCH) & set(DETAILS))

    def test_progressive_listening(self):
        sentences = set()
        for day in self.days:
            with self.subTest(theme=day["theme"]):
                rows = day["listening"]
                self.assertEqual([r["level"] for r in rows], ["L1", "L2", "L3", "L4", "L5"])
                lengths = [len(r["text"].split()) for r in rows]
                self.assertEqual(lengths, sorted(set(lengths)))
                for row in rows:
                    self.assertTrue(row["zh"] and row["structure"] and row["keywords"])
                    self.assertIsNone(row["audio"])
                    self.assertNotIn(row["text"], sentences)
                    sentences.add(row["text"])
                    for phrase in row["keywords"]:
                        self.assertIn(phrase, row["text"].lower())

    def test_cross_module_recall(self):
        used = set()
        for day in self.days:
            with self.subTest(theme=day["theme"]):
                writing, speaking = day["writing"], day["speaking"]
                targets = [item["phrase"] for item in day["phrases"]]
                self.assertEqual(3, len(targets))
                self.assertEqual(targets, writing["targets"])
                self.assertEqual(targets, speaking["chunks"])
                if "IELTS" in writing["task"]:
                    self.assertTrue(60 <= len(writing["sample"].split()) <= 120)
                for item, sentence in zip(day["phrases"], day["listening"]):
                    phrase = item["phrase"]
                    self.assertNotIn(phrase, used)
                    used.add(phrase)
                    self.assertTrue(item["tip"] and item["soundTip"] and item["upgrade"]["basic"])
                    self.assertEqual(phrase, item["upgrade"]["advanced"])
                    self.assertEqual(sentence["text"], item["example"])
                    self.assertEqual(sentence["zh"], item["exampleZh"])
                    for text in (sentence["text"], speaking["sample"], writing["sample"]):
                        self.assertIn(phrase, text.lower())


if __name__ == "__main__":
    unittest.main()
