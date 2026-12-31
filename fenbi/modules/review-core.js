/*!
 * FoxBili 助手功能模块
 * @author zeemood
 */
(function (root, factory) {
  'use strict';
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.__FoxBiliAssistantModules = root.__FoxBiliAssistantModules || {};
  root.__FoxBiliAssistantModules.reviewCore = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const RESULT_LABELS = { correct: '答对', wrong: '答错', unanswered: '未答' };
  const LIST_SORT_FIELDS = ['number', 'siteAccuracy', 'timeSec', 'moduleTimeRank', 'timeVsModuleAvg', 'timeShare', 'moduleAccuracy'];
  const SUMMARY_METRICS = ['count', 'wrongCount', 'correctCount', 'unansweredCount', 'timeSum', 'avgTime', 'maxTime', 'avgSiteAccuracy', 'accuracy'];
  const METRIC_UNITS = {
    count: '题', wrongCount: '题', correctCount: '题', unansweredCount: '题',
    timeSum: '秒', avgTime: '秒', maxTime: '秒', avgSiteAccuracy: '%', accuracy: '%',
  };
  const FIELD_DEFS = {
    result: { label: '答题结果', type: 'enum', options: [['correct', '答对'], ['wrong', '答错'], ['unanswered', '未答']] },
    module: { label: '大模块', type: 'text' },
    knowledge: { label: '知识点（主）', type: 'text' },
    knowledgeAll: { label: '全部知识点', type: 'text' },
    siteAccuracy: { label: '全站正确率（%）', type: 'number' },
    timeSec: { label: '我的用时（秒）', type: 'number' },
    moduleAccuracy: { label: '我的模块正确率（%）', type: 'number' },
    moduleAvgTime: { label: '全站模块平均用时（秒）', type: 'number' },
    moduleAvgPerQuestion: { label: '全站模块平均每题用时（秒）', type: 'number' },
    // Keep the key for saved-rule compatibility. Its value is now a seconds delta.
    timeVsModuleAvg: { label: '比模块平均用时（秒）', type: 'number' },
    moduleTimeRank: { label: '模块内用时排名', type: 'number' },
    timeShare: { label: '用时占全卷（%）', type: 'number' },
  };
  const OPERATORS = {
    number: [['gte', '≥'], ['lte', '≤'], ['gt', '>'], ['lt', '<'], ['between', '介于']],
    text: [['eq', '等于'], ['ne', '不等于'], ['contains', '包含'], ['notContains', '不包含']],
    enum: [['eq', '是'], ['ne', '不是']],
  };

  function isObject(value) {
    return value !== null && typeof value === 'object' && !Array.isArray(value);
  }

  function clone(value) {
    return JSON.parse(JSON.stringify(value));
  }

  function unwrapData(payload) {
    if (isObject(payload) && 'data' in payload && ('code' in payload || 'msg' in payload)) return payload.data;
    return payload;
  }

  function getReportData(report) {
    let data = unwrapData(report);
    if (isObject(data) && isObject(data.data) && Array.isArray(data.data.subReports)) data = data.data;
    return isObject(data) ? data : {};
  }

  function getSubReports(report) {
    const data = getReportData(report);
    return Array.isArray(data.subReports) ? data.subReports : [];
  }

  function findSubReport(report, type) {
    return getSubReports(report).find((item) => isObject(item) && Number(item.type) === type) || {};
  }

  function toFinite(value) {
    if (value === null || value === undefined || value === '' || typeof value === 'boolean') return null;
    const number = Number(value);
    return Number.isFinite(number) ? number : null;
  }

  function parseExerciseKey(value) {
    try {
      const url = new URL(String(value || ''));
      const match = url.pathname.match(/\/ti\/exam\/solution\/([^/?#]+)/);
      return match ? decodeURIComponent(match[1]) : null;
    } catch (err) {
      return null;
    }
  }

  function formatDuration(seconds) {
    const value = toFinite(seconds);
    if (value === null || value < 0) return '—';
    const total = Math.round(value);
    const hours = Math.floor(total / 3600);
    const minutes = Math.floor((total % 3600) / 60);
    const rest = total % 60;
    if (hours > 0) return `${hours}:${String(minutes).padStart(2, '0')}:${String(rest).padStart(2, '0')}`;
    return `${minutes}:${String(rest).padStart(2, '0')}`;
  }

  function decodeEntities(text) {
    const named = { nbsp: ' ', amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
    return String(text || '').replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (all, code) => {
      if (code[0] === '#') {
        const point = code[1].toLowerCase() === 'x' ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10);
        if (!Number.isFinite(point) || point < 0 || point > 0x10ffff) return all;
        try { return String.fromCodePoint(point); } catch (err) { return all; }
      }
      const decoded = named[code.toLowerCase()];
      return decoded === undefined ? all : decoded;
    });
  }

  function htmlToText(html) {
    if (html === null || html === undefined) return '';
    let text = String(html)
      .replace(/<(script|style|noscript)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, '')
      .replace(/<img\b[^>]*>/gi, (tag) => {
        const match = tag.match(/\balt\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i);
        const alt = match ? decodeEntities(match[1] || match[2] || match[3] || '').trim() : '';
        return `\n${alt || '[图]'}\n`;
      })
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<\/(p|div|li|tr|h[1-6]|section|article|table|ul|ol)>/gi, '\n')
      .replace(/<\/t[dh]>/gi, ' ')
      .replace(/<[^>]+>/g, '');
    text = decodeEntities(text).replace(/\u00a0/g, ' ').replace(/\r/g, '');
    text = text.replace(/[ \t]+\n/g, '\n').replace(/\n[ \t]+/g, '\n').replace(/[ \t]{2,}/g, ' ').replace(/\n{2,}/g, '\n');
    return text.trim();
  }

  function normalizeChoice(value) {
    if (Array.isArray(value)) {
      const joined = value.map((item) => String(item == null ? '' : item).trim()).join('');
      return joined || null;
    }
    if (value === null || value === undefined) return null;
    const text = String(value).trim();
    return text || null;
  }

  function choiceText(choice) {
    const value = normalizeChoice(choice);
    if (value === null) return '未作答';
    if (/^[0-9]+$/.test(value)) {
      return value.split('').map((digit) => String.fromCharCode(65 + Number(digit))).join('');
    }
    return value;
  }

  function getScoreInfo(report) {
    const basic = findSubReport(report, 0);
    const stats = findSubReport(report, 3);
    const score = toFinite(basic.score);
    const highest = toFinite(stats.highest);
    const limitRaw = isObject(basic.limitScore) ? basic.limitScore.limitScore : basic.limitScore;
    const limitScore = toFinite(limitRaw);
    const capped = score !== null && limitScore !== null && score > limitScore;
    let officialText = '—';
    if (score !== null) {
      officialText = capped ? `${limitScore}+` : String(Number(score.toFixed(4)));
    }
    return { score, highest, limitScore, capped, officialText };
  }

  function getMemberReportInfo(report) {
    const member = findSubReport(report, 7);
    const flag = toFinite(member.memberReportFlag);
    const raw = typeof member.memberReportUrl === 'string' ? member.memberReportUrl.trim() : '';
    if (!raw) return { available: false, url: null, jamId: null, flag };
    try {
      const url = new URL(raw);
      const hostOk = url.hostname === 'fenbi.com' || /\.fenbi\.com$/i.test(url.hostname);
      if (!['https:', 'http:'].includes(url.protocol) || !hostOk) return { available: false, url: null, jamId: null, flag };
      return { available: true, url: url.href, jamId: url.searchParams.get('jamId') || null, flag };
    } catch (err) {
      return { available: false, url: null, jamId: null, flag };
    }
  }

  function knowledgeNames(solution) {
    if (!Array.isArray(solution.keypoints)) return [];
    return solution.keypoints
      .map((item) => (typeof item === 'string' ? item : item && item.name))
      .filter((name) => typeof name === 'string' && name.trim())
      .map((name) => name.trim());
  }

  function normalizeOptions(solution) {
    const result = [];
    if (!Array.isArray(solution.accessories)) return result;
    for (const accessory of solution.accessories) {
      if (!isObject(accessory) || !Array.isArray(accessory.options)) continue;
      for (const option of accessory.options) {
        const raw = isObject(option) ? (option.content || option.text || option.html || '') : option;
        const label = String.fromCharCode(65 + result.length);
        result.push({ label, text: htmlToText(raw) });
      }
    }
    return result;
  }

  function flattenCard(card, solutionMap) {
    const ordered = [];
    const seen = new Set();
    const moduleOrder = [];
    const moduleByKey = {};
    const roots = isObject(card) && Array.isArray(card.children) ? card.children : [];
    function collect(node, moduleName) {
      if (!isObject(node)) return;
      if (node.nodeType === 2 || typeof node.key === 'string') {
        const key = String(node.key || '');
        if (key && solutionMap.has(key) && !seen.has(key)) {
          seen.add(key);
          ordered.push({ key, module: moduleName });
          moduleByKey[key] = moduleName;
        }
      }
      if (Array.isArray(node.children)) {
        for (const child of node.children) collect(child, moduleName);
      }
    }
    for (const root of roots) {
      if (!isObject(root)) continue;
      const moduleName = String(root.name || '未分类').trim() || '未分类';
      if (!moduleOrder.includes(moduleName)) moduleOrder.push(moduleName);
      collect(root, moduleName);
    }
    return { ordered, moduleOrder, moduleByKey };
  }

  function buildReviewDataset(input) {
    const source = isObject(input) ? input : {};
    const report = getReportData(source.report);
    const basic = findSubReport(report, 0);
    const overviewRaw = findSubReport(report, 3);
    const ranking = findSubReport(report, 4);
    const courseSub = findSubReport(report, 1);
    const solution = unwrapData(source.solution) || {};
    const paper = unwrapData(source.paper) || {};
    const meta = unwrapData(source.meta) || {};
    const memberRaw = unwrapData(source.member);
    const memberLoaded = isObject(memberRaw);
    const member = memberLoaded ? memberRaw : {};
    const memberInfo = getMemberReportInfo(report);
    const scoreInfo = getScoreInfo(report);
    const solutions = Array.isArray(paper.solutions) ? paper.solutions.filter(isObject) : [];
    const solutionMap = new Map();
    for (const item of solutions) {
      if (typeof item.globalId === 'string' && item.globalId) solutionMap.set(item.globalId, item);
    }
    const cardInfo = flattenCard(paper.card, solutionMap);
    const answers = isObject(solution.userAnswers) ? solution.userAnswers : {};
    const answerByKey = new Map();
    for (const [key, value] of Object.entries(answers)) {
      if (!isObject(value)) continue;
      answerByKey.set(key, value);
      if (value.key) answerByKey.set(String(value.key), value);
      if (value.id !== undefined && value.id !== null) answerByKey.set(String(value.id), value);
    }
    const modulesDetail = isObject(courseSub) && Array.isArray(courseSub.courseReports)
      ? courseSub.courseReports.find((item) => isObject(item) && Array.isArray(item.details) && item.details.length)
      : null;
    const courseStat = modulesDetail && isObject(modulesDetail.courseStat) ? modulesDetail.courseStat : {};
    const rawModules = modulesDetail ? modulesDetail.details.filter(isObject).map((item) => ({
      name: String(item.name || '未分类'), correct: toFinite(item.correctCount), total: toFinite(item.questionCount), timeSec: toFinite(item.time), derived: false,
    })) : (cardInfo.moduleOrder.length ? cardInfo.moduleOrder : Array.from(new Set(cardInfo.ordered.map((item) => item.module)))).map((name) => ({
      name, correct: null, total: null, timeSec: null, derived: true,
    }));
    const knownModules = new Set(rawModules.map((item) => item.name));

    const orderedSolutions = cardInfo.ordered.map((entry) => ({ solution: solutionMap.get(entry.key), module: entry.module }));
    const orderedKeys = new Set(orderedSolutions.map((entry) => entry.solution && entry.solution.globalId));
    for (const item of solutions) {
      if (orderedKeys.has(item.globalId)) continue;
      const names = knowledgeNames(item);
      let module = names.find((name) => knownModules.has(name)) || '其他';
      orderedSolutions.push({ solution: item, module });
      orderedKeys.add(item.globalId);
      if (!knownModules.has(module)) {
        knownModules.add(module);
        rawModules.push({ name: module, correct: null, total: null, timeSec: null, derived: true });
      }
    }

    const metaMap = isObject(meta) ? meta : {};
    let number = 0;
    const questions = [];
    for (const entry of orderedSolutions) {
      const sol = entry.solution;
      if (!sol) continue;
      number += 1;
      const globalId = String(sol.globalId || '');
      const rawAnswer = answerByKey.get(globalId) || answerByKey.get(String(sol.id)) || null;
      const selectedChoice = normalizeChoice(rawAnswer && rawAnswer.answer ? rawAnswer.answer.choice : null);
      const correctChoice = normalizeChoice(sol.correctAnswer ? sol.correctAnswer.choice : null);
      const status = toFinite(rawAnswer && rawAnswer.status);
      const scoreRate = toFinite(rawAnswer && rawAnswer.scoreRate);
      const hasAnswer = !!rawAnswer && (selectedChoice !== null || status === 1 || status === -1 || scoreRate !== null);
      let result = 'unanswered';
      if (hasAnswer) {
        if (status === 1 || scoreRate === 1 || (status === null && scoreRate === null && selectedChoice !== null && selectedChoice === correctChoice)) result = 'correct';
        else result = 'wrong';
      }
      let userTimeSec = toFinite(rawAnswer && rawAnswer.time);
      if (userTimeSec !== null && userTimeSec < 0) userTimeSec = null;
      const names = knowledgeNames(sol);
      const metaItem = isObject(metaMap[globalId]) ? metaMap[globalId] : (isObject(metaMap[String(sol.id)]) ? metaMap[String(sol.id)] : null);
      const stemText = htmlToText(sol.content);
      const analysisText = htmlToText(sol.solution);
      questions.push({
        number, id: sol.id, globalId, module: entry.module, moduleIndex: Math.max(0, rawModules.findIndex((item) => item.name === entry.module)),
        quizId: sol.quizId, type: sol.type, stemText, stemPreview: stemText.replace(/\s+/g, ' ').slice(0, 110),
        stemHtml: String(sol.content || ''), analysisText, options: normalizeOptions(sol),
        knowledge: names[0] || '未标注', knowledgeAll: names.join(' / ') || '未标注', knowledgeList: names,
        result, resultLabel: RESULT_LABELS[result], selectedChoice, correctChoice, selectedText: choiceText(selectedChoice), correctText: choiceText(correctChoice),
        userTimeSec, timeSec: userTimeSec, timeDisplay: formatDuration(userTimeSec),
        siteAccuracy: toFinite(metaItem && metaItem.correctRatio), totalCount: toFinite(metaItem && metaItem.totalCount), wrongCount: toFinite(metaItem && metaItem.wrongCount),
        mostWrongChoice: normalizeChoice(metaItem && metaItem.mostWrongAnswer ? metaItem.mostWrongAnswer.choice : null),
        source: String(sol.source || ''), moduleTimeRank: null, timeVsModuleAvg: null, timeShare: null,
      });
    }

    const memberKeypoints = memberLoaded && Array.isArray(member.keypoints) ? member.keypoints.filter(isObject) : [];
    const modules = rawModules.map((definition) => {
      const own = questions.filter((q) => q.module === definition.name);
      const total = definition.total !== null ? definition.total : own.length;
      const correct = definition.correct !== null ? definition.correct : own.filter((q) => q.result === 'correct').length;
      const unanswered = own.filter((q) => q.result === 'unanswered').length;
      const wrong = Math.max(0, total - correct - unanswered);
      const kp = memberKeypoints.find((item) => String(item.name || '').trim() === definition.name) || null;
      const kpScore = toFinite(kp && kp.score);
      const kpMax = toFinite(kp && kp.maxScore);
      const kpAvg = toFinite(kp && kp.averageScore);
      const avgPerQuestion = toFinite(kp && kp.avgTimePerQuestion);
      const cohortAvgTimeSec = avgPerQuestion !== null && total > 0 ? avgPerQuestion * total : null;
      const timeDeltaSec = definition.timeSec !== null && cohortAvgTimeSec !== null ? definition.timeSec - cohortAvgTimeSec : null;
      const scoreDelta = kpScore !== null && kpAvg !== null ? Math.round((kpScore - kpAvg) * 1e6) / 1e6 : null;
      return {
        name: definition.name, total, correct, wrong, unanswered, answered: Math.max(0, total - unanswered), accuracy: total > 0 ? (correct / total) * 100 : null,
        timeSec: definition.timeSec, myPerQuestionSec: definition.timeSec !== null && total > 0 ? definition.timeSec / total : null,
        cohortAvgTimeSec, avgPerQuestionSec: avgPerQuestion, timeDeltaSec,
        timeStatus: timeDeltaSec === null ? null : (timeDeltaSec > 0.000001 ? 'slower' : (timeDeltaSec < -0.000001 ? 'faster' : 'equal')),
        score: kpScore, maxScore: kpMax, avgScore: kpAvg, scoreDelta,
        scoreStatus: scoreDelta === null ? null : (scoreDelta > 0.000001 ? 'higher' : (scoreDelta < -0.000001 ? 'lower' : 'equal')),
        cohortAccuracy: toFinite(kp && kp.avgAccuracy) === null ? null : toFinite(kp.avgAccuracy) * 100,
      };
    });
    const moduleMap = new Map(modules.map((item) => [item.name, item]));
    const totalQuestionTime = questions.reduce((sum, q) => sum + (q.userTimeSec !== null ? q.userTimeSec : 0), 0);
    for (const module of modules) {
      const own = questions.filter((q) => q.module === module.name && q.userTimeSec !== null);
      own.sort((a, b) => b.userTimeSec - a.userTimeSec || a.number - b.number);
      let last = null;
      let rank = 0;
      own.forEach((q, index) => {
        if (last === null || q.userTimeSec !== last) { rank = index + 1; last = q.userTimeSec; }
        q.moduleTimeRank = rank;
      });
    }
    for (const q of questions) {
      const module = moduleMap.get(q.module);
      q.moduleAccuracy = module ? module.accuracy : null;
      q.moduleAvgTime = module ? module.cohortAvgTimeSec : null;
      q.moduleAvgPerQuestion = module ? module.avgPerQuestionSec : null;
      q.timeVsModuleAvg = q.userTimeSec !== null && q.userTimeSec > 0 && q.moduleAvgPerQuestion !== null && q.moduleAvgPerQuestion > 0
        ? q.userTimeSec - q.moduleAvgPerQuestion : null;
      q.timeShare = totalQuestionTime > 0 && q.userTimeSec !== null ? (q.userTimeSec / totalQuestionTime) * 100 : null;
    }

    const totalQuestions = toFinite(courseStat.questionCount);
    const correctCount = toFinite(courseStat.correctCount);
    const correctTotal = totalQuestions !== null ? totalQuestions : questions.length;
    const correctFinal = correctCount !== null ? correctCount : questions.filter((q) => q.result === 'correct').length;
    const totalSec = toFinite(courseStat.elapseTime) !== null ? toFinite(courseStat.elapseTime) : totalQuestionTime;
    const totalUser = toFinite(overviewRaw.totalUser);
    const averageScore = toFinite(overviewRaw.average) !== null ? toFinite(overviewRaw.average) : toFinite(ranking.average);
    const highestScore = toFinite(overviewRaw.highest) !== null ? toFinite(overviewRaw.highest) : toFinite(ranking.highest);
    const avgTimePerQuestion = toFinite(member.avgTimePerQuestion);
    const overview = {
      title: String(basic.name || paper.name || solution.name || '未命名试卷'),
      officialScore: scoreInfo.score, rawScore: scoreInfo.score, limitScore: scoreInfo.limitScore, capped: scoreInfo.capped, officialScoreText: scoreInfo.officialText,
      fullmark: toFinite(basic.fullmark), difficulty: toFinite(basic.difficulty), averageScore, highestScore,
      rank: toFinite(ranking.rank), totalUser, beatRate: toFinite(overviewRaw.beatRate),
      correctCount: correctFinal, totalQuestions: correctTotal, accuracy: correctTotal > 0 ? (correctFinal / correctTotal) * 100 : null,
      allowedSec: toFinite(basic.time) === null ? null : toFinite(basic.time) / 1000,
      averageAccuracy: toFinite(member.avgAccuracy) === null ? null : member.avgAccuracy * 100,
    };
    const time = {
      totalSec, myPerQuestionSec: toFinite(member.timePerQuestion) !== null ? toFinite(member.timePerQuestion) : (correctTotal > 0 && totalSec !== null ? totalSec / correctTotal : null),
      avgPerQuestionSec: avgTimePerQuestion, questionTimeSumSec: totalQuestionTime,
    };
    const memberNormalized = memberLoaded ? {
      loaded: true, url: memberInfo.url, jamId: memberInfo.jamId || toFinite(member.jamId), hasMember: member.hasMember === true,
      timePerQuestionSec: toFinite(member.timePerQuestion), avgPerQuestionSec: avgTimePerQuestion,
      accuracy: toFinite(member.accuracy), averageAccuracy: toFinite(member.avgAccuracy),
      speedComment: htmlToText(member.speedComment), accuracyComment: htmlToText(member.accuracyComment),
      keypoints: memberKeypoints,
    } : { loaded: false, url: memberInfo.url, jamId: memberInfo.jamId, hasMember: null, avgPerQuestionSec: null };
    return {
      exerciseKey: String(source.exerciseKey || '') || null, isMock: memberInfo.available || Boolean(memberInfo.jamId),
      paper: { name: overview.title, sheetType: solution.sheetType, basic }, report, solution, paperRaw: paper,
      overview, modules, questions, totalQuestions: questions.length, time,
      memberAvailable: memberInfo.available, memberInfo, member: memberNormalized,
      memberError: source.memberError ? String(source.memberError) : null,
      metaError: source.metaError ? String(source.metaError) : null,
    };
  }

  function defaultTemplates() {
    return clone([
      {
        id: 'easyWrong', name: '高正确率却做错', description: '全站正确率 ≥ 60%，我却答错了。按全站正确率从高到低排。',
        kind: 'list', enabled: true,
        filter: { logic: 'and', conditions: [{ field: 'siteAccuracy', op: 'gte', value: 60 }, { field: 'result', op: 'eq', value: 'wrong' }] },
        sort: { field: 'siteAccuracy', direction: 'desc' }, limit: 50, perGroup: null,
      },
      {
        id: 'moduleSlowest', name: '每个模块最耗时的题', description: '每个大模块只取用时最长的一题，看看时间都花在了哪里。',
        kind: 'list', enabled: true,
        filter: { logic: 'and', conditions: [{ field: 'timeSec', op: 'gt', value: 0 }] },
        sort: { field: 'timeSec', direction: 'desc' }, limit: 20, perGroup: { by: 'module', take: 1 },
      },
      {
        id: 'luckyCorrect', name: '蒙对候选', description: '全站正确率 ≤ 40% 却答对了。可能是蒙的，也可能是你掌握了偏难题，值得回看思路。',
        kind: 'list', enabled: true,
        filter: { logic: 'and', conditions: [{ field: 'result', op: 'eq', value: 'correct' }, { field: 'siteAccuracy', op: 'lte', value: 40 }] },
        sort: { field: 'siteAccuracy', direction: 'asc' }, limit: 12, perGroup: null,
      },
      {
        id: 'slowCorrect', name: '会，但做得慢', description: '答对，且比本模块全站平均每题用时多 30 秒以上。需要模考全站数据。',
        kind: 'list', enabled: true,
        filter: { logic: 'and', conditions: [{ field: 'result', op: 'eq', value: 'correct' }, { field: 'timeVsModuleAvg', op: 'gte', value: 30 }] },
        sort: { field: 'timeVsModuleAvg', direction: 'desc' }, limit: 12, perGroup: null,
      },
      {
        id: 'rushedWrong', name: '做得快却错了', description: '答错，且比本模块全站平均每题用时少 20 秒以上。检查审题、粗心或基础不牢。需要模考全站数据。',
        kind: 'list', enabled: true,
        filter: { logic: 'and', conditions: [{ field: 'result', op: 'eq', value: 'wrong' }, { field: 'timeVsModuleAvg', op: 'lte', value: -20 }] },
        sort: { field: 'timeVsModuleAvg', direction: 'asc' }, limit: 12, perGroup: null,
      },
      {
        id: 'knowledgeLoss', name: '知识点失分聚集', description: '错题按主要知识点归类，按错题数排序。',
        kind: 'summary', enabled: true,
        filter: { logic: 'and', conditions: [{ field: 'result', op: 'eq', value: 'wrong' }] },
        groupBy: 'knowledge', sort: { field: 'count', direction: 'desc' }, limit: 8,
        columns: ['count', 'wrongCount', 'timeSum', 'avgSiteAccuracy'],
      },
      {
        id: 'giftMistakes', name: '送分题失误数', description: '全站正确率 ≥ 80% 却答错的题有多少。',
        kind: 'metric', enabled: true,
        filter: { logic: 'and', conditions: [{ field: 'siteAccuracy', op: 'gte', value: 80 }, { field: 'result', op: 'eq', value: 'wrong' }] },
        metric: 'count', limit: 1,
      },
    ]);
  }

  let idCounter = 0;
  function makeTemplateId(existing) {
    idCounter += 1;
    const used = existing instanceof Set ? existing : new Set(Array.isArray(existing) ? existing.map((item) => item && item.id) : []);
    let id;
    do {
      id = `rule-${Date.now().toString(36)}-${idCounter.toString(36)}`;
    } while (used.has(id));
    return id;
  }

  function normalizeCondition(raw, fieldDefs) {
    if (!isObject(raw)) return null;
    const field = typeof raw.field === 'string' ? raw.field : '';
    const def = fieldDefs[field];
    if (!def) return null;
    const allowedOps = OPERATORS[def.type].map((item) => item[0]);
    let op = typeof raw.op === 'string' ? raw.op : '';
    if (!allowedOps.includes(op)) return null;
    if (def.type === 'number') {
      let value = toFinite(raw.value);
      if (value === null) return null;
      if (op === 'between') {
        let value2 = toFinite(raw.value2);
        if (value2 === null) return null;
        if (value2 < value) { const tmp = value; value = value2; value2 = tmp; }
        return { field, op, value, value2 };
      }
      return { field, op, value };
    }
    const value = raw.value === null || raw.value === undefined ? '' : String(raw.value).trim();
    if (!value) return null;
    if (def.type === 'enum' && !(def.options || []).some((item) => item[0] === value)) return null;
    return { field, op, value: value.slice(0, 120) };
  }

  function normalizeTemplate(raw) {
    const input = isObject(raw) ? raw : {};
    const kind = ['list', 'summary', 'metric'].includes(input.kind) ? input.kind : 'list';
    const name = typeof input.name === 'string' ? input.name.trim().slice(0, 60) : '';
    const conditionsRaw = isObject(input.filter) && Array.isArray(input.filter.conditions) ? input.filter.conditions : [];
    const conditions = conditionsRaw.map((item) => normalizeCondition(item, FIELD_DEFS)).filter(Boolean).slice(0, 12);
    const filter = { logic: isObject(input.filter) && input.filter.logic === 'or' ? 'or' : 'and', conditions };
    const rawSort = isObject(input.sort) ? input.sort : {};
    const direction = rawSort.direction === 'asc' ? 'asc' : 'desc';
    let sort;
    if (kind === 'summary') {
      const field = SUMMARY_METRICS.includes(rawSort.field) ? rawSort.field : 'count';
      sort = { field, direction };
    } else {
      const field = LIST_SORT_FIELDS.includes(rawSort.field) ? rawSort.field : (kind === 'list' ? 'number' : 'timeSec');
      sort = { field, direction: LIST_SORT_FIELDS.includes(rawSort.field) ? direction : 'asc' };
    }
    const rawLimit = Number.isFinite(Number(input.limit)) ? Math.round(Number(input.limit)) : null;
    const limit = Math.max(1, Math.min(200, rawLimit === null ? (kind === 'summary' ? 10 : (kind === 'list' ? 20 : 1)) : rawLimit));
    let perGroup = null;
    if (kind === 'list' && isObject(input.perGroup)) {
      const by = ['module', 'knowledge', 'result'].includes(input.perGroup.by) ? input.perGroup.by : null;
      const takeRaw = Number(input.perGroup.take);
      if (by) perGroup = { by, take: Number.isFinite(takeRaw) ? Math.max(1, Math.min(20, Math.round(takeRaw))) : 1 };
    }
    const groupBy = ['module', 'knowledge', 'result'].includes(input.groupBy) ? input.groupBy : 'knowledge';
    const columns = Array.isArray(input.columns)
      ? input.columns.filter((item, index, list) => SUMMARY_METRICS.includes(item) && list.indexOf(item) === index).slice(0, 10)
      : [];
    const metric = SUMMARY_METRICS.includes(input.metric) ? input.metric : 'count';
    const description = typeof input.description === 'string' ? input.description.trim().slice(0, 240) : '';
    const idOk = typeof input.id === 'string' && /^[a-zA-Z0-9_-]{1,64}$/.test(input.id);
    return {
      id: idOk ? input.id : makeTemplateId(),
      name: name || '未命名规则', description, kind, enabled: input.enabled !== false,
      filter, sort, limit, perGroup, groupBy,
      columns: columns.length ? columns : ['count', 'timeSum', 'avgSiteAccuracy'],
      metric,
    };
  }

  function importTemplates(text, existing) {
    let parsed;
    try { parsed = JSON.parse(String(text)); } catch (err) { throw new Error('导入文件不是有效的 JSON'); }
    const list = Array.isArray(parsed) ? parsed : (isObject(parsed) && Array.isArray(parsed.templates) ? parsed.templates : []);
    const validRaw = list.filter((item) => isObject(item) && typeof item.name === 'string' && item.name.trim());
    if (!validRaw.length) throw new Error('导入文件中没有有效的复盘规则');
    const base = Array.isArray(existing) ? existing.map((item) => normalizeTemplate(item)) : [];
    const used = new Set(base.map((item) => item.id));
    const imported = [];
    for (const raw of validRaw.slice(0, 80)) {
      const rule = normalizeTemplate(raw);
      if (used.has(rule.id)) rule.id = makeTemplateId(used);
      used.add(rule.id);
      imported.push(rule);
    }
    return base.concat(imported);
  }

  function matchesCondition(question, condition) {
    const def = FIELD_DEFS[condition.field];
    if (!def) return false;
    const actual = question[condition.field];
    if (def.type === 'number') {
      const number = toFinite(actual);
      if (number === null) return false;
      const value = Number(condition.value);
      if (condition.op === 'gte') return number >= value;
      if (condition.op === 'lte') return number <= value;
      if (condition.op === 'gt') return number > value;
      if (condition.op === 'lt') return number < value;
      if (condition.op === 'between') return number >= value && number <= Number(condition.value2);
      return false;
    }
    if (actual === null || actual === undefined) return condition.op === 'ne';
    const left = String(actual);
    const right = String(condition.value);
    if (condition.op === 'eq') return left === right;
    if (condition.op === 'ne') return left !== right;
    if (condition.op === 'contains') return left.includes(right);
    if (condition.op === 'notContains') return !left.includes(right);
    return false;
  }

  function matchesFilter(question, filter) {
    if (!filter || !Array.isArray(filter.conditions) || !filter.conditions.length) return true;
    const test = (condition) => matchesCondition(question, condition);
    return filter.logic === 'or' ? filter.conditions.some(test) : filter.conditions.every(test);
  }

  function sortQuestions(items, sort) {
    const field = sort.field;
    // moduleTimeRank 的 1 表示模块内最慢。界面的“从高到低”指用时从多到少，
    // 因此排名数字要对调方向：从高到低 = 排名靠前（1、2…），而不是数字大的先展示。
    const direction = field === 'moduleTimeRank'
      ? (sort.direction === 'asc' ? -1 : 1)
      : (sort.direction === 'asc' ? 1 : -1);
    return items.slice().sort((a, b) => {
      const left = a[field];
      const right = b[field];
      const leftNull = left === null || left === undefined || !Number.isFinite(Number(left));
      const rightNull = right === null || right === undefined || !Number.isFinite(Number(right));
      if (leftNull && rightNull) return a.number - b.number;
      if (leftNull) return 1;
      if (rightNull) return -1;
      const delta = Number(left) - Number(right);
      if (delta !== 0) return delta * direction;
      return a.number - b.number;
    });
  }

  function aggregate(items) {
    const times = items.map((q) => q.userTimeSec).filter((value) => value !== null && value !== undefined && Number.isFinite(value));
    const accuracies = items.map((q) => q.siteAccuracy).filter((value) => value !== null && value !== undefined && Number.isFinite(value));
    const timeSum = times.reduce((sum, value) => sum + value, 0);
    const correctCount = items.filter((q) => q.result === 'correct').length;
    const wrongCount = items.filter((q) => q.result === 'wrong').length;
    const unansweredCount = items.filter((q) => q.result === 'unanswered').length;
    return {
      count: items.length, correctCount, wrongCount, unansweredCount, timeSum,
      avgTime: times.length ? timeSum / times.length : null,
      maxTime: times.length ? Math.max(...times) : null,
      avgSiteAccuracy: accuracies.length ? accuracies.reduce((sum, value) => sum + value, 0) / accuracies.length : null,
      accuracy: items.length ? (correctCount / items.length) * 100 : null,
    };
  }

  function groupValue(question, groupBy) {
    if (groupBy === 'module') return question.module || '未分类';
    if (groupBy === 'result') return question.result || 'unanswered';
    return question.knowledge || '未标注';
  }

  function evaluateRule(dataset, rawRule) {
    const rule = normalizeTemplate(rawRule);
    if (rule.enabled === false) return null;
    const questions = dataset && Array.isArray(dataset.questions) ? dataset.questions : [];
    const filtered = questions.filter((q) => matchesFilter(q, rule.filter));
    if (rule.kind === 'metric') {
      const agg = aggregate(filtered);
      const value = agg[rule.metric];
      return { kind: 'metric', rule, metric: rule.metric, value, unit: METRIC_UNITS[rule.metric] || '', matched: filtered.length };
    }
    if (rule.kind === 'summary') {
      const map = new Map();
      for (const q of filtered) {
        const key = groupValue(q, rule.groupBy);
        if (!map.has(key)) map.set(key, []);
        map.get(key).push(q);
      }
      let groups = [];
      for (const [key, items] of map.entries()) {
        const agg = aggregate(items);
        groups.push(Object.assign({ key, label: rule.groupBy === 'result' ? (RESULT_LABELS[key] || key) : key, questions: items }, agg));
      }
      const field = rule.sort.field;
      const direction = rule.sort.direction === 'asc' ? 1 : -1;
      groups.sort((a, b) => {
        const left = a[field]; const right = b[field];
        const leftNull = left === null || left === undefined; const rightNull = right === null || right === undefined;
        if (leftNull && rightNull) return 0;
        if (leftNull) return 1;
        if (rightNull) return -1;
        if (typeof left === 'string' || typeof right === 'string') return String(left).localeCompare(String(right), 'zh-CN') * direction;
        return (left - right) * direction;
      });
      const totalGroups = groups.length;
      groups = groups.slice(0, rule.limit);
      return { kind: 'summary', rule, groups, totalGroups, matched: filtered.length };
    }
    let selected;
    if (rule.perGroup) {
      const groups = new Map();
      for (const q of filtered) {
        const key = groupValue(q, rule.perGroup.by);
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key).push(q);
      }
      selected = [];
      for (const items of groups.values()) selected.push(...sortQuestions(items, rule.sort).slice(0, rule.perGroup.take));
      // 各组先按同一排序取前 N 题；合并后仍按该排序展示，并统一受“最多展示几题”限制。
      selected = sortQuestions(selected, rule.sort).slice(0, rule.limit);
    } else {
      selected = sortQuestions(filtered, rule.sort).slice(0, rule.limit);
    }
    return { kind: 'list', rule, questions: selected, matched: filtered.length };
  }

  function restoreDefaultTemplates() {
    return defaultTemplates();
  }

  return {
    RESULT_LABELS, LIST_SORT_FIELDS, SUMMARY_METRICS, METRIC_UNITS, FIELD_DEFS, OPERATORS,
    unwrapData, toFinite, parseExerciseKey, formatDuration, htmlToText, choiceText,
    getScoreInfo, getMemberReportInfo, buildReviewDataset, defaultTemplates, restoreDefaultTemplates,
    makeTemplateId, normalizeTemplate, importTemplates, evaluateRule,
  };
});
