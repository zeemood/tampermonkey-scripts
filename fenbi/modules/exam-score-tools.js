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
})(typeof globalThis !== 'undefined' ? globalThis : this, function (root, core) {
  'use strict';

  const STORAGE_KEY = 'fa.feature.score-unlock';
  const INLINE_ATTR = 'data-foxbili-score-unlock';
  const options = { css: '', fetch: null, storage: null };
  const state = {
    enabled: true, loading: false, error: null, key: null,
    scoreInfo: null, memberUrl: null,
  };
  const listeners = new Set();
  const reportCache = new Map();
  const pendingReports = new Map();
  const failedAt = new Map();
  const highestPatches = new Map();
  let loadToken = 0;
  let observer = null;
  let timer = null;
  let debounce = null;
  let inlineHost = null;

  function doc() { return root.document; }

  function gmFunction(name) {
    try {
      if (typeof root[name] === 'function') return root[name];
      if (name in root && root[name]) return root[name];
    } catch (err) { /* ignore */ }
    return null;
  }

  function make(tag, attrs, ...children) {
    const node = doc().createElement(tag);
    if (attrs) {
      for (const key of Object.keys(attrs)) {
        const value = attrs[key];
        if (value === null || value === undefined || value === false) continue;
        if (key === 'class') node.className = value;
        else if (key === 'text') node.textContent = value;
        else if (key === 'title') node.title = value;
        else node.setAttribute(key, value === true ? '' : String(value));
      }
    }
    for (const child of children.flat()) {
      if (child === null || child === undefined || child === false) continue;
      node.appendChild(typeof child === 'object' ? child : doc().createTextNode(String(child)));
    }
    return node;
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

  function clearOwnScore() {
    if (inlineHost && inlineHost.parentNode) inlineHost.remove();
    inlineHost = null;
    const document = doc();
    if (!document || typeof document.querySelectorAll !== 'function') return;
    document.querySelectorAll(`[${INLINE_ATTR}]`).forEach((node) => node.remove());
  }

  function restoreHighest() {
    for (const [node, original] of highestPatches.entries()) {
      try {
        node.nodeValue = original.nodeValue;
        if (original.parent && original.parent.getAttribute('data-foxbili-real-score') === 'highest') {
          original.parent.removeAttribute('data-foxbili-real-score');
        }
      } catch (err) { /* a repainted node is already gone */ }
    }
    highestPatches.clear();
  }

  function removeInline() {
    clearOwnScore();
    restoreHighest();
  }

  function renderInline() {
    const info = state.scoreInfo;
    if (!state.enabled || !state.key || !info || !info.capped || info.score === null) {
      clearOwnScore();
      return true;
    }
    const container = doc().querySelector('.score-info-container .my-info-score-container');
    if (!container) return false;
    const signature = `${state.key}|${info.score}`;
    if (inlineHost && inlineHost.parentElement === container && inlineHost.getAttribute(INLINE_ATTR) === signature) return true;
    clearOwnScore();
    const host = doc().createElement('span');
    host.setAttribute(INLINE_ATTR, signature);
    host.style.cssText = 'display:inline-flex;align-items:center;vertical-align:middle;margin-left:10px';
    container.appendChild(host);
    const shadow = host.attachShadow ? host.attachShadow({ mode: 'open' }) : null;
    if (!shadow) { host.remove(); return false; }
    const style = doc().createElement('style');
    style.textContent = options.css || '';
    const inner = make('div', { class: 'est-score-inner' });
    inner.appendChild(make('span', {
      class: 'est-real-inline', 'data-foxbili-real-score': true, title: '来自官方报告接口的未封顶原始分',
    }, '真实分 ', make('b', { text: rawScore(info.score) })));
    shadow.append(style, inner);
    inlineHost = host;
    return true;
  }

  function renderHighest() {
    const info = state.scoreInfo;
    const document = doc();
    if (!state.enabled || !document || !info || info.highest === null || info.highest === undefined
      || info.limitScore === null || info.limitScore === undefined || !(info.highest > info.limitScore)) {
      restoreHighest();
      return true;
    }
    const official = `${rawScore(info.limitScore)}+`;
    const real = rawScore(info.highest);
    let found = false;
    const items = document.querySelectorAll('.total-info-content-item');
    for (const item of items) {
      const name = item.querySelector('.total-info-content-left-name');
      const value = item.querySelector('.total-info-content-left-text');
      if (!name || !value || name.textContent.trim() !== '最高分') continue;
      const text = value.textContent.trim();
      if (text === real && value.getAttribute('data-foxbili-real-score') === 'highest') { found = true; continue; }
      if (text !== official) continue;
      let textNode = null;
      for (const node of value.childNodes) {
        if (node.nodeType === 3 && node.nodeValue.includes(official)) { textNode = node; break; }
      }
      if (!textNode) continue;
      highestPatches.set(textNode, { nodeValue: textNode.nodeValue, parent: value });
      textNode.nodeValue = textNode.nodeValue.replace(official, real);
      value.setAttribute('data-foxbili-real-score', 'highest');
      found = true;
    }
    for (const node of highestPatches.keys()) if (!node.parentNode) highestPatches.delete(node);
    return found;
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
      try { listener(value); } catch (err) { /* a broken menu listener must not stop score rendering */ }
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
    renderInline();
    renderHighest();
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
      removeInline();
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
        removeInline();
      }
      emit();
      return false;
    });
  }

  function scheduleRefresh() {
    if (debounce) return;
    debounce = setTimeout(() => {
      debounce = null;
      refresh(false);
    }, 260);
  }

  function start() {
    if (observer || timer) {
      refresh(false);
      return;
    }
    const document = doc();
    if (!document || !document.documentElement) return;
    const view = document.defaultView || root;
    if (typeof view.MutationObserver === 'function') {
      observer = new view.MutationObserver(scheduleRefresh);
      observer.observe(document.body || document.documentElement, { childList: true, subtree: true });
    }
    timer = setInterval(() => { refresh(false); }, 2500);
    refresh(false);
  }

  function stop() {
    loadToken += 1;
    if (observer) { observer.disconnect(); observer = null; }
    if (timer) { clearInterval(timer); timer = null; }
    if (debounce) { clearTimeout(debounce); debounce = null; }
    state.loading = false;
    removeInline();
  }

  function configure(opts) {
    opts = opts || {};
    if (Object.prototype.hasOwnProperty.call(opts, 'css')) options.css = String(opts.css || '');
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
    renderInline();
    renderHighest();
    emit();
    return state.enabled;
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

  return {
    configure, start, stop, refresh, setEnabled, isEnabled: () => state.enabled,
    subscribe, onChange: subscribe, getMemberReportUrl, openMemberReport, buildReportUrl, _state: state,
  };
});
