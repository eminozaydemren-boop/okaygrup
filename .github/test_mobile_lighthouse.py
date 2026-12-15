"""Focused offline checks: selection coverage, published-byte gates and report validity."""
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

import mobile_lighthouse as mobile


class MobileLighthouseTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.root = Path(self.temp.name)
        self.out = self.root / "results"
        self.out.mkdir()
        self.files = {
            "index.html": '<link rel="stylesheet" href="/assets/main.css"><script src="/assets/site.js?v=2"></script>',
            "gallery.html": '<link rel="stylesheet" href="/assets/main.css"><img src="/images/photo-640.webp" srcset="/images/photo-640.webp 640w, /images/photo-800.webp 800w">',
            "solar.html": '<h1>Solar</h1><script src="https://external.example/remote.js"></script>',
            "assets/site.js": "var script = document.createElement('script'); script.src='/assets/analytics.js?v=7'; import './module.js';",
            "assets/analytics.js": "var consent = 'unset';",
            "assets/module.js": "export const ready = true;",
            "assets/main.css": '@import "extra.css"; body {background:url(../images/background.webp)}',
            "assets/extra.css": "@font-face {src: url('../fonts/local.woff2')}",
            "images/photo-640.webp": "image-small",
            "images/photo-800.webp": "image-large",
            "images/background.webp": "background-image",
            "fonts/local.woff2": "font-bytes"
        }
        for name, content in self.files.items():
            path = self.root / name
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_text(content)
        self.urls = [mobile.BASE, mobile.BASE + "gallery.html", mobile.BASE + "solar.html"]
        self.graphs = {u: mobile.dependencies(self.root, u) for u in self.urls}
        self.manifest = {"source_commit": "a" * 40, "reason": "Selected fixture", "event": "workflow_dispatch",
                         "pages": [{"url": self.urls[1], "report": "001-gallery.html.json"}],
                         "resources": self.graphs[self.urls[1]]}

    def tearDown(self):
        self.temp.cleanup()

    def select(self, changes, old_urls=None):
        return mobile.select_pages(self.urls, self.graphs, "push", changed=changes,
                                   old_urls=self.urls if old_urls is None else old_urls)[0]

    def test_transitive_resources_and_exact_query_versions(self):
        deps = self.graphs[mobile.BASE]
        for url in ["assets/analytics.js?v=7", "assets/module.js", "assets/extra.css", "images/background.webp", "fonts/local.woff2"]:
            self.assertIn(mobile.BASE + url, deps)
        self.assertEqual(set(self.graphs[self.urls[2]]), {self.urls[2]})
        self.assertIn(mobile.BASE + "images/photo-800.webp", self.graphs[self.urls[1]])

    def test_manual_selection_accepts_paths_urls_and_deduplicates(self):
        pages, reason = mobile.select_pages(self.urls, self.graphs, "workflow_dispatch",
            "gallery.html,\nhttps://ozaysistem.com/solar.html /gallery.html")
        self.assertEqual(pages, self.urls[1:])
        self.assertEqual(mobile.select_pages(self.urls, self.graphs, "workflow_dispatch", "index.html")[0], [mobile.BASE])
        self.assertEqual(mobile.select_pages(self.urls, self.graphs, "workflow_dispatch", "")[0], self.urls)

    def test_manual_selection_rejects_external_unknown_and_shell_input(self):
        for value in ["https://evil.example/gallery.html", "//evil.example/x", "../secret.html",
                      "/gallery.html?version=old", "/gallery.html#section", "$(touch /tmp/should-not-run)"]:
            with self.subTest(value=value), self.assertRaises(ValueError):
                mobile.select_pages(self.urls, self.graphs, "workflow_dispatch", value)

    def test_push_selects_changed_page_and_responsive_image_users(self):
        self.assertEqual(self.select(["gallery.html"]), self.urls[:2])
        self.assertEqual(self.select(["images/photo-800.webp"]), self.urls[:2])

    def test_push_selects_shared_css_and_dynamic_bootstrap_users(self):
        self.assertEqual(self.select(["assets/main.css"]), self.urls[:2])
        self.assertEqual(self.select(["assets/analytics.js"]), [mobile.BASE])

    def test_metadata_tests_and_lastmod_only_changes_only_measure_homepage(self):
        self.assertEqual(self.select(["README.md", ".github/test_mobile_lighthouse.py",
                                      ".github/test_lead_quote.js", "sitemap.xml"]), [mobile.BASE])

    def test_unmapped_runtime_files_and_serving_changes_use_full_fallback(self):
        for changed in [["assets/unresolved.js"], ["images/dynamic.webp"], ["CNAME"], ["robots.txt"]]:
            with self.subTest(changed=changed):
                self.assertEqual(self.select(changed), self.urls)

    def test_new_sitemap_page_and_missing_history_keep_coverage(self):
        self.assertEqual(self.select(["sitemap.xml"], self.urls[:2]), [mobile.BASE, self.urls[2]])
        self.assertEqual(mobile.select_pages(self.urls, self.graphs, "push")[0], self.urls)
        self.assertEqual(mobile.select_pages(self.urls, self.graphs, "schedule")[0], self.urls)

    def test_missing_responsive_asset_fails_before_measurement(self):
        (self.root / "images/photo-800.webp").unlink()
        with self.assertRaisesRegex(ValueError, "missing"):
            mobile.dependencies(self.root, self.urls[1])

    def current_bytes(self, url):
        return (self.root / mobile.site_path(url)).read_bytes()

    def test_stale_image_blocks_even_when_html_is_current(self):
        image = mobile.BASE + "images/photo-800.webp"
        def fetch(url):
            return b"old-image" if url == image else self.current_bytes(url)
        with self.assertRaises(RuntimeError):
            mobile.verify(self.manifest, self.out, "before", fetch=fetch)
        evidence = json.loads((self.out / "verification-before.json").read_text())
        self.assertFalse(evidence["matched"])
        self.assertEqual([f["url"] for f in evidence["failures"]], [image])

    def test_deployment_wait_rechecks_until_actual_bytes_match(self):
        state = {"ready": False, "time": 0}
        def fetch(url):
            return self.current_bytes(url) if state["ready"] else b"old-deployment"
        def sleep(seconds):
            state.update(ready=True, time=state["time"] + seconds)
        evidence = mobile.verify(self.manifest, self.out, "before", wait_seconds=15,
            fetch=fetch, sleep=sleep, clock=lambda: state["time"])
        self.assertTrue(evidence["matched"])
        self.assertEqual(evidence["attempts"], 2)

    def report(self, **changes):
        data = {"requestedUrl": self.urls[1], "finalDisplayedUrl": self.urls[1], "categories": {"performance": {"score": 0.95}},
                "audits": {"largest-contentful-paint": {"numericValue": 1400},
                           "cumulative-layout-shift": {"numericValue": 0}, "total-blocking-time": {"numericValue": 80}}}
        data.update(changes)
        (self.out / self.manifest["pages"][0]["report"]).write_text(json.dumps(data))

    def test_runtime_error_and_missing_reports_are_not_silently_skipped(self):
        self.assertEqual(len(mobile.summarize(self.manifest, self.out)), 1)
        self.report(runtimeError={"code": "NO_FCP"})
        self.assertEqual(len(mobile.summarize(self.manifest, self.out)), 1)
        self.report()
        self.assertEqual(mobile.summarize(self.manifest, self.out), [])

    def test_failed_precheck_never_starts_lighthouse_or_keeps_old_summary(self):
        (self.out / "summary.md").write_text("OLD SUCCESS")
        self.report()
        with patch.object(mobile, "verify", side_effect=RuntimeError("old source")), \
             patch.object(mobile.subprocess, "run") as command:
            with self.assertRaises(RuntimeError):
                mobile.run(self.manifest, self.out)
        command.assert_not_called()
        self.assertIn("No verified performance result", (self.out / "summary.md").read_text())
        self.assertFalse((self.out / self.manifest["pages"][0]["report"]).exists())

    def test_changed_source_after_measurement_invalidates_scores(self):
        def lighthouse(*args, **kwargs):
            self.report()
            return subprocess_result(0)
        with patch.object(mobile, "verify", side_effect=[{"matched": True}, RuntimeError("source changed")]), \
             patch.object(mobile.subprocess, "run", side_effect=lighthouse):
            with self.assertRaises(RuntimeError):
                mobile.run(self.manifest, self.out)
        summary = (self.out / "summary.md").read_text()
        self.assertIn("No verified performance result", summary)
        self.assertNotIn("| 95 |", summary)

    def test_failed_lighthouse_exit_does_not_present_its_json_as_valid(self):
        def lighthouse(*args, **kwargs):
            self.report()
            return subprocess_result(1)
        with patch.object(mobile, "verify", return_value={"matched": True}), \
             patch.object(mobile.subprocess, "run", side_effect=lighthouse):
            with self.assertRaises(RuntimeError):
                mobile.run(self.manifest, self.out)
        summary = (self.out / "summary.md").read_text()
        self.assertIn("Lighthouse exited with code 1", summary)
        self.assertIn("0/1 selected pages", summary)
        self.assertNotIn("| 95 |", summary)

    def test_success_uses_verified_source_and_exact_selected_url(self):
        commands = []
        def lighthouse(command, **kwargs):
            commands.append(command)
            self.report()
            return subprocess_result(0)
        with patch.object(mobile, "verify", return_value={"matched": True}) as verification, \
             patch.object(mobile.subprocess, "run", side_effect=lighthouse):
            mobile.run(self.manifest, self.out)
        self.assertEqual(verification.call_count, 2)
        self.assertEqual(commands[0][1], self.urls[1])
        self.assertIn('--extra-headers={"Cache-Control":"no-cache","Pragma":"no-cache"}', commands[0])
        summary = (self.out / "summary.md").read_text()
        self.assertIn(self.manifest["source_commit"], summary)
        self.assertIn("1/1 selected pages", summary)
        self.assertIn("| 95 |", summary)


class subprocess_result:
    def __init__(self, returncode):
        self.returncode = returncode


if __name__ == "__main__":
    unittest.main()
