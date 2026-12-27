"""Offline bank, P1 enrichments and example alignment."""
import json
from pathlib import Path
import re
import sys
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
import lexicon


class LexiconTests(unittest.TestCase):
    def test_integrity(self):
        categories = set("tech environment education work health transport media science society life".split())
        for name, rows, key, minimum in (("words", lexicon.words(), "word", 90 * 15),
                                          ("phrases", lexicon.phrases(), "phrase", 120)):
            self.assertGreaterEqual(len(rows), minimum)
            lines = (lexicon.HERE / f"{name}.jsonl").read_text(encoding="utf-8").splitlines()
            self.assertEqual(len(lines), len(rows), "Duplicate headword in offline bank")
            self.assertEqual({json.loads(line)[key] for line in lines}, {row[key] for row in rows})
            for row in rows:
                self.assertIn(lexicon.topic(row), categories)
                self.assertFalse(any(k.startswith("_") for k in row))
                self.assertRegex(row["example"], re.compile(r"\b" + re.escape(row[key]) + r"\b", re.I))
                self.assertTrue(row["meaning"].strip())
                if key == "phrase":
                    self.assertTrue(all(row[k].strip() for k in ("exampleZh", "soundTip", "tip")))
                    self.assertTrue(all(row["upgrade"][k].strip() for k in ("basic", "advanced")))
                    self.assertNotEqual(row["upgrade"]["basic"], row["upgrade"]["advanced"])
                else:
                    self.assertIn(row["source"], {"CET-6", "IELTS"})
                    self.assertTrue(row["contrast"].strip() and row["phonetic"].strip())
                    self.assertTrue(any(row[key].lower() in c.lower() for c in row["collocations"]))
                    self.assertIn(len(set(row["family"])), (2, 3))
                    self.assertNotIn(row[key], row["family"])
        self.assertIn("CC BY 4.0", lexicon.credits(lexicon.words())[0]["license"])

    def test_p1_enrichment_is_additive(self):
        word = {"word": "resident", "contrast": "保留原卡片提示"}
        improved = lexicon.enrich_word(word)
        self.assertIn("residence", improved["family"])
        self.assertNotIn("family", word)
        self.assertEqual(improved["contrast"], word["contrast"])
        improved["family"].clear()
        self.assertIn("residence", lexicon.enrich_word(word)["family"])

        phrase = {"phrase": "go for a walk", "example": "We go for a walk by the river after dinner."}
        complete = lexicon.enrich_phrase(phrase)
        self.assertIn("散步", complete["exampleZh"])
        self.assertIn("upgrade", complete)
        self.assertNotIn("exampleZh", phrase)
        # 同形异义或新语境不能直接套用旧例句的中译。
        changed = dict(phrase, example="I go for a walk at noon.")
        self.assertNotIn("exampleZh", lexicon.enrich_phrase(changed))
        self.assertEqual(lexicon.credits([word]), [])
