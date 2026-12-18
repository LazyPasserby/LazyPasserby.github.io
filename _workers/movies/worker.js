/**
 * 影视名单 · 匿名添加转发（Cloudflare Worker，免费版够用）
 *
 * 作用：让任何设备上的访客都能「加一条想看的片子」，而不用拿 GitHub 令牌。
 * 它做的事：校验名字 → 记到 KV（当天清单）→ 定时（或有人打开页面时）写回仓库的 _data/movies.json。
 * 令牌藏在 Cloudflare 的环境变量里（GITHUB_TOKEN），不会出现在网页上。
 *
 * 需要的绑定：
 *   KV 命名空间   MOVIES   （给每天的新名字做缓冲 + 限流）
 *   环境变量      GITHUB_TOKEN  （细粒度令牌：只给 LazyPasserby/LazyPasserby.github.io 的 Contents 读写）
 *   可选环境变量  REPO         默认 LazyPasserby/LazyPasserby.github.io
 */

const REPO_DEFAULT = 'LazyPasserby/LazyPasserby.github.io';
const DATA_PATH = '_data/movies.json';
const TITLE_RE = /^[\u4e00-\u9fff\u3400-\u4dbfA-Za-z0-9\s.:!?,()&'"\-\/·、，。！？：；（）【】《》「」『』—…]{1,80}$/;
const DAILY_CAP = 30;      // 每天匿名最多加 30 条，防止被刷
const RATE_SECONDS = 10;   // 同一设备 10 秒内最多一次

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'access-control-allow-origin': '*',
      'cache-control': 'no-store'
    }
  });
}

function cors() {
  return new Response(null, {
    headers: {
      'access-control-allow-origin': '*',
      'access-control-allow-methods': 'GET,POST,OPTIONS',
      'access-control-allow-headers': 'content-type'
    }
  });
}

function today() {
  return new Date().toISOString().slice(0, 10);
}

function cleanTitle(t) {
  if (typeof t !== 'string') return '';
  var s = t.replace(/\s+/g, ' ').trim();
  if (!s || s.length > 80) return '';
  return s;
}

function validTitle(s) {
  if (!s) return false;
  // 只允许中文、英文字母数字、常用标点，挡住 HTML / 脚本
  return TITLE_RE.test(s);
}

function uuid() {
  return 'a' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}

async function gh(env, method, path, body) {
  var repo = env.REPO || REPO_DEFAULT;
  var res = await fetch('https://api.github.com/repos/' + repo + '/contents/' + DATA_PATH, {
    method: method,
    headers: {
      'Authorization': 'Bearer ' + env.GITHUB_TOKEN,
      'Accept': 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      'User-Agent': 'movies-anon-worker'
    },
    body: body ? JSON.stringify(body) : undefined
  });
  if (!res.ok && res.status !== 404) {
    var t = await res.text();
    throw new Error('github ' + res.status + ': ' + t.slice(0, 200));
  }
  return res;
}

function b64(str) {
  var bytes = new TextEncoder().encode(str);
  var bin = '';
  for (var i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin);
}

function b64decode(str) {
  var bin = atob(String(str).replace(/\s/g, ''));
  var bytes = new Uint8Array(bin.length);
  for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new TextDecoder().decode(bytes);
}

/** 把 KV 里当天还没写回仓库的新名字合并进仓库 JSON（写回 GitHub，1 分钟后 Pages 重新生成） */
async function flushPending(env, force) {
  if (!env.MOVIES || !env.GITHUB_TOKEN) return { flushed: 0, skipped: 'no-binding' };
  var pending = JSON.parse((await env.MOVIES.get('pending')) || '[]');
  if (!pending.length) return { flushed: 0 };

  var res = await gh(env, 'GET');
  var sha = null, movies = [], updated = '';
  if (res.status !== 404) {
    var j = await res.json();
    sha = j.sha;
    var cur = JSON.parse(b64decode(j.content));
    movies = (cur && cur.movies) || [];
    updated = cur.updated || '';
  }

  var ids = {};
  movies.forEach(function (m) { ids[m.id] = 1; });
  var added = 0;
  pending.forEach(function (m) {
    if (!ids[m.id]) { movies.push(m); ids[m.id] = 1; added++; }
  });
  if (added) {
    var data = { updated: today(), movies: movies };
    var body = {
      message: 'movies: anon add ' + added + ' (' + today() + ')',
      content: b64(JSON.stringify(data, null, 2) + '\n')
    };
    if (sha) body.sha = sha;
    var put = await gh(env, 'PUT', body);
    if (!put.ok) throw new Error('put failed ' + put.status);
  }

  // 只把已写回仓库的清掉
  await env.MOVIES.put('pending', JSON.stringify([]));
  return { flushed: added };
}

export default {
  async fetch(request, env) {
    var url = new URL(request.url);
    var path = url.pathname.replace(/\/+$/, '') || '/';

    if (request.method === 'OPTIONS') return cors();

    if (request.method === 'GET' && path === '/') return json({ ok: true, service: 'movies-anon' });

    if (request.method === 'GET' && path === '/status') {
      var pend = JSON.parse((await env.MOVIES?.get('pending')) || '[]');
      return json({ ok: true, anon: true, pending: pend.length });
    }

    if (request.method === 'GET' && path === '/guess') {
      var q = cleanTitle(url.searchParams.get('name') || '');
      if (!q) return json({ ok: false, error: '先输入片名' }, 400);
      var key = 'g:' + encodeURIComponent(q) + ':' + today();
      var hit = null;
      if (env.MOVIES) {
        hit = await env.MOVIES.get(key);
      }
      var matches = hit ? JSON.parse(hit) : [];
      // KV 没命中时先用提交过来的名字本身兜底（也能被前端直接添加）
      return json({ ok: true, matches: matches, source: hit ? 'cache' : 'self' });
    }

    if (request.method === 'POST' && path === '/add') {
      var body = null;
      try { body = await request.json(); } catch (e) { return json({ ok: false, error: '请求格式不对' }, 400); }
      var title = cleanTitle(body && body.title);
      if (!title || !validTitle(title)) return json({ ok: false, error: '片名不合法（最多 80 字，只允许中文英文数字和常用标点）' }, 400);

      // 同一 IP 限流（用 KV 的 TTL 做简单的 10 秒节流）
      var ip = request.headers.get('cf-connecting-ip') || 'unknown';
      var rlKey = 'rl:' + ip;
      if (env.MOVIES) {
        var last = await env.MOVIES.get(rlKey);
        if (last) return json({ ok: false, error: '操作太快了，过几秒再试' }, 429);
        await env.MOVIES.put(rlKey, '1', { expirationTtl: RATE_SECONDS });
      }

      // 每日上限
      var capKey = 'cap:' + today();
      var count = 0;
      if (env.MOVIES) count = parseInt((await env.MOVIES.get(capKey)) || '0', 10);
      if (count >= DAILY_CAP) return json({ ok: false, error: '今天匿名添加的名额用完了，明天再来' }, 429);
      if (env.MOVIES) await env.MOVIES.put(capKey, String(count + 1), { expirationTtl: 48 * 3600 });

      var movie = {
        id: uuid(),
        title: title,
        status: body.status === 'watched' ? 'watched' : 'watch',
        score: null,
        rank: null,
        note: cleanTitle(body.note) ? cleanTitle(body.note).slice(0, 120) : '',
        added: today()
      };

      if (env.MOVIES) {
        var pending = JSON.parse((await env.MOVIES.get('pending')) || '[]');
        pending.push(movie);
        await env.MOVIES.put('pending', JSON.stringify(pending.slice(-200)));
      }

      // 立刻尝试写回仓库（失败也没关系，定时任务还会再试）
      var result = null;
      try { result = await flushPending(env); } catch (e) { result = { error: String(e) }; }

      return json({ ok: true, movie: movie, flushed: result });
    }

    return json({ ok: false, error: 'not found' }, 404);
  },

  async scheduled(event, env, ctx) {
    try { await flushPending(env, true); } catch (e) { console.error('scheduled flush failed', e); }
  }
};
