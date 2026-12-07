"""Fill in data/songs.csv.

1. iTunes (no key): iTunes id, cover art and a 30-second preview for each song.
2. OpenAI (cheap model): genre, tags, description, energy and valence where they are empty,
   and a check that the iTunes match is the same song (Korean vs English titles).

    python3 tools/label_songs.py              fill what is missing
    python3 tools/label_songs.py --no-ai      iTunes only
    python3 tools/label_songs.py --dry-run    show the changes, write nothing

The OpenAI key comes from OPENAI_API_KEY, or a line OPENAI_API_KEY=... in .env (repo root,
ignored by git) or in ../secrets.env next to the repo. Only Python's standard library is used.
"""

import argparse
import csv
import json
import os
import re
import sys
import time
import urllib.parse
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
CSV_PATH = ROOT / 'data' / 'songs.csv'
COLUMNS = ['title', 'artist', 'genre', 'tags', 'description', 'energy', 'valence',
           'youtube', 'cover', 'preview', 'itunes', 'itunes_name', 'by']
GENRES = ['댄스/POP', '발라드', '힙합/R&B', '밴드/록', '인디/포크']
NOT_ORIGINAL = re.compile(r'karaoke|instrumental|inst\.|\bmr\b|remix|live|ver\.|piano|lullab|music box|8-bit', re.I)
LABELLED = ['genre', 'tags', 'description', 'energy', 'valence']

PROMPT = """너는 한국 대중음악을 잘 아는 음악 큐레이터야. 아래 노래마다 JSON으로 답해 줘.
형식: {"songs": [{"i": 번호, "known": true/false, "same_song": true/false/null,
  "genre": "...", "tags": "#태그 #태그 #태그", "description": "...", "energy": 0.0, "valence": 0.0}]}
- known: 이 노래를 확실히 알면 true. 모르면 false로 하고 나머지는 빈 값으로 둬. 지어내지 마.
- same_song: itunes 항목이 같은 노래(같은 가수의 원곡)이면 true, 다르면 false, itunes 항목이 없으면 null.
  영어 제목과 한국어 제목이 달라도 같은 노래일 수 있어 (밤편지 = Through the Night, 아이유 = IU).
- genre: 다음 중 하나: 댄스/POP, 발라드, 힙합/R&B, 밴드/록, 인디/포크
- tags: 분위기나 어울리는 상황 3개 (#청량 #여름 #드라이브 처럼)
- description: 노래의 분위기, 소리, 어울리는 순간을 한두 문장으로. 가사는 인용하지 마.
- energy: 0(잔잔함)~1(강렬함), valence: 0(슬픔)~1(밝음)
노래:
"""


def load_key():
    if os.environ.get('OPENAI_API_KEY'):
        return os.environ['OPENAI_API_KEY'].strip()
    for path in (ROOT / '.env', ROOT.parent / 'secrets.env'):
        if not path.exists():
            continue
        lines = [line.strip() for line in path.read_text(encoding='utf-8').splitlines()]
        for line in lines:
            if line.startswith('OPENAI_API_KEY='):
                value = line.split('=', 1)[1].strip().strip('"\'')
                if value:
                    return value
        for line in lines:   # a key pasted on a line of its own
            if line.startswith('sk-'):
                return line
    return None


def itunes_search(term):
    query = urllib.parse.urlencode({'term': term, 'media': 'music', 'entity': 'song', 'limit': 10, 'country': 'US'})
    request = urllib.request.Request('https://itunes.apple.com/search?' + query,
                                     headers={'User-Agent': 'playlist-machine/1.0'})
    with urllib.request.urlopen(request, timeout=20) as response:
        return json.load(response).get('results', [])


def itunes_lookup(ids):
    """The iTunes tracks for a list of ids, in one request."""
    query = urllib.parse.urlencode({'id': ','.join(ids), 'country': 'US'})
    request = urllib.request.Request('https://itunes.apple.com/lookup?' + query,
                                     headers={'User-Agent': 'playlist-machine/1.0'})
    with urllib.request.urlopen(request, timeout=20) as response:
        return {str(r['trackId']): r for r in json.load(response).get('results', []) if r.get('trackId')}


def itunes_match(row):
    """First result that looks like the original recording. iTunes allows about 20 searches a minute."""
    squash = lambda s: re.sub(r'[^\w]', '', s or '').lower()
    for term in (f"{row['title']} {row['artist']}", row['title']):
        time.sleep(3)
        found = [r for r in itunes_search(term.strip())
                 if not NOT_ORIGINAL.search(f"{r.get('trackName', '')} {r.get('primaryGenreName', '')}")
                 or NOT_ORIGINAL.search(row['title'])]
        same_artist = [r for r in found if squash(r.get('artistName')) == squash(row['artist'])]
        if same_artist or found:
            return (same_artist or found)[0]
    return None


def ask_openai(key, model, rows):
    listing = '\n'.join(json.dumps({
        'i': i, 'title': r['title'], 'artist': r['artist'],
        'itunes': f"{r['_match']['trackName']} · {r['_match']['artistName']} ({r['_match'].get('collectionName', '')})"
                  if r.get('_match') else None,
    }, ensure_ascii=False) for i, r in enumerate(rows))
    body = {
        'model': model,
        'messages': [{'role': 'user', 'content': PROMPT + listing}],
        'response_format': {'type': 'json_object'},
    }
    request = urllib.request.Request(
        'https://api.openai.com/v1/chat/completions', data=json.dumps(body).encode(),
        headers={'Authorization': f'Bearer {key}', 'Content-Type': 'application/json'})
    with urllib.request.urlopen(request, timeout=180) as response:
        data = json.load(response)
    answer = json.loads(data['choices'][0]['message']['content'])
    return answer.get('songs', []), data.get('usage', {})


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument('--csv', type=Path, default=CSV_PATH)
    # 2026-12: gpt-5.4-mini caught wrong iTunes matches that gpt-5.4-nano missed; ~100 songs cost cents.
    parser.add_argument('--model', default='gpt-5.4-mini')
    parser.add_argument('--no-ai', action='store_true', help='only fill iTunes columns')
    parser.add_argument('--overwrite', action='store_true', help='replace labels that are already there')
    parser.add_argument('--check-itunes', action='store_true', help='have the AI check iTunes matches made earlier')
    parser.add_argument('--dry-run', action='store_true', help='print, do not write')
    parser.add_argument('--batch', type=int, default=20)
    args = parser.parse_args()

    with open(args.csv, encoding='utf-8-sig', newline='') as f:
        rows = [{k.strip().lower(): (v or '').strip() for k, v in row.items() if k} for row in csv.DictReader(f)]
    rows = [r for r in rows if r.get('title')]
    extra = [k for k in (rows[0] if rows else {}) if k not in COLUMNS]
    for r in rows:
        for c in COLUMNS:
            r.setdefault(c, '')

    # 1. iTunes
    todo = [r for r in rows if not r['itunes']]
    print(f'iTunes: looking up {len(todo)} songs (about {len(todo) * 4} s)')
    for n, r in enumerate(todo, 1):
        try:
            match = itunes_match(r)
        except Exception as err:   # network trouble: leave this row for next time
            print(f'  {n}/{len(todo)} {r["title"]}: {err}')
            continue
        if not match:
            print(f'  {n}/{len(todo)} {r["title"]}: not found')
            continue
        r['_match'] = match
        r['itunes'] = str(match['trackId'])
        r['cover'] = r['cover'] or match.get('artworkUrl100', '').replace('100x100bb', '600x600bb')
        r['preview'] = r['preview'] or match.get('previewUrl', '')
        print(f'  {n}/{len(todo)} {r["title"]} · {r["artist"]}  ->  {match["trackName"]} · {match["artistName"]}')
    if args.check_itunes:
        earlier = [r for r in rows if r['itunes'] and not r.get('_match')]
        for start in range(0, len(earlier), 100):
            found = itunes_lookup([r['itunes'] for r in earlier[start:start + 100]])
            for r in earlier[start:start + 100]:
                r['_match'] = found.get(r['itunes'])
    for r in rows:   # the iTunes title and artist, so the machine knows 'Through the Night · IU' is 밤편지
        if r.get('_match'):
            r['itunes_name'] = f"{r['_match']['trackName']} · {r['_match']['artistName']}"

    # 2. OpenAI
    key = None if args.no_ai else load_key()
    if not args.no_ai and not key:
        print('No OpenAI key found: skipping labels. Put OPENAI_API_KEY=... in ../secrets.env')
    if key:
        need = [r for r in rows if r.get('_match') or args.overwrite or any(not r[c] for c in LABELLED)]
        tokens = {'prompt_tokens': 0, 'completion_tokens': 0}
        print(f'OpenAI ({args.model}): {len(need)} songs')
        for start in range(0, len(need), args.batch):
            batch = need[start:start + args.batch]
            answers, usage = ask_openai(key, args.model, batch)
            for k in tokens:
                tokens[k] += usage.get(k, 0)
            for a in answers:
                if not isinstance(a.get('i'), int) or not 0 <= a['i'] < len(batch):
                    continue
                r = batch[a['i']]
                if r.get('_match') and a.get('same_song') is False:
                    print(f'  iTunes match rejected: {r["title"]} -> {r["_match"]["trackName"]}')
                    r['itunes_name'] = ''
                    for c in ('itunes', 'cover', 'preview'):
                        if r[c] in (str(r['_match']['trackId']), r['_match'].get('previewUrl'),
                                    r['_match'].get('artworkUrl100', '').replace('100x100bb', '600x600bb')):
                            r[c] = ''
                if not a.get('known') or not str(a.get('description') or '').strip():
                    if any(not r[c] for c in LABELLED):
                        print(f'  not known, left empty: {r["title"]}')
                    continue
                for c in LABELLED:
                    value = a.get(c)
                    if value in (None, '') or (r[c] and not args.overwrite):
                        continue
                    if c == 'genre' and value not in GENRES:
                        continue
                    r[c] = str(round(float(value), 2)) if c in ('energy', 'valence') else str(value).strip()
            print(f'  {min(start + args.batch, len(need))}/{len(need)} done')
        print(f'tokens: {tokens["prompt_tokens"]} in, {tokens["completion_tokens"]} out')

    if args.dry_run:
        for r in rows:
            print({c: r[c] for c in COLUMNS})
        return
    with open(args.csv, 'w', encoding='utf-8', newline='') as f:
        writer = csv.writer(f)
        writer.writerow(COLUMNS + extra)
        for r in rows:
            writer.writerow([r[c] for c in COLUMNS + extra])
    print(f'wrote {args.csv}')


if __name__ == '__main__':
    sys.exit(main())
