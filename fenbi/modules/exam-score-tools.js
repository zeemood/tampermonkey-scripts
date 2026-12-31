/*!
 * FoxBili 助手功能模块
 * @author zeemood
 */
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

  // 会员身份取自当前登录账号，跳转地址只取自本场官方报告。
  const options = { fetch: null };
  const state = { loading: false, error: null, key: null, memberUrl: null };
  const listeners = new Set();
  const reportCache = new Map();
  const pendingReports = new Map();
  const failedAt = new Map();
  let loadToken = 0;
  let timer = null;

  function doc() { return root.document; }

  function gmFunction(name) {
    try {
      if (typeof root[name] === 'function') return root[name];
      if (name in root && root[name]) return root[name];
    } catch (err) { /* ignore */ }
    return null;
  }

  function errorText(err) {
    return err && err.message ? err.message : String(err);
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
            if (response && response.status && (response.status < 200 || response.status >= 300)) {
              reject(new Error(`接口返回 HTTP ${response.status}`));
              return;
            }
            try { resolve(JSON.parse(response.responseText)); } catch (err) { reject(new Error('接口返回的不是有效 JSON')); }
          },
          onerror() { reject(new Error('读取报告失败，请检查网络与登录状态')); },
          ontimeout() { reject(new Error('读取报告超时')); },
        });
      } catch (err) { reject(err); }
    });
  }

  function requestJson(url, init) {
    const requestInit = Object.assign({ credentials: 'include' }, init || {});
    let promise;
    if (typeof options.fetch === 'function') {
      promise = options.fetch(url, requestInit);
    } else if (gmFunction('GM_xmlhttpRequest')) {
      promise = gmRequest(url);
    } else if (typeof root.fetch === 'function') {
      promise = root.fetch(url, requestInit);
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

  async function checkXingceMembership() {
    const contextId = root.crypto.randomUUID().replace(/-/g, '');
    const payload = await requestJson('https://ke.fenbi.com/api/v3/members/home_members' +
      '?types=1,2,4,5,11&app=web&kav=100&av=121&hav=100&version=3.0.0.0&client_context_id=' + contextId);
    const data = payload && payload.data;
    if (!data || typeof data !== 'object' || (payload.code != null && ![0, 1].includes(Number(payload.code)))) {
      throw new Error('无法读取会员信息');
    }
    const xingce = Object.values(data).find(item => item && item.memberType === 2);
    if (!xingce || typeof xingce.member !== 'boolean') throw new Error('缺少行测会员状态');
    return xingce.member;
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

  function emit() {
    if (!listeners.size) return;
    listeners.forEach((listener) => {
      try { listener({ loading: state.loading, error: state.error, key: state.key, memberUrl: state.memberUrl }); } catch (err) { /* isolate menu listeners */ }
    });
  }

  function subscribe(listener) {
    if (typeof listener !== 'function') return () => {};
    listeners.add(listener);
    return () => listeners.delete(listener);
  }

  function refresh(force) {
    if (!core || !doc() || !doc().location) return Promise.resolve(false);
    const key = currentKey();
    const token = loadToken;
    if (!key) {
      state.loading = false;
      state.error = null;
      state.key = null;
      state.memberUrl = null;
      emit();
      return Promise.resolve(false);
    }
    state.loading = true;
    return fetchReport(key, !!force).then((report) => {
      if (token !== loadToken || currentKey() !== key) return false;
      const member = core.getMemberReportInfo(report);
      state.key = key;
      state.memberUrl = member.available ? member.url : null;
      state.error = null;
      state.loading = false;
      emit();
      return true;
    }).catch((err) => {
      if (token !== loadToken || currentKey() !== key) return false;
      state.loading = false;
      state.error = errorText(err);
      if (state.key !== key) {
        state.key = null;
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
    stop();
    listeners.clear();
    reportCache.clear();
    pendingReports.clear();
    failedAt.clear();
    state.loading = false;
    state.error = null;
    state.key = null;
    state.memberUrl = null;
  }

  function getMemberReportUrl() {
    return state.key === currentKey() ? state.memberUrl : null;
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
    configure, start, stop, refresh, subscribe, onChange: subscribe,
    checkXingceMembership, getMemberReportUrl, openMemberReport, buildReportUrl,
    _state: state,
  };
});
