import unittest
from unittest.mock import patch
from xml.etree import ElementTree as ET
from update_sitemap import BASE, NS, changed_paths, target_urls, update_dates

def xml(*urls):
    return '<urlset xmlns="' + NS + '">' + ''.join(
        '<url><loc>' + url + '</loc><lastmod>2026-01-01</lastmod></url>'
        for url in urls) + '</urlset>'

class SitemapTests(unittest.TestCase):
    def test_home_and_nested_paths(self):
        self.assertEqual(target_urls(["index.html", "a.html", "other/a.html", "404.html", "style.css"]), {BASE, BASE+"a.html"})

    def test_dates_and_idempotence(self):
        result = update_dates(xml(BASE, BASE+"a.html", BASE+"b.html"), ["index.html", "a.html"], "2026-12-10")
        nodes = ET.fromstring(result).findall("{*}url")
        self.assertEqual([n.findtext("{*}lastmod") for n in nodes], ["2026-12-10","2026-12-10","2026-01-01"])
        self.assertEqual(result, update_dates(result, ["index.html","a.html"], "2026-12-10"))

    def test_missing_or_duplicate(self):
        with self.assertRaises(ValueError):
            update_dates(xml(BASE), ["a.html"], "2026-12-10")
        with self.assertRaises(ValueError):
            update_dates(xml(BASE, BASE), ["index.html"], "2026-12-10")

    def test_full_push_range(self):
        with patch("update_sitemap.git", side_effect=["", "index.html\0a.html\0"]) as git:
            self.assertEqual(changed_paths("base"), ["index.html","a.html",""])
            git.assert_called_with("diff","--name-only","--diff-filter=ACMR","-z","base","HEAD")

if __name__ == "__main__":
    unittest.main()
