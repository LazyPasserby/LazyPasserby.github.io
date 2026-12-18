---
layout: page
title: 影视名单
index_label: "4.0"
permalink: /movies/
---


<div id="movie-app" class="mv-app">

  <div class="mv-toolbar">
    <div class="mv-tabs" role="tablist" aria-label="状态筛选">
      <button type="button" class="mv-tab is-on" data-filter="all">全部 <span class="mv-n">0</span></button>
      <button type="button" class="mv-tab" data-filter="watch">待看 <span class="mv-n">0</span></button>
      <button type="button" class="mv-tab" data-filter="watched">已看 <span class="mv-n">0</span></button>
    </div>
    <div class="mv-tools">
      <select id="mv-sort" class="mv-input" aria-label="排序方式">
        <option value="rank">按排名（高分在前）</option>
        <option value="score">按评分（高到低）</option>
        <option value="recent">按加入时间（新的在前）</option>
        <option value="title">按片名（A→Z）</option>
      </select>
      <input id="mv-q" class="mv-input" type="search" placeholder="搜片名 / 备注" aria-label="搜索">
    </div>
  </div>

  <div class="mv-list" id="mv-list" aria-live="polite">
    <p class="mv-empty">正在读取名单…</p>
  </div>

  <details class="mv-editor" id="mv-editor">
    <summary>＋ 添加 / 编辑</summary>

    <div class="mv-anon" id="mv-anon-box" hidden>
      <div class="mv-anon-head">
        <b>匿名添加（任何设备都能用，不用密钥）</b>
        <span class="mv-msg" id="mv-anon-msg"></span>
      </div>
      <p class="mv-hint">先在下面「片名」输入想看的名字，点「猜名字」，再从结果里挑一条点「添加」；也可以直接在表格里填完点保存。</p>
      <div class="mv-anon-row">
        <input id="mv-guess" class="mv-input" type="text" maxlength="80" placeholder="输入片名，比如：流浪地球" spellcheck="false">
        <button type="button" class="mv-btn" id="mv-guess-btn">猜名字</button>
      </div>
      <div class="mv-guess" id="mv-guesses"></div>
    </div>

    <form id="mv-form" class="mv-form" autocomplete="off">
      <label class="mv-field">
        <span>片名 <em>*</em></span>
        <input id="mv-title" class="mv-input" type="text" maxlength="80" placeholder="例如：流浪地球" required>
      </label>
      <label class="mv-field">
        <span>状态</span>
        <select id="mv-status" class="mv-input">
          <option value="watch">未观看（待看）</option>
          <option value="watched">已观看</option>
        </select>
      </label>
      <label class="mv-field">
        <span>评分（1–10，可留空）</span>
        <input id="mv-score" class="mv-input" type="number" min="1" max="10" step="0.5" placeholder="未打分">
      </label>
      <label class="mv-field">
        <span>排名（≥1，可留空；已看里 1 最高）</span>
        <input id="mv-rank" class="mv-input" type="number" min="1" step="1" placeholder="自动">
      </label>
      <label class="mv-field mv-wide">
        <span>备注（可选，比如「剧」「完结」「想看的理由」）</span>
        <input id="mv-note" class="mv-input" type="text" maxlength="120" placeholder="一句话备注">
      </label>
      <div class="mv-form-act mv-wide">
        <button type="submit" class="mv-btn mv-primary" id="mv-save">保存</button>
        <button type="button" class="mv-btn" id="mv-cancel" hidden>取消编辑</button>
        <span class="mv-msg" id="mv-form-msg"></span>
      </div>
    </form>
  </details>

  <div class="mv-auth" id="mv-auth">
    <div class="mv-auth-row">
      <span class="mv-auth-state" id="mv-auth-state">🌐 公开模式：任何设备都能添加</span>
      <button type="button" class="mv-btn" id="mv-auth-toggle">管理密钥（可选）</button>
    </div>
    <div class="mv-auth-panel" id="mv-auth-panel" hidden>
      <p class="mv-hint">密钥是可选项：填上后你会看到「删除」「编辑」按钮，能删掉别人乱加的东西。不填也能添加。令牌只存在<b>你自己的浏览器</b>里。</p>
      <label class="mv-field">
        <span>仓库</span>
        <input id="mv-repo" class="mv-input" type="text" value="LazyPasserby/LazyPasserby.github.io" spellcheck="false">
      </label>
      <label class="mv-field">
        <span>令牌（github_pat_ 开头）</span>
        <input id="mv-token" class="mv-input" type="password" placeholder="github_pat_…" spellcheck="false" autocomplete="off">
      </label>
      <div class="mv-form-act">
        <button type="button" class="mv-btn mv-primary" id="mv-auth-save">验证并保存</button>
        <button type="button" class="mv-btn" id="mv-auth-clear">忘记这台设备上的密钥</button>
        <span class="mv-msg" id="mv-auth-msg"></span>
      </div>
    </div>
  </div>

  <p class="mv-msg mv-global" id="mv-msg" role="status"></p>
  <script>window.__MV_ANON_API = "{{ site.movies_api | default: '' }}";</script>
  <p class="mv-foot">数据存在仓库的 <code>_data/movies.json</code>，保存后 GitHub Pages 约 1 分钟自动重新上线。匿名添加会走一个免费转发接口。</p>
</div>

<script src="{{ '/assets/movies.js' | relative_url }}" defer></script>