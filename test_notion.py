import json
import unittest
from scripts.sync_to_notion import ROOT, blocks, publish

SAMPLE = json.loads((ROOT / "data/days/2026-12-26.json").read_text(encoding="utf-8"))
DB = "01234567-89ab-cdef-0123-456789abcdef"
DS = "11111111-2222-3333-4444-555555555555"


class NotionTest(unittest.TestCase):
    def test_mock_api_and_idempotent_skip(self):
        created = []

        def mock(path, body=None):
            if path == "databases/" + DB:
                return {"data_sources": [{"id": DS}]}
            if path == "data_sources/" + DS:
                return {"properties": {"名称": {"type": "title"}}}
            if path == "data_sources/" + DS + "/query":
                self.assertEqual(body["filter"]["property"], "名称")
                self.assertIn(SAMPLE["date"], body["filter"]["title"]["starts_with"])
                return {"results": created}
            self.assertEqual(path, "pages")
            self.assertEqual(body["parent"]["data_source_id"], DS)
            self.assertIn("名称", body["properties"])
            created.append(body)
            return {"url": "ok"}

        self.assertEqual(publish(SAMPLE, DB, mock)[0], "已创建")
        self.assertIn("保留", publish(SAMPLE, DB, mock)[0])
        self.assertEqual(len(created), 1)
        self.assertEqual(sum(b["type"] == "to_do" for b in blocks(SAMPLE)), 4)

    def test_ambiguous_database_never_writes(self):
        with self.assertRaises(ValueError):
            publish(SAMPLE, DB, lambda path: {"data_sources": [{"id": DS}, {"id": DB}]})
