"""Run from repository root with Python 3.11+. Optional --live checks deployed copies."""
from datetime import date, datetime
from zoneinfo import ZoneInfo
from pathlib import Path
from html.parser import HTMLParser
from urllib.parse import urljoin, urlsplit, unquote
from urllib.robotparser import RobotFileParser
from urllib.request import Request, urlopen
from xml.etree import ElementTree as ET
import sys

base = 'https://ozaysistem.com/'
live = '--live' in sys.argv
errors = []
def check(ok, message):
    if not ok:
        errors.append(message)

def read(path):
    if live:
        with urlopen(Request(base + path, headers={'Cache-Control': 'no-cache', 'Pragma': 'no-cache'}), timeout=15) as res:
            check(res.status == 200 and res.geturl() == base + path, 'HTTP ' + path)
            check('noindex' not in str(res.headers.get_all('X-Robots-Tag')).lower(), 'header ' + path)
            data = res.read()
            check(data == Path(path or 'index.html').read_bytes(), 'published content mismatch ' + (path or '/'))
            return data.decode('utf-8')
    return Path(path or 'index.html').read_text(encoding='utf-8')

class Page(HTMLParser):
    def __init__(self, path):
        super().__init__()
        self.ids, self.links, self.canon = set(), [], []
        self.path = path
        self.feed(read(path))
        self.close()
        check(self.canon == [base + path], 'canonical ' + path + str(self.canon))
    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        if 'id' in a:
            self.ids.add(a['id'])
        if tag == 'link' and 'canonical' in a.get('rel','').lower().split():
            self.canon.append(a.get('href'))
        if tag == 'meta' and a.get('name','').lower() in ('robots','googlebot'):
            flags = a.get('content','').lower().replace(',',' ').split()
            check(not set(flags) & {'none','noindex','nofollow'}, 'robots ' + self.path)
        if tag == 'a' and a.get('href'):
            self.links.append(urlsplit(urljoin(base + self.path, a['href'])))
        for key in ('href','src','content'):
            check('.github.io/okaygrup' not in (a.get(key) or '').lower(), 'legacy ' + self.path)

check(Path('CNAME').read_text().strip() == 'ozaysistem.com', 'CNAME')
robots = RobotFileParser()
robots.parse(read('robots.txt').splitlines())
check(robots.site_maps() == [base + 'sitemap.xml'], 'robots sitemap')
pages = {}
for node in ET.fromstring(read('sitemap.xml')).findall('{*}url'):
    url = node.findtext('{*}loc')
    path = url.removeprefix(base)
    if not url.startswith(base) or '/' in path or path in pages:
        raise ValueError('Invalid or duplicate URL ' + url)
    check(date.fromisoformat(node.findtext('{*}lastmod')) <= datetime.now(ZoneInfo('Europe/Istanbul')).date(), 'date ' + path)
    check(robots.can_fetch('Googlebot', url), 'blocked ' + path)
    pages[path] = Page(path)
expected = {f.name for f in Path('.').glob('*.html')} - {'404.html','index.html'} | {''}
check(expected == pages.keys() and len(pages) >= 31, 'sitemap ' + str(expected ^ pages.keys()))
edges = {p:set() for p in pages}
for p, page in pages.items():
    for link in page.links:
        if link.hostname not in ('ozaysistem.com','www.ozaysistem.com'):
            continue
        dest = unquote(link.path.lstrip('/'))
        if dest not in pages and dest and Path(dest).is_file() and not dest.endswith('.html'):
            continue
        check(dest in pages and link.scheme == 'https' and link.hostname == 'ozaysistem.com', f'link {p} -> {dest}')
        if dest in pages:
            edges[p].add(dest)
            if link.fragment:
                check(unquote(link.fragment) in pages[dest].ids, f'fragment {p} -> {dest}#{link.fragment}')
seen, todo = set(), ['']
while todo:
    key = todo.pop()
    seen.add(key)
    todo.extend(edges[key] - seen)
check(len(seen) == len(pages), 'unreachable ' + str(pages.keys() - seen))
print(len(pages), 'pages,', sum(map(len,edges.values())), 'internal paths')
if errors:
    sys.exit('\n'.join(sorted(set(errors))))
