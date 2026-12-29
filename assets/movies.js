/* 影视名单 —— 读站点生成的公开 JSON；写回有两条路：
   1) 匿名添加：发到公共 ntfy 中继的私密话题，由 GitHub Action 每 10 分钟收件（任何设备都能用，不用令牌）
   2) 管理：贴 GitHub 细粒度令牌，可编辑 / 删除（令牌只存在这个浏览器的 localStorage 里） */
(function () {
  'use strict';

  var REPO_DEFAULT = 'LazyPasserby/LazyPasserby.github.io';
  var DATA_PATH = '_data/movies.json';
  var API = 'https://api.github.com';

  var KEY_REPO = 'mv_repo';
  var KEY_TOKEN = 'mv_token';

  /* 匿名添加话题名：优先读 movies.md 里注入的 window.__MV_TOPIC（来自 _config.yml 的 movies_topic）。 */
  var ANON_TOPIC = '';

  var anonOn = true;

  /* 本机先垫上刚匿名添加的条目（真正进仓库要等收件任务） */
  function anonKey() { return 'mv_anon_v1'; }
  function loadAnon() {
    try { return JSON.parse(localStorage.getItem(anonKey()) || '[]') || []; } catch (e) { return []; }
  }
  function saveAnon(list) {
    try { localStorage.setItem(anonKey(), JSON.stringify(list.slice(-50))); } catch (e) {}
  }
  function bakeAnon() {
    var list = loadAnon();
    var seen = {};
    state.movies.forEach(function (m) { seen[m.id] = 1; });
    list.forEach(function (m) { if (!seen[m.id]) state.movies.push(m); });
  }

  var state = {
    movies: [],
    filter: 'all',
    sort: 'rank',
    q: '',
    editingId: null,
    sha: null,
    repo: REPO_DEFAULT,
    token: ''
  };

  var $ = function (id) { return document.getElementById(id); };
  function els() {
    return {
      list: $('mv-list'), form: $('mv-form'), editor: $('mv-editor'),
      title: $('mv-title'), status: $('mv-status'), score: $('mv-score'),
      rank: $('mv-rank'), note: $('mv-note'), save: $('mv-save'),
      cancel: $('mv-cancel'), formMsg: $('mv-form-msg'), msg: $('mv-msg'),
      sort: $('mv-sort'), q: $('mv-q'),
      anonBox: $('mv-anon-box'), anonMsg: $('mv-anon-msg'),
      guess: $('mv-guess'), guessBtn: $('mv-guess-btn'), guesses: $('mv-guesses'),
      authState: $('mv-auth-state'), authToggle: $('mv-auth-toggle'),
      authPanel: $('mv-auth-panel'), repo: $('mv-repo'), token: $('mv-token'),
      authSave: $('mv-auth-save'), authClear: $('mv-auth-clear'), authMsg: $('mv-auth-msg')
    };
  }

  /* ---------- 小工具 ---------- */
  function newId() {
    return 'm' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  }

  function base64Encode(str) {
    var bytes = new TextEncoder().encode(str);
    var bin = '';
    for (var i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    return btoa(bin);
  }

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function showMsg(msg, kind) {
    var e = els();
    if (!e.msg) return;
    e.msg.textContent = msg || '';
    e.msg.className = 'mv-msg mv-global' + (kind === 'err' ? ' is-err' : kind === 'ok' ? ' is-ok' : '');
  }

  /* ---------- 读公开数据 ---------- */
  function loadPublicData() {
    var pageDir = window.location.origin + window.location.pathname.replace(/[^\/]*$/, '');
    var url = pageDir + 'data.json';
    return fetch(url, { cache: 'no-store' }).then(function (res) {
      if (!res.ok) throw new Error('读取公开名单失败（' + res.status + '）');
      return res.json();
    }).then(function (json) {
      state.movies = (json && json.movies) || [];
      render();
    }).catch(function (err) {
      state.movies = [];
      render();
      showMsg('读取名单失败：' + err.message + '（刷新页面试试）', 'err');
    });
  }

  /* ---------- 管理写回：GitHub 内容接口 ---------- */
  function ghHeaders() {
    return {
      'Authorization': 'Bearer ' + state.token,
      'Accept': 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      'Content-Type': 'application/json'
    };
  }

  function getFileSha() {
    return fetch(API + '/repos/' + state.repo + '/contents/' + DATA_PATH, {
      headers: ghHeaders(), cache: 'no-store'
    }).then(function (res) {
      if (res.status === 404) return null;
      if (!res.ok) {
        return res.text().then(function (t) { throw new Error('读取文件信息失败（' + res.status + '）' + t.slice(0, 120)); });
      }
      return res.json();
    }).then(function (j) { return j && j.sha ? j.sha : null; });
  }

  function saveData() {
    var data = {
      updated: new Date().toISOString().slice(0, 10),
      movies: state.movies
    };
    var body = {
      message: 'movies: update ' + new Date().toISOString().slice(0, 10),
      content: base64Encode(JSON.stringify(data, null, 2) + '\n')
    };
    if (state.sha) body.sha = state.sha;

    return fetch(API + '/repos/' + state.repo + '/contents/' + DATA_PATH, {
      method: 'PUT',
      headers: ghHeaders(),
      body: JSON.stringify(body)
    }).then(function (res) {
      if (!res.ok) {
        return res.text().then(function (t) {
          throw new Error('保存失败（' + res.status + '）' + t.slice(0, 160));
        });
      }
      return res.json();
    }).then(function (j) {
      if (j && j.content && j.content.sha) state.sha = j.content.sha;
      else getFileSha().then(function (sha) { state.sha = sha; }).catch(function () {});
    }).catch(function (err) {
      state.sha = null;
      throw err;
    });
  }

  /* ---------- 匿名添加：发到公共 ntfy 中继的私密话题（页面不直接写 GitHub） ----------
     2026-12 实测 ntfy.sh 会拦浏览器发来的请求（返回 403），所以改用两个允许网页跨域提交的公共实例：
     先试 adminforge，不通再试 mzte。收件脚本（.github/scripts/movies-intake.py）会把两个实例上的同一话题都读一遍。 */
  function topic() { return String(window.__MV_TOPIC || ANON_TOPIC || '').trim(); }
  function canAnon() { return !!topic(); }
  var ANON_HOSTS = ['https://ntfy.adminforge.de', 'https://ntfy.mzte.de'];
  var KEY_ANON_HOST = 'mv_anon_host';

  function anonHosts() {
    var list = ANON_HOSTS.slice();
    try {
      var last = localStorage.getItem(KEY_ANON_HOST);
      if (last && list.indexOf(last) > 0) { list.splice(list.indexOf(last), 1); list.unshift(last); }
    } catch (e) {}
    return list;
  }

  /* 向一个中继发一次；最多等 12 秒，超时就换下一个 */
  function postOnce(host, payload) {
    return new Promise(function (resolve, reject) {
      var done = false;
      var ctrl = (typeof AbortController !== 'undefined') ? new AbortController() : null;
      var timer = setTimeout(function () {
        if (done) return; done = true;
        if (ctrl) { try { ctrl.abort(); } catch (e) {} }
        reject(new Error('超时'));
      }, 12000);
      var opt = { method: 'POST', headers: { 'Content-Type': 'text/plain; charset=utf-8' }, body: JSON.stringify(payload) };
      if (ctrl) opt.signal = ctrl.signal;
      fetch(host + '/' + encodeURIComponent(topic()), opt).then(function (res) {
        if (done) return;
        done = true; clearTimeout(timer);
        if (res && res.ok) resolve(res); else reject(new Error('HTTP ' + (res ? res.status : '?')));
      }, function (err) {
        if (done) return;
        done = true; clearTimeout(timer);
        reject(err);
      });
    });
  }

  function anonAdd(movie) {
    if (!canAnon()) return Promise.reject(new Error('匿名添加还没配置'));
    /* 同一设备 10 秒内只能提交一次（只防手滑，不是安全措施） */
    var last = 0;
    try { last = Number(localStorage.getItem('mv_anon_ts') || 0); } catch (e) {}
    if (Date.now() - last < 10000) return Promise.reject(new Error('操作太快了，过几秒再试'));
    var payload = { kind: 'movie-add', id: movie.id, title: movie.title, note: movie.note || '' };
    var hosts = anonHosts();
    var i = 0;
    function next() {
      if (i >= hosts.length) return Promise.reject(new Error('添加服务暂时连不上，请稍后再试'));
      var host = hosts[i++];
      return postOnce(host, payload).then(function () {
        try { localStorage.setItem(KEY_ANON_HOST, host); localStorage.setItem('mv_anon_ts', String(Date.now())); } catch (e) {}
        return { ok: true };
      }, function () { return next(); });
    }
    return next();
  }

  function refreshStatus() { anonOn = canAnon(); updateAuthUI(); return Promise.resolve(); }

  /* ---------- 排序 / 筛选 ---------- */
  function filtered() {
    var out = state.movies.slice();
    if (state.filter === 'watch') out = out.filter(function (m) { return m.status !== 'watched'; });
    else if (state.filter === 'watched') out = out.filter(function (m) { return m.status === 'watched'; });

    if (state.q) {
      var q = state.q.toLowerCase();
      out = out.filter(function (m) {
        return (m.title || '').toLowerCase().indexOf(q) >= 0 || (m.note || '').toLowerCase().indexOf(q) >= 0;
      });
    }

    function rankVal(m) { return m.rank == null && m.rank !== 0 ? Infinity : Number(m.rank); }
    function scoreVal(m) { return m.score == null && m.score !== 0 ? -Infinity : Number(m.score); }

    out.sort(function (a, b) {
      if (state.sort === 'score') {
        return scoreVal(b) - scoreVal(a) || rankVal(a) - rankVal(b) || (a.title || '').localeCompare(b.title || '');
      }
      if (state.sort === 'recent') {
        return String(b.added || '').localeCompare(String(a.added || '')) || rankVal(a) - rankVal(b);
      }
      if (state.sort === 'title') {
        return (a.title || '').localeCompare(b.title || '');
      }
      return rankVal(a) - rankVal(b) || scoreVal(b) - scoreVal(a) || (a.title || '').localeCompare(b.title || '');
    });
    return out;
  }

  /* ---------- 渲染 ---------- */
  function renderCounts() {
    var all = state.movies.length;
    var watched = state.movies.filter(function (m) { return m.status === 'watched'; }).length;
    var watch = all - watched;
    var counts = { all: all, watch: watch, watched: watched };
    var tabs = document.querySelectorAll('.mv-tab');
    for (var i = 0; i < tabs.length; i++) {
      var f = tabs[i].getAttribute('data-filter');
      var n = tabs[i].querySelector('.mv-n');
      if (n) n.textContent = counts[f] == null ? '' : counts[f];
      tabs[i].classList.toggle('is-on', f === state.filter);
    }
  }

  function render() {
    var e = els();
    if (!e.list) return;
    renderCounts();

    var list = filtered();
    if (!list.length) {
      e.list.innerHTML = '<p class="mv-empty">还没有条目。点下面的「＋ 添加 / 编辑」加第一条吧。' +
        (canAnon() || state.token ? '' : '（当前没开匿名添加，也没设置密钥，只能看。）') + '</p>';
      return;
    }

    var html = list.map(function (m) {
      var watched = m.status === 'watched';
      var rank = m.rank == null ? '' : String(m.rank);
      var rankClass = 'mv-rank' + (rank === '1' ? ' s1' : rank === '2' ? ' s2' : '') + (rank ? '' : ' none');
      var rankText = rank ? '#' + esc(rank) : '—';
      var score = (m.score == null) ? '' : String(m.score);
      var star = score ? '<span class="mv-star">★ ' + esc(score) + '</span>' : '';
      var acts = state.token
        ? '<span class="mv-acts" data-act="edit" data-id="' + esc(m.id) + '"><button type="button" class="mv-mini" data-edit="' + esc(m.id) + '">编辑</button><button type="button" class="mv-mini" data-del="' + esc(m.id) + '">删除</button></span>'
        : '';
      return '<div class="mv-row">' +
        '<span class="mv-rankwrap"><span class="' + rankClass + '">' + rankText + '</span></span>' +
        '<span class="mv-main">' +
          '<span class="mv-title' + (watched ? '' : ' is-watch') + '">' + esc(m.title) + '</span>' +
          (m.note ? '<span class="mv-note">' + esc(m.note) + '</span>' : '') +
        '</span>' +
        '<span class="mv-side">' +
          '<span class="mv-badge ' + (watched ? 'watched' : 'watch') + '">' + (watched ? '已看' : '待看') + '</span>' +
          star + acts +
        '</span>' +
      '</div>';
    }).join('');

    e.list.innerHTML = html;
  }

  /* ---------- 表单 ---------- */
  function editMovie(id) {
    var m = state.movies.filter(function (x) { return x.id === id; })[0];
    if (!m) return;
    var e = els();
    state.editingId = id;
    e.title.value = m.title || '';
    e.status.value = m.status === 'watched' ? 'watched' : 'watch';
    e.score.value = (m.score == null) ? '' : m.score;
    e.rank.value = (m.rank == null) ? '' : m.rank;
    e.note.value = m.note || '';
    e.save.textContent = '保存修改';
    e.cancel.hidden = false;
    e.editor.open = true;
    e.formMsg.textContent = '正在编辑：' + m.title;
    e.editor.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }

  function resetForm() {
    var e = els();
    state.editingId = null;
    e.form.reset();
    e.status.value = 'watch';
    e.save.textContent = '保存';
    e.cancel.hidden = true;
    e.formMsg.textContent = '';
  }

  function readForm() {
    var e = els();
    var title = e.title.value.trim();
    if (!title) return { err: '请填写片名' };
    if (title.length > 80) return { err: '片名最多 80 个字' };
    var score = e.score.value.trim() === '' ? null : Number(e.score.value);
    if (score !== null && (isNaN(score) || score < 1 || score > 10)) return { err: '评分只能是 1 到 10 之间（可留空）' };
    var rank = e.rank.value.trim() === '' ? null : Number(e.rank.value);
    if (rank !== null && (!isFinite(rank) || rank < 1 || Math.floor(rank) !== rank)) return { err: '排名只能填 1、2、3… 这样的整数（可留空）' };
    return {
      movie: {
        title: title,
        status: e.status.value === 'watched' ? 'watched' : 'watch',
        score: score,
        rank: rank,
        note: e.note.value.trim().slice(0, 120)
      }
    };
  }

  function onSubmit(ev) {
    ev.preventDefault();
    var r = readForm();
    if (r.err) { els().formMsg.textContent = r.err; return; }

    var e = els();
    e.save.disabled = true;

    /* 没有令牌：匿名添加；有令牌且没在编辑：仍然走匿名添加，省掉 sha 冲突 */
    if (!state.token || !state.editingId) {
      if (!canAnon()) {
        e.save.disabled = false;
        showMsg('现在只能看：匿名添加接口还没配置，也没设置管理密钥。', 'err');
        return;
      }
      var movie = Object.assign({ id: newId(), added: new Date().toISOString().slice(0, 10) }, r.movie);
      anonAdd(movie).then(function (j) {
        state.movies.push(movie);
        var al = loadAnon(); al.push(movie); saveAnon(al);
        showMsg('已添加 ✓ 约 10 分钟内线上生效。', 'ok');
        resetForm();
        render();
      }).catch(function (err) {
        e.formMsg.textContent = '添加失败：' + (err.message || err);
      }).then(function () { e.save.disabled = false; });
      return;
    }

    var idx = -1;
    for (var i = 0; i < state.movies.length; i++) if (state.movies[i].id === state.editingId) { idx = i; break; }
    if (idx >= 0) {
      var old = state.movies[idx];
      state.movies[idx] = Object.assign({}, old, r.movie, { id: old.id, added: old.added });
    }
    saveData().then(function () {
      showMsg('已保存 ✓ 约 10 分钟内线上生效。', 'ok');
      resetForm();
      render();
    }).catch(function (err) {
      e.formMsg.textContent = err.message || String(err);
    }).then(function () {
      e.save.disabled = false;
    });
  }

  function onListClick(ev) {
    var t = ev.target;
    if (!(t && t.getAttribute)) return;
    var id = t.getAttribute('data-edit');
    if (id) { editMovie(id); return; }
    id = t.getAttribute('data-del');
    if (id) {
      if (!state.token) { showMsg('没设置管理密钥，不能删除。', 'err'); return; }
      var m = state.movies.filter(function (x) { return x.id === id; })[0];
      if (!m) return;
      if (!window.confirm('确定删除「' + m.title + '」吗？')) return;
      var before = state.movies;
      state.movies = state.movies.filter(function (x) { return x.id !== id; });
      saveData().then(function () {
        showMsg('已删除 ✓', 'ok');
        render();
      }).catch(function (err) {
        state.movies = before;
        showMsg('删除失败：' + (err.message || err), 'err');
        render();
      });
    }
  }

  /* ---------- 猜名字 ---------- */
  function setAnonMsg(msg, kind) {
    var e = els();
    if (!e.anonMsg) return;
    e.anonMsg.textContent = msg || '';
    e.anonMsg.className = 'mv-msg' + (kind === 'err' ? ' is-err' : kind === 'ok' ? ' is-ok' : '');
  }

  function renderGuesses(list) {
    var box = els().guesses;
    if (!box) return;
    if (!list || !list.length) {
      box.innerHTML = '';
      return;
    }
    box.innerHTML = list.map(function (g) {
      return '<div class="mv-g-row"><span class="mv-g-name">' + esc(g) + '</span>' +
        '<button type="button" class="mv-mini" data-pick="' + esc(g) + '">添加</button></div>';
    }).join('');
  }

  function doGuess() {
    var e = els();
    var name = (e.guess && e.guess.value || '').trim();
    if (!name) { setAnonMsg('先输入一个片名再猜。', 'err'); return; }
    if (!canAnon()) { setAnonMsg('匿名添加还没配置，先不能猜。', 'err'); return; }
    renderGuesses([name]);
    setAnonMsg('点「添加」把「' + name + '」加进想看名单。', 'ok');
  }

  function onGuessesClick(ev) {
    var t = ev.target;
    if (!(t && t.getAttribute)) return;
    var name = t.getAttribute('data-pick');
    if (!name) return;
    t.disabled = true;
    var movie = { id: newId(), added: new Date().toISOString().slice(0, 10), title: name, status: 'watch', score: null, rank: null, note: '' };
    anonAdd(movie).then(function () {
      state.movies.push(movie);
      var al = loadAnon(); al.push(movie); saveAnon(al);
      setAnonMsg('已添加「' + name + '」✓ 约 10 分钟内线上生效。', 'ok');
      render();
    }).catch(function (err) {
      setAnonMsg('添加失败：' + (err.message || err), 'err');
    }).then(function () { t.disabled = false; });
  }

  /* ---------- 管理密钥 ---------- */
  function updateAuthUI() {
    var e = els();
    if (e.anonBox) e.anonBox.hidden = !(canAnon() && anonOn);
    if (!e.authState) return;
    if (state.token) {
      e.authState.textContent = '🔓 管理已解锁（' + state.repo + '）';
      e.authToggle.textContent = '修改密钥';
      e.authPanel.hidden = true;
    } else {
      e.authState.textContent = canAnon() ? '🌐 公开模式：任何设备都能添加' : '🔒 只读模式（只能看）';
      e.authToggle.textContent = canAnon() ? '管理密钥（可选）' : '设置管理密钥';
    }
    if (e.repo) e.repo.value = state.repo;
    if (e.token) e.token.value = '';
  }

  function onAuthSave() {
    var e = els();
    var repo = (e.repo.value || '').trim();
    var token = (e.token.value || '').trim();
    if (!/^[\w.-]+\/[\w.-]+$/.test(repo)) { e.authMsg.textContent = '仓库格式不对，应该像 LazyPasserby/LazyPasserby.github.io'; e.authMsg.className = 'mv-msg is-err'; return; }
    if (!token) { e.authMsg.textContent = '请粘贴令牌'; e.authMsg.className = 'mv-msg is-err'; return; }
    e.authSave.disabled = true;
    e.authMsg.textContent = '正在验证…';

    var oldRepo = state.repo, oldToken = state.token, oldSha = state.sha;
    state.repo = repo; state.token = token;

    getFileSha().then(function (sha) {
      state.sha = sha;
      localStorage.setItem(KEY_REPO, repo);
      localStorage.setItem(KEY_TOKEN, token);
      e.authMsg.textContent = '验证成功 ✓ 已保存到这台设备';
      e.authMsg.className = 'mv-msg is-ok';
      updateAuthUI();
      loadPublicData();
    }).catch(function (err) {
      state.repo = oldRepo; state.token = oldToken; state.sha = oldSha;
      e.authMsg.textContent = '验证失败：' + (err.message || err);
      e.authMsg.className = 'mv-msg is-err';
    }).then(function () { e.authSave.disabled = false; });
  }

  /* ---------- 启动 ---------- */
  function boot() {
    var e = els();
    if (!e.list) return;

    state.repo = localStorage.getItem(KEY_REPO) || REPO_DEFAULT;
    state.token = localStorage.getItem(KEY_TOKEN) || '';
    updateAuthUI();

    if (e.q) e.q.addEventListener('input', function () { state.q = e.q.value.trim(); render(); });
    if (e.sort) e.sort.addEventListener('change', function () { state.sort = e.sort.value; render(); });

    var tabs = document.querySelectorAll('.mv-tab');
    for (var i = 0; i < tabs.length; i++) {
      (function (tab) {
        tab.addEventListener('click', function () {
          state.filter = tab.getAttribute('data-filter');
          render();
        });
      })(tabs[i]);
    }

    e.form.addEventListener('submit', onSubmit);
    if (e.cancel) e.cancel.addEventListener('click', resetForm);
    e.list.addEventListener('click', onListClick);
    if (e.guessBtn) e.guessBtn.addEventListener('click', doGuess);
    if (e.guess) e.guess.addEventListener('keydown', function (ev) { if (ev.key === 'Enter') { ev.preventDefault(); doGuess(); } });
    if (e.guesses) e.guesses.addEventListener('click', onGuessesClick);

    if (e.authToggle) e.authToggle.addEventListener('click', function () {
      e.authPanel.hidden = !e.authPanel.hidden;
      if (!e.authPanel.hidden) { updateAuthUI(); e.authPanel.hidden = false; }
    });
    if (e.authSave) e.authSave.addEventListener('click', onAuthSave);
    if (e.authClear) e.authClear.addEventListener('click', function () {
      localStorage.removeItem(KEY_TOKEN);
      state.token = '';
      state.sha = null;
      updateAuthUI();
      e.authMsg.textContent = '已忘记这台设备的密钥';
      e.authMsg.className = 'mv-msg';
      render();
    });

    function afterLoad() { bakeAnon(); render(); }
    refreshStatus();
    if (state.token) {
      getFileSha().then(function (sha) {
        state.sha = sha;
        return loadPublicData().then(afterLoad);
      }).catch(function (err) {
        showMsg('验证管理密钥失败：' + (err.message || err), 'err');
        return loadPublicData().then(afterLoad);
      });
    } else {
      loadPublicData().then(afterLoad);
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
