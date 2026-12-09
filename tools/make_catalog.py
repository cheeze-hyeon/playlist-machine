"""Add well-known Korean songs to data/songs.csv. Optional: the machine already has about 2,700.

A cheap OpenAI model lists hits (each year from 1990 to 2025, and the best-known songs of each
genre), songs already in songs.csv are skipped, and the new ones are labelled (genre, tags,
description, energy, valence) about 150 per request. Only songs the model knows are added, and
rows already in songs.csv are never changed. Afterwards press Rebuild map on tools/index.html.

    python3 tools/make_catalog.py                          all the built-in lists
    python3 tools/make_catalog.py --lists genres more      some of them
    python3 tools/make_catalog.py --ask "한국 크리스마스 노래 50곡"
    python3 tools/make_catalog.py --dry-run                show what would be added
    python3 tools/make_catalog.py --file data/international-tracks-20000.csv --by musicbrainz
                                                           label a list of title, artist (or 제목, 가수)

Needs Python 3 and an OpenAI key in OPENAI_API_KEY, .env (repo root, ignored by git) or
../secrets.env next to the repo. A full run costs about a dollar.
"""

import argparse
import csv
import json
import os
import re
import sys
import time
import unicodedata
import urllib.error
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SONGS = ROOT / 'data' / 'songs.csv'
COLUMNS = ['title', 'artist', 'genre', 'tags', 'description', 'energy', 'valence', 'year',
           'youtube', 'cover', 'preview', 'itunes', 'itunes_name', 'alt_name', 'by']
GENRES = ['댄스/POP', '발라드', '힙합/R&B', '밴드/록', '인디/포크']

LISTS = {
    'years': [f'{y}년에 한국에서 크게 유행한 노래 60곡 (그해 음원 차트 연간 상위권)' for y in range(1990, 2026)],
    'genres': [
        '한국 발라드 명곡 150곡 (1990년대부터 지금까지)', '한국 인디 음악과 포크 명곡 150곡', '한국 밴드, 록 명곡 150곡',
        '한국 힙합 명곡 150곡', '한국 R&B, 소울 명곡 100곡', '한국 드라마와 영화 OST 명곡 100곡',
        '1980~1990년대 한국 가요 명곡 120곡',
    ],
    'more': [   # genres the first lists left thin
        '2010년대 홍대 인디 밴드와 인디 가수 명곡 150곡', '한국 포크와 어쿠스틱 명곡 150곡',
        '2020년대 한국 인디 음악 명곡 150곡', '한국 록 밴드 명곡 150곡 (1990년대~지금)',
        '한국 밴드 음악 명곡 150곡 (청춘, 페스티벌)', '2010년대 한국 힙합 명곡 150곡',
        '2020년대 한국 힙합과 R&B 명곡 150곡', '한국 R&B와 소울 명곡 150곡 (2000년대~지금)',
    ],
}
LIST_PROMPT = '{ask}을 한 줄에 하나씩 "제목|가수|연도" 형식으로만 적어 줘. 실제로 있는 노래만, 다른 말은 쓰지 마.'
LABEL_PROMPT = """노래 목록이야. 각 줄은 번호|제목|가수|연도 (연도는 비어 있을 수 있어).
노래마다 아래 형식의 XML 한 줄로만 답해. 다른 말은 쓰지 마.
<s i="번호" k="1"><g>장르</g><t>태그,태그,태그</t><d>설명</d><e>0.5</e><v>0.5</v></s>
- k: 이 노래를 알면 1. 잘 모르면 0으로 하고 나머지는 비워 둬. 지어내지 마.
- g: 댄스/POP, 발라드, 힙합/R&B, 밴드/록, 인디/포크 중 하나
- t: 분위기나 어울리는 상황 3개, # 없이
- d: 노래의 분위기, 소리, 어울리는 순간을 한 문장으로 (40자 안팎). 가사는 인용하지 마.
- e: 에너지 0(잔잔)~1(강렬), v: 밝기 0(슬픔)~1(밝음), 소수 한 자리
노래:
"""
VERSION = re.compile(r'\s*[\(\[][^\)\]]*\b(version|mix|remix|remaster(ed)?|live|edit|demo|mono|stereo|acoustic|'
                     r'single|radio|extended|bonus|take|session|original)\b[^\)\]]*[\)\]]'
                     r'|\s+-\s+.*\b(remaster(ed)?|live|version|mix|edit|mono|stereo)\b.*$', re.I)
NOT_SONGS = re.compile(r'rehearsal|interview|commentary|karaoke|instrumental|spoken|skit', re.I)
SONG = re.compile(r'<s\s+i="(\d+)"\s+k="([01])"\s*>(.*?)</s>', re.S)


def squash(s):   # the same as the engine's: letters and digits only, lower case
    return ''.join(ch for ch in (s or '').lower() if unicodedata.category(ch)[0] in 'LN')


def load_key():
    if os.environ.get('OPENAI_API_KEY'):
        return os.environ['OPENAI_API_KEY'].strip()
    for path in (ROOT / '.env', ROOT.parent / 'secrets.env'):
        if path.exists():
            lines = [line.strip() for line in path.read_text(encoding='utf-8').splitlines()]
            for line in lines:
                if line.startswith('OPENAI_API_KEY=') and line.split('=', 1)[1].strip():
                    return line.split('=', 1)[1].strip().strip('"\'')
            for line in lines:   # a key pasted on a line of its own
                if line.startswith('sk-'):
                    return line
    sys.exit('No OpenAI key: put OPENAI_API_KEY=sk-... in ../secrets.env')


def chat(key, model, prompt):
    body = json.dumps({'model': model, 'messages': [{'role': 'user', 'content': prompt}], 'reasoning_effort': 'none'})
    request = urllib.request.Request('https://api.openai.com/v1/chat/completions', data=body.encode(),
                                     headers={'Authorization': f'Bearer {key}', 'Content-Type': 'application/json'})
    for attempt in range(5):
        try:
            with urllib.request.urlopen(request, timeout=600) as response:
                data = json.load(response)
            return data['choices'][0]['message']['content'], data.get('usage', {})
        except urllib.error.HTTPError as err:
            if err.code not in (429, 500, 502, 503) or attempt == 4:
                raise
            time.sleep(10 * (attempt + 1))


def song_list(key, model, ask):
    text, usage = chat(key, model, LIST_PROMPT.format(ask=ask))
    songs = []
    for line in text.splitlines():
        line = re.sub(r'^\s*(?:[-*•]|\d+[.)])\s*', '', line)   # list numbers and bullets, not titles like 11월의...
        parts = [p.strip() for p in line.split('|')]
        if len(parts) >= 2 and parts[0] and parts[1]:
            songs.append({'title': parts[0], 'artist': parts[1],
                          'year': re.sub(r'\D', '', parts[2])[:4] if len(parts) > 2 else ''})
    return songs, usage


def from_file(path):
    """Title and artist from a CSV of title, artist (or 제목, 가수); version notes like (live) dropped."""
    with open(path, encoding='utf-8-sig', newline='') as f:
        for row in csv.DictReader(f):
            title = (row.get('title') or row.get('제목') or '').strip()
            artist = (row.get('artist') or row.get('가수') or '').strip()
            if title and artist and not NOT_SONGS.search(title):
                yield {'title': VERSION.sub('', title).strip() or title, 'artist': artist, 'year': (row.get('year') or '').strip()}


def label(key, model, rows):
    """Fills the labels of the rows the model knows; returns those rows."""
    listing = '\n'.join(f"{i}|{r['title']}|{r['artist']}|{r['year']}" for i, r in enumerate(rows))
    text, usage = chat(key, model, LABEL_PROMPT + listing)
    known = []
    for i, k, inner in SONG.findall(text):
        if k != '1' or not 0 <= int(i) < len(rows):
            continue
        field = lambda t: (re.search(rf'<{t}>(.*?)</{t}>', inner, re.S) or [None, ''])[1].strip()
        r = rows[int(i)]
        if not field('d') or field('g') not in GENRES:
            continue
        r.update(genre=field('g'), description=field('d'),
                 tags=' '.join('#' + t.strip() for t in re.split(r'[,#]', field('t')) if t.strip()))
        for c, t in (('energy', 'e'), ('valence', 'v')):
            try:
                r[c] = str(round(min(1, max(0, float(field(t)))), 2))
            except ValueError:
                pass
        known.append(r)
    return known, usage


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument('--lists', nargs='*', choices=list(LISTS), default=list(LISTS))
    parser.add_argument('--ask', action='append', help='your own list request, e.g. "한국 캐럴 50곡"')
    parser.add_argument('--model', default='gpt-5.4-mini')   # 2026-12: $0.75 / $4.50 per 1M tokens in / out
    parser.add_argument('--dry-run', action='store_true', help='show the new songs, do not save')
    parser.add_argument('--file', help='label the songs in this CSV instead of asking for lists')
    parser.add_argument('--by', default='', help="the 'by' column of the new rows (default: ai-list, or the file's name)")
    parser.add_argument('--limit', type=int, help='only the first N new songs (to try it)')
    args = parser.parse_args()

    with open(SONGS, encoding='utf-8-sig', newline='') as f:
        rows = list(csv.DictReader(f))
    columns = list(rows[0]) if rows else list(COLUMNS)
    columns += [c for c in COLUMNS if c not in columns]
    seen = set()
    for r in rows:
        seen.add(squash(r['title']) + '|' + squash(r['artist']))
        if r.get('alt_name'):
            title, _, artist = r['alt_name'].partition(' · ')
            seen.add(squash(title) + '|' + squash(artist))

    key, tokens, new = load_key(), [0, 0], []

    def keep(songs, by):
        for s in songs:
            k = squash(s['title']) + '|' + squash(s['artist'])
            if squash(s['title']) and k not in seen:
                seen.add(k)
                new.append({**{c: '' for c in columns}, **s, 'by': by})

    if args.file:
        keep(from_file(args.file), args.by or Path(args.file).stem)
    else:
        asks = args.ask or [a for name in args.lists for a in LISTS[name]]
        with ThreadPoolExecutor(8) as pool:
            for songs, usage in pool.map(lambda a: song_list(key, args.model, a), asks):
                tokens[0] += usage.get('prompt_tokens', 0)
                tokens[1] += usage.get('completion_tokens', 0)
                keep(songs, args.by or 'ai-list')
    new = new[:args.limit] if args.limit else new
    print(f'{len(new)} songs not in songs.csv yet; labelling them', flush=True)

    def try_label(batch):
        try:
            return label(key, args.model, batch)
        except Exception as err:   # one failed request should not lose the rest
            print(f'  a batch of {len(batch)} failed: {err}', flush=True)
            return [], {}

    batches = [new[i:i + 150] for i in range(0, len(new), 150)]
    added = []
    with ThreadPoolExecutor(12) as pool:
        for n, (known, usage) in enumerate(pool.map(try_label, batches), 1):
            tokens[0] += usage.get('prompt_tokens', 0)
            tokens[1] += usage.get('completion_tokens', 0)
            added += known
            print(f'  {n}/{len(batches)} batches, {len(added)} known so far', flush=True)
    print(f'{len(added)} known to the model, {len(new) - len(added)} left out; '
          f'cost about ${(tokens[0] * 0.75 + tokens[1] * 4.5) / 1e6:.2f}')

    if args.dry_run:
        for r in added[:50]:
            print(f"  {r['title']} · {r['artist']} | {r['genre']} | {r['tags']} | {r['description']}")
        return
    tmp = SONGS.with_suffix('.tmp')
    with open(tmp, 'w', encoding='utf-8', newline='') as f:
        writer = csv.DictWriter(f, columns, extrasaction='ignore')
        writer.writeheader()
        writer.writerows(rows + added)
    tmp.replace(SONGS)
    print(f'songs.csv now has {len(rows) + len(added)} songs. Press Rebuild map on tools/index.html.')


if __name__ == '__main__':
    main()
