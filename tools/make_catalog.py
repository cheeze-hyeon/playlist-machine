"""Make data/catalog.csv: a few thousand well-known Korean songs for the map.

Two sources, merged and de-duplicated:
1. Wikidata: Korean singles and songs, with Korean and English titles (needs --wikidata, a JSON
   file of {title_ko, title_en, artist_ko, artist_en, year, links}; links = how many Wikipedia
   languages have the song, used to keep the better-known ones).
2. A cheap OpenAI model listing each year's big hits and the best-known songs of each genre.

    python3 tools/make_catalog.py --wikidata wikidata_songs.json

Then fill in the labels with tools/label_songs.py --csv data/catalog.csv --itunes 0.
"""

import argparse
import csv
import json
import re
import sys
import unicodedata
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from label_songs import COLUMNS, ROOT, load_key  # noqa: E402
import urllib.request  # noqa: E402

ASKS = [f'{y}년에 한국에서 크게 유행한 노래 60곡 (그해 음원 차트 연간 상위권)' for y in range(1990, 2026)] + [
    '한국 발라드 명곡 150곡 (1990년대부터 지금까지)',
    '한국 인디 음악과 포크 명곡 150곡',
    '한국 밴드, 록 명곡 150곡',
    '한국 힙합 명곡 150곡',
    '한국 R&B, 소울 명곡 100곡',
    '한국 드라마와 영화 OST 명곡 100곡',
    '1980~1990년대 한국 가요 명곡 120곡',
]
MORE = [   # genres the first lists left thin
    '2010년대 홍대 인디 밴드와 인디 가수 명곡 150곡', '한국 포크와 어쿠스틱 명곡 150곡',
    '2020년대 한국 인디 음악 명곡 150곡', '한국 록 밴드 명곡 150곡 (1990년대~지금)',
    '한국 밴드 음악 명곡 150곡 (청춘, 페스티벌)', '2010년대 한국 힙합 명곡 150곡',
    '2020년대 한국 힙합과 R&B 명곡 150곡', '한국 R&B와 소울 명곡 150곡 (2000년대~지금)',
]
PROMPT = '{ask}을 한 줄에 하나씩 "제목|가수|연도" 형식으로만 적어 줘. 실제로 있는 노래만, 다른 말은 쓰지 마.'


def squash(s):
    return ''.join(ch for ch in (s or '').lower() if unicodedata.category(ch)[0] in 'LN')


def ask_list(key, model, ask):
    body = {'model': model, 'messages': [{'role': 'user', 'content': PROMPT.format(ask=ask)}],
            'reasoning_effort': 'none'}
    request = urllib.request.Request(
        'https://api.openai.com/v1/chat/completions', data=json.dumps(body).encode(),
        headers={'Authorization': f'Bearer {key}', 'Content-Type': 'application/json'})
    with urllib.request.urlopen(request, timeout=300) as response:
        data = json.load(response)
    songs = []
    for line in data['choices'][0]['message']['content'].splitlines():
        line = re.sub(r'^\s*(?:[-*•]|\d+[.)])\s*', '', line)   # list numbers and bullets, not titles like 11월의...
        parts = [p.strip() for p in line.split('|')]
        if len(parts) >= 2 and parts[0] and parts[1]:
            year = re.sub(r'\D', '', parts[2])[:4] if len(parts) > 2 else ''
            songs.append({'title': parts[0], 'artist': parts[1], 'year': year})
    return songs, data.get('usage', {})


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument('--wikidata', type=Path, help='Wikidata songs JSON')
    parser.add_argument('--min-links', type=int, default=2, help='keep Wikidata songs on at least this many Wikipedias')
    parser.add_argument('--model', default='gpt-5.4-mini')
    parser.add_argument('--out', type=Path, default=ROOT / 'data' / 'catalog.csv')
    parser.add_argument('--more', action='store_true', help='add the MORE lists to the existing catalog')
    args = parser.parse_args()

    rows, seen = [], set()
    if args.more:   # keep what is there (labels too) and only add new songs
        with open(args.out, encoding='utf-8', newline='') as f:
            rows = list(csv.DictReader(f))
        for r in rows:
            seen.add(squash(r['title']) + '|' + squash(r['artist']))
            if r.get('alt_name'):
                t, _, a = r['alt_name'].partition(' · ')
                seen.add(squash(t) + '|' + squash(a))
    start = len(rows)

    def add(title, artist, year, alt, by):
        keys = {squash(title) + '|' + squash(artist)}
        if alt:
            t, _, a = alt.partition(' · ')
            keys.add(squash(t) + '|' + squash(a))
        if not squash(title) or keys & seen:
            return
        seen.update(keys)
        rows.append({'title': title, 'artist': artist, 'year': year, 'alt_name': alt, 'by': by})

    key = load_key()
    tokens = 0
    with ThreadPoolExecutor(8) as pool:
        for songs, usage in pool.map(lambda a: ask_list(key, args.model, a), MORE if args.more else ASKS):
            tokens += usage.get('completion_tokens', 0)
            for s in songs:
                add(s['title'], s['artist'], s['year'], '', 'ai-list')
    print(f'AI lists: {len(rows) - start} new songs, {tokens} output tokens')

    if args.wikidata and not args.more:
        before = len(rows)
        for w in json.load(open(args.wikidata, encoding='utf-8')):
            title = re.sub(r'\s*\((?:[^()]*(?:음반|노래|싱글|곡)|' + re.escape(w['artist_ko'] or '-') + r')\)$', '', w['title_ko'] or w['title_en'])
            artist = w['artist_ko'] or w['artist_en']
            year = str(w['year'] or '')
            if w['links'] < args.min_links or not title or not artist or (year and int(year) < 1960):
                continue
            alt = f"{w['title_en']} · {w['artist_en']}" if w['title_en'] and w['artist_en'] else ''
            add(title, artist, year, alt, 'wikidata')
        print(f'Wikidata: {len(rows) - before} more songs')

    with open(args.out, 'w', encoding='utf-8', newline='') as f:
        writer = csv.writer(f)
        writer.writerow(COLUMNS)
        for r in rows:
            writer.writerow([r.get(c, '') for c in COLUMNS])
    print(f'wrote {len(rows)} songs to {args.out}')


if __name__ == '__main__':
    sys.exit(main())
