#!/usr/bin/env python3
"""影视名单 · 云端收件：从公共 ntfy 中继的私密话题拉取新片名 → 合并进 _data/movies.json

页面用浏览器直接 POST 到中继。ntfy.sh 现在会拦浏览器请求（返回 403），所以改用两个允许网页跨域提交的公共实例，
两个实例都读同一个话题，哪个有消息就用哪个。中继上的消息不删，靠 _data/movies_seen.json 里的消息 id 去重，
所以每 10 分钟重复读到旧消息也不会重复添加。
"""
import datetime, json, os, re, sys, urllib.request

ROOT = os.getcwd()
DATA = os.path.join(ROOT, '_data', 'movies.json')
SEEN = os.path.join(ROOT, '_data', 'movies_seen.json')
TOPIC = os.environ.get('MOVIES_TOPIC', 'lpass-mv-4fc8302ea850e8c1')
HOSTS = [h.strip().rstrip('/') for h in os.environ.get(
    'MOVIES_NTFY_HOSTS', 'https://ntfy.adminforge.de,https://ntfy.mzte.de').split(',') if h.strip()]
DAILY_CAP = 30

TITLE_RE = re.compile(r"^[\u4e00-\u9fff\u3400-\u4dbfA-Za-z0-9\s.:!?,()&'\"\-\/·、，。！？：；（）【】《》「」『』—…]{1,80}$")


def fetch(host):
    url = host + '/' + TOPIC + '/json?poll=1&since=72h'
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
    msgs = []
    ok_hosts = 0
    for host in HOSTS:
        try:
            msgs.extend(fetch(host)); ok_hosts += 1
        except Exception as e:
            print('ntfy fetch failed:', host, e)
    if not ok_hosts:
        print('all relays unreachable'); return 0

    data = json.load(open(DATA, encoding='utf-8'))
    movies = data.get('movies') or []
    try:
        seen_list = list(json.load(open(SEEN, encoding='utf-8')))
    except Exception:
        seen_list = []
    seen = set(seen_list)
    ids = {m.get('id') for m in movies}
    today = datetime.datetime.now(datetime.timezone.utc).date().isoformat()
    todays = sum(1 for m in movies if m.get('added') == today)
    added = skipped = 0
    seen_dirty = False
    for j in sorted(msgs, key=lambda x: x.get('time', 0)):
        mid = j.get('id')
        if not mid or mid in seen: continue
        seen.add(mid); seen_list.append(mid); seen_dirty = True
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
    if seen_dirty:
        with open(SEEN, 'w', encoding='utf-8') as f:
            json.dump(seen_list[-1000:], f, ensure_ascii=False)
    print('added', added, 'skipped', skipped)
    open(os.path.join(ROOT, '.movies_added'), 'w').write(str(added))
    return 0


if __name__ == '__main__':
    sys.exit(main())
