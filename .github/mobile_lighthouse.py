"""Select affected pages and verify published bytes around mobile Lighthouse runs."""
import argparse
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
from hashlib import sha256
from html import unescape
from html.parser import HTMLParser
import json
import math
import os
from pathlib import Path
import re
import subprocess
import time
from urllib.parse import quote, unquote, urljoin, urlsplit, urlunsplit
from urllib.request import Request, urlopen
from xml.etree import ElementTree as ET

BASE = "https://ozaysistem.com/"
ASSET_SUFFIXES = {".js", ".mjs", ".css", ".json", ".webp", ".png", ".jpg", ".jpeg",
                  ".gif", ".svg", ".ico", ".avif", ".woff", ".woff2", ".ttf", ".eot", ".mp4", ".webm"}
QUOTED_ASSET = re.compile(r"[\"']([^\"'\r\n]+\.(?:js|mjs|css|json|webp|png|jpe?g|gif|svg|ico|avif|woff2?|ttf|eot|mp4|webm)(?:\?[^\"'\r\n]*)?)[\"']", re.I)
CSS_URL = re.compile(r"url\(\s*['\"]?([^'\")]+)['\"]?\s*\)", re.I)


def git(root, *args):
    return subprocess.check_output(["git", *args], cwd=root, text=True, stderr=subprocess.DEVNULL)


def site_path(url):
    part = urlsplit(url)
    if part.scheme != "https" or part.netloc != "ozaysistem.com" or part.fragment:
        raise ValueError("Expected a canonical ozaysistem.com URL: " + url)
    return unquote(part.path).lstrip("/") or "index.html"


def sitemap_urls(text):
    urls = [n.text for n in ET.fromstring(text).findall("{*}url/{*}loc")]
    if not urls or len(urls) != len(set(urls)):
        raise ValueError("Sitemap must contain unique page URLs")
    for url in urls:
        site_path(url)
        if urlsplit(url).query:
            raise ValueError("Sitemap page queries are unsupported")
    return urls


class Resources(HTMLParser):
    def __init__(self, text):
        super().__init__()
        self.refs = []
        self.feed(text)

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        for key in ("src", "poster", "data-src"):
            if a.get(key):
                self.refs.append(a[key])
        if tag == "link" and a.get("href"):
            self.refs.append(a["href"])
        for key in ("srcset", "data-srcset"):
            self.refs.extend(item.strip().split()[0] for item in a.get(key, "").split(",") if item.strip())


def dependencies(root, page):
    """Include direct resources, CSS URLs and literal JS dependencies (e.g. analytics)."""
    result, todo = {}, [page]
    while todo:
        url = todo.pop()
        if url in result:
            continue
        relative = site_path(url)
        path = (root / relative).resolve()
        if not path.is_relative_to(root.resolve()) or not path.is_file():
            raise ValueError("Missing or unsafe source resource: " + relative)
        data = path.read_bytes()
        result[url] = {"path": relative, "sha256": sha256(data).hexdigest(), "bytes": len(data)}
        kind = path.suffix.lower()
        if kind not in {".html", ".css", ".js", ".mjs"}:
            continue
        text = data.decode("utf-8")
        refs = Resources(text).refs if kind == ".html" else []
        refs += QUOTED_ASSET.findall(text) + CSS_URL.findall(text)
        for ref in refs:
            # JS import paths are relative to the script; DOM .src assignments can
            # be relative to the document. Verify both existing local candidates.
            contexts = [url, page] if kind in {".js", ".mjs"} else [url]
            candidates = []
            for context in contexts:
                part = urlsplit(urljoin(context, unescape(ref.strip())))
                if part.netloc != "ozaysistem.com" or part.scheme != "https":
                    continue
                if Path(unquote(part.path)).suffix.lower() not in ASSET_SUFFIXES | {".html"}:
                    continue
                asset_url = urlunsplit((part.scheme, part.netloc,
                    quote(unquote(part.path), safe="/:@-._~!$&'()*+,;="), part.query, ""))
                candidates.append(asset_url)
            existing = [u for u in candidates if (root / site_path(u)).is_file()]
            if candidates and not existing:
                raise ValueError("Referenced source resource is missing: " + candidates[0])
            todo.extend(existing)
    return result


def select_pages(urls, graphs, event, requested="", changed=None, old_urls=None):
    if event == "workflow_dispatch":
        if not requested.strip() or requested.strip().lower() in {"all", "*"}:
            return urls, "Manual full sitemap selection"
        chosen = []
        for value in re.split(r"[\s,]+", requested.strip()):
            url = urljoin(BASE, value)
            if url == BASE + "index.html":
                url = BASE
            if url not in urls:
                raise ValueError("Manual target is not a canonical sitemap URL: " + value)
            if url not in chosen:
                chosen.append(url)
        return chosen, "Explicit manual page selection"
    if event != "push" or changed is None or old_urls is None:
        return urls, "Full sitemap: scheduled run or unavailable push history"
    changed = set(changed)
    if changed & {"CNAME", ".nojekyll", "robots.txt"}:
        return urls, "Full sitemap: serving or crawl configuration changed"
    known = {r["path"] for resources in graphs.values() for r in resources.values()}
    unknown_assets = {p for p in changed - known if not p.startswith(".github/")
                      and Path(p).suffix.lower() in ASSET_SUFFIXES}
    if unknown_assets:
        return urls, "Full sitemap: changed runtime resource has no resolved page dependency"
    chosen = [u for u in urls if u == BASE or u not in old_urls or
              changed.intersection(r["path"] for r in graphs[u].values())]
    return chosen, "Push: homepage smoke check plus changed pages and resource dependants"


def prepare(root, out, event, requested="", before=""):
    urls = sitemap_urls((root / "sitemap.xml").read_text())
    graphs = {url: dependencies(root, url) for url in urls}
    changed = old_urls = None
    if event == "push" and re.fullmatch(r"[0-9a-fA-F]{40,64}", before) and set(before) != {"0"}:
        try:
            changed = git(root, "diff", "--name-only", "--no-renames", "-z", before, "HEAD").split("\0")
            old_urls = sitemap_urls(git(root, "show", before + ":sitemap.xml"))
        except (subprocess.CalledProcessError, ValueError, ET.ParseError):
            changed = old_urls = None
    chosen, reason = select_pages(urls, graphs, event, requested, changed, old_urls)
    resources = {u: r for page in chosen for u, r in graphs[page].items()}
    pages = [{"url": u, "report": f"{i:03d}-" + site_path(u).replace("/", "_") + ".json"}
             for i, u in enumerate(chosen, 1)]
    manifest = {"source_commit": git(root, "rev-parse", "HEAD").strip(), "event": event,
                "reason": reason, "pages": pages, "resources": resources}
    out.mkdir(parents=True, exist_ok=True)
    (out / "manifest.json").write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n")
    if os.environ.get("GITHUB_OUTPUT"):
        with open(os.environ["GITHUB_OUTPUT"], "a") as output:
            output.write(f"count={len(pages)}\n")
    print(f"Selected {len(pages)}/{len(urls)} pages and {len(resources)} local resources. {reason}")
    if not pages:
        (out / "summary.md").write_text("## Mobile Lighthouse\n\nNo affected page or runtime resource changed; no measurement started.\n")
    return manifest


def fetch_bytes(url):
    request = Request(url, headers={"Cache-Control": "no-cache", "Pragma": "no-cache", "Accept-Encoding": "identity"})
    with urlopen(request, timeout=12) as response:
        if response.status != 200 or response.geturl() != url:
            raise ValueError("Expected HTTP 200 without a redirect")
        return response.read()


def check_resources(resources, fetch=fetch_bytes):
    def check(item):
        url, expected = item
        try:
            actual = sha256(fetch(url)).hexdigest()
            if actual == expected["sha256"]:
                return None
            return {"url": url, "error": "Published bytes differ", "actual_sha256": actual}
        except Exception as exc:
            return {"url": url, "error": str(exc)}
    with ThreadPoolExecutor(max_workers=6) as pool:
        return [failure for failure in pool.map(check, resources.items()) if failure]


def verify(manifest, out, phase, wait_seconds=0, fetch=fetch_bytes, sleep=time.sleep, clock=time.monotonic):
    deadline, attempts = clock() + wait_seconds, 0
    while True:
        attempts += 1
        failures = check_resources(manifest["resources"], fetch)
        result = {"phase": phase, "source_commit": manifest["source_commit"],
                  "checked_at": datetime.now(timezone.utc).isoformat(), "attempts": attempts,
                  "resource_count": len(manifest["resources"]), "matched": not failures, "failures": failures}
        (out / ("verification-" + phase + ".json")).write_text(json.dumps(result, indent=2) + "\n")
        if not failures:
            print(f"Published source verified ({phase}): {len(manifest['resources'])} resources.")
            return result
        if clock() >= deadline:
            raise RuntimeError(f"Published source not verified ({phase}); {len(failures)} mismatches. See verification-{phase}.json")
        print(f"Waiting for publication: {len(failures)} mismatches (attempt {attempts}).", flush=True)
        sleep(min(15, max(0, deadline - clock())))


def summarize(manifest, out, failed=None):
    rows, errors = [], []
    failed = failed or {}
    for page in manifest["pages"]:
        try:
            if page["url"] in failed:
                raise ValueError(failed[page["url"]])
            data = json.loads((out / page["report"]).read_text())
            if data.get("runtimeError") or data.get("requestedUrl") != page["url"]:
                raise ValueError("Lighthouse URL or runtime error")
            if data.get("finalDisplayedUrl", data.get("finalUrl")) != page["url"]:
                raise ValueError("Lighthouse measured a redirect destination")
            audits = data["audits"]
            values = [data["categories"]["performance"]["score"],
                      *[audits[k]["numericValue"] for k in
                        ("largest-contentful-paint", "cumulative-layout-shift", "total-blocking-time")]]
            if any(not isinstance(n, (int, float)) or not math.isfinite(n) or n < 0 for n in values) or values[0] > 1:
                raise ValueError("Missing or invalid performance values")
            score, lcp, cls, tbt = values
            rows.append(f"| {page['url']} | {round(score * 100)} | {round(lcp)} | {round(cls, 3)} | {round(tbt)} |")
        except (OSError, ValueError, KeyError, TypeError) as exc:
            errors.append(page["url"] + ": " + str(exc))
    lines = ["## Mobile Lighthouse", "", "Source commit: `" + manifest["source_commit"] + "`.",
             "", manifest["reason"] + ".", "", f"Valid measurements: {len(rows)}/{len(manifest['pages'])} selected pages.",
             "", "Published HTML and local resources matched before and after measurement.",
             "Mobile simulated laboratory results; not real-user Core Web Vitals.", "",
             "| URL | Performance | LCP ms | CLS | TBT ms |", "|---|---:|---:|---:|---:|", *rows]
    if errors:
        lines += ["", "Failed or missing measurements:", *["- " + error for error in errors]]
    (out / "summary.md").write_text("\n".join(lines) + "\n")
    return errors


def run(manifest, out, wait_seconds=300):
    if not manifest["pages"]:
        return
    for name in ["summary.md", "verification-before.json", "verification-after.json"]:
        (out / name).unlink(missing_ok=True)
    for page in manifest["pages"]:
        (out / page["report"]).unlink(missing_ok=True)
    try:
        verify(manifest, out, "before", wait_seconds)
        failed = {}
        for page in manifest["pages"]:
            command = ["lighthouse", page["url"], "--quiet", "--only-categories=performance", "--form-factor=mobile",
                       "--screenEmulation.mobile=true", "--throttling-method=simulate",
                       "--chrome-flags=--headless --no-sandbox --disable-dev-shm-usage",
                       '--extra-headers={"Cache-Control":"no-cache","Pragma":"no-cache"}',
                       "--output=json", "--output-path=" + str(out / page["report"])]
            try:
                code = subprocess.run(command, timeout=150).returncode
                if code:
                    failed[page["url"]] = f"Lighthouse exited with code {code}"
            except subprocess.TimeoutExpired:
                failed[page["url"]] = "Lighthouse timed out"
        verify(manifest, out, "after")
        errors = summarize(manifest, out, failed)
        if failed or errors:
            raise RuntimeError("Some Lighthouse measurements failed; see raw results and summary")
    except Exception as exc:
        if not (out / "summary.md").exists():
            (out / "summary.md").write_text("## Mobile Lighthouse\n\nNo verified performance result: " + str(exc) +
                "\n\nAny raw reports are diagnostic only; do not attribute them to the requested source commit.\n")
        raise


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("command", choices=["prepare", "run"])
    parser.add_argument("--root", type=Path, default=Path.cwd())
    parser.add_argument("--output", type=Path, default=Path("lighthouse-results"))
    args = parser.parse_args()
    if args.command == "prepare":
        event_file = os.environ.get("GITHUB_EVENT_PATH")
        event = json.loads(Path(event_file).read_text()) if event_file else {}
        prepare(args.root.resolve(), args.output, os.environ.get("GITHUB_EVENT_NAME", "workflow_dispatch"),
                os.environ.get("LIGHTHOUSE_PAGES", ""), event.get("before", ""))
    else:
        run(json.loads((args.output / "manifest.json").read_text()), args.output)
