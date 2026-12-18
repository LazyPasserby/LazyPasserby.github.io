#!/usr/bin/env python3
"""影视名单 · 云端收件：从 ntfy.sh 私有话题拉取新片名 → 合并进 _data/movies.json"""
import datetime, json, os, re, sys, urllib.request

ROOT = os.getcwd()
DATA = os.path.join(ROOT, '_data', 'movies.json')
SEEN = os.path.join(ROOT, '_data', 'movies_seen.json')
TOPIC = os.environ.get('MOVIES_TOPIC', 'lpass-mv-59b1b4ad752c5b1d')
DAILY_CAP = 30

TITLE_RE = re.compile(r"^[\u4e00-\u9fff\u3400-\u4dbfA-Za-z0-9\s.:!?,()&'\"\-\/·、，。！？：；（）【】《》「」『』—…]{1,80}$")


def fetch():
    url = 'https://ntfy.sh/' + TOPIC + '/json?poll=1&since=72h'
    req = urllib.request.Request(url, headers={'Accept': 'application/x-ndjson', 'User-Agent': 'movies-intake'})
    raw = urllib.request.urlopen(req, timeout=30).read().decode('utf-8', 'replace')
    out = []
    for line in raw.splitlines():
        line = line.strip()
        if not line: continue
        try: j = json.loads(line)
        except Exception: continue
        if j.get('event') == 'message': out.append(j)
    return out


def main():
    try: msgs = fetch()
    except Exception as e:
        print('ntfy fetch failed:', e); return 0
    data = json.load(open(DATA, encoding='utf-8'))
    movies = data.get('movies') or []
    try: seen = set(json.load(open(SEEN, encoding='utf-8')))
    except Exception: seen = set()
    ids = {m.get('id') for m in movies}
    today = datetime.datetime.now(datetime.timezone.utc).date().isoformat()
    todays = sum(1 for m in movies if m.get('added') == today)
    added = skipped = 0
    new_seen = list(seen)
    for j in sorted(msgs, key=lambda x: x.get('time', 0)):
        mid = j.get('id')
        if mid in seen: continue
        new_seen.append(mid)
        try: payload = json.loads(j.get('message', ''))
        except Exception: continue
        if not isinstance(payload, dict) or payload.get('kind') != 'movie-add': continue
        title = re.sub(r'\s+', ' ', str(payload.get('title', ''))).strip()
        if not title or not TITLE_RE.match(title) or todays >= DAILY_CAP:
            skipped += 1; continue
        note = re.sub(r'\s+', ' ', str(payload.get('note', ''))).strip()[:120]
        m = {'id': str(payload.get('id') or ('a' + str(mid))), 'title': title, 'status': 'watch', 'score': None, 'rank': None, 'note': note, 'added': today}
        if m['id'] in ids: continue
        movies.append(m); ids.add(m['id']); todays += 1; added += 1
    if added:
        data['movies'] = movies; data['updated'] = today
        with open(DATA, 'w', encoding='utf-8') as f:
            json.dump(data, f, ensure_ascii=False, indent=2); f.write('\n')
    with open(SEEN, 'w', encoding='utf-8') as f:
        json.dump(new_seen[-1000:], f, ensure_ascii=False)
    try: urllib.request.urlopen('https://ntfy.sh/' + TOPIC + '/clear', timeout=15)
    except Exception: pass
    print('added', added, 'skipped', skipped)
    open(os.path.join(ROOT, '.movies_added'), 'w').write(str(added))
    return 0


if __name__ == '__main__':
    sys.exit(main())
