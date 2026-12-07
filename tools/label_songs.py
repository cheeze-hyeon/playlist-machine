"""Fill in a song list (data/songs.csv or data/catalog.csv).

1. OpenAI, a cheap model: genre, tags, description, energy and valence where they are empty.
   About 150 songs go in one request and come back as one short XML line each, several requests
   at a time. Progress is saved after every request, so a stopped run picks up where it left off.
   Songs the model does not know are dropped from the list (they would be guesses).
2. iTunes, free: cover, 30-second preview and iTunes id. iTunes allows about 20 searches a minute,
   so each run looks up at most --itunes songs (the machine looks up the rest when it shows them).

    python3 tools/label_songs.py                         data/songs.csv
    python3 tools/label_songs.py --csv data/catalog.csv --itunes 0
    python3 tools/label_songs.py --dry-run               show, write nothing

The OpenAI key comes from OPENAI_API_KEY, or from .env (repo root, ignored by git) or ../secrets.env.
Only Python's standard library is used.
"""

import argparse
import csv
import json
import os
import re
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor, as_completed
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
COLUMNS = ['title', 'artist', 'genre', 'tags', 'description', 'energy', 'valence', 'year',
           'youtube', 'cover', 'preview', 'itunes', 'itunes_name', 'alt_name', 'by']
GENRES = ['댄스/POP', '발라드', '힙합/R&B', '밴드/록', '인디/포크']
LABELLED = ['genre', 'tags', 'description', 'energy', 'valence']
NOT_ORIGINAL = re.compile(r'karaoke|instrumental|inst\.|\bmr\b|remix|live|ver\.|piano|lullab|music box|8-bit', re.I)

PROMPT = """한국 노래 목록이야. 각 줄은 번호|제목|가수|연도.
노래마다 아래 형식의 XML 한 줄로만 답해. 다른 말은 쓰지 마.
<s i="번호" k="1"><g>장르</g><t>태그,태그,태그</t><d>설명</d><e>0.5</e><v>0.5</v></s>
- k: 이 노래를 알면 1. 잘 모르면 0으로 하고 나머지는 비워 둬. 지어내지 마.
- g: 댄스/POP, 발라드, 힙합/R&B, 밴드/록, 인디/포크 중 하나
- t: 분위기나 어울리는 상황 3개, # 없이
- d: 노래의 분위기, 소리, 어울리는 순간을 한 문장으로 (40자 안팎). 가사는 인용하지 마.
- e: 에너지 0(잔잔)~1(강렬), v: 밝기 0(슬픔)~1(밝음), 소수 한 자리
노래:
"""
LINE = re.compile(r'<s\s+i="(\d+)"\s+k="([01])"\s*>(.*?)</s>', re.S)
FIELD = {c: re.compile(rf'<{t}>(.*?)</{t}>', re.S) for c, t in
         (('genre', 'g'), ('tags', 't'), ('description', 'd'), ('energy', 'e'), ('valence', 'v'))}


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


def ask(key, model, rows):
    """One request for a batch of rows. Returns {row index: answer fields} and token counts."""
    listing = '\n'.join(f"{i}|{r['title']}|{r['artist']}|{r.get('year', '')}" for i, r in enumerate(rows))
    body = {'model': model, 'messages': [{'role': 'user', 'content': PROMPT + listing}]}
    if model.startswith('gpt-5'):
        body['reasoning_effort'] = 'none' if re.match(r'gpt-5\.[1-9]', model) else 'minimal'
    request = urllib.request.Request(
        'https://api.openai.com/v1/chat/completions', data=json.dumps(body).encode(),
        headers={'Authorization': f'Bearer {key}', 'Content-Type': 'application/json'})
    for attempt in range(5):
        try:
            with urllib.request.urlopen(request, timeout=600) as response:
                data = json.load(response)
            break
        except urllib.error.HTTPError as err:
            if err.code not in (429, 500, 502, 503) or attempt == 4:
                raise RuntimeError(f'{err.code} {err.read()[:300]}')
            time.sleep(10 * (attempt + 1))
    text = data['choices'][0]['message']['content']
    answers = {}
    for i, known, inner in LINE.findall(text):
        fields = {c: (m.group(1).strip() if (m := rx.search(inner)) else '') for c, rx in FIELD.items()}
        answers[int(i)] = {'known': known == '1', **fields}
    return answers, data.get('usage', {})


def apply(row, a, overwrite):
    for c in LABELLED:
        value = a.get(c, '').strip()
        if not value or (row[c] and not overwrite):
            continue
        if c == 'genre' and value not in GENRES:
            continue
        if c in ('energy', 'valence'):
            try:
                value = str(round(min(1, max(0, float(value))), 2))
            except ValueError:
                continue
        if c == 'tags':
            value = ' '.join('#' + t.strip().lstrip('#') for t in re.split(r'[,#]', value) if t.strip())
        row[c] = value


def itunes_search(term):
    query = urllib.parse.urlencode({'term': term, 'media': 'music', 'entity': 'song', 'limit': 10, 'country': 'US'})
    request = urllib.request.Request('https://itunes.apple.com/search?' + query,
                                     headers={'User-Agent': 'playlist-machine/1.0'})
    with urllib.request.urlopen(request, timeout=20) as response:
        return json.load(response).get('results', [])


def itunes_match(row):
    """First result that looks like the original recording, preferring the same artist name."""
    squash = lambda s: re.sub(r'[^\w]', '', s or '').lower()
    names = {squash(n) for n in [row['artist'], row.get('alt_name', '').split(' · ')[-1]] if n}
    for term in (f"{row['title']} {row['artist']}", row['title']):
        time.sleep(3)
        found = [r for r in itunes_search(term.strip())
                 if not NOT_ORIGINAL.search(f"{r.get('trackName', '')} {r.get('primaryGenreName', '')}")
                 or NOT_ORIGINAL.search(row['title'])]
        same_artist = [r for r in found if squash(r.get('artistName')) in names]
        if same_artist or found:
            return (same_artist or found)[0]
    return None


def write(path, rows, extra):
    tmp = path.with_suffix('.tmp')
    with open(tmp, 'w', encoding='utf-8', newline='') as f:
        writer = csv.writer(f)
        writer.writerow(COLUMNS + extra)
        for r in rows:
            writer.writerow([r.get(c, '') for c in COLUMNS + extra])
    tmp.replace(path)


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument('--csv', type=Path, default=ROOT / 'data' / 'songs.csv')
    # 2026-12 prices per 1M tokens, in/out: gpt-5.4-nano $0.20/$1.25, gpt-5.4-mini $0.75/$4.50
    parser.add_argument('--model', default='gpt-5.4-mini')
    parser.add_argument('--batch', type=int, default=150, help='songs per request')
    parser.add_argument('--workers', type=int, default=6, help='requests at the same time')
    parser.add_argument('--itunes', type=int, default=200, help='most iTunes lookups this run')
    parser.add_argument('--no-ai', action='store_true')
    parser.add_argument('--overwrite', action='store_true', help='replace labels that are already there')
    parser.add_argument('--dry-run', action='store_true', help='print, do not write')
    args = parser.parse_args()

    with open(args.csv, encoding='utf-8-sig', newline='') as f:
        rows = [{k.strip().lower(): (v or '').strip() for k, v in row.items() if k} for row in csv.DictReader(f)]
    rows = [r for r in rows if r.get('title')]
    extra = [k for k in (rows[0] if rows else {}) if k not in COLUMNS]
    for r in rows:
        for c in COLUMNS:
            r.setdefault(c, '')

    key = None if args.no_ai else load_key()
    if not args.no_ai and not key:
        print('No OpenAI key found: skipping labels. Put OPENAI_API_KEY=... in ../secrets.env')
    if key:
        need = [r for r in rows if args.overwrite or any(not r[c] for c in LABELLED)]
        batches = [need[i:i + args.batch] for i in range(0, len(need), args.batch)]
        print(f'OpenAI ({args.model}): {len(need)} songs in {len(batches)} requests')
        tokens, dropped, started = {'prompt_tokens': 0, 'completion_tokens': 0}, [], time.time()
        with ThreadPoolExecutor(args.workers) as pool:
            jobs = {pool.submit(ask, key, args.model, b): b for b in batches}
            for n, job in enumerate(as_completed(jobs), 1):
                batch = jobs[job]
                try:
                    answers, usage = job.result()
                except Exception as err:   # leave this batch for the next run
                    print(f'  request failed: {err}')
                    continue
                for k in tokens:
                    tokens[k] += usage.get(k, 0)
                for i, r in enumerate(batch):
                    a = answers.get(i)
                    if a and a['known']:
                        apply(r, a, args.overwrite)
                    elif a:   # the model does not know it
                        dropped.append(r)
                print(f'  {n}/{len(batches)} requests, {len(answers)}/{len(batch)} answered, '
                      f'{int(time.time() - started)} s')
                if not args.dry_run:
                    write(args.csv, [r for r in rows if r not in dropped], extra)
        rows = [r for r in rows if r not in dropped]
        cost = {'gpt-5.4-nano': (0.20, 1.25), 'gpt-5.4-mini': (0.75, 4.50)}.get(args.model)
        print(f'tokens: {tokens["prompt_tokens"]} in, {tokens["completion_tokens"]} out'
              + (f', about ${(tokens["prompt_tokens"] * cost[0] + tokens["completion_tokens"] * cost[1]) / 1e6:.2f}' if cost else ''))
        print(f'dropped {len(dropped)} songs the model did not know')

    todo = [r for r in rows if not r['itunes']][:args.itunes]
    if todo:
        print(f'iTunes: looking up {len(todo)} songs (about {len(todo) * 4} s)')
    for n, r in enumerate(todo, 1):
        try:
            match = itunes_match(r)
        except Exception as err:   # network trouble: leave it for next time
            print(f'  {n}/{len(todo)} {r["title"]}: {err}')
            continue
        if match:
            r['itunes'] = str(match['trackId'])
            r['itunes_name'] = f"{match['trackName']} · {match['artistName']}"
            r['cover'] = r['cover'] or match.get('artworkUrl100', '').replace('100x100bb', '600x600bb')
            r['preview'] = r['preview'] or match.get('previewUrl', '')
            print(f'  {n}/{len(todo)} {r["title"]} · {r["artist"]}  ->  {r["itunes_name"]}')

    if args.dry_run:
        for r in rows[:40]:
            print({c: r[c] for c in COLUMNS if r[c]})
        return
    write(args.csv, rows, extra)
    print(f'wrote {len(rows)} songs to {args.csv}')


if __name__ == '__main__':
    sys.exit(main())
