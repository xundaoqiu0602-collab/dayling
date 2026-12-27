"""Offline regression checks for optional topic sources and their failure modes."""
import json
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
import inspiration
import sync_daily as sync


class InspirationTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)
        self.cache = self.root / "cache"
        self.cache.mkdir()

    def test_mixed_sources_and_article_exclusion(self):
        # One source times out, another sends invalid XML, two succeed.
        bbc = self.cache / "frequencies-bbc.json"
        bbc.write_text('{"budget": 3, "ignored": 9, "claim": true}', encoding="utf-8")
        (self.cache / "frequencies-science.json").write_text("[", encoding="utf-8")
        feeds = inspiration.FEEDS
        responses = {
            feeds["voa"]: """<feed xmlns="urn:atom"><entry>
                <title>Check the facts</title>
                <summary>Verify a &lt;b&gt;claim&lt;/b&gt;. Unpublished sentinel sentence.</summary>
                <content>budget budget</content><link>budget</link>
                </entry></feed>""",
            feeds["science"]: "<rss><item>",
            feeds["awl"]: """<td><a><b>Evidence</b></a></td><td>10</td>
                <td><a><b>budget</b></a></td><td>11</td>
                <td><a><b>irrelevant</b></a></td><td>1</td>""",
        }

        def fetch(url, **kwargs):
            if url == feeds["bbc"]:
                raise TimeoutError()
            return responses[url]

        terms = {"budget", "evidence", "claim", "check the facts"}
        with patch.object(inspiration, "term_index", return_value=terms), \
                patch.object(inspiration.daily_sources, "fetch", side_effect=fetch) as request:
            signals = inspiration.load_signals(self.cache, offline=False)
            self.assertEqual(signals, {"budget": 3, "evidence": 1, "claim": 1, "check the facts": 1})
            self.assertEqual({call.args[0] for call in request.call_args_list}, set(feeds.values()))
            for call in request.call_args_list:
                self.assertTrue(0 < call.kwargs["timeout"] <= call.kwargs["total"])
            request.reset_mock()
            self.assertEqual(inspiration.load_signals(self.cache, offline=True), signals)
            request.assert_not_called()
        self.assertEqual(json.loads((self.cache / "frequencies-voa.json").read_text("utf-8")),
                         {"claim": 1, "check the facts": 1})

    def test_rss_summary_and_article_limits(self):
        item = ("<item><title>Photo</title><description>" + " " * 360 +
                "claim</description><transcript>claim</transcript></item>")
        rss = "<rss><channel>" + item * 41 + "</channel></rss>"
        self.assertEqual(inspiration.feed_counts(rss, {"photo", "claim"}), {"photo": 40})

    def test_unwritable_cache_does_not_discard_live_counts(self):
        rss = "<rss><item><description>Visit the library.</description></item></rss>"
        with patch.object(inspiration.daily_sources, "fetch", return_value=rss), \
                patch.object(inspiration, "write_json", side_effect=OSError("read-only cache")):
            counts = inspiration.source_counts("science", self.cache, {"library"}, offline=False)
        self.assertEqual(counts, {"library": 1})
        self.assertFalse(list(self.cache.iterdir()))

    def test_inspiration_is_opt_in_and_respects_no_sources(self):
        with patch.object(inspiration, "load_signals", return_value={}) as signals, \
                patch.object(sync, "load_sources", return_value={}), \
                patch.object(inspiration.daily_sources, "fetch") as fetch:
            sync.generate(sync.START, self.root / "default", self.cache, offline=True)
            sync.generate(sync.START, self.root / "local", self.cache, no_sources=True,
                          no_tts=True, inspiration=True)
            signals.assert_not_called()
            sync.generate(sync.START, self.root / "cached", self.cache,
                          offline=True, inspiration=True)
            signals.assert_called_once_with(self.cache, True)
            fetch.assert_not_called()
