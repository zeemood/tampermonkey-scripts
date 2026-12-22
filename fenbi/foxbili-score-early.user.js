// ==UserScript==
// @name         FoxBili 分数源头前置
// @namespace    local.foxbili.early-score
// @version      0.1.2
// @description  接管粉笔会员模考报告官方数据，让报告首屏和晚加载页面都显示未封顶的真实分数与排名。
// @match        https://depot.fenbi.com/*
// @run-at       document-start
// @grant        none
// @inject-into  page
// @noframes
// @updateURL    https://gh-proxy.org/https://raw.githubusercontent.com/zeemood/tampermonkey-scripts/main/fenbi/foxbili-score-early.user.js
// @downloadURL  https://gh-proxy.org/https://raw.githubusercontent.com/zeemood/tampermonkey-scripts/main/fenbi/foxbili-score-early.user.js
// ==/UserScript==

(function () {
  'use strict';

  const SETTING_KEY = 'fa.feature.score-unlock';
  const TARGET_RE = /\/api\/xingce\/jams\/(?:[^/]+\/member\/report\/simple|member\/report\/positionrank)(?:[?#]|$)/;
  const stats = { observed: 0, transformed: 0 };
  const displayState = { watched: false, status: 'idle', requests: 0, repaired: 0, error: null };
  let displayTimer = 0;
  let displayRequest = null;
  let displayPayload = null;

  function enabled() {
    try {
      const value = localStorage.getItem(SETTING_KEY);
      return !(value === 'false' || value === '0');
    } catch (err) {
      return true;
    }
  }

  function isTarget(url) {
    return typeof url === 'string' && TARGET_RE.test(url);
  }

  function unlockPayload(payload) {
    if (!payload || typeof payload !== 'object') return false;
    let changed = false;
    for (const shell of [payload.data, payload]) {
      if (!shell || typeof shell !== 'object' || Array.isArray(shell)) continue;
      if (shell.limitScore !== null && shell.limitScore !== undefined) {
        shell.limitScore = null;
        changed = true;
      }
    }
    return changed;
  }

  function transformText(text) {
    if (typeof text !== 'string' || !text) return text;
    let payload;
    try { payload = JSON.parse(text); } catch (err) { return text; }
    return unlockPayload(payload) ? JSON.stringify(payload) : text;
  }

  // 官方页面只在请求响应到达时应用一次限分规则。Tampermonkey 偶尔会直到
  // 文档加载完成才注入本脚本；此时首屏已经错过，仍需用同一份官方未限分数据
  // 修正榜单中已经绘制的「85+」，而不是反复刷新碰运气。
  function displayEndpoint() {
    try {
      const location = window.location;
      if (!location || !/\/mockreport\/single\.html$/.test(location.pathname || '')) return '';
      const params = new URL(location.href).searchParams;
      const prefix = params.get('prefix') || 'xingce';
      const jamId = params.get('jamId') || '';
      if (prefix !== 'xingce' || !/^\d+$/.test(jamId)) return '';
      return 'https://tiku.fenbi.com/api/xingce/jams/' + jamId + '/member/report/simple';
    } catch (err) {
      return '';
    }
  }

  function reportPayload(body) {
    if (!body || typeof body !== 'object') return null;
    if (body.data && typeof body.data === 'object') return body.data;
    return body;
  }

  function readRankTable(table) {
    const rows = [];
    const index = { rank: 0, score: 1, nick: 2 };
    const elements = table.querySelectorAll('tr');
    for (const row of elements) {
      const cells = Array.from(row.cells || row.querySelectorAll('td,th'));
      const texts = cells.map((cell) => String(cell.textContent || '').trim());
      if (texts.includes('排名') && texts.includes('得分')) {
        index.rank = texts.indexOf('排名');
        index.score = texts.indexOf('得分');
        index.nick = texts.indexOf('昵称');
        if (index.nick < 0) index.nick = texts.length - 1;
        continue;
      }
      if (cells.length < 3) continue;
      const rankText = (texts[index.rank] || '').replace(/[\s,]/g, '');
      if (!/^\d+$/.test(rankText)) continue;
      rows.push({ cells, rankText, nickText: texts[index.nick] || '', scoreIndex: index.score });
    }
    return rows;
  }

  function chooseRankList(rows, payload) {
    let best = null;
    let bestHits = 0;
    for (const list of [payload.provinceRank, payload.positionRank]) {
      if (!Array.isArray(list) || !list.length) continue;
      let hits = 0;
      for (const row of rows) {
        if (list.some((entry) => entry && String(entry.rank) === row.rankText
          && String(entry.nickName || '').trim() === row.nickText)) hits += 1;
      }
      if (hits > bestHits) {
        best = list;
        bestHits = hits;
      }
    }
    return best;
  }

  function repairScoreCell(cell, entry) {
    const score = Number(entry.score);
    if (!Number.isFinite(score)) return 0;
    let changed = 0;
    const walker = document.createTreeWalker(cell, 4);
    let node = walker.nextNode();
    while (node) {
      const match = /^(\s*)\d+(?:\.\d+)?\+(\s*)$/.exec(node.nodeValue || '');
      if (match) {
        node.nodeValue = match[1] + String(score) + match[2];
        changed += 1;
      }
      node = walker.nextNode();
    }
    return changed;
  }

  function applyReportScores(body) {
    const payload = reportPayload(body);
    if (!payload) return 0;
    let changed = 0;
    for (const table of Array.from(document.querySelectorAll('table'))) {
      const rows = readRankTable(table);
      if (!rows.length) continue;
      const list = chooseRankList(rows, payload);
      if (!list) continue;
      for (const row of rows) {
        const entry = list.find((item) => item && String(item.rank) === row.rankText
          && String(item.nickName || '').trim() === row.nickText);
        if (entry && row.cells[row.scoreIndex]) changed += repairScoreCell(row.cells[row.scoreIndex], entry);
      }
    }
    displayState.repaired += changed;
    return changed;
  }

  function hasMaskedScores() {
    for (const cell of Array.from(document.querySelectorAll('table td, table th'))) {
      if (/^\d+(?:\.\d+)?\+$/.test(String(cell.textContent || '').trim())) return true;
    }
    return false;
  }

  function refreshDisplay() {
    if (!enabled()) return Promise.resolve(0);
    const url = displayEndpoint();
    if (!url || !hasMaskedScores()) return Promise.resolve(0);
    if (displayPayload) return Promise.resolve(applyReportScores(displayPayload));
    if (displayRequest) return displayRequest;
    displayState.requests += 1;
    displayState.status = 'loading';
    displayState.error = null;
    let pending;
    try {
      pending = window.fetch(url, { credentials: 'include', cache: 'no-store' });
    } catch (err) {
      pending = Promise.reject(err);
    }
    displayRequest = Promise.resolve(pending)
      .then((response) => {
        if (!response || response.ok === false) {
          throw new Error('HTTP ' + ((response && (response.status || response.statusText)) || 'error'));
        }
        return response.json();
      })
      .then((body) => {
        if (!enabled()) return 0;
        displayPayload = body;
        const count = applyReportScores(body);
        displayState.status = count ? 'repaired' : 'ready';
        return count;
      })
      .catch((err) => {
        displayState.status = 'error';
        displayState.error = String((err && err.message) || err);
        return 0;
      })
      .then((result) => {
        displayRequest = null;
        return result;
      });
    return displayRequest;
  }

  function ensureDisplay(delay) {
    if (displayTimer) return;
    displayTimer = setTimeout(() => {
      displayTimer = 0;
      if (!enabled()) return;
      if (displayPayload) {
        if (hasMaskedScores()) applyReportScores(displayPayload);
      } else {
        refreshDisplay();
      }
    }, Math.max(0, delay || 0));
  }

  function startDisplayWatch() {
    if (displayState.watched || !displayEndpoint()) return;
    displayState.watched = true;
    try {
      if (typeof window.MutationObserver === 'function') {
        const observer = new window.MutationObserver(() => ensureDisplay(30));
        observer.observe(document, { childList: true, subtree: true, characterData: true });
      }
    } catch (err) { /* DOM 观察不可用时仍会立即检查一次当前页面 */ }
    ensureDisplay(0);
  }

  function requestUrl(input) {
    if (typeof input === 'string') return input;
    if (input && typeof input.url === 'string') return input.url;
    try { return String(input || ''); } catch (err) { return ''; }
  }

  function findDescriptor(target, name) {
    let current = target;
    while (current) {
      const descriptor = Object.getOwnPropertyDescriptor(current, name);
      if (descriptor) return descriptor;
      current = Object.getPrototypeOf(current);
    }
    return null;
  }

  const api = {
    version: '0.1.2',
    installed: false,
    startedAt: Math.round(performance.now()),
    readyStateAtStart: document.readyState,
    stats,
    display: displayState,
    refreshDisplay,
  };
  try {
    Object.defineProperty(window, '__foxbiliScoreEarly', { value: api, configurable: true });
  } catch (err) { /* The hook still works if the page reserves the diagnostic global. */ }

  function installXhrHook() {
    const proto = window.XMLHttpRequest && window.XMLHttpRequest.prototype;
    if (!proto) return false;
    const textDesc = findDescriptor(proto, 'responseText');
    const responseDesc = findDescriptor(proto, 'response');
    const openDesc = findDescriptor(proto, 'open');
    if (!openDesc || typeof openDesc.value !== 'function' || !textDesc || typeof textDesc.get !== 'function'
      || !textDesc.configurable || !responseDesc || typeof responseDesc.get !== 'function'
      || !responseDesc.configurable) return false;
    const originalOpen = openDesc.value;
    const originalText = textDesc.get;
    const originalResponse = responseDesc.get;
    const urls = new WeakMap();
    const objectCache = new WeakMap();
    const seen = new WeakSet();
    function observe(request) {
      if (seen.has(request)) return;
      seen.add(request);
      stats.observed += 1;
    }
    const trackedOpen = function open() {
      try { urls.set(this, requestUrl(arguments[1])); } catch (err) { /* ignore exotic bindings */ }
      return originalOpen.apply(this, arguments);
    };
    const responseTextGetter = function responseText() {
      const raw = originalText.call(this);
      const url = urls.get(this);
      if (!isTarget(url) || !enabled()) return raw;
      observe(this);
      const next = transformText(raw);
      if (next !== raw) stats.transformed += 1;
      return next;
    };
    const responseGetter = function response() {
      const raw = originalResponse.call(this);
      const url = urls.get(this);
      if (!isTarget(url) || !enabled()) return raw;
      observe(this);
      if (typeof raw === 'string') {
        const nextText = transformText(raw);
        if (nextText !== raw) stats.transformed += 1;
        return nextText;
      }
      if (!raw || typeof raw !== 'object') return raw;
      const cached = objectCache.get(raw);
      if (cached) return cached.value;
      let copy;
      try { copy = JSON.parse(JSON.stringify(raw)); } catch (err) { return raw; }
      const next = unlockPayload(copy) ? copy : raw;
      objectCache.set(raw, { value: next });
      if (next !== raw) stats.transformed += 1;
      return next;
    };
    try {
      Object.defineProperty(proto, 'open', Object.assign({}, openDesc, { value: trackedOpen }));
      Object.defineProperty(proto, 'responseText', Object.assign({}, textDesc, { get: responseTextGetter }));
      Object.defineProperty(proto, 'response', Object.assign({}, responseDesc, { get: responseGetter }));
      return true;
    } catch (err) {
      try { Object.defineProperty(proto, 'open', openDesc); } catch (ignore) { /* best effort */ }
      try { Object.defineProperty(proto, 'responseText', textDesc); } catch (ignore) { /* best effort */ }
      try { Object.defineProperty(proto, 'response', responseDesc); } catch (ignore) { /* best effort */ }
      return false;
    }
  }

  function installFetchHook() {
    const originalFetch = window.fetch;
    const ResponseCtor = window.Response;
    if (typeof originalFetch !== 'function' || typeof ResponseCtor !== 'function') return false;
    function wrappedFetch(input) {
      const url = requestUrl(input);
      const pending = originalFetch.apply(this, arguments);
      if (!isTarget(url)) return pending;
      return Promise.resolve(pending).then((response) => {
        if (!enabled() || !response || typeof response.clone !== 'function') return response;
        let copy;
        try { copy = response.clone(); } catch (err) { return response; }
        return Promise.resolve(copy.text()).then((text) => {
          if (!enabled()) return response;
          stats.observed += 1;
          const next = transformText(text);
          if (next === text) return response;
          stats.transformed += 1;
          return new ResponseCtor(next, {
            status: response.status,
            statusText: response.statusText,
            headers: response.headers,
          });
        }).catch(() => response);
      });
    }
    try {
      window.fetch = wrappedFetch;
    } catch (err) {
      return false;
    }
    return window.fetch === wrappedFetch;
  }

  const xhrInstalled = installXhrHook();
  const fetchInstalled = installFetchHook();
  api.installed = xhrInstalled || fetchInstalled;
  startDisplayWatch();
})();
