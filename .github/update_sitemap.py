"""Update sitemap dates for changed, published root HTML pages."""
import os
import subprocess
from datetime import datetime
from pathlib import Path, PurePosixPath
from xml.etree import ElementTree as ET
from zoneinfo import ZoneInfo

BASE = "https://ozaysistem.com/"
NS = "http://www.sitemaps.org/schemas/sitemap/0.9"
ET.register_namespace("", NS)

def git(*args):
    return subprocess.check_output(["git", *args], text=True)

def changed_paths(before):
    if before and set(before) != {"0"}:
        git("cat-file", "-e", before + "^{commit}")
    else:
        try:
            before = git("rev-parse", "--verify", "HEAD^").strip()
        except subprocess.CalledProcessError:
            return git("ls-files", "-z").split("\0")
    return git("diff", "--name-only", "--diff-filter=ACMR", "-z", before, "HEAD").split("\0")

def target_urls(paths):
    targets = set()
    for name in paths:
        p = PurePosixPath(name)
        if len(p.parts) != 1 or p.suffix != ".html" or p.name == "404.html":
            continue
        targets.add(BASE if p.name == "index.html" else BASE + p.name)
    return targets

def update_dates(text, paths, today):
    targets = target_urls(paths)
    if not targets:
        return text
    root = ET.fromstring(text)
    if root.tag != "{" + NS + "}urlset":
        raise ValueError("Unexpected sitemap namespace or root")
    entries = {}
    for node in root.findall("{" + NS + "}url"):
        loc = node.findtext("{" + NS + "}loc")
        if not loc or loc in entries:
            raise ValueError("Missing or duplicate sitemap URL: " + str(loc))
        entries[loc] = node
    changed = False
    for url in sorted(targets):
        if url not in entries:
            raise ValueError("Changed public HTML missing from sitemap: " + url)
        node = entries[url]
        dates = node.findall("{" + NS + "}lastmod")
        if len(dates) > 1:
            raise ValueError("Duplicate lastmod: " + url)
        date = dates[0] if dates else ET.SubElement(node, "{" + NS + "}lastmod")
        if date.text != today:
            date.text = today
            changed = True
    if not changed:
        return text
    ET.indent(root, space="  ")
    return ET.tostring(root, encoding="unicode", xml_declaration=True) + "\n"

def main():
    paths = changed_paths(os.environ.get("GITHUB_EVENT_BEFORE", ""))
    sitemap = Path("sitemap.xml")
    original = sitemap.read_text(encoding="utf-8")
    today = datetime.now(ZoneInfo("Europe/Istanbul")).date().isoformat()
    revised = update_dates(original, paths, today)
    if revised != original:
        sitemap.write_text(revised, encoding="utf-8")
    print("Sitemap targets:", len(target_urls(paths)))

if __name__ == "__main__":
    main()
