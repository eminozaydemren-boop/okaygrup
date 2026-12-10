"""Update only sitemap dates for HTML files changed in the current commit."""
from datetime import datetime
from zoneinfo import ZoneInfo
from pathlib import Path
import subprocess
import re

before = __import__("os").environ.get("GITHUB_EVENT_BEFORE", "")
if not before or set(before) == {"0"}:
    changed = subprocess.check_output(["git", "diff", "--name-only", "HEAD^", "HEAD"], text=True).splitlines()
else:
    changed = subprocess.check_output(["git", "diff", "--name-only", before, "HEAD"], text=True).splitlines()
changed = {Path(p).name for p in changed if p.endswith(".html")}
if not changed:
    raise SystemExit(0)

sitemap = Path("sitemap.xml")
text = sitemap.read_text()
today = datetime.now(ZoneInfo("Europe/Istanbul")).date().isoformat()
for name in sorted(changed):
    if name == "404.html":
        continue
    text, count = re.subn(
        rf"(<loc>https://ozaysistem\.com/{re.escape(name)}</loc>\s*<lastmod>)[^<]+",
        rf"\g<1>{today}", text,
    )
    if count > 1:
        raise SystemExit(f"duplicate sitemap entry: {name}")
sitemap.write_text(text)
