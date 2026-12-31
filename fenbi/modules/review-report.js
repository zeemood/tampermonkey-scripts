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
  root.__FoxBiliAssistantModules.reviewReport = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (root, core) {
  'use strict';

  const MODULE_NAME = 'reviewReport';
  const STORAGE_KEY = 'foxbili.reviewReport.rules.v1';
  const KIND_LABELS = { list: '题目清单', summary: '分组统计', metric: '单项指标' };
  const SUMMARY_LABELS = {
    count: '题数', wrongCount: '错题', correctCount: '答对', unansweredCount: '未答', timeSum: '总用时',
    avgTime: '平均用时', maxTime: '最长用时', avgSiteAccuracy: '平均全站正确率', accuracy: '正确率',
  };
  const LIST_SORT_LABELS = {
    number: '题号', siteAccuracy: '全站正确率', timeSec: '我的用时', moduleTimeRank: '模块内用时排名（1 = 最慢）',
    timeVsModuleAvg: '比模块平均用时', timeShare: '用时占全卷', moduleAccuracy: '我的模块正确率',
  };
  const FIELD_HINTS = {
    result: '按你的作答结果筛选：答对、答错或未答。',
    module: '题目所属的行测大模块，例如“言语理解与表达”。',
    knowledge: '题目最主要的知识点，适合定位具体薄弱考点。',
    knowledgeAll: '题目关联的任意知识点；比“知识点（主）”覆盖更全。',
    siteAccuracy: '全站考生在这道题上的正确率，数值越高说明题目越基础。',
    timeSec: '你在这道题上实际花费的秒数。',
    moduleAccuracy: '你在该题所属大模块中的整体正确率。',
    moduleAvgTime: '同场模考的全站考生在该模块的平均总用时（秒），仅会员模考可用。',
    moduleAvgPerQuestion: '同场模考的全站考生在该模块的平均每题用时（秒），仅会员模考可用。',
    timeVsModuleAvg: '你的用时减去本模块全站平均每题用时。正数表示偏慢，负数表示偏快，单位是秒。',
    moduleTimeRank: '把本模块题目按你的用时从长到短排名；1 表示本模块最耗时的题。',
    timeShare: '这道题的用时占本场总用时的百分比。',
  };
  const KIND_HINTS = {
    list: '逐题列出符合条件的题目，可展开查看解析与作答详情。',
    summary: '按大模块、知识点或答题结果归类，展示每组的统计指标。',
    metric: '不列题目，只显示一个汇总数字。',
  };

  const options = { css: '', fetch: null, storage: null };
  const state = {
    open: false, view: 'report', loading: false, error: null, exerciseKey: null, dataset: null,
    rules: null, results: new Map(), activeRuleId: null, expanded: new Set(), editing: null,
    deleteConfirmId: null, resetArmed: false, toast: '', toastTimer: null, loadToken: 0,
  };
  let host = null;
  let shadow = null;
  let rootEl = null;
  let headerEl = null;
  let contentEl = null;
  let keydownDoc = null;
  const reportCache = new Map();
  const pendingReports = new Map();
  const reportFailedAt = new Map();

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
    const props = {};
    if (attrs) {
      for (const key of Object.keys(attrs)) {
        const value = attrs[key];
        if (value === null || value === undefined || value === false) continue;
        if (key === 'class') node.className = value;
        else if (key === 'text') node.textContent = value;
        else if (key === 'onclick') node.addEventListener('click', value);
        else if (key === 'onkeydown') node.addEventListener('keydown', value);
        else if (key === 'onchange') node.addEventListener('change', value);
        else if (key.startsWith('data-') || key.startsWith('aria-')) node.setAttribute(key, value === true ? '' : String(value));
        else props[key] = value;
      }
    }
    for (const child of children.flat()) {
      if (child === null || child === undefined || child === false) continue;
      node.appendChild(typeof child === 'object' ? child : doc().createTextNode(String(child)));
    }
    for (const key of Object.keys(props)) {
      try { node[key] = props[key]; } catch (err) { node.setAttribute(key, String(props[key])); }
    }
    return node;
  }

  function clear(node) { while (node && node.firstChild) node.removeChild(node.firstChild); }

  function num(value, digits = 1) {
    const number = core.toFinite(value);
    if (number === null) return '—';
    const fixed = number.toFixed(digits);
    return fixed.includes('.') ? fixed.replace(/0+$/, '').replace(/\.$/, '') : fixed;
  }

  function percent(value, digits = 1) { return value === null || value === undefined ? '—' : `${num(value, digits)}%`; }
  function seconds(value, digits = 1) { return value === null || value === undefined ? '—' : `${num(value, digits)} 秒`; }
  function duration(value) { return core.formatDuration(value); }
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
    try { if (root.localStorage) root.localStorage.setItem(key, value); } catch (err) { /* ignore */ }
  }

  function clone(value) { return JSON.parse(JSON.stringify(value)); }

  // The first version of the built-in time rules used a ratio. Migrate those
  // untouched built-ins when they are found in browser storage so the new
  // seconds-based meaning does not reinterpret 1.5 and 0.7 as seconds.
  function migrateLegacyTimeRule(rule) {
    if (!rule || !rule.filter || !Array.isArray(rule.filter.conditions)) return rule;
    const condition = rule.filter.conditions.find((item) => item && item.field === 'timeVsModuleAvg');
    if (rule.id === 'slowCorrect' && condition && Number(condition.value) === 1.5 && String(rule.description || '').includes('1.5 倍')) {
      condition.value = 30;
      rule.description = '答对，且比本模块全站平均每题用时多 30 秒以上。需要模考全站数据。';
    }
    if (rule.id === 'rushedWrong' && condition && Number(condition.value) === 0.7 && String(rule.description || '').includes('0.7 倍')) {
      condition.value = -20;
      rule.description = '答错，且比本模块全站平均每题用时少 20 秒以上。检查审题、粗心或基础不牢。需要模考全站数据。';
    }
    return rule;
  }

  function loadRules() {
    let parsed = null;
    try {
      const raw = storageGet(STORAGE_KEY);
      if (raw) parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
    } catch (err) { parsed = null; }
    let list = Array.isArray(parsed) ? parsed : (parsed && Array.isArray(parsed.templates) ? parsed.templates : null);
    if (!list || !list.length) return core.restoreDefaultTemplates();
    const used = new Set();
    const normalized = [];
    for (const raw of list.slice(0, 200)) {
      try {
        const rule = migrateLegacyTimeRule(core.normalizeTemplate(raw));
        if (used.has(rule.id)) rule.id = core.makeTemplateId(used);
        used.add(rule.id);
        normalized.push(rule);
      } catch (err) { /* skip malformed saved rule */ }
    }
    return normalized.length ? normalized : core.restoreDefaultTemplates();
  }

  function ensureRules() {
    if (!Array.isArray(state.rules)) state.rules = loadRules();
    return state.rules;
  }

  function saveRules() {
    storageSet(STORAGE_KEY, JSON.stringify(state.rules));
  }

  function evaluateAll() {
    state.results = new Map();
    if (!state.dataset) return;
    for (const rule of state.rules || []) {
      try { state.results.set(rule.id, core.evaluateRule(state.dataset, rule)); } catch (err) { state.results.set(rule.id, null); }
    }
  }

  function makeApiUrl(endpoint, params) {
    const search = Object.keys(params).map((key) => `${encodeURIComponent(key)}=${encodeURIComponent(params[key])}`).join('&');
    return `https://tiku.fenbi.com${endpoint}?${search}`;
  }

  function buildRequestUrls(exerciseKey) {
    const common = {
      format: 'html', key: exerciseKey, routecs: 'xingce', kav: '131', av: '143', hav: '128',
      app: 'web', apcid: '0', deviceId: '', gav: '2',
    };
    return {
      report: makeApiUrl('/combine/exercise/getReport', Object.assign({}, common, { no_toast: '1' })),
      solution: makeApiUrl('/combine/exercise/getSolution', common),
    };
  }

  function buildMetaUrl(requestKey) {
    return makeApiUrl('/combine/question/getMeta', {
      requestKey, routecs: 'xingce', kav: '131', av: '143', hav: '128', app: 'web', apcid: '0', deviceId: '', gav: '2',
    });
  }

  function buildMemberUrl(memberInfo) {
    let prefix = 'xingce';
    try {
      const url = new URL(memberInfo.url);
      prefix = url.searchParams.get('prefix') || 'xingce';
    } catch (err) { /* use default */ }
    return `https://tiku.fenbi.com/api/${encodeURIComponent(prefix)}/jams/${encodeURIComponent(memberInfo.jamId)}/member/report/simple`;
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
          onerror() { reject(new Error('网络请求失败，请检查登录状态后重试')); },
          ontimeout() { reject(new Error('网络请求超时，请稍后重试')); },
        });
      } catch (err) { reject(err); }
    });
  }

  function requestJson(url) {
    let promise;
    if (typeof options.fetch === 'function') promise = options.fetch(url, { credentials: 'include' });
    else {
      const request = gmFunction('GM_xmlhttpRequest');
      const fetchFn = typeof root.fetch === 'function' ? root.fetch : null;
      if (request) promise = gmRequest(url);
      else promise = fetchFn ? fetchFn.call(root, url, { credentials: 'include', headers: { Accept: 'application/json' } }) : Promise.reject(new Error('当前环境无法发起网络请求'));
    }
    return Promise.resolve(promise).then((response) => {
      if (!response) throw new Error('接口没有响应');
      if (response.ok === false) throw new Error(`接口返回 HTTP ${response.status || '错误'}`);
      if (typeof response.json === 'function') return response.json();
      if (typeof response.text === 'function') {
        return response.text().then((text) => {
          try { return JSON.parse(text); } catch (err) { throw new Error('接口返回的不是有效 JSON'); }
        });
      }
      return response;
    });
  }

  function assertSuccess(payload, label) {
    if (payload && typeof payload === 'object' && ('code' in payload || 'msg' in payload) && !payload.data) {
      const code = Number(payload.code);
      if (payload.code !== undefined && code !== 1 && code !== 0) throw new Error(`${label}失败：${payload.msg || '接口返回异常'}`);
    }
    return payload;
  }

  function preferredStaticUrls(solution) {
    const staticInfo = solution && solution.staticUrl && typeof solution.staticUrl === 'object' ? solution.staticUrl : {};
    const urls = Array.isArray(staticInfo.urls) ? staticInfo.urls.filter((item) => typeof item === 'string') : [];
    const staticType = staticInfo.type !== null && staticInfo.type !== undefined ? Number(staticInfo.type) : null;
    let examcatid = null;
    try { examcatid = new URL(doc().location.href).searchParams.get('examcatid'); } catch (err) { examcatid = null; }
    // type=1 是动态组合接口，必须带上客户端请求上下文；type=0 是现成 CDN 文件，保持原地址即可。
    const expanded = urls.map((raw) => {
      if (staticType === null || !Number.isFinite(staticType) || staticType === 0) return raw;
      try {
        const parsed = new URL(raw, doc().location.href);
        const params = {
          routecs: 'xingce', type: String(staticType), kav: '131', av: '143', hav: '128',
          app: 'web', apcid: '0', deviceId: '', gav: '2',
        };
        for (const name of Object.keys(params)) {
          if (!parsed.searchParams.has(name)) parsed.searchParams.set(name, params[name]);
        }
        if (examcatid && !parsed.searchParams.has('examcatid')) parsed.searchParams.set('examcatid', examcatid);
        return parsed.toString();
      } catch (err) { return raw; }
    });
    return expanded.sort((a, b) => Number(/tiku\.fenbike\.cn/i.test(b)) - Number(/tiku\.fenbike\.cn/i.test(a)));
  }

  async function loadDataset(exerciseKey, overrides) {
    if (!core) throw new Error('复盘核心模块未加载');
    const key = String(exerciseKey || '').trim();
    if (!key) throw new Error('缺少试卷标识，无法读取复盘数据');
    const fetchJson = overrides && typeof overrides.fetch === 'function' ? overrides.fetch : requestJson;
    const urls = buildRequestUrls(key);
    const base = await Promise.all([fetchJson(urls.report), fetchJson(urls.solution)]);
    const reportPayload = assertSuccess(base[0], '读取本场报告');
    const solutionPayload = assertSuccess(base[1], '读取作答记录');
    const report = core.unwrapData(reportPayload);
    const solution = core.unwrapData(solutionPayload);
    if (!report || !Array.isArray(report.subReports) || !report.subReports.length) throw new Error('没有取到本场报告数据，请确认已登录粉笔并完成交卷');
    if (!solution || typeof solution !== 'object') throw new Error('没有取到作答记录');

    let paper = null;
    let paperError = null;
    const staticUrls = preferredStaticUrls(solution);
    if (!staticUrls.length) paperError = '本场未提供试卷内容地址';
    else {
      for (const url of staticUrls) {
        try {
          const paperPayload = await fetchJson(url);
          const candidate = core.unwrapData(paperPayload);
          if (candidate && Array.isArray(candidate.solutions)) { paper = candidate; break; }
          paperError = '试卷内容为空';
        } catch (err) { paperError = err && err.message ? err.message : String(err); }
      }
    }

    let meta = null;
    let metaError = null;
    const requestKey = solution.switchVO && solution.switchVO.requestKey;
    if (requestKey) {
      try {
        const payload = assertSuccess(await fetchJson(buildMetaUrl(requestKey)), '读取全站做题数据');
        meta = core.unwrapData(payload);
      } catch (err) { metaError = err && err.message ? err.message : String(err); }
    } else metaError = '本场未提供全站做题数据标识';

    let member = null;
    let memberError = null;
    const memberInfo = core.getMemberReportInfo(report);
    if (memberInfo.available && memberInfo.jamId) {
      try {
        const payload = assertSuccess(await fetchJson(buildMemberUrl(memberInfo)), '读取会员模考报告');
        const candidate = core.unwrapData(payload);
        if (candidate && typeof candidate === 'object' && !Array.isArray(candidate)) member = candidate;
        else memberError = '会员报告暂无可用数据';
      } catch (err) { memberError = err && err.message ? err.message : String(err); }
    }

    const dataset = core.buildReviewDataset({
      exerciseKey: key, report, solution, paper, meta, member,
      memberError,
      metaError,
    });
    dataset.paperError = paperError;
    return dataset;
  }

  async function fetchReportOnly(exerciseKey) {
    const payload = await requestJson(buildRequestUrls(exerciseKey).report);
    assertSuccess(payload, '读取本场报告');
    const report = core.unwrapData(payload);
    if (!report || !Array.isArray(report.subReports) || !report.subReports.length) throw new Error('本场报告暂无数据');
    return report;
  }

  function configure(opts) {
    if (!opts || typeof opts !== 'object') return;
    if (Object.prototype.hasOwnProperty.call(opts, 'css')) options.css = String(opts.css || '');
    if (Object.prototype.hasOwnProperty.call(opts, 'fetch')) options.fetch = typeof opts.fetch === 'function' ? opts.fetch : null;
    if (Object.prototype.hasOwnProperty.call(opts, 'storage')) options.storage = opts.storage || null;
  }

  function isMemberDependent(rule) {
    return !!(rule && rule.filter && rule.filter.conditions && rule.filter.conditions.some((item) => ['moduleAvgTime', 'moduleAvgPerQuestion', 'timeVsModuleAvg'].includes(item.field)));
  }

  function hasCohortTime(dataset) {
    return !!(dataset && Array.isArray(dataset.modules) && dataset.modules.some((item) => item.avgPerQuestionSec !== null && item.avgPerQuestionSec !== undefined));
  }

  function timeDeltaText(deltaSec) {
    const value = core.toFinite(deltaSec);
    if (value === null) return '暂无对比';
    const abs = Math.abs(value);
    const text = abs >= 60 ? duration(abs) : `${num(abs, 0)} 秒`;
    if (value > 0.000001) return `比全站慢 ${text}`;
    if (value < -0.000001) return `比全站快 ${text}`;
    return '与全站平均持平';
  }

  function metricMain(metric, value) {
    const number = core.toFinite(value);
    if (number === null) return { value: '—', unit: '' };
    if (['count', 'wrongCount', 'correctCount', 'unansweredCount'].includes(metric)) return { value: String(Math.round(number)), unit: '题' };
    if (metric === 'timeSum' || metric === 'maxTime') return { value: duration(number), unit: '分:秒' };
    if (metric === 'avgTime') return { value: num(number, 1), unit: '秒' };
    if (metric === 'avgSiteAccuracy' || metric === 'accuracy') return { value: num(number, 1), unit: '%' };
    return { value: num(number, 1), unit: core.METRIC_UNITS[metric] || '' };
  }

  function summaryChip(metric, value) {
    const number = core.toFinite(value);
    const label = SUMMARY_LABELS[metric] || metric;
    if (number === null) return `${label} —`;
    if (metric === 'timeSum' || metric === 'maxTime') return `${label} ${duration(number)}`;
    if (metric === 'avgTime') return `${label} ${num(number, 1)}秒`;
    if (metric === 'avgSiteAccuracy' || metric === 'accuracy') return `${label} ${num(number, 1)}%`;
    return `${label} ${Math.round(number)}${core.METRIC_UNITS[metric] || ''}`;
  }

  function deltaNode(text, status) {
    return make('span', { class: `fr-delta is-${status || 'equal'}`, text });
  }

  function sectionHead(title, note) {
    return make('div', { class: 'fr-section-head' },
      make('h2', { class: 'fr-section-title', text: title }),
      note ? make('span', { class: 'fr-section-note', text: note }) : null,
    );
  }

  function buildHeader(dataset) {
    const title = make('h1', { class: 'fr-brand-title' }, '复盘报告', state.view === 'report' ? make('span', { text: 'REVIEW' }) : make('span', { text: 'RULES' }));
    const subtitle = state.view === 'manager'
      ? '自定义命中条件 · 导入导出 · 规则只保存在本机'
      : (dataset ? `《${dataset.overview.title}》· 官方数据复盘` : '读取本场官方数据…');
    const brand = make('div', { class: 'fr-brand' },
      make('div', { class: 'fr-logo', text: '复盘' }),
      make('div', { class: 'fr-brand-text' }, title, make('div', { class: 'fr-brand-sub', text: subtitle })),
    );
    const actions = make('div', { class: 'fr-head-actions' });
    if (state.view === 'report') {
      actions.appendChild(make('button', {
        class: 'fr-head-btn', type: 'button', 'data-action': 'manage-rules', text: '管理规则',
      }));
    } else {
      actions.appendChild(make('button', { class: 'fr-head-btn', type: 'button', 'data-action': 'back-report', text: '返回报告' }));
    }
    actions.appendChild(make('button', {
      class: 'fr-head-btn', type: 'button', 'data-action': 'refresh', disabled: state.loading, title: '重新读取本场数据', text: '刷新',
    }));
    actions.appendChild(make('button', { class: 'fr-head-btn fr-close', type: 'button', 'data-action': 'close', 'aria-label': '关闭复盘报告', text: '×' }));
    return make('header', { class: 'fr-header' }, brand, actions);
  }

  function metricHtml(value, small) {
    const node = make('div', { class: 'fr-hm-value' });
    node.appendChild(doc().createTextNode(value));
    if (small) node.appendChild(make('small', { text: small }));
    return node;
  }

  function buildHero(dataset) {
    const o = dataset.overview;
    const scoreBlock = make('div', { class: 'fr-score-block' },
      make('div', { class: 'fr-eyebrow', text: dataset.isMock ? 'MOCK EXAM REVIEW' : 'PRACTICE REVIEW' }),
    );
    const scoreLine = make('div', { class: 'fr-score-line' });
    const scoreMain = make('div', { class: `fr-score-main${o.capped ? ' is-capped' : ''}` });
    scoreMain.appendChild(doc().createTextNode(o.officialScoreText === '—' ? '—' : o.officialScoreText));
    if (o.fullmark !== null && o.fullmark !== undefined) scoreMain.appendChild(make('small', { text: `/ ${num(o.fullmark, 0)}` }));
    scoreLine.appendChild(scoreMain);
    scoreBlock.appendChild(scoreLine);
    let scoreNote;
    if (o.capped) scoreNote = `官方报告将本场得分展示为 ${o.officialScoreText}。`;
    else if (o.rawScore === null) scoreNote = '报告接口没有返回本场分数。';
    else scoreNote = `官方报告本场得分为 ${o.officialScoreText}。`;
    scoreBlock.appendChild(make('div', { class: 'fr-score-note', text: scoreNote }));
    const metrics = make('div', { class: 'fr-hero-metrics' });
    metrics.append(
      make('div', { class: 'fr-hm' }, make('div', { class: 'fr-hm-label', text: '答对题数' }), metricHtml(`${o.correctCount === null ? '—' : Math.round(o.correctCount)}`, `/ ${o.totalQuestions === null ? '—' : Math.round(o.totalQuestions)}`)),
      make('div', { class: 'fr-hm' }, make('div', { class: 'fr-hm-label', text: '全卷用时' }), metricHtml(dataset.time.totalSec === null ? '—' : duration(dataset.time.totalSec))),
      make('div', { class: 'fr-hm' }, make('div', { class: 'fr-hm-label', text: '我的正确率' }), metricHtml(percent(dataset.overview.accuracy))),
      make('div', { class: 'fr-hm' }, make('div', { class: 'fr-hm-label', text: '全站平均分' }), metricHtml(num(o.averageScore, 1))),
      make('div', { class: 'fr-hm' }, make('div', { class: 'fr-hm-label', text: '同试卷最高分' }), metricHtml(num(o.highestScore, 1))),
      make('div', { class: 'fr-hm' }, make('div', { class: 'fr-hm-label', text: '已击败考生' }), metricHtml(percent(o.beatRate))),
    );
    return make('section', { class: 'fr-hero' }, scoreBlock, metrics);
  }

  function buildModuleTable(dataset) {
    const showCohort = hasCohortTime(dataset);
    const wrap = make('div', { class: `fr-modules${showCohort ? '' : ' is-no-cohort'}` });
    wrap.appendChild(make('div', { class: 'fr-mod-head' },
      make('span', { text: '大模块' }), make('span', { text: '我的正确率' }), make('span', { text: '我的用时' }),
      showCohort ? make('span', { text: '全站平均用时' }) : null,
    ));
    for (const m of dataset.modules) {
      const accDiff = m.cohortAccuracy !== null && m.cohortAccuracy !== undefined && m.accuracy !== null && m.accuracy !== undefined ? m.accuracy - m.cohortAccuracy : null;
      const cellAcc = make('div', { class: 'fr-mod-cell fr-mod-acc', 'data-label': '我的正确率' },
        make('div', { class: 'fr-mod-acc-top' }, make('span', { text: `${m.correct}/${m.total} 题` }), make('span', { text: m.unanswered ? `未答 ${m.unanswered}` : '' })),
      );
      cellAcc.querySelector('.fr-mod-acc-top').textContent = ''; // 重新按语义填充，避免空节点占位
      cellAcc.querySelector('.fr-mod-acc-top').append(
        make('span', { text: `答对 ${m.correct}/${m.total}` }),
        make('span', { text: m.unanswered ? `未答 ${m.unanswered}` : '全部作答' }),
      );
      cellAcc.appendChild(make('div', { class: 'fr-mod-main', text: percent(m.accuracy) }));
      cellAcc.appendChild(make('div', { class: 'fr-bar' }, make('i', { style: `width:${Math.max(0, Math.min(100, m.accuracy || 0))}%` })));
      const subAcc = make('div', { class: 'fr-mod-sub' });
      if (m.cohortAccuracy !== null && m.cohortAccuracy !== undefined) {
        subAcc.appendChild(doc().createTextNode('全站均值 '));
        subAcc.appendChild(make('b', { text: percent(m.cohortAccuracy) }));
        if (accDiff !== null) {
          const status = accDiff > 0.0001 ? 'higher' : (accDiff < -0.0001 ? 'lower' : 'equal');
          subAcc.appendChild(doc().createTextNode(' · '));
          subAcc.appendChild(deltaNode(`${accDiff > 0 ? '高' : (accDiff < 0 ? '低' : '持平')}${accDiff === 0 ? '' : ` ${num(Math.abs(accDiff), 1)} 个百分点`}`, status));
        }
      } else subAcc.appendChild(doc().createTextNode('全站模块正确率暂无'));
      cellAcc.appendChild(subAcc);

      const cellMine = make('div', { class: 'fr-mod-cell', 'data-label': '我的用时' },
        make('div', { class: 'fr-mod-main', text: duration(m.timeSec) }),
        make('div', { class: 'fr-mod-sub', text: m.myPerQuestionSec === null ? '每题用时暂无' : `每题 ${num(m.myPerQuestionSec, 1)} 秒` }),
      );
      let cellAvg = null;
      if (showCohort) {
        cellAvg = make('div', { class: 'fr-mod-cell', 'data-label': '全站平均用时' });
        if (m.cohortAvgTimeSec !== null && m.cohortAvgTimeSec !== undefined) {
          cellAvg.append(
            make('div', { class: 'fr-mod-main', text: duration(m.cohortAvgTimeSec) }),
            make('div', { class: 'fr-mod-sub' },
              `每题 ${num(m.avgPerQuestionSec, 1)} 秒`,
              m.timeDeltaSec !== null ? doc().createTextNode(' · ') : null,
              m.timeDeltaSec !== null ? deltaNode(timeDeltaText(m.timeDeltaSec), m.timeStatus === 'slower' ? 'slower' : (m.timeStatus === 'faster' ? 'faster' : 'equal')) : null,
            ),
          );
        } else {
          cellAvg.append(make('div', { class: 'fr-mod-main', text: '—' }), make('div', { class: 'fr-mod-sub', text: '暂无数据' }));
        }
      }
      wrap.appendChild(make('div', { class: 'fr-mod-row' },
        make('div', { class: 'fr-mod-name' }, m.name, make('small', { text: `${m.total} 题` })),
        cellAcc, cellMine, cellAvg,
      ));
    }
    return wrap;
  }

  function optionRow(option, q) {
    const selected = q.selectedChoice !== null && q.selectedChoice !== undefined && String(q.selectedChoice).includes(option.label);
    const correct = q.correctChoice !== null && q.correctChoice !== undefined && String(q.correctChoice).includes(option.label);
    const classes = ['fr-option'];
    if (correct) classes.push('is-correct');
    if (selected && !correct) classes.push('is-wrong');
    const tags = [];
    if (correct) tags.push('正确答案');
    if (selected) tags.push('你的选择');
    return make('div', { class: classes.join(' ') },
      make('span', { class: 'fr-option-no', text: option.label }),
      make('span', { class: 'fr-option-text', text: option.text || '（空选项）' }),
      tags.length ? make('span', { class: 'fr-option-tag', text: tags.join(' · ') }) : null,
    );
  }

  function buildQuestionCard(q) {
    const qid = q.globalId || String(q.number);
    const open = state.expanded.has(qid);
    const toggle = make('button', {
      class: 'fr-q-toggle', type: 'button', 'data-action': 'toggle-question', 'data-qid': qid,
      'aria-expanded': open ? 'true' : 'false',
    },
      make('span', { class: 'fr-q-no', text: q.number }),
      make('div', { class: 'fr-q-main' },
        make('div', { class: 'fr-q-stem', text: q.stemPreview || '（无题干预览）' }),
        make('div', { class: 'fr-q-meta' },
          q.siteAccuracy !== null && q.siteAccuracy !== undefined ? make('span', { class: 'fr-chip is-accent' }, '全站正确率 ', make('b', { text: percent(q.siteAccuracy) })) : null,
          make('span', { class: 'fr-chip' }, '用时 ', make('b', { text: q.timeDisplay })),
          q.moduleTimeRank !== null && q.moduleTimeRank !== undefined ? make('span', { class: 'fr-chip', text: `模块用时第 ${q.moduleTimeRank}` }) : null,
          make('span', { class: `fr-chip is-${q.result}`, text: q.resultLabel }),
        ),
      ),
      make('span', { class: 'fr-q-chevron', 'aria-hidden': 'true', text: '›' }),
    );
    const card = make('article', { class: 'fr-q' }, toggle);
    if (!open) return card;
    const detail = make('div', { class: 'fr-q-detail' }, make('div', { class: 'fr-q-detail-inner' }));
    const inner = detail.firstChild;
    inner.appendChild(make('div', { class: 'fr-detail-label', text: '题目' }));
    inner.appendChild(make('div', { class: 'fr-detail-text', text: q.stemText || '暂无题干文本' }));
    if (q.options && q.options.length) {
      inner.appendChild(make('div', { class: 'fr-detail-label', text: '选项' }));
      const opts = make('div', { class: 'fr-options' });
      for (const option of q.options) opts.appendChild(optionRow(option, q));
      inner.appendChild(opts);
    }
    inner.appendChild(make('div', { class: 'fr-answer-line' },
      make('span', { class: 'fr-chip', text: `你的答案：${q.selectedText}` }),
      make('span', { class: 'fr-chip is-correct', text: `正确答案：${q.correctText}` }),
      make('span', { class: `fr-chip is-${q.result}`, text: q.resultLabel }),
    ));
    inner.appendChild(make('div', { class: 'fr-detail-label', text: '解析' }));
    inner.appendChild(make('div', { class: 'fr-detail-text', text: q.analysisText || '暂无解析文本' }));
    card.appendChild(detail);
    return card;
  }

  function emptyRuleText(dataset, rule) {
    if (isMemberDependent(rule) && !hasCohortTime(dataset)) return '这条规则依赖模块全站平均用时，本场没有可用数据。';
    return '当前条件下没有命中的题目。';
  }

  // 只对规则最终选出的题分区，沿用概览的模块顺序和各模块内的原排序。
  function listSections(questions, dataset) {
    const sections = new Map(dataset.modules.map((m) => [m.name, []]));
    for (const q of questions) {
      const name = q.module || '未分类';
      if (!sections.has(name)) sections.set(name, []);
      sections.get(name).push(q);
    }
    return Array.from(sections).filter(([, items]) => items.length);
  }

  function buildListResult(res, dataset) {
    if (!res.questions.length) return make('div', { class: 'fr-empty', text: emptyRuleText(dataset, res.rule) });
    const list = make('div', { class: 'fr-q-list' });
    for (const [name, items] of listSections(res.questions, dataset)) {
      list.appendChild(make('section', { class: 'fr-q-module' },
        make('h4', { class: 'fr-q-module-title' }, name, make('small', { text: `${items.length} 题` })),
        ...items.map(buildQuestionCard),
      ));
    }
    return list;
  }

  function buildSummaryResult(res, dataset) {
    if (!res.groups.length) return make('div', { class: 'fr-empty', text: emptyRuleText(dataset, res.rule) });
    const maxCount = Math.max(1, ...res.groups.map((group) => group.count || 0));
    const list = make('div', { class: 'fr-groups' });
    res.groups.forEach((group, index) => {
      const nums = make('div', { class: 'fr-group-nums' });
      for (const metric of res.rule.columns) nums.appendChild(make('span', { class: 'fr-chip', text: summaryChip(metric, group[metric]) }));
      const nos = group.questions.map((q) => q.number).join('、');
      if (nos) nums.appendChild(make('span', { class: 'fr-group-nos', text: `第 ${nos} 题` }));
      list.appendChild(make('div', { class: 'fr-group' },
        make('div', { class: 'fr-group-name' }, make('small', { text: String(index + 1).padStart(2, '0') }), group.label),
        make('div', { class: 'fr-group-bar-wrap' }, make('div', { class: 'fr-group-bar' }, make('i', { style: `width:${Math.round((group.count / maxCount) * 100)}%` }))),
        nums,
      ));
    });
    return list;
  }

  function buildMetricResult(res) {
    const display = metricMain(res.metric, res.value);
    return make('div', { class: 'fr-metric' },
      make('div', { class: 'fr-metric-value' }, display.value, display.unit ? make('small', { text: display.unit }) : null),
      make('div', { class: 'fr-metric-side' },
        make('div', { class: 'fr-metric-caption', text: `${SUMMARY_LABELS[res.metric] || res.metric} · 命中 ${res.matched} 题` }),
        make('div', { class: 'fr-metric-detail', text: res.value === null ? '当前筛选条件下没有可统计的数据。' : res.rule.description || '按上方条件实时计算。' }),
      ),
    );
  }

  function requiresMeta(rule) {
    return !!(rule && rule.filter && rule.filter.conditions && rule.filter.conditions.some((item) => ['siteAccuracy', 'moduleAccuracy'].includes(item.field)));
  }

  function buildRulesSection(dataset) {
    const hasTime = hasCohortTime(dataset);
    const visible = (state.rules || []).filter((rule) => rule.enabled !== false && (hasTime || !isMemberDependent(rule)));
    if (!visible.length) {
      return make('section', { class: 'fr-rules-box' },
        sectionHead('重点题目', '规则驱动 · 可自定义'),
        make('div', { class: 'fr-rule-card' }, make('div', { class: 'fr-empty' }, '当前没有适用于本场数据的已启用规则。',
          make('button', { class: 'fr-linkish', type: 'button', 'data-action': 'manage-rules', text: '管理规则 →' }),
        )),
      );
    }
    if (!visible.some((rule) => rule.id === state.activeRuleId)) state.activeRuleId = visible[0].id;
    const active = visible.find((rule) => rule.id === state.activeRuleId) || visible[0];
    const res = state.results.get(active.id);
    const box = make('section', { class: 'fr-rules-box' });
    const titleWrap = make('div', { class: 'fr-rules-title-wrap' },
      make('h2', { class: 'fr-rules-title', text: '重点题目' }),
      make('span', { class: 'fr-rules-tips fr-rules-tip', text: '规则实时计算 · 可增删改、导入导出' }),
    );
    box.appendChild(make('div', { class: 'fr-rules-bar' }, titleWrap));
    const tabs = make('div', { class: 'fr-tabs', role: 'tablist', 'aria-label': '复盘规则' });
    for (const rule of visible) {
      const result = state.results.get(rule.id);
      const count = result && result.matched !== null && result.matched !== undefined ? result.matched : 0;
      tabs.appendChild(make('button', {
        class: `fr-tab${rule.id === active.id ? ' is-active' : ''}`, type: 'button', role: 'tab',
        'aria-selected': rule.id === active.id ? 'true' : 'false', 'data-action': 'select-rule', 'data-rule-id': rule.id,
      }, make('span', { text: rule.name }), make('span', { class: 'fr-tab-count', text: String(count) })));
    }
    box.appendChild(tabs);
    const actions = make('div', { class: 'fr-rule-actions' });
    if (res && res.kind === 'list' && res.questions.length) {
      actions.appendChild(make('button', { class: 'fr-btn', type: 'button', 'data-action': 'copy-numbers', 'data-rule-id': res.rule.id, text: '复制展示题号' }));
    }
    let matchedText = res ? `命中 ${res.matched} 题` : '';
    if (res && res.kind === 'list' && res.questions.length < res.matched) {
      matchedText += ` · 仅展示前 ${res.questions.length} 题`;
    } else if (res && res.kind === 'summary' && res.groups.length < res.totalGroups) {
      matchedText += ` · 展示前 ${res.groups.length}/${res.totalGroups} 组`;
    }
    const head = make('div', { class: 'fr-rule-head' },
      make('div', { class: 'fr-rule-title-wrap' },
        make('h3', { class: 'fr-rule-name', text: active.name }),
        make('div', { class: 'fr-rule-desc', text: active.description || '按下面的条件筛选本场题目。' }),
      ),
      make('div', { class: 'fr-rule-actions' },
        res ? make('span', { class: 'fr-matched', text: matchedText }) : null,
        actions,
      ),
    );
    const body = make('div', { class: 'fr-rule-body' });
    if (!res) body.appendChild(make('div', { class: 'fr-empty', text: '这条规则暂时无法计算，可以尝试刷新或编辑规则。' }));
    else if (res.kind === 'list') body.appendChild(buildListResult(res, dataset));
    else if (res.kind === 'summary') body.appendChild(buildSummaryResult(res, dataset));
    else body.appendChild(buildMetricResult(res));
    box.appendChild(make('div', { class: 'fr-rule-card' }, head, body));
    return box;
  }

  function buildReport(dataset) {
    const frag = doc().createDocumentFragment();
    const cohortTime = hasCohortTime(dataset);
    frag.appendChild(buildHero(dataset));
    if (dataset.paperError || !dataset.paperRaw || !dataset.questions.length) {
      frag.appendChild(make('div', { class: 'fr-notice' }, `试卷题目明细未完整取到${dataset.paperError ? `（${dataset.paperError}）` : ''}，题目清单和题目级规则暂时不可用；上方模块统计仍可查看。`));
    }
    if (dataset.metaError) {
      frag.appendChild(make('div', { class: 'fr-notice' }, `全站单题正确率未取到${dataset.metaError ? `（${dataset.metaError}）` : ''}，依赖全站正确率的规则可能没有结果。`));
    }
    if (!cohortTime) {
      const extra = dataset.memberError ? `（${dataset.memberError}）` : '';
      frag.appendChild(make('div', { class: 'fr-notice' }, `该套卷无法获取模块全站平均用时${extra}。依赖模块平均用时的规则暂不可用；你的用时与模块统计不受影响。`));
    }
    const toolbar = make('div', { class: 'fr-toolbar' },
      make('div', { class: 'fr-toolbar-note', text: `数据源：官方报告 + 作答记录${dataset.metaError ? '' : ' + 全站正确率'}${dataset.member.loaded ? ' + 会员模考报告' : ''}。规则保存在当前浏览器。` }),
      make('div', { class: 'fr-toolbar-actions' },
        make('button', { class: 'fr-btn', type: 'button', 'data-action': 'refresh', disabled: state.loading, text: '重新读取数据' }),
      ),
    );
    frag.appendChild(toolbar);

    frag.appendChild(make('section', { class: 'fr-section' },
      sectionHead('各模块答题概览', cohortTime ? '正确率 / 我的用时 / 全站平均用时对比' : '我的正确率与用时'),
      buildModuleTable(dataset),
    ));
    frag.appendChild(buildRulesSection(dataset));
    return frag;
  }

  function blankRule() {
    const used = new Set((state.rules || []).map((rule) => rule.id));
    return {
      id: core.makeTemplateId(used), name: '', description: '', kind: 'list', enabled: true,
      filter: { logic: 'and', conditions: [{ field: 'siteAccuracy', op: 'gte', value: 60 }] },
      sort: { field: 'siteAccuracy', direction: 'desc' }, limit: 20, perGroup: null, groupBy: 'knowledge',
      columns: ['count', 'wrongCount', 'timeSum', 'avgSiteAccuracy'], metric: 'count',
    };
  }

  function conditionDefaults(index) {
    const cond = state.editing && state.editing.draft && state.editing.draft.filter.conditions[index];
    const def = cond && core.FIELD_DEFS[cond.field];
    if (!def) return;
    if (!core.OPERATORS[def.type].some((item) => item[0] === cond.op)) cond.op = core.OPERATORS[def.type][0][0];
    if (def.type === 'enum' && !def.options.some((item) => item[0] === cond.value)) cond.value = def.options[0][0];
  }

  function ensureDraftKindDefaults(draft) {
    if (draft.kind === 'summary') {
      if (!core.SUMMARY_METRICS.includes(draft.sort && draft.sort.field)) draft.sort = { field: 'count', direction: 'desc' };
      if (!Array.isArray(draft.columns) || !draft.columns.length) draft.columns = ['count', 'wrongCount', 'timeSum', 'avgSiteAccuracy'];
      if (!['module', 'knowledge', 'result'].includes(draft.groupBy)) draft.groupBy = 'knowledge';
    } else if (draft.kind === 'list') {
      if (!core.LIST_SORT_FIELDS.includes(draft.sort && draft.sort.field)) draft.sort = { field: 'number', direction: 'asc' };
      draft.perGroup = draft.perGroup && ['module', 'knowledge', 'result'].includes(draft.perGroup.by) ? draft.perGroup : null;
    } else if (draft.kind === 'metric') {
      if (!core.SUMMARY_METRICS.includes(draft.metric)) draft.metric = 'count';
      draft.limit = 1;
    }
  }

  function readEditorFromDom() {
    if (!state.editing || !rootEl) return;
    const form = rootEl.querySelector('[data-editor-form]');
    if (!form) return;
    const draft = state.editing.draft;
    const value = (name) => {
      const field = form.querySelector(`[data-editor="${name}"]`);
      return field ? field.value : '';
    };
    const checked = (name) => {
      const field = form.querySelector(`[data-editor="${name}"]`);
      return !!(field && field.checked);
    };
    draft.name = value('name');
    draft.description = value('description');
    draft.kind = value('kind') || draft.kind;
    draft.enabled = checked('enabled');
    draft.filter = draft.filter && typeof draft.filter === 'object' ? draft.filter : { logic: 'and', conditions: [] };
    draft.filter.logic = value('logic') === 'or' ? 'or' : 'and';
    draft.filter.conditions = Array.from(form.querySelectorAll('[data-condition-index]')).map((row) => {
      const field = row.querySelector('[data-cond-field]').value;
      const op = row.querySelector('[data-cond-op]').value;
      const def = core.FIELD_DEFS[field];
      const raw = row.querySelector('[data-cond-value]');
      let val = raw ? raw.value : '';
      if (def && def.type === 'number') val = val === '' ? '' : Number(val);
      const condition = { field, op, value: val };
      const second = row.querySelector('[data-cond-value2]');
      if (second) condition.value2 = second.value === '' ? '' : Number(second.value);
      return condition;
    });
    if (draft.kind === 'list') {
      draft.sort = { field: value('sortField') || 'number', direction: value('sortDir') === 'asc' ? 'asc' : 'desc' };
      draft.limit = value('limit');
      draft.perGroup = checked('perGroupEnabled') ? {
        by: value('perGroupBy') || 'module',
        take: value('perGroupTake') || 1,
      } : null;
    } else if (draft.kind === 'summary') {
      draft.sort = { field: value('sortField') || 'count', direction: value('sortDir') === 'asc' ? 'asc' : 'desc' };
      draft.limit = value('limit');
      draft.groupBy = value('groupBy') || 'knowledge';
      const columns = Array.from(form.querySelectorAll('[data-column]:checked')).map((item) => item.value).filter((item) => core.SUMMARY_METRICS.includes(item));
      if (columns.length) draft.columns = columns;
    } else if (draft.kind === 'metric') {
      draft.metric = value('metric') || 'count';
    }
  }

  function conditionValueControl(condition, def, index) {
    if (def.type === 'enum') {
      return make('select', { class: 'fr-select', 'data-cond-value': true, 'aria-label': '条件值', value: condition.value },
        ...def.options.map(([value, label]) => make('option', { value, text: label })),
      );
    }
    const attrs = {
      class: 'fr-input', 'data-cond-value': true, 'aria-label': '条件值',
      type: def.type === 'number' ? 'number' : 'text', value: condition.value === undefined ? '' : condition.value,
    };
    if (def.type === 'number') attrs.step = 'any';
    return make('input', attrs);
  }

  function editorField(labelText, control, hint, extraClass) {
    const field = make('label', { class: `fr-field${extraClass ? ` ${extraClass}` : ''}` },
      make('span', { class: 'fr-field-label', text: labelText }), control);
    if (hint) field.appendChild(make('span', { class: 'fr-field-hint', text: hint }));
    return field;
  }

  function editorSection(title, description, ...children) {
    const copy = make('div', { class: 'fr-form-section-copy' }, make('h4', { class: 'fr-form-section-title', text: title }));
    if (description) copy.appendChild(make('p', { class: 'fr-form-section-desc', text: description }));
    return make('section', { class: 'fr-form-section' },
      make('div', { class: 'fr-form-section-head' }, copy),
      ...children,
    );
  }

  function buildEditor() {
    const draft = state.editing.draft;
    ensureDraftKindDefaults(draft);
    const title = state.editing.isNew ? '新建规则' : '编辑规则';
    const form = make('form', { class: 'fr-form', 'data-editor-form': true, onsubmit: (event) => event.preventDefault() });

    const nameInput = make('input', {
      class: 'fr-input', type: 'text', maxlength: '60', 'data-editor': 'name', placeholder: '例如：最会做的题反而做错', value: draft.name || '',
    });
    const kindSelect = make('select', { class: 'fr-select', 'data-editor': 'kind', 'data-editor-change': 'kind', value: draft.kind },
      ...Object.keys(KIND_LABELS).map((kind) => make('option', { value: kind, text: KIND_LABELS[kind] })),
    );
    form.appendChild(make('div', { class: 'fr-form-grid cols-2' },
      editorField('规则名称', nameInput, '给规则起一个容易辨认的名字。'),
      editorField('展示方式', kindSelect, KIND_HINTS[draft.kind] || ''),
    ));
    form.appendChild(editorField('规则说明（可选）', make('input', {
      class: 'fr-input', type: 'text', maxlength: '240', 'data-editor': 'description', placeholder: '一句话说明这条规则想找出什么题', value: draft.description || '',
    }), '会显示在规则名称下方，建议写清这条规则帮你找什么。'));

    const conds = make('div', { class: 'fr-conditions' });
    (draft.filter.conditions || []).forEach((condition, index) => {
      const def = core.FIELD_DEFS[condition.field] || core.FIELD_DEFS.siteAccuracy;
      if (!core.FIELD_DEFS[condition.field]) condition.field = 'siteAccuracy';
      conditionDefaults(index);
      const fieldSelect = make('select', {
        class: 'fr-select', 'data-cond-field': true, 'data-editor-change': 'condition-field', 'data-index': index, 'aria-label': '条件字段', value: condition.field,
      }, ...Object.entries(core.FIELD_DEFS).map(([field, item]) => make('option', { value: field, text: item.label })));
      const opSelect = make('select', {
        class: 'fr-select', 'data-cond-op': true, 'data-editor-change': 'condition-op', 'data-index': index, 'aria-label': '比较方式',
        value: condition.op || core.OPERATORS[def.type][0][0],
      }, ...core.OPERATORS[def.type].map(([op, label]) => make('option', { value: op, text: label })));
      const row = make('div', { class: `fr-cond${condition.op === 'between' ? ' has-second' : ''}`, 'data-condition-index': index },
        fieldSelect, opSelect, conditionValueControl(condition, def, index),
        condition.op === 'between' ? make('input', {
          class: 'fr-input', type: 'number', step: 'any', 'data-cond-value2': true, 'aria-label': '第二个条件值', value: condition.value2 === undefined ? '' : condition.value2,
        }) : null,
        make('button', {
          class: 'fr-cond-remove', type: 'button', 'data-action': 'remove-condition', 'data-index': index, title: '删除这条条件', 'aria-label': '删除条件', text: '×',
        }),
      );
      conds.appendChild(make('div', { class: 'fr-cond-item' }, row,
        make('div', { class: 'fr-cond-hint', text: FIELD_HINTS[condition.field] || '按该字段筛选符合条件的题目。' }),
      ));
    });
    if (!(draft.filter.conditions || []).length) {
      conds.appendChild(make('div', { class: 'fr-field-hint fr-no-conditions', text: '暂无条件：本场全部题目都会进入结果。可按需在下方添加条件。' }));
    }
    const condSection = make('section', { class: 'fr-form-section' },
      make('div', { class: 'fr-form-section-head' },
        make('div', { class: 'fr-form-section-copy' },
          make('h4', { class: 'fr-form-section-title', text: '筛选条件' }),
          make('p', { class: 'fr-form-section-desc', text: '先决定哪些题进入结果。条件越少结果越全；不加条件表示不筛选。' }),
        ),
        make('label', { class: 'fr-logic-field' }, make('span', { text: '条件关系' }),
          make('select', { class: 'fr-select', 'data-editor': 'logic', value: draft.filter.logic || 'and' },
            make('option', { value: 'and', text: '全部满足（且）' }), make('option', { value: 'or', text: '任一满足（或）' })),
        ),
      ),
      conds,
      make('button', { class: 'fr-btn fr-add-condition', type: 'button', 'data-action': 'add-condition', text: '＋ 添加筛选条件' }),
      make('span', { class: 'fr-field-hint', text: '每个条件由“字段 + 比较方式 + 取值”组成；用“且”要求同时满足，用“或”满足任意一条即可。' }),
    );
    form.appendChild(condSection);

    if (draft.kind === 'list' || draft.kind === 'summary') {
      const isSummary = draft.kind === 'summary';
      const sortFields = isSummary ? core.SUMMARY_METRICS : core.LIST_SORT_FIELDS;
      const labelFor = (field) => (isSummary ? (SUMMARY_LABELS[field] || field) : (LIST_SORT_LABELS[field] || field));
      const sortField = make('select', { class: 'fr-select', 'data-editor': 'sortField', 'data-editor-change': 'sort-field', value: draft.sort && draft.sort.field },
        ...sortFields.map((field) => make('option', { value: field, text: labelFor(field) })),
      );
      const sortDir = make('select', { class: 'fr-select', 'data-editor': 'sortDir', value: draft.sort && draft.sort.direction === 'asc' ? 'asc' : 'desc' },
        ...(draft.kind === 'list' && sortField.value === 'moduleTimeRank'
          ? [make('option', { value: 'desc', text: '用时从多到少（排名靠前优先）' }), make('option', { value: 'asc', text: '用时从少到多（排名靠后优先）' })]
          : [make('option', { value: 'desc', text: '从高到低 / 从多到少' }), make('option', { value: 'asc', text: '从低到高 / 从少到多' })]),
      );
      const limit = make('input', { class: 'fr-input', type: 'number', min: '1', max: '200', step: '1', 'data-editor': 'limit', value: draft.limit });
      form.appendChild(editorSection('排序与展示', isSummary
        ? '先按所选指标给分组排序，再截取前几组。' : '先按排序和数量上限选题，再按大模块集中展示。模块顺序与上方概览一致。',
      make('div', { class: 'fr-form-grid cols-3' },
        editorField('排序依据', sortField, isSummary ? '决定各组按哪个统计值比较。' : '决定优先选哪些题，以及每个模块内的题目顺序。'),
        editorField('排序方向', sortDir, null),
        editorField(isSummary ? '最多展示几组' : '最多展示几题', limit, '只影响展示数量；不会改变规则实际命中的总数。'),
      )));
    }

    if (draft.kind === 'list') {
      const groupOn = !!(draft.perGroup && draft.perGroup.by);
      const perEnabled = make('input', { type: 'checkbox', 'data-editor': 'perGroupEnabled', 'data-editor-change': 'per-group', checked: groupOn });
      const groupSection = editorSection('分组筛选（可选）', '想让每个模块、知识点或答题结果都分别保留前几题时，再开启这个选项。',
        make('label', { class: `fr-toggle-card${groupOn ? ' is-on' : ''}` }, perEnabled,
          make('span', { class: 'fr-toggle-copy' },
            make('strong', { text: '每个分组只取前几条' }),
            make('span', { class: 'fr-field-hint', text: '开启后，先按上方排序依据在各组内部取前几名，再合并排序，取到“最多展示几题”的上限。最终清单始终按大模块展示。' }),
          ),
        ),
      );
      if (groupOn) {
        groupSection.appendChild(make('div', { class: 'fr-form-grid cols-2 fr-subpanel' },
          editorField('按什么分组', make('select', { class: 'fr-select', 'data-editor': 'perGroupBy', value: draft.perGroup.by },
            make('option', { value: 'module', text: '大模块' }), make('option', { value: 'knowledge', text: '知识点' }), make('option', { value: 'result', text: '答题结果' }),
          ), '同一组里的题会放在一起比较。'),
          editorField('每组取前几名', make('input', { class: 'fr-input', type: 'number', min: '1', max: '20', step: '1', 'data-editor': 'perGroupTake', value: draft.perGroup.take || 1 }),
            '允许 1–20。每组最多选这么多题，合并后仍受总题数上限限制。'),
        ));
      }
      form.appendChild(groupSection);
    }

    if (draft.kind === 'summary') {
      const groupBy = make('select', { class: 'fr-select', 'data-editor': 'groupBy', value: draft.groupBy || 'knowledge' },
        make('option', { value: 'knowledge', text: '主知识点' }), make('option', { value: 'module', text: '大模块' }), make('option', { value: 'result', text: '答题结果' }),
      );
      const metricField = make('div', { class: 'fr-field' },
        make('span', { class: 'fr-field-label', text: '每组显示的指标' }),
        make('div', { class: 'fr-check-grid' }, ...core.SUMMARY_METRICS.map((metric) => make('label', { class: 'fr-option-check' },
          make('input', { type: 'checkbox', 'data-column': true, value: metric, checked: (draft.columns || []).includes(metric) }), SUMMARY_LABELS[metric],
        ))),
        make('span', { class: 'fr-field-hint', text: '可多选，至少保留一项。例如按知识点分组后查看题量、正确率和平均用时。' }),
      );
      form.appendChild(editorSection('分组与指标', '把命中的题目按共同特征归类，再选择每组要展示的统计项。',
        editorField('按什么分组', groupBy, '同一个知识点或模块的题会汇总成一行。', 'fr-field-narrow'),
        metricField,
      ));
    }

    if (draft.kind === 'metric') {
      const metricSection = editorSection('统计指标', '只输出一个汇总数值，适合在规则标签上快速查看整体情况。',
        editorField('统计指标', make('select', { class: 'fr-select', 'data-editor': 'metric', value: draft.metric || 'count' },
          ...core.SUMMARY_METRICS.map((metric) => make('option', { value: metric, text: SUMMARY_LABELS[metric] }))),
        '例如选择“题量”可统计命中多少题；选择“正确率”可查看这些题的整体正确率。', 'fr-field-narrow'),
      );
      form.appendChild(metricSection);
    }

    const enabledOn = draft.enabled !== false;
    form.appendChild(make('label', { class: `fr-toggle-card fr-enable-card${enabledOn ? ' is-on' : ''}` },
      make('input', { type: 'checkbox', 'data-editor': 'enabled', checked: enabledOn }),
      make('span', { class: 'fr-toggle-copy' },
        make('strong', { text: '启用这条规则' }),
        make('span', { class: 'fr-field-hint', text: '启用后会出现在复盘报告的规则标签中并参与计算；关闭后配置仍会保存，只是不展示。' }),
      ),
    ));
    form.appendChild(make('div', { class: 'fr-form-actions' },
      make('button', { class: 'fr-btn is-primary', type: 'button', 'data-action': 'save-rule', text: '保存规则' }),
      make('button', { class: 'fr-btn', type: 'button', 'data-action': 'cancel-edit', text: '取消' }),
      make('span', { class: 'fr-field-hint', text: '保存后立即按当前试卷重新计算。' }),
    ));
    return make('section', { class: 'fr-editor' },
      make('div', { class: 'fr-editor-head' },
        make('div', null,
          make('h3', { class: 'fr-editor-title', text: title }),
          make('div', { class: 'fr-editor-sub', text: '按步骤填写即可：先定范围和条件，再选展示方式，最后保存。' }),
        ),
      ),
      form,
    );
  }

  function buildManagerCard(rule) {
    const buttons = make('div', { class: 'fr-mgr-buttons' });
    buttons.append(
      make('button', { class: 'fr-btn', type: 'button', 'data-action': 'edit-rule', 'data-rule-id': rule.id, text: '编辑' }),
      make('button', { class: 'fr-btn', type: 'button', 'data-action': 'copy-rule', 'data-rule-id': rule.id, text: '复制' }),
      make('button', { class: 'fr-btn', type: 'button', 'data-action': 'toggle-rule', 'data-rule-id': rule.id, text: rule.enabled !== false ? '停用' : '启用' }),
      make('button', {
        class: 'fr-btn is-danger', type: 'button', 'data-action': 'delete-rule', 'data-rule-id': rule.id,
        text: state.deleteConfirmId === rule.id ? '确认删除' : '删除',
      }),
    );
    return make('article', { class: `fr-mgr-card${rule.enabled === false ? ' is-off' : ''}`, 'data-mgr-rule': rule.id },
      make('div', { class: 'fr-mgr-info' },
        make('div', { class: 'fr-mgr-name' }, rule.name,
          make('span', { class: 'fr-chip is-accent', text: KIND_LABELS[rule.kind] || rule.kind }),
          make('span', { class: `fr-chip ${rule.enabled !== false ? 'is-correct' : ''}`, text: rule.enabled !== false ? '启用中' : '已停用' }),
        ),
        make('div', { class: 'fr-mgr-desc', text: rule.description || '未填写规则说明' }),
      ),
      buttons,
    );
  }

  function buildManager() {
    const wrap = make('div', { class: 'fr-manager' });
    const actions = make('div', { class: 'fr-manager-actions' },
      make('button', { class: 'fr-btn is-primary', type: 'button', 'data-action': 'new-rule', text: '＋ 新建规则' }),
      make('button', { class: 'fr-btn', type: 'button', 'data-action': 'import-rules', text: '导入 JSON' }),
      make('button', { class: 'fr-btn', type: 'button', 'data-action': 'export-rules', text: '导出 JSON' }),
      make('button', { class: `fr-btn${state.resetArmed ? ' is-danger' : ''}`, type: 'button', 'data-action': 'reset-rules', text: state.resetArmed ? '再次点击确认重置' : '恢复默认规则' }),
    );
    wrap.appendChild(make('div', { class: 'fr-manager-head' },
      make('div', null,
        make('h2', { class: 'fr-manager-title', text: '管理复盘规则' }),
        make('div', { class: 'fr-manager-sub', text: `共 ${state.rules.length} 条规则。自由设置条件、排序、分组和统计指标；停用的规则不会出现在报告中。` }),
      ),
      actions,
    ));
    wrap.appendChild(make('input', { class: 'fr-file', type: 'file', accept: '.json,application/json', 'data-role': 'import-file', 'aria-hidden': 'true' }));
    if (state.editing) wrap.appendChild(buildEditor());
    const list = make('div', { class: 'fr-mgr-list' });
    if (!state.rules.length) list.appendChild(make('div', { class: 'fr-empty', text: '还没有规则，点击“新建规则”或恢复默认规则。' }));
    else for (const rule of state.rules) list.appendChild(buildManagerCard(rule));
    wrap.appendChild(make('div', { class: 'fr-section', style: 'margin-top:0' }, list));
    return wrap;
  }

  function extractExerciseKey(value) {
    return core ? core.parseExerciseKey(value) : null;
  }

  function notify(message) {
    if (!rootEl || !message) return;
    const old = rootEl.querySelector('.fr-toast');
    if (old) old.remove();
    if (state.toastTimer) clearTimeout(state.toastTimer);
    const sheet = rootEl.querySelector('.fr-sheet') || rootEl;
    const node = make('div', { class: 'fr-toast', role: 'status', text: message });
    sheet.appendChild(node);
    state.toastTimer = setTimeout(() => {
      state.toastTimer = null;
      if (node.parentElement) node.remove();
    }, 2800);
  }

  function render() {
    if (!state.open) {
      if (rootEl) {
        rootEl.hidden = true;
        rootEl.style.display = 'none';
      }
      return;
    }
    ensureHost();
    rootEl.hidden = false;
    rootEl.style.display = 'flex';
    const previousScroll = contentEl.scrollTop;
    const frag = doc().createDocumentFragment();

    if (state.view === 'manager') {
      frag.appendChild(buildManager());
    } else if (!state.dataset && state.loading) {
      frag.appendChild(make('div', { class: 'fr-state' },
        make('div', { class: 'fr-spinner' }),
        make('div', { class: 'fr-state-title', text: '正在读取本场数据…' }),
        make('div', { class: 'fr-state-text', text: '正在向粉笔读取官方报告、作答记录、试卷内容和全站统计。' }),
      ));
    } else if (!state.dataset && state.error) {
      frag.appendChild(make('div', { class: 'fr-state' },
        make('div', { class: 'fr-state-title', text: '暂时读不到这场复盘数据' }),
        make('div', { class: 'fr-fatal', text: state.error }),
        make('div', { class: 'fr-state-text', text: '请确认已登录粉笔、已经交卷，并稍后重试。' }),
        make('button', { class: 'fr-btn is-primary', type: 'button', 'data-action': 'refresh', text: '重新读取' }),
      ));
    } else if (state.dataset) {
      frag.appendChild(buildReport(state.dataset));
    } else {
      frag.appendChild(make('div', { class: 'fr-state' }, make('div', { class: 'fr-state-text', text: '还没有读取试卷。' }),
        make('button', { class: 'fr-btn is-primary', type: 'button', 'data-action': 'refresh', text: '开始读取' })));
    }
    headerEl.replaceChildren(buildHeader(state.dataset));
    contentEl.replaceChildren(frag);
    contentEl.scrollTop = previousScroll;
  }

  function ensureHost() {
    if (host && host.isConnected && rootEl && host.ownerDocument === doc()) return;
    host = doc().createElement('div');
    host.id = 'foxbili-review-report-host';
    shadow = host.attachShadow ? host.attachShadow({ mode: 'open' }) : null;
    if (!shadow) return;
    const style = doc().createElement('style');
    style.textContent = options.css || '';
    shadow.appendChild(style);
    rootEl = make('div', { class: 'fr-root', hidden: true });
    rootEl.style.display = 'none';
    const sheet = make('div', { class: 'fr-sheet' });
    headerEl = make('div', { class: 'fr-header-mount' });
    contentEl = make('div', { class: 'fr-content' });
    sheet.append(headerEl, contentEl);
    rootEl.appendChild(make('div', { class: 'fr-backdrop', 'data-action': 'backdrop' }, sheet));
    shadow.appendChild(rootEl);
    doc().body.appendChild(host);
    rootEl.addEventListener('click', handleRootClick);
    rootEl.addEventListener('change', handleRootChange);
  }

  function focusEditorField(name) {
    if (!rootEl) return;
    const field = rootEl.querySelector(`[data-editor="${name}"]`);
    if (field && typeof field.focus === 'function') field.focus();
  }

  function openEditorFromRule(rule) {
    state.deleteConfirmId = null;
    state.resetArmed = false;
    state.editing = { isNew: false, draft: clone(rule) };
    render();
    const editor = rootEl && rootEl.querySelector('.fr-editor');
    if (editor && typeof editor.scrollIntoView === 'function') editor.scrollIntoView({ block: 'nearest' });
  }

  function validateDraft(draft) {
    if (!draft.name || !String(draft.name).trim()) return { field: 'name', message: '请填写规则名称。' };
    const conditions = draft.filter && Array.isArray(draft.filter.conditions) ? draft.filter.conditions : [];
    if (conditions.length > 12) return { message: '一条规则最多支持 12 个筛选条件。' };
    for (let i = 0; i < conditions.length; i += 1) {
      const cond = conditions[i];
      const def = core.FIELD_DEFS[cond.field];
      if (!def) return { message: `第 ${i + 1} 个条件的筛选字段无效。` };
      if (def.type === 'number') {
        if (cond.value === '' || cond.value === null || !Number.isFinite(Number(cond.value))) {
          return { message: `请填写第 ${i + 1} 个条件的数值。` };
        }
        if (cond.op === 'between' && (cond.value2 === '' || cond.value2 === null || !Number.isFinite(Number(cond.value2)))) {
          return { message: `请填写第 ${i + 1} 个条件的取值上限。` };
        }
      } else if (cond.value === '' || cond.value === null || cond.value === undefined) {
        return { message: `请选择或填写第 ${i + 1} 个条件的值。` };
      }
    }
    return null;
  }

  function saveEditor() {
    if (!state.editing) return;
    readEditorFromDom();
    const draft = state.editing.draft;
    const invalid = validateDraft(draft);
    if (invalid) {
      notify(invalid.message);
      if (invalid.field) focusEditorField(invalid.field);
      return;
    }
    let rule;
    try { rule = core.normalizeTemplate(draft); } catch (err) { notify('保存失败：规则格式无效。'); return; }
    const expected = (draft.filter && draft.filter.conditions || []).length;
    if (rule.filter.conditions.length !== expected) {
      notify('保存失败：至少有一个条件的比较方式或取值不受支持。');
      return;
    }
    rule.id = draft.id || core.makeTemplateId(state.rules);
    if (state.editing.isNew) state.rules.push(rule);
    else {
      const index = state.rules.findIndex((item) => item.id === rule.id);
      if (index >= 0) state.rules[index] = rule;
      else state.rules.push(rule);
    }
    saveRules();
    evaluateAll();
    state.activeRuleId = rule.id;
    state.editing = null;
    state.deleteConfirmId = null;
    render();
    notify('规则已保存，已按本场数据重新计算。');
  }

  function copyWithFallback(text) {
    const gm = gmFunction('GM_setClipboard');
    try {
      if (root.navigator && root.navigator.clipboard && typeof root.navigator.clipboard.writeText === 'function') {
        return Promise.resolve(root.navigator.clipboard.writeText(text)).then(() => true).catch(() => {
          if (gm) { gm(text, 'text'); return true; }
          return false;
        });
      }
    } catch (err) { /* fall through */ }
    try {
      if (gm) { gm(text, 'text'); return Promise.resolve(true); }
    } catch (err) { /* fall through */ }
    try {
      const area = make('textarea', { style: 'position:fixed;left:-9999px;top:0' });
      area.value = text;
      doc().body.appendChild(area);
      area.select();
      const ok = doc().execCommand('copy');
      area.remove();
      return Promise.resolve(!!ok);
    } catch (err) { return Promise.resolve(false); }
  }

  function importRulesText(text) {
    const merged = core.importTemplates(text, state.rules || []);
    state.rules = merged;
    saveRules();
    evaluateAll();
    state.editing = null;
    state.resetArmed = false;
    state.deleteConfirmId = null;
    render();
    notify(`已导入 ${merged.length} 条规则。`);
  }

  function exportRulesFile() {
    if (!state.rules) return;
    const content = JSON.stringify(state.rules, null, 2);
    try {
      const blob = new Blob([content], { type: 'application/json;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const link = make('a', { href: url, download: 'foxbili-review-rules.json' });
      doc().body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      notify('规则 JSON 已导出。');
    } catch (err) {
      copyWithFallback(content).then((ok) => notify(ok ? '规则 JSON 已复制到剪贴板。' : '导出失败，请检查浏览器下载权限。'));
    }
  }

  async function handleRootClick(event) {
    const target = event.target;
    if (!target || typeof target.closest !== 'function') return;
    const control = target.closest('[data-action]');
    if (!control) return;
    const action = control.getAttribute('data-action');
    if (action === 'backdrop') {
      if (target === control) closeReport();
      return;
    }
    if (action === 'close') { closeReport(); return; }
    if (action === 'refresh') { refreshReport(); return; }
    if (action === 'manage-rules') {
      readEditorFromDom();
      state.view = 'manager';
      state.editing = null;
      state.deleteConfirmId = null;
      state.resetArmed = false;
      render();
      return;
    }
    if (action === 'back-report') {
      readEditorFromDom();
      state.view = 'report';
      state.editing = null;
      state.deleteConfirmId = null;
      state.resetArmed = false;
      render();
      return;
    }
    if (action === 'select-rule') {
      state.activeRuleId = control.getAttribute('data-rule-id');
      state.expanded.clear();
      render();
      return;
    }
    if (action === 'toggle-question') {
      const qid = control.getAttribute('data-qid');
      if (state.expanded.has(qid)) state.expanded.delete(qid);
      else state.expanded.add(qid);
      render();
      return;
    }
    if (action === 'copy-numbers') {
      const res = state.results.get(control.getAttribute('data-rule-id'));
      if (res && res.questions && res.questions.length) {
        const numbers = listSections(res.questions, state.dataset).flatMap(([, items]) => items.map((q) => q.number));
        copyWithFallback(numbers.join('、')).then((ok) => notify(ok ? '展示题号已复制。' : '复制失败，请手动选择题号。'));
      }
      return;
    }
    if (action === 'new-rule') {
      readEditorFromDom();
      state.deleteConfirmId = null;
      state.resetArmed = false;
      state.editing = { isNew: true, draft: blankRule() };
      render();
      const editor = rootEl && rootEl.querySelector('.fr-editor');
      if (editor && typeof editor.scrollIntoView === 'function') editor.scrollIntoView({ block: 'nearest' });
      return;
    }
    if (action === 'edit-rule') {
      const rule = (state.rules || []).find((item) => item.id === control.getAttribute('data-rule-id'));
      if (rule) openEditorFromRule(rule);
      return;
    }
    if (action === 'copy-rule') {
      const rule = (state.rules || []).find((item) => item.id === control.getAttribute('data-rule-id'));
      if (!rule) return;
      const copy = clone(rule);
      copy.id = core.makeTemplateId(new Set(state.rules.map((item) => item.id)));
      copy.name = `${rule.name}（副本）`.slice(0, 60);
      state.rules.push(copy);
      saveRules();
      evaluateAll();
      state.activeRuleId = copy.id;
      state.deleteConfirmId = null;
      state.resetArmed = false;
      render();
      notify('已复制规则。');
      return;
    }
    if (action === 'toggle-rule') {
      const rule = (state.rules || []).find((item) => item.id === control.getAttribute('data-rule-id'));
      if (!rule) return;
      rule.enabled = rule.enabled === false;
      saveRules();
      evaluateAll();
      state.deleteConfirmId = null;
      state.resetArmed = false;
      render();
      notify(rule.enabled ? '规则已启用。' : '规则已停用，不再出现在复盘报告中。');
      return;
    }
    if (action === 'delete-rule') {
      const id = control.getAttribute('data-rule-id');
      if (state.deleteConfirmId !== id) {
        state.deleteConfirmId = id;
        state.resetArmed = false;
        render();
        return;
      }
      state.rules = state.rules.filter((item) => item.id !== id);
      saveRules();
      evaluateAll();
      state.deleteConfirmId = null;
      if (state.editing && state.editing.draft && state.editing.draft.id === id) state.editing = null;
      render();
      notify('规则已删除。');
      return;
    }
    if (action === 'reset-rules') {
      if (!state.resetArmed) {
        state.resetArmed = true;
        state.deleteConfirmId = null;
        render();
        notify('再次点击“确认重置”将恢复默认规则，此操作会覆盖当前规则。');
        return;
      }
      state.rules = core.restoreDefaultTemplates();
      saveRules();
      evaluateAll();
      state.editing = null;
      state.deleteConfirmId = null;
      state.resetArmed = false;
      state.activeRuleId = null;
      render();
      notify('已恢复默认规则。');
      return;
    }
    if (action === 'import-rules') {
      const input = rootEl && rootEl.querySelector('[data-role="import-file"]');
      if (input) input.click();
      return;
    }
    if (action === 'export-rules') { exportRulesFile(); return; }
    if (action === 'add-condition') {
      if (!state.editing) return;
      readEditorFromDom();
      if (state.editing.draft.filter.conditions.length >= 12) { notify('一条规则最多支持 12 个筛选条件。'); return; }
      state.editing.draft.filter.conditions.push({ field: 'siteAccuracy', op: 'gte', value: 60 });
      state.resetArmed = false;
      render();
      return;
    }
    if (action === 'remove-condition') {
      if (!state.editing) return;
      readEditorFromDom();
      state.editing.draft.filter.conditions.splice(Number(control.getAttribute('data-index')), 1);
      render();
      return;
    }
    if (action === 'cancel-edit') {
      state.editing = null;
      render();
      return;
    }
    if (action === 'save-rule') { saveEditor(); return; }
  }

  function handleRootChange(event) {
    const target = event.target;
    if (!target) return;
    if (target.getAttribute && target.getAttribute('data-role') === 'import-file') {
      const file = target.files && target.files[0];
      target.value = '';
      if (!file) return;
      const read = typeof file.text === 'function' ? file.text() : new Promise((resolve, reject) => {
        const reader = new root.FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('读取文件失败'));
        reader.readAsText(file);
      });
      Promise.resolve(read).then((text) => importRulesText(text)).catch((err) => notify(`导入失败：${err && err.message ? err.message : err}`));
      return;
    }
    const trigger = target.closest && target.closest('[data-editor-change]');
    if (!trigger || !state.editing) return;
    const type = trigger.getAttribute('data-editor-change');
    readEditorFromDom();
    const draft = state.editing.draft;
    if (type === 'kind') {
      draft.kind = trigger.value;
      ensureDraftKindDefaults(draft);
      render();
    } else if (type === 'condition-field') {
      const index = Number(trigger.getAttribute('data-index'));
      const cond = draft.filter.conditions[index];
      const def = core.FIELD_DEFS[trigger.value];
      if (!cond || !def) return;
      cond.field = trigger.value;
      cond.op = core.OPERATORS[def.type][0][0];
      cond.value = def.type === 'enum' ? def.options[0][0] : (def.type === 'number' ? 0 : '');
      delete cond.value2;
      render();
    } else if (type === 'condition-op') {
      const index = Number(trigger.getAttribute('data-index'));
      const cond = draft.filter.conditions[index];
      if (!cond) return;
      cond.op = trigger.value;
      if (cond.op === 'between') { if (cond.value2 === undefined) cond.value2 = cond.value; }
      else delete cond.value2;
      render();
    } else if (type === 'per-group') {
      draft.perGroup = trigger.checked ? { by: 'module', take: 1 } : null;
      render();
    } else if (type === 'sort-field') {
      draft.sort = draft.sort || {};
      draft.sort.field = trigger.value || (draft.kind === 'summary' ? 'count' : 'number');
      ensureDraftKindDefaults(draft);
      render();
    }
  }

  function handleKeydown(event) {
    if (event.key === 'Escape' && state.open) {
      event.preventDefault();
      closeReport();
    }
  }

  async function refreshReport() {
    const token = ++state.loadToken;
    const hadData = !!state.dataset;
    state.loading = true;
    state.error = null;
    render();
    try {
      const data = await loadDataset(state.exerciseKey);
      if (token !== state.loadToken || !state.open) return;
      state.dataset = data;
      evaluateAll();
      state.loading = false;
      render();
    } catch (err) {
      if (token !== state.loadToken) return;
      state.loading = false;
      const message = err && err.message ? err.message : String(err);
      if (!hadData) { state.error = message; render(); }
      else { render(); notify(`刷新失败：${message}`); }
    }
  }

  function openReport(exerciseOrLocation) {
    if (!core) { throw new Error('复盘核心模块未加载'); }
    const current = doc().location;
    const key = extractExerciseKey(exerciseOrLocation == null ? (current && current.href) || '' : exerciseOrLocation);
    state.open = true;
    state.view = 'report';
    state.exerciseKey = key;
    state.dataset = null;
    state.error = null;
    state.loading = true;
    state.results = new Map();
    state.activeRuleId = null;
    state.expanded.clear();
    state.editing = null;
    state.deleteConfirmId = null;
    state.resetArmed = false;
    state.toast = '';
    ensureRules();
    ensureHost();
    render();
    if (keydownDoc !== doc()) {
      if (keydownDoc) keydownDoc.removeEventListener('keydown', handleKeydown);
      keydownDoc = doc();
      keydownDoc.addEventListener('keydown', handleKeydown);
    }
    if (!key) {
      state.loading = false;
      state.error = '当前页面不是有效的粉笔解析页，无法识别试卷标识。';
      render();
      return Promise.resolve();
    }
    return refreshReport();
  }

  function closeReport() {
    state.loadToken += 1;
    state.open = false;
    state.loading = false;
    if (state.toastTimer) { clearTimeout(state.toastTimer); state.toastTimer = null; }
    if (rootEl) {
      rootEl.hidden = true;
      rootEl.style.display = 'none';
    }
    if (keydownDoc) { keydownDoc.removeEventListener('keydown', handleKeydown); keydownDoc = null; }
  }

  function toggleReport(exerciseOrLocation) {
    if (state.open) { closeReport(); return Promise.resolve(); }
    return openReport(exerciseOrLocation);
  }

  function fetchReportCached(key, force) {
    if (!force && reportCache.has(key)) return Promise.resolve(reportCache.get(key));
    if (pendingReports.has(key)) return pendingReports.get(key);
    const failedAt = reportFailedAt.get(key);
    if (!force && failedAt && Date.now() - failedAt < 20000) return Promise.reject(new Error('稍后重试'));
    const task = fetchReportOnly(key).then((report) => {
      reportCache.set(key, report);
      reportFailedAt.delete(key);
      return report;
    }).catch((err) => {
      reportFailedAt.set(key, Date.now());
      throw err;
    }).finally(() => { pendingReports.delete(key); });
    pendingReports.set(key, task);
    return task;
  }

  return {
    configure, openReport, open: openReport, closeReport, close: closeReport, toggleReport, refreshReport,
    extractExerciseKey, buildRequestUrls, buildMetaUrl, buildMemberUrl, loadDataset, fetchReportOnly,
    fetchReportCached,
    importRulesText, _state: state,
  };
});
