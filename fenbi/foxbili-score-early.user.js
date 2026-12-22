// ==UserScript==
// @name         FoxBili 分数源头前置
// @namespace    local.foxbili.early-score
// @version      0.1.1
// @description  在粉笔会员模考报告首屏请求前接管官方接口响应，让官方页面直接显示未封顶的真实分数与排名。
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

  const api = { version: '0.1.1', installed: false, startedAt: Math.round(performance.now()), readyStateAtStart: document.readyState, stats };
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
})();
