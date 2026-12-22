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

  // SPA：只查询“会员模考报告”的入口，不改写官方报告。
  // Depot：仅在用户点击按钮时重新请求官方 simple 接口并回填真实榜单分数。
  const options = { fetch: null };
  const state = {
    loading: false, error: null, key: null, memberUrl: null,
    mockScore: { status: 'idle', matchedRows: 0, updatedCells: 0, error: null },
  };
  const listeners = new Set();
  const reportCache = new Map();
  const pendingReports = new Map();
  const failedAt = new Map();
  let loadToken = 0;
  let timer = null;
  let mockScoreTask = null;
  let mockScoreToken = 0;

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

  function rawScore(value) {
    const number = typeof value === 'number' ? value : (typeof value === 'string' && value.trim() ? Number(value) : NaN);
    if (!Number.isFinite(number)) return '—';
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
      loading: state.loading,
      error: state.error,
      key: state.key,
      memberUrl: state.memberUrl,
      mockScore: Object.assign({}, state.mockScore),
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
    const member = core.getMemberReportInfo(report);
    state.key = key;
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
    mockScoreToken += 1;
    mockScoreTask = null;
    state.loading = false;
    state.error = null;
    state.key = null;
    state.memberUrl = null;
    state.mockScore = { status: 'idle', matchedRows: 0, updatedCells: 0, error: null };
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

  function getMockReportContext(href) {
    try {
      const url = new URL(href);
      const prefix = (url.searchParams.get('prefix') || '').toLowerCase();
      const jamId = url.searchParams.get('jamId') || '';
      if (url.hostname.toLowerCase() !== 'depot.fenbi.com'
        || url.pathname !== '/mockreport/single.html'
        || prefix !== 'xingce'
        || !/^\d+$/.test(jamId)) return null;
      return {
        jamId,
        prefix,
        url: `https://tiku.fenbi.com/api/xingce/jams/${jamId}/member/report/simple`,
      };
    } catch (err) {
      return null;
    }
  }

  function mockReportRoot(payload) {
    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) throw new Error('真实分数接口没有返回有效数据');
    if (payload.code !== undefined && Number(payload.code) !== 1) {
      throw new Error(payload.msg || payload.message || '获取真实分数失败');
    }
    for (const value of [payload.data, payload]) {
      if (value && typeof value === 'object' && !Array.isArray(value)
        && (Array.isArray(value.provinceRank) || Array.isArray(value.positionRank))) return value;
    }
    throw new Error('真实分数接口暂无榜单数据');
  }

  function isScoreText(value) {
    return /^\s*\d+(?:\.\d+)?\+?\s*$/.test(value || '');
  }

  function headerColumns(table) {
    const rows = Array.from(table.rows || []);
    for (let index = 0; index < Math.min(rows.length, 3); index += 1) {
      const cells = Array.from(rows[index].cells || []).map((cell) => cell.textContent.replace(/\s+/g, ''));
      const rank = cells.findIndex((text) => text.includes('排名'));
      const score = cells.findIndex((text) => text.includes('得分') || text.includes('分数'));
      const name = cells.findIndex((text) => text.includes('昵称') || text.includes('用户名') || text.includes('姓名'));
      if (rank >= 0 && score >= 0 && name >= 0) return { rows, headerIndex: index, rank, score, name };
    }
    return null;
  }

  function rankMap(list) {
    const map = new Map();
    for (const item of Array.isArray(list) ? list : []) {
      if (!item || typeof item !== 'object') continue;
      const rank = String(item.rank === undefined || item.rank === null ? '' : item.rank).trim();
      const name = String(item.nickName || item.nickname || item.name || '').trim();
      const score = typeof item.score === 'number' ? item.score : (typeof item.score === 'string' && item.score.trim() ? Number(item.score) : NaN);
      if (!/^\d+$/.test(rank) || !name || !Number.isFinite(score)) continue;
      map.set(`${rank}\u0000${name}`, score);
    }
    return map;
  }

  function findScoreTextNode(node) {
    for (const child of Array.from(node.childNodes || [])) {
      if (child.nodeType === 3 && isScoreText(child.nodeValue)) return child;
      if (child.nodeType === 1) {
        const nested = findScoreTextNode(child);
        if (nested) return nested;
      }
    }
    return null;
  }

  function applyRankScores(document, report) {
    const maps = [report.provinceRank, report.positionRank].filter(Array.isArray).map(rankMap).filter((map) => map.size > 0);
    if (!maps.length) throw new Error('真实分数接口暂无可用排名');
    let matchedRows = 0;
    let updatedCells = 0;
    for (const table of Array.from(document.querySelectorAll('table'))) {
      const columns = headerColumns(table);
      if (!columns) continue;
      const rows = columns.rows.slice(columns.headerIndex + 1);
      const candidates = maps.map((map) => {
        let count = 0;
        for (const row of rows) {
          const cells = Array.from(row.cells || []);
          if (!cells[columns.rank] || !cells[columns.score] || !cells[columns.name]) continue;
          const rank = cells[columns.rank].textContent.trim();
          const name = cells[columns.name].textContent.trim();
          if (map.has(`${rank}\u0000${name}`) && isScoreText(cells[columns.score].textContent)) count += 1;
        }
        return count;
      });
      let best = 0;
      for (let index = 1; index < candidates.length; index += 1) {
        if (candidates[index] > candidates[best]) best = index;
      }
      const chosen = maps[best];
      if (!chosen || !candidates[best]) continue;
      for (const row of rows) {
        const cells = Array.from(row.cells || []);
        if (!cells[columns.rank] || !cells[columns.score] || !cells[columns.name]) continue;
        const rank = cells[columns.rank].textContent.trim();
        const name = cells[columns.name].textContent.trim();
        const textCell = cells[columns.score];
        if (!isScoreText(textCell.textContent)) continue;
        const actual = chosen.get(`${rank}\u0000${name}`);
        if (actual === undefined) continue;
        matchedRows += 1;
        const textNode = findScoreTextNode(textCell);
        if (!textNode) continue;
        const formatted = rawScore(actual);
        if (textNode.nodeValue !== formatted) {
          textNode.nodeValue = formatted;
          updatedCells += 1;
        }
      }
    }
    if (!matchedRows) throw new Error('未找到与官方报告匹配的榜单，请稍后再试');
    return { matchedRows, updatedCells };
  }

  function getMockScoreState() {
    return Object.assign({}, state.mockScore);
  }

  function showRealScores() {
    if (state.mockScore.status === 'loading' && mockScoreTask) return mockScoreTask;
    if (state.mockScore.status === 'done') {
      return Promise.resolve({ matchedRows: state.mockScore.matchedRows, updatedCells: state.mockScore.updatedCells });
    }
    const document = doc();
    const context = document && document.location ? getMockReportContext(document.location.href) : null;
    if (!context) {
      const error = new Error('当前页面不支持显示真实分数');
      state.mockScore = { status: 'error', matchedRows: 0, updatedCells: 0, error: error.message };
      emit();
      return Promise.reject(error);
    }
    const token = ++mockScoreToken;
    state.mockScore = { status: 'loading', matchedRows: 0, updatedCells: 0, error: null };
    emit();
    const task = requestJson(context.url, { cache: 'no-store' }).then((payload) => {
      const report = mockReportRoot(payload);
      report.limitScore = 100;
      if (payload !== report) payload.limitScore = 100;
      const result = applyRankScores(document, report);
      if (token === mockScoreToken) {
        state.mockScore = { status: 'done', matchedRows: result.matchedRows, updatedCells: result.updatedCells, error: null };
        emit();
      }
      return result;
    }).catch((err) => {
      const error = err instanceof Error ? err : new Error(errorText(err));
      if (token === mockScoreToken) {
        state.mockScore = { status: 'error', matchedRows: 0, updatedCells: 0, error: errorText(error) };
        emit();
      }
      throw error;
    }).finally(() => {
      if (mockScoreTask === task) mockScoreTask = null;
    });
    mockScoreTask = task;
    return task;
  }

  return {
    configure, start, stop, refresh, subscribe, onChange: subscribe,
    getMemberReportUrl, openMemberReport, buildReportUrl,
    getMockReportContext, getMockScoreState, showRealScores, rawScore,
    _state: state,
  };
});
