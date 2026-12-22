(function (root, factory) {
  'use strict';
  let core = root.__FoxBiliAssistantModules && root.__FoxBiliAssistantModules.reviewCore;
  if (!core && typeof require === 'function') {
    try { core = require('./review-core.js'); } catch (err) { core = null; }
  }
  const api = factory(root, core);
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.__FoxBiliAssistantModules = root.__FoxBiliAssistantModules || {};
  root.__FoxBiliAssistantModules.examScoreTools = api;
  // Tampermonkey 会先求值 @require，再执行主脚本。把不依赖主脚本的源头钩子
  // 放在这里自启动，避免官方报告的首个请求早于主脚本初始化。
  try {
    const pageWindow = typeof unsafeWindow !== 'undefined' ? unsafeWindow : null;
    if (pageWindow && typeof pageWindow.XMLHttpRequest === 'function') {
      let enabled = true;
      try {
        if (typeof GM_getValue === 'function') enabled = GM_getValue('fa.feature.score-unlock', true);
      } catch (err) { /* 读取不到设置时默认开启，主脚本稍后会再次配置 */ }
      api.installSourceUnlock(pageWindow, enabled);
    }
  } catch (err) { /* 非 Tampermonkey 页面环境不需要自启动 */ }
})(typeof globalThis !== 'undefined' ? globalThis : this, function (root, core) {
  'use strict';

  const STORAGE_KEY = 'fa.feature.score-unlock';
  const SPA_REPORT_RE = /\/combine\/exercise\/getReport(?:[?#]|$)/;
  const DEPOT_SIMPLE_RE = /\/api\/xingce\/jams\/[^/?#]+\/member\/report\/simple(?:[?#]|$)/;
  const DEPOT_RANK_RE = /\/api\/xingce\/jams\/member\/report\/positionrank(?:[?#]|$)/;
  const options = { fetch: null, storage: null };
  const state = {
    enabled: true, loading: false, error: null, key: null,
    scoreInfo: null, memberUrl: null,
  };
  const listeners = new Set();
  const reportCache = new Map();
  const pendingReports = new Map();
  const failedAt = new Map();
  let loadToken = 0;
  let timer = null;
  let sourceCleanup = null;
  let sourceWindow = null;
  const sourceStats = { observed: 0, transformed: 0 };

  function doc() { return root.document; }

  function gmFunction(name) {
    try {
      if (typeof root[name] === 'function') return root[name];
      if (name in root && root[name]) return root[name];
    } catch (err) { /* ignore */ }
    return null;
  }

  function normalizeEnabled(value) {
    return !(value === false || value === 'false' || value === 0 || value === '0');
  }

  function storageGet(key) {
    if (options.storage) return options.storage.get(key);
    const gm = gmFunction('GM_getValue');
    if (gm) return gm(key, null);
    try { return root.localStorage ? root.localStorage.getItem(key) : null; } catch (err) { return null; }
  }

  function storageSet(key, value) {
    if (options.storage) return options.storage.set(key, value);
    const gm = gmFunction('GM_setValue');
    if (gm) return gm(key, value);
    try { if (root.localStorage) root.localStorage.setItem(key, String(value)); } catch (err) { /* ignore */ }
  }

  function rawScore(value) {
    const number = core.toFinite(value);
    if (number === null) return '—';
    const fixed = number.toFixed(4);
    return fixed.includes('.') ? fixed.replace(/0+$/, '').replace(/\.$/, '') : fixed;
  }

  function buildReportUrl(key) {
    const params = {
      format: 'html', key, routecs: 'xingce', app: 'web', apcid: '0', gav: '2', no_toast: '1',
    };
    const search = Object.keys(params).map((name) => `${encodeURIComponent(name)}=${encodeURIComponent(params[name])}`).join('&');
    return `https://tiku.fenbi.com/combine/exercise/getReport?${search}`;
  }

  function assertSuccess(payload) {
    if (payload && typeof payload === 'object' && ('code' in payload || 'msg' in payload) && !payload.data) {
      const code = Number(payload.code);
      if (payload.code !== undefined && code !== 1 && code !== 0) throw new Error(payload.msg || '读取本场报告失败');
    }
    return payload;
  }

  function gmRequest(url) {
    return new Promise((resolve, reject) => {
      const request = gmFunction('GM_xmlhttpRequest');
      if (!request) { reject(new Error('当前环境无法发起网络请求')); return; }
      try {
        request({
          method: 'GET', url, timeout: 20000, headers: { Accept: 'application/json, text/plain, */*' },
          onload(response) {
            try { resolve(JSON.parse(response.responseText)); } catch (err) { reject(new Error('接口返回的不是有效 JSON')); }
          },
          onerror() { reject(new Error('读取本场报告失败，请检查网络与登录状态')); },
          ontimeout() { reject(new Error('读取本场报告超时')); },
        });
      } catch (err) { reject(err); }
    });
  }

  function requestJson(url) {
    let promise;
    if (typeof options.fetch === 'function') {
      promise = options.fetch(url, { credentials: 'include' });
    } else if (gmFunction('GM_xmlhttpRequest')) {
      promise = gmRequest(url);
    } else if (typeof root.fetch === 'function') {
      promise = root.fetch(url, { credentials: 'include', headers: { Accept: 'application/json' } });
    } else {
      promise = Promise.reject(new Error('当前环境无法发起网络请求'));
    }
    return Promise.resolve(promise).then((response) => {
      if (!response) throw new Error('接口没有响应');
      if (response.ok === false) throw new Error(`接口返回 HTTP ${response.status || '错误'}`);
      if (typeof response.json === 'function') return response.json();
      return response;
    });
  }

  function currentKey() {
    const document = doc();
    return core && document && document.location ? core.parseExerciseKey(document.location.href) : null;
  }

  function fetchReport(key, force) {
    if (!force && reportCache.has(key)) return Promise.resolve(reportCache.get(key));
    if (!force && pendingReports.has(key)) return pendingReports.get(key);
    const failed = failedAt.get(key);
    if (!force && failed && Date.now() - failed < 20000) return Promise.reject(new Error('稍后重试'));
    const task = requestJson(buildReportUrl(key)).then((payload) => {
      assertSuccess(payload);
      const report = core.unwrapData(payload);
      if (!report || !Array.isArray(report.subReports) || !report.subReports.length) throw new Error('本场报告暂无数据');
      reportCache.set(key, report);
      failedAt.delete(key);
      return report;
    }).catch((err) => {
      failedAt.set(key, Date.now());
      throw err;
    }).finally(() => { pendingReports.delete(key); });
    pendingReports.set(key, task);
    return task;
  }

  function snapshot() {
    return {
      enabled: state.enabled,
      loading: state.loading,
      error: state.error,
      key: state.key,
      memberUrl: state.memberUrl,
      scoreInfo: state.scoreInfo ? Object.assign({}, state.scoreInfo) : null,
    };
  }

  function emit() {
    if (!listeners.size) return;
    const value = snapshot();
    listeners.forEach((listener) => {
      try { listener(value); } catch (err) { /* a broken menu listener must not stop score state updates */ }
    });
  }

  function subscribe(listener) {
    if (typeof listener !== 'function') return () => {};
    listeners.add(listener);
    return () => listeners.delete(listener);
  }

  function applyReport(report, key) {
    const info = core.getScoreInfo(report);
    const member = core.getMemberReportInfo(report);
    state.key = key;
    state.scoreInfo = info;
    state.memberUrl = member.available ? member.url : null;
    state.error = null;
    state.loading = false;
    emit();
  }

  function refresh(force) {
    if (!core || !doc() || !doc().location) return Promise.resolve(false);
    const key = currentKey();
    const token = loadToken;
    if (!key) {
      state.loading = false;
      state.error = null;
      state.key = null;
      state.scoreInfo = null;
      state.memberUrl = null;
      emit();
      return Promise.resolve(false);
    }
    state.loading = true;
    return fetchReport(key, !!force).then((report) => {
      if (token !== loadToken || currentKey() !== key) return false;
      applyReport(report, key);
      return true;
    }).catch((err) => {
      if (token !== loadToken || currentKey() !== key) return false;
      state.loading = false;
      state.error = err && err.message ? err.message : String(err);
      if (state.key !== key) {
        state.key = null;
        state.scoreInfo = null;
        state.memberUrl = null;
      }
      emit();
      return false;
    });
  }

  function start() {
    if (timer) {
      refresh(false);
      return;
    }
    const document = doc();
    if (!document) return;
    timer = setInterval(() => { refresh(false); }, 2500);
    refresh(false);
  }

  function stop() {
    loadToken += 1;
    if (timer) { clearInterval(timer); timer = null; }
    state.loading = false;
  }

  function configure(opts) {
    opts = opts || {};
    if (Object.prototype.hasOwnProperty.call(opts, 'fetch')) options.fetch = typeof opts.fetch === 'function' ? opts.fetch : null;
    if (Object.prototype.hasOwnProperty.call(opts, 'storage')) options.storage = opts.storage || null;
    stop();
    listeners.clear();
    reportCache.clear();
    pendingReports.clear();
    failedAt.clear();
    state.enabled = normalizeEnabled(storageGet(STORAGE_KEY));
    state.error = null;
    state.key = null;
    state.scoreInfo = null;
    state.memberUrl = null;
  }

  function setEnabled(enabled) {
    state.enabled = !!enabled;
    storageSet(STORAGE_KEY, state.enabled);
    emit();
    return state.enabled;
  }

  function reloadPage(options) {
    const cacheBust = !!(options && options.cacheBust);
    const views = [sourceWindow, doc() && doc().defaultView, root];
    for (const page of views) {
      try {
        if (cacheBust && page && page.location && typeof page.location.href === 'string') {
          try {
            const url = new URL(page.location.href);
            url.searchParams.set('_fa_score_refresh', `${Date.now()}-${Math.floor(Math.random() * 100000)}`);
            const target = url.toString();
            if (typeof page.location.replace === 'function') {
              page.location.replace(target);
              return true;
            }
            if (typeof page.location.assign === 'function') {
              page.location.assign(target);
              return true;
            }
            page.location.href = target;
            return true;
          } catch (err) { /* URL 不可解析时回退普通刷新 */ }
        }
        if (page && page.location && typeof page.location.reload === 'function') {
          page.location.reload();
          return true;
        }
      } catch (err) { /* try the next window façade; reload may be denied by a test or a detached window */ }
    }
    return false;
  }

  function getMemberReportUrl() {
    return state.memberUrl || null;
  }

  function openMemberReport() {
    const url = getMemberReportUrl();
    if (!url) return false;
    const view = doc() && doc().defaultView || root;
    if (!view || typeof view.open !== 'function') return false;
    try {
      view.open(url, '_blank', 'noopener,noreferrer');
      return true;
    } catch (err) {
      return false;
    }
  }

  function normalizeRequestUrl(value) {
    if (typeof value === 'string') return value;
    if (value && typeof value === 'object') {
      if (typeof value.url === 'string') return value.url;
      try { return String(value); } catch (err) { return ''; }
    }
    return '';
  }

  function isTargetUrl(url) {
    return typeof url === 'string' && (SPA_REPORT_RE.test(url) || DEPOT_SIMPLE_RE.test(url) || DEPOT_RANK_RE.test(url));
  }

  function unlockPayload(url, payload) {
    if (!payload || typeof payload !== 'object') return false;
    let changed = false;
    if (SPA_REPORT_RE.test(url)) {
      for (const shell of [payload.data, payload]) {
        if (!shell || !Array.isArray(shell.subReports)) continue;
        for (const entry of shell.subReports) {
          if (entry && entry.type === 0 && entry.basicType === 2
            && entry.limitScore !== null && entry.limitScore !== undefined) {
            entry.limitScore = null;
            changed = true;
          }
        }
      }
      return changed;
    }
    if (DEPOT_SIMPLE_RE.test(url) || DEPOT_RANK_RE.test(url)) {
      for (const shell of [payload.data, payload]) {
        if (!shell || typeof shell !== 'object' || Array.isArray(shell)) continue;
        if (shell.limitScore !== null && shell.limitScore !== undefined) {
          shell.limitScore = null;
          changed = true;
        }
      }
    }
    return changed;
  }

  // Runs before the official renderer sees an API response: removing limitScore
  // makes the site's own score/rank formatting show the uncapped numbers.
  function transformResponseText(url, text) {
    if (!isTargetUrl(url) || typeof text !== 'string' || !text) return text;
    let payload;
    try { payload = JSON.parse(text); } catch (err) { return text; }
    return unlockPayload(url, payload) ? JSON.stringify(payload) : text;
  }

  function transformResponseValue(url, value, objectCache) {
    if (typeof value === 'string') return transformResponseText(url, value);
    if (!value || typeof value !== 'object' || !isTargetUrl(url)) return value;
    const cached = objectCache.get(value);
    if (cached && cached.url === url) return cached.value;
    let copy;
    try { copy = JSON.parse(JSON.stringify(value)); } catch (err) { return value; }
    const result = unlockPayload(url, copy) ? copy : value;
    objectCache.set(value, { url, value: result });
    return result;
  }

  function findDescriptor(proto, name) {
    let current = proto;
    while (current) {
      const descriptor = Object.getOwnPropertyDescriptor(current, name);
      if (descriptor) return descriptor;
      current = Object.getPrototypeOf(current);
    }
    return null;
  }

  function installXhrHook(pageWindow, shouldUnlock) {
    const XHR = pageWindow.XMLHttpRequest;
    const proto = XHR && XHR.prototype;
    if (!proto || typeof proto.open !== 'function') return null;
    const textDesc = findDescriptor(proto, 'responseText');
    const responseDesc = findDescriptor(proto, 'response');
    if (!textDesc || typeof textDesc.get !== 'function' || !textDesc.configurable
      || !responseDesc || typeof responseDesc.get !== 'function' || !responseDesc.configurable) return null;
    const openDesc = findDescriptor(proto, 'open');
    const originalOpen = proto.open;
    const originalTextGet = textDesc.get;
    const originalResponseGet = responseDesc.get;
    const urls = new WeakMap();
    const objectCache = new WeakMap();
    const observedRequests = new WeakSet();
    function observe(request) {
      if (observedRequests.has(request)) return;
      observedRequests.add(request);
      sourceStats.observed += 1;
    }
    const trackedOpen = function open() {
      try { urls.set(this, normalizeRequestUrl(arguments[1])); } catch (err) { /* ignore exotic bindings */ }
      return originalOpen.apply(this, arguments);
    };
    const textGetter = function responseText() {
      const raw = originalTextGet.call(this);
      const url = urls.get(this);
      if (!url || !shouldUnlock()) return raw;
      observe(this);
      const next = transformResponseText(url, raw);
      if (next !== raw) sourceStats.transformed += 1;
      return next;
    };
    const responseGetter = function response() {
      const raw = originalResponseGet.call(this);
      const url = urls.get(this);
      if (!url || !shouldUnlock()) return raw;
      observe(this);
      const next = transformResponseValue(url, raw, objectCache);
      if (next !== raw) sourceStats.transformed += 1;
      return next;
    };
    let cleaned = false;
    function cleanup() {
      if (cleaned) return;
      cleaned = true;
      try { if (openDesc) Object.defineProperty(proto, 'open', openDesc); else proto.open = originalOpen; } catch (err) { /* best effort */ }
      try { Object.defineProperty(proto, 'responseText', textDesc); } catch (err) { /* best effort */ }
      try { Object.defineProperty(proto, 'response', responseDesc); } catch (err) { /* best effort */ }
    }
    try {
      if (openDesc) Object.defineProperty(proto, 'open', Object.assign({}, openDesc, { value: trackedOpen }));
      else proto.open = trackedOpen;
      Object.defineProperty(proto, 'responseText', Object.assign({}, textDesc, { get: textGetter }));
      Object.defineProperty(proto, 'response', Object.assign({}, responseDesc, { get: responseGetter }));
    } catch (err) {
      cleanup();
      return null;
    }
    return cleanup;
  }

  function installFetchHook(pageWindow, shouldUnlock) {
    const originalFetch = pageWindow.fetch;
    const ResponseCtor = pageWindow.Response;
    if (typeof originalFetch !== 'function' || typeof ResponseCtor !== 'function') return null;
    const wrappedFetch = function fetch(input) {
      const url = normalizeRequestUrl(input);
      const pending = originalFetch.apply(this, arguments);
      if (!isTargetUrl(url)) return pending;
      return Promise.resolve(pending).then((response) => {
        if (!shouldUnlock() || !response || typeof response.clone !== 'function') return response;
        let copy;
        try { copy = response.clone(); } catch (err) { return response; }
        return Promise.resolve(copy.text()).then((text) => {
          if (!shouldUnlock()) return response;
          sourceStats.observed += 1;
          const next = transformResponseText(url, text);
          if (next !== text) sourceStats.transformed += 1;
          if (next === text) return response;
          return new ResponseCtor(next, {
            status: response.status, statusText: response.statusText, headers: response.headers,
          });
        }).catch(() => response);
      });
    };
    try {
      pageWindow.fetch = wrappedFetch;
    } catch (err) {
      return null;
    }
    if (pageWindow.fetch !== wrappedFetch) return null;
    return function cleanup() {
      try { pageWindow.fetch = originalFetch; } catch (err) { /* best effort */ }
    };
  }

  function uninstallSourceUnlock() {
    if (sourceCleanup) sourceCleanup();
    sourceCleanup = null;
    sourceWindow = null;
    sourceStats.observed = 0;
    sourceStats.transformed = 0;
  }

  function installSourceUnlock(pageWindow, enabled) {
    if (!pageWindow || (typeof pageWindow !== 'object' && typeof pageWindow !== 'function')) return false;
    if (enabled !== undefined) state.enabled = normalizeEnabled(enabled);
    if (sourceCleanup && sourceWindow === pageWindow) return true;
    uninstallSourceUnlock();
    sourceStats.observed = 0;
    sourceStats.transformed = 0;
    const cleanups = [];
    const xhrCleanup = installXhrHook(pageWindow, () => state.enabled);
    if (xhrCleanup) cleanups.push(xhrCleanup);
    const fetchCleanup = installFetchHook(pageWindow, () => state.enabled);
    if (fetchCleanup) cleanups.push(fetchCleanup);
    if (!cleanups.length) return false;
    sourceWindow = pageWindow;
    sourceCleanup = () => { for (const cleanup of cleanups.reverse()) cleanup(); };
    return true;
  }

  return {
    configure, start, stop, refresh, setEnabled, isEnabled: () => state.enabled,
    subscribe, onChange: subscribe, getMemberReportUrl, openMemberReport, buildReportUrl,
    installSourceUnlock, uninstallSourceUnlock, transformResponseText, reloadPage,
    getSourceStats: () => ({ installed: !!sourceCleanup, observed: sourceStats.observed, transformed: sourceStats.transformed }),
    rawScore, _state: state,
  };
});
