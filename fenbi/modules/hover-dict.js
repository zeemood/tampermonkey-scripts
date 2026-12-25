/*!
 * FoxBili 助手功能模块
 * @author zeemood
 */
(function () {
  'use strict';

  const HOST_ID = 'foxbili-dict-host';
  const CACHE_KEY = 'foxbili.dict.cache.v1';
  const WORDBOOK_KEY = 'foxbili.wordbook.v1';
  const WORDBOOK_FILE = 'wordbook.json';
  const WORDBOOK_IMPORT_MAX = 10 * 1024 * 1024;
  const QUERY_BASE = 'https://www.zdic.net/hans/';
  const PEOPLE_SEARCH_URL = 'http://search.people.cn/search-platform/front/search';
  const QUERY_TIMEOUT = 8000;
  const CACHE_TTL = 30 * 24 * 60 * 60 * 1000;
  const CACHE_MAX = 500;
  const SELECTION_DELAY = 260;
  const TOUCH_HOLD_DELAY = 450;
  const TOUCH_MOVE_TOLERANCE = 10;
  const SELECTION_MAX = 24;
  const SELECTION_RE = /^[\u3400-\u9fff]+$/;
  const EDGE_PUNCT_RE = /^[\s，。；：！？、,.!?;:'"“”‘’（）()《》〈〉【】\[\]{}—…·]+|[\s，。；：！？、,.!?;:'"“”‘’（）()《》〈〉【】\[\]{}—…·]+$/g;
  const TOUCH_GUARD_CLASS = 'foxbili-touch-lookup';
  const TOUCH_GUARD_STYLE_ID = 'foxbili-touch-lookup-guard-style';
  const QUESTION_LOOKUP_CLASS = 'foxbili-question-lookup';
  const QUESTION_LOOKUP_STYLE_ID = 'foxbili-question-lookup-guard-style';
  const QUESTION_LOOKUP_EVENT = 'foxbili:question-lookup-change';
  const QUESTION_LOOKUP_CSS =
    'html.' + QUESTION_LOOKUP_CLASS + ' app-draft, html.' + QUESTION_LOOKUP_CLASS + ' app-draft canvas {' +
      'pointer-events:none!important;-webkit-user-drag:none!important;cursor:text!important;' +
    '}';
  const TOUCH_GUARD_CSS =
    'html.foxbili-touch-lookup, html.foxbili-touch-lookup body {' +
      '-webkit-user-select:none!important;user-select:none!important;-webkit-touch-callout:none!important;' +
    '}' +
    'html.foxbili-touch-lookup body * {' +
      '-webkit-user-select:none!important;user-select:none!important;-webkit-touch-callout:none!important;' +
    '}' +
    'html.foxbili-touch-lookup body input, html.foxbili-touch-lookup body textarea,' +
    'html.foxbili-touch-lookup body [contenteditable="true"] {' +
      '-webkit-user-select:text!important;user-select:text!important;' +
    '}';

  let cssText = '';
  let enabled = false;
  let host = null;
  let shadow = null;
  let styleEl = null;
  let highlightEl = null;
  let tipEl = null;
  let chipEl = null;
  let modeButton = null;
  let chipHit = null;
  let lastPointerType = '';
  let touchLookupMode = false;
  let touchHoldTimer = 0;
  let touchSession = null;
  let pageHost = null;
  let pageShadow = null;
  let pageStyleEl = null;
  let pageRoot = null;
  let pageList = null;
  let pageDetail = null;
  let pageSearch = null;
  let pageSort = null;
  let pageCount = null;
  let pageStatus = null;
  let pageSync = null;
  let pageImport = null;
  let pageExport = null;
  let pageFile = null;
  let pageOpen = false;
  let pageQuery = '';
  let pageSortMode = 'frequency';
  let pageSelected = '';
  let selectionTimer = 0;
  let holdSelectionUntil = 0;
  let pointerDownForSelection = false;
  let questionLookupPinned = false;
  let questionKeyHeld = false;
  let questionLookupSelecting = false;
  let querySeq = 0;
  let currentWord = '';
  let currentData = null;
  let currentRange = null;
  let tipStatusWord = '';
  let tipStatusText = '';
  let cache = null;
  let wordbookDoc = null;
  let syncPromise = null;
  let listenersAttached = false;
  let keyHandlerAttached = false;
  const inflight = new Map();

  function esc(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, (ch) => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
    })[ch]);
  }

  function clean(value) {
    return String(value == null ? '' : value).replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim();
  }

  function errorText(error) {
    return String(error && error.message ? error.message : error || '未知错误');
  }

  function gmGet(key, fallback) {
    try {
      const value = GM_getValue(key, fallback);
      if (value !== undefined && value !== null) return value;
    } catch (err) { /* ignore */ }
    try {
      const value = localStorage.getItem(key);
      if (value !== null) return value;
    } catch (err) { /* ignore */ }
    return fallback;
  }

  function gmSet(key, value) {
    try { GM_setValue(key, value); } catch (err) { /* ignore */ }
  }

  function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
  }

  function webdavModule() {
    try {
      return globalThis.__FoxBiliAssistantModules && globalThis.__FoxBiliAssistantModules.webdav;
    } catch (err) {
      return null;
    }
  }

  function hasWebdav() {
    const webdav = webdavModule();
    try {
      return !!(webdav && typeof webdav.isConfigured === 'function' && webdav.isConfigured());
    } catch (err) {
      return false;
    }
  }

  /* ================= 划词 ================= */

  function inContentZone(element) {
    if (!element || element.nodeType !== 1) return false;
    if (element.closest('#foxbili-assistant-host, #foxbili-webdav-settings-host, #foxbili-dict-host, #foxbili-wordbook-page-host')) return false;
    if (element.closest('input, textarea, select, button, script, style, noscript, code, pre, [contenteditable="true"]')) return false;
    return !!element.closest('body');
  }

  function elementForNode(node) {
    if (!node) return null;
    return node.nodeType === 1 ? node : node.parentElement;
  }

  function normalizeSelectedText(value) {
    let word = String(value == null ? '' : value).replace(/\u00a0/g, ' ').replace(/\s+/g, '');
    word = word.replace(EDGE_PUNCT_RE, '').trim();
    if (!word || word.length > SELECTION_MAX || !SELECTION_RE.test(word)) return '';
    return word;
  }

  function selectedTextRange() {
    const selection = window.getSelection && window.getSelection();
    if (!selection || !selection.rangeCount || selection.isCollapsed) return null;
    let range;
    try { range = selection.getRangeAt(0); } catch (err) { return null; }
    if (!range || range.collapsed) return null;
    const startEl = elementForNode(range.startContainer);
    const endEl = elementForNode(range.endContainer);
    if (!inContentZone(startEl) || !inContentZone(endEl)) return null;
    const word = normalizeSelectedText(selection.toString());
    if (!word) return null;
    return { word, range: range.cloneRange() };
  }

  function usesTouchLookup() {
    if (lastPointerType) return touchLookupMode;
    try {
      return !!(
        (window.matchMedia && window.matchMedia('(pointer: coarse)').matches) ||
        (navigator && navigator.maxTouchPoints > 0) ||
        ('ontouchstart' in window)
      );
    } catch (err) {
      return false;
    }
  }

  function setInputMode(pointerType) {
    if (pointerType !== 'mouse' && pointerType !== 'touch' && pointerType !== 'pen') return;
    lastPointerType = pointerType;
    // 只有手指长按走自定义划词；鼠标（含手写笔）保留原生选区和自动查询。
    touchLookupMode = pointerType === 'touch';
    syncTouchGuard();
  }

  // 安卓/iOS 的系统复制菜单由系统绘制，JS 拦不住；只要长按能形成原生选区，菜单就会出现。
  // 触屏模式因此禁掉正文的原生选区，由长按计时器和自定义高亮接管，鼠标/触控笔不受影响。
  function syncTouchGuard() {
    const root = document.documentElement;
    if (!root) return;
    const active = !!(enabled && usesTouchLookup() && !pageOpen);
    root.classList.toggle(TOUCH_GUARD_CLASS, active);
    if (!active) return;
    let guard = document.getElementById(TOUCH_GUARD_STYLE_ID);
    if (!guard) {
      guard = document.createElement('style');
      guard.id = TOUCH_GUARD_STYLE_ID;
      (document.head || root).appendChild(guard);
    }
    if (guard.textContent !== TOUCH_GUARD_CSS) guard.textContent = TOUCH_GUARD_CSS;
  }

  function notifyQuestionLookupChange() {
    try {
      document.dispatchEvent(new CustomEvent(QUESTION_LOOKUP_EVENT, {
        detail: { enabled: questionLookupPinned },
      }));
    } catch (err) { /* ignore */ }
  }

  // 只在划词活动期间让官方手写 canvas 暂时不接指针事件，不改它的尺寸、样式或笔画。
  function syncQuestionLookupGuard() {
    const root = document.documentElement;
    if (!root) return;
    if (modeButton) modeButton.hidden = !(enabled && !pageOpen && questionLookupPinned);
    const active = !!(enabled && !pageOpen &&
      (questionLookupPinned || questionKeyHeld || questionLookupSelecting));
    root.classList.toggle(QUESTION_LOOKUP_CLASS, active);
    if (!active) return;
    let guard = document.getElementById(QUESTION_LOOKUP_STYLE_ID);
    if (!guard) {
      guard = document.createElement('style');
      guard.id = QUESTION_LOOKUP_STYLE_ID;
      (document.head || root).appendChild(guard);
    }
    if (guard.textContent !== QUESTION_LOOKUP_CSS) guard.textContent = QUESTION_LOOKUP_CSS;
  }

  function chineseCharIndexAt(text, offset) {
    if (!text) return -1;
    const index = clamp(Math.trunc(Number(offset) || 0), 0, text.length - 1);
    if (SELECTION_RE.test(text.charAt(index))) return index;
    if (index > 0 && SELECTION_RE.test(text.charAt(index - 1))) return index - 1;
    return -1;
  }

  function touchCharAtPoint(x, y) {
    let node = null;
    let offset = 0;
    try {
      if (typeof document.caretRangeFromPoint === 'function') {
        const range = document.caretRangeFromPoint(x, y);
        if (range) {
          node = range.startContainer;
          offset = range.startOffset;
        }
      } else if (typeof document.caretPositionFromPoint === 'function') {
        const position = document.caretPositionFromPoint(x, y);
        if (position) {
          node = position.offsetNode;
          offset = position.offset;
        }
      }
    } catch (err) {
      return null;
    }
    if (!node || node.nodeType !== 3 || !inContentZone(elementForNode(node))) return null;
    const text = node.nodeValue || '';
    const index = chineseCharIndexAt(text, offset);
    return index >= 0 ? { node, index } : null;
  }

  // 优先按中文词边界选中整个词（如“苹果”）；运行环境没有 Intl.Segmenter 时退回单字。
  function naturalWordRange(node, charIndex) {
    const text = node.nodeValue || '';
    let start = charIndex;
    let end = charIndex + 1;
    try {
      if (typeof Intl !== 'undefined' && typeof Intl.Segmenter === 'function') {
        const segments = new Intl.Segmenter('zh-CN', { granularity: 'word' }).segment(text);
        for (const part of segments) {
          const partStart = part.index;
          const partEnd = partStart + part.segment.length;
          if (charIndex < partStart || charIndex >= partEnd) continue;
          if (part.isWordLike && SELECTION_RE.test(part.segment)) {
            start = partStart;
            end = partEnd;
          }
          break;
        }
      }
    } catch (err) {
      start = charIndex;
      end = charIndex + 1;
    }
    end = Math.min(end, start + SELECTION_MAX);
    return { node, start, end };
  }

  function rangeForWord(word) {
    const range = document.createRange();
    try {
      range.setStart(word.node, word.start);
      range.setEnd(word.node, word.end);
    } catch (err) {
      return null;
    }
    return range;
  }

  /* ================= 在线查词 ================= */

  function escapeRegExp(value) {
    return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }

  function textOf(root, selector) {
    if (!root) return '';
    const node = root.querySelector(selector);
    return clean(node ? node.textContent : '');
  }

  function allText(root, selector) {
    if (!root) return [];
    return Array.from(root.querySelectorAll(selector)).map((node) => clean(node.textContent)).filter(Boolean);
  }

  function joinSenses(list, max) {
    const unique = [];
    (list || []).forEach((item) => {
      if (item && unique.indexOf(item) === -1) unique.push(item);
    });
    return unique.slice(0, max || 4).join('；');
  }

  const USAGE_RE = /(多用于|多形容|多指|常用于|借指|泛指|形容|比喻|含褒义|含贬义|褒义|贬义|用于)[^。；;！？]{2,50}/g;

  function usageFromText(text, max) {
    if (!text) return '';
    const source = String(text).split(/[，,]?\s*(?:出自|语出|源自|源出)/)[0];
    const hits = [];
    let match;
    let limit = max || 2;
    USAGE_RE.lastIndex = 0;
    while ((match = USAGE_RE.exec(source)) !== null && hits.length < limit) {
      const item = match[0].replace(/^[，,、\s]+/, '').trim().replace(/[，,、；;]+$/, '');
      if (item.length >= 4 && hits.indexOf(item) === -1) hits.push(item);
    }
    return hits.join('；').slice(0, 140);
  }

  function explicitUsage(doc) {
    const labels = Array.from(doc.querySelectorAll('.xxjs-block-label, dt, .wiki-label'));
    for (const label of labels) {
      if (!/^用法/.test(clean(label.textContent))) continue;
      const sibling = label.nextElementSibling ||
        (label.parentElement && label.parentElement.querySelector('.xxjs-also__text, dd'));
      const text = clean(sibling ? sibling.textContent : '');
      if (text) return text.slice(0, 90);
    }
    return '';
  }

  function stripHead(text, word) {
    let value = String(text == null ? '' : text);
    value = value.replace(new RegExp('^' + escapeRegExp(word) + '(?:\\s*' + escapeRegExp(word) + ')?\\s*'), '');
    value = value.replace(/^[（(]\s*/, '');
    value = value.replace(/^(?:[a-zA-Z\u00c0-\u02af]+\s*)+/, '');
    value = value.replace(/^(?:[\u3105-\u312f\u02c7\u02c9\u02ca\u02cb\u02d9]+\s*)+/, '');
    return value.replace(/^[\s，。；、：:）)]+/, '').trim();
  }

  function parseZdicStructured(doc, word) {
    const out = {
      word, source: '汉典', pinyin: '', explanation: '', usage: '',
      derivation: '', example: '', similar: '', opposite: '',
    };
    const sections = {};
    Array.from(doc.querySelectorAll('.dict-section[data-section]')).forEach((section) => {
      const key = clean(section.getAttribute('data-section'));
      if (key && !sections[key]) sections[key] = section;
    });
    if (!Object.keys(sections).length) {
      Array.from(doc.querySelectorAll('.dict-section')).forEach((section) => {
        const title = clean(textOf(section, '.dict-section__title')).replace(word, '').trim();
        if (title && !sections[title]) sections[title] = section;
      });
    }

    out.pinyin = textOf(doc, '.word-pronun-row .meta-pinyin') ||
      textOf(doc, '.xxjs-reading__py') || textOf(doc, '.gy-reading__py');

    let defs = allText(sections['词语解释'], '.xxjs-item__def');
    if (!defs.length) defs = allText(sections['词语解释'], '.gy-sense__def');
    if (!defs.length) defs = allText(sections['国语辞典'], '.gy-sense__def');
    if (defs.length) out.explanation = joinSenses(defs, 4);

    if (sections['成语']) {
      const idiomText = clean(sections['成语'].textContent).replace(/反馈[\s\S]*$/, '').trim();
      if (!out.explanation) {
        const match = idiomText.match(/解释\s*[：:]?\s*([\s\S]*?)(?=出处|示例|用法|近义|反义|拼音|$)/);
        if (match && match[1].trim().length > 3) out.explanation = match[1].trim().slice(0, 220);
      }
      if (!out.derivation) {
        const match = idiomText.match(/出处\s*[：:]?\s*([\s\S]*?)(?=示例|用法|近义|反义|拼音|$)/);
        if (match && match[1].trim().length > 3) out.derivation = match[1].trim().slice(0, 90);
      }
    }

    let wiki = '';
    const wikiBody = doc.querySelector('.wiki-block__body');
    if (wikiBody) {
      const first = wikiBody.querySelector('li, p');
      wiki = clean(first ? first.textContent : wikiBody.textContent);
      if (!first) wiki = wiki.replace(new RegExp('^' + escapeRegExp(word) + '\\s*'), '');
      wiki = wiki.replace(/内容来自\s*\S*百科[\s\S]*$/, '').trim();
    }
    out.usage = explicitUsage(doc) || usageFromText(wiki) || usageFromText(out.explanation);

    const cite = doc.querySelector('.xxjs-citation, .gy-sense__cit');
    if (cite) {
      const source = textOf(cite, '.xxjs-citation__source') || textOf(cite, 'cite');
      let quote = textOf(cite, '.xxjs-citation__text');
      if (!quote) {
        const item = cite.querySelector('li');
        if (item) {
          const clone = item.cloneNode(true);
          const sourceNode = clone.querySelector('cite, .xxjs-citation__source, .xxjs-citation__dash');
          if (sourceNode && sourceNode.parentNode) sourceNode.parentNode.removeChild(sourceNode);
          quote = clean(clone.textContent).replace(/[—－-]+\s*$/, '').trim();
        }
      }
      out.derivation = source;
      if (quote) out.example = quote + (source ? '（' + source + '）' : '');
    }
    if (!out.derivation && wiki) {
      const match = wiki.match(/出自\s*([^。；;]{2,30})/);
      if (match) out.derivation = match[1].trim();
    }

    const synRoot = sections['近反义词'];
    if (synRoot) {
      Array.from(synRoot.querySelectorAll('.synonym-row')).forEach((row) => {
        const label = clean(textOf(row, '.synonym-label'));
        const words = Array.from(row.querySelectorAll('.synonym-tag'))
          .map((tag) => clean(tag.textContent)).filter(Boolean);
        if (!words.length) return;
        if (/近义/.test(label) && !out.similar) out.similar = words.join('、');
        if (/反义/.test(label) && !out.opposite) out.opposite = words.join('、');
      });
    }
    if ((!out.similar || !out.opposite) && sections['国语辞典']) {
      Array.from(sections['国语辞典'].querySelectorAll('.xxjs-also')).forEach((block) => {
        const label = clean(textOf(block, '.xxjs-block-label'));
        const words = Array.from(block.querySelectorAll('a, .syn-tag'))
          .map((item) => clean(item.textContent)).filter(Boolean);
        if (!words.length) return;
        if (/近义/.test(label) && !out.similar) out.similar = words.join('、');
        if (/反义/.test(label) && !out.opposite) out.opposite = words.join('、');
      });
    }
    return out;
  }

  function parseZdicLegacy(doc, word) {
    const sections = Array.from(doc.querySelectorAll('.dict-section__body'))
      .map((body) => clean(body.textContent)).filter(Boolean);
    if (!sections.length) {
      const body = doc.body ? clean(doc.body.textContent) : '';
      const index = body.indexOf(word);
      if (index < 0) return null;
      const segment = body.slice(index + word.length, index + word.length + 240)
        .replace(/^[\s，。；、：:]+/, '').replace(/纠错反馈[\s\S]*$/, '');
      if (segment.length <= 4) return null;
      return {
        word, source: '汉典', pinyin: '', explanation: segment,
        usage: '', derivation: '', example: '', similar: '', opposite: '',
      };
    }

    const joined = sections.join(' ');
    const out = {
      word, source: '汉典', pinyin: '', explanation: '', usage: '',
      derivation: '', example: '', similar: '', opposite: '',
    };
    out.explanation = stripHead(joined, word).split(/书证|近义词|反义词|英文|英语/)[0].slice(0, 400).trim();
    out.usage = usageFromText(joined);
    const example = joined.match(/书证\s*(.+?)(?=英文|英语|近义词|反义词|用法|反馈|$)/);
    if (example && example[1].trim().length > 4) out.example = example[1].trim();
    const similar = joined.match(/近义词\s*[：:]?\s*([\u3400-\u9fff、，\s]{2,60}?)(?=反义词|反馈|$)/);
    if (similar) out.similar = similar[1].trim().replace(/\s+/g, '、');
    const opposite = joined.match(/反义词\s*[：:]?\s*([\u3400-\u9fff、，\s]{2,60}?)(?=近义词|反馈|$)/);
    if (opposite) out.opposite = opposite[1].trim().replace(/\s+/g, '、');
    return out;
  }

  function parseZdic(html, word) {
    let doc;
    try { doc = new DOMParser().parseFromString(html, 'text/html'); } catch (err) { return null; }
    if (!doc || !doc.body) return null;
    const structured = parseZdicStructured(doc, word);
    if (structured && (structured.explanation || structured.usage || structured.derivation || structured.example)) {
      return structured;
    }
    return parseZdicLegacy(doc, word);
  }

  function loadCache() {
    if (cache) return cache;
    let parsed = null;
    try {
      const raw = gmGet(CACHE_KEY, null);
      parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
    } catch (err) { parsed = null; }
    cache = parsed && typeof parsed === 'object' ? parsed : {};
    return cache;
  }

  function getCached(word) {
    const item = loadCache()[word];
    if (!item || Date.now() - item.ts > CACHE_TTL) return null;
    const data = item.data || null;
    if (!data || !Array.isArray(data.peopleUsage)) return null;
    return data;
  }

  function saveCache(word, data) {
    const dataCache = loadCache();
    dataCache[word] = { ts: Date.now(), data };
    const keys = Object.keys(dataCache);
    if (keys.length > CACHE_MAX) {
      keys.sort((a, b) => (dataCache[a].ts || 0) - (dataCache[b].ts || 0));
      keys.slice(0, keys.length - CACHE_MAX).forEach((key) => { delete dataCache[key]; });
    }
    gmSet(CACHE_KEY, JSON.stringify(dataCache));
  }

  function stripMarkup(value) {
    const raw = String(value == null ? '' : value).replace(/<br\s*\/?>/gi, ' ').replace(/<[^>]*>/g, '');
    try {
      const area = document.createElement('textarea');
      area.innerHTML = raw;
      return clean(area.value);
    } catch (err) {
      return clean(raw);
    }
  }

  function safeExternalUrl(value) {
    try {
      const url = new URL(String(value || ''), location.href);
      return url.protocol === 'http:' || url.protocol === 'https:' ? url.href : '';
    } catch (err) {
      return '';
    }
  }

  function peoplePaperName(record) {
    const url = String(record && record.url ? record.url : '');
    if (/paper\.people\.com\.cn\/rmrbhwb\//i.test(url)) return '人民日报海外版';
    if (/paper\.people\.com\.cn\/rmrb\//i.test(url)) return '人民日报';
    if (/paper\.people\.com\.cn/i.test(url)) return '人民日报社报刊';
    if (record && record.domain) return String(record.domain).replace(/^www\./i, '');
    return '人民网';
  }

  function peopleSnippet(value, word) {
    const text = stripMarkup(value);
    const index = text.indexOf(word);
    if (index < 0) return '';
    const start = Math.max(0, index - 44);
    const end = Math.min(text.length, index + word.length + 72);
    const core = text.slice(start, end).replace(/^[，。；：、\s]+/, '');
    return (start > 0 ? '…' : '') + core + (end < text.length ? '…' : '');
  }

  function parsePeopleUsage(text, word) {
    let payload;
    try { payload = JSON.parse(String(text || '')); } catch (err) { return []; }
    const records = payload && payload.data && Array.isArray(payload.data.records)
      ? payload.data.records : [];
    const items = [];
    const seen = new Set();
    for (const record of records) {
      const snippet = peopleSnippet(record.content || record.contentOriginal, word);
      if (!snippet || seen.has(snippet)) continue;
      seen.add(snippet);
      items.push({
        title: stripMarkup(record.title || record.sourcetitle || ''),
        source: peoplePaperName(record),
        date: formatDate(record.displayTime || record.inputTime),
        snippet,
        url: safeExternalUrl(record.url),
      });
      if (items.length >= 3) break;
    }
    return items;
  }

  function peopleSearchRequest(word, type, limit) {
    return new Promise((resolve) => {
      if (typeof GM_xmlhttpRequest !== 'function') {
        resolve([]);
        return;
      }
      const body = JSON.stringify({
        key: word,
        page: 1,
        limit,
        hasTitle: true,
        hasContent: true,
        isFuzzy: false,
        type,
        sortType: 2,
        startTime: 0,
        endTime: 0,
        belongsId: [],
      });
      try {
        GM_xmlhttpRequest({
          method: 'POST',
          url: PEOPLE_SEARCH_URL,
          headers: {
            'Content-Type': 'application/json;charset=utf-8',
          },
          data: body,
          timeout: QUERY_TIMEOUT,
          onload(res) {
            if (!res || !res.responseText || (res.status && res.status >= 400)) {
              resolve([]);
              return;
            }
            resolve(parsePeopleUsage(res.responseText, word));
          },
          onerror() { resolve([]); },
          ontimeout() { resolve([]); },
        });
      } catch (err) {
        resolve([]);
      }
    });
  }

  function lookupPeopleUsage(word) {
    return peopleSearchRequest(word, 3, 10).then((items) => {
      return items.length ? items : peopleSearchRequest(word, 0, 6);
    });
  }

  function lookupZdic(word) {
    return new Promise((resolve) => {
      if (typeof GM_xmlhttpRequest !== 'function') {
        resolve(null);
        return;
      }
      try {
        GM_xmlhttpRequest({
          method: 'GET',
          url: QUERY_BASE + encodeURIComponent(word),
          headers: { Accept: 'text/html,application/xhtml+xml' },
          timeout: QUERY_TIMEOUT,
          onload(res) {
            if (!res || !res.responseText || (res.status && res.status >= 400)) {
              resolve(null);
              return;
            }
            resolve(parseZdic(res.responseText, word));
          },
          onerror() { resolve(null); },
          ontimeout() { resolve(null); },
        });
      } catch (err) {
        resolve(null);
      }
    });
  }

  function lookupOnline(word) {
    if (inflight.has(word)) return inflight.get(word);
    const request = Promise.all([lookupZdic(word), lookupPeopleUsage(word)]).then(([zdic, peopleUsage]) => {
      if (!zdic && !peopleUsage.length) return null;
      const data = zdic || {
        word, source: '汉典', pinyin: '', explanation: '', usage: '',
        derivation: '', example: '', similar: '', opposite: '',
      };
      return Object.assign({}, data, { peopleUsage });
    });
    inflight.set(word, request);
    request.then(() => inflight.delete(word), () => inflight.delete(word));
    return request;
  }

  /* ================= 生词本 ================= */

  function emptyDoc() {
    return {
      app: 'foxbili-assistant-wordbook',
      version: 1,
      exportedAt: '',
      words: [],
      deleted: {},
    };
  }

  function normalizePaperSources(raw, fallbackTime) {
    const list = Array.isArray(raw) ? raw : [];
    const map = new Map();
    list.forEach((input) => {
      const source = typeof input === 'string' ? { name: input } : input;
      if (!source || typeof source !== 'object') return;
      const name = clean(source.name || source.title || source.source || '').slice(0, 160);
      const key = clean(source.key || name).slice(0, 300);
      if (!name && !key) return;
      const addedAt = Number(source.addedAt || source.updatedTime) || Number(fallbackTime) || 0;
      const current = map.get(key);
      if (current) {
        if ((!current.name || /^未识别试卷/.test(current.name)) && name && !/^未识别试卷/.test(name)) {
          current.name = name;
        }
        if (addedAt && (!current.addedAt || addedAt < current.addedAt)) current.addedAt = addedAt;
        return;
      }
      map.set(key, { name: name || key, key, addedAt });
    });
    return Array.from(map.values());
  }

  function mergePaperSources(first, second) {
    return normalizePaperSources(
      normalizePaperSources(first).concat(normalizePaperSources(second)),
      0
    );
  }

  function paperSourceCount(item) {
    return normalizePaperSources(item && item.paperSources).length;
  }

  function normalizeDoc(raw) {
    const doc = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
    const words = Array.isArray(doc.words)
      ? doc.words
        .filter((item) => item && typeof item === 'object' && typeof item.word === 'string' && clean(item.word))
        .map((item) => Object.assign({}, item, {
          word: clean(item.word),
          paperSources: normalizePaperSources(
            item.paperSources || item.examSources,
            item.updatedTime || item.addedAt
          ),
        }))
      : [];
    const deleted = {};
    if (doc.deleted && typeof doc.deleted === 'object' && !Array.isArray(doc.deleted)) {
      Object.keys(doc.deleted).forEach((key) => {
        const word = clean(key);
        const time = Number(doc.deleted[key]) || 0;
        if (word && word !== '__proto__' && word !== 'prototype' && word !== 'constructor' && time > 0) {
          deleted[word] = time;
        }
      });
    }
    return {
      app: 'foxbili-assistant-wordbook',
      version: 1,
      exportedAt: doc.exportedAt || '',
      words,
      deleted,
    };
  }

  function parseJson(value) {
    if (value && typeof value === 'object') return value;
    try { return JSON.parse(String(value || '')); } catch (err) { return null; }
  }

  function loadWordbook() {
    if (wordbookDoc) return wordbookDoc;
    wordbookDoc = normalizeDoc(parseJson(gmGet(WORDBOOK_KEY, null)));
    return wordbookDoc;
  }

  function reloadWordbook() {
    wordbookDoc = normalizeDoc(parseJson(gmGet(WORDBOOK_KEY, null)));
    return wordbookDoc;
  }

  function persistWordbook() {
    gmSet(WORDBOOK_KEY, JSON.stringify(wordbookDoc));
  }

  function mergeDocs(remoteRaw, localRaw) {
    const remote = normalizeDoc(remoteRaw);
    const local = normalizeDoc(localRaw);
    const deleted = {};
    [remote.deleted, local.deleted].forEach((source) => {
      Object.keys(source || {}).forEach((word) => {
        const time = Number(source[word]) || 0;
        if (!deleted[word] || time > deleted[word]) deleted[word] = time;
      });
    });

    const map = new Map();
    local.words.forEach((item) => {
      const word = clean(item.word);
      if (word) map.set(word, Object.assign({}, item, { word }));
    });
    function mergeWordEntries(first, second) {
      const firstTime = Number(first.updatedTime) || 0;
      const secondTime = Number(second.updatedTime) || 0;
      const primary = secondTime > firstTime ? second : first;
      const fallback = primary === first ? second : first;
      const merged = Object.assign({}, fallback, primary, {
        word: clean(primary.word || fallback.word),
        paperSources: mergePaperSources(first.paperSources, second.paperSources),
      });
      const added = [Number(first.addedAt) || 0, Number(second.addedAt) || 0].filter((time) => time > 0);
      if (added.length) merged.addedAt = Math.min.apply(null, added);
      const updated = [firstTime, secondTime].filter((time) => time > 0);
      if (updated.length) merged.updatedTime = Math.max.apply(null, updated);
      return merged;
    }

    remote.words.forEach((item) => {
      const word = clean(item.word);
      if (!word) return;
      const current = map.get(word);
      map.set(word, current ? mergeWordEntries(current, Object.assign({}, item, { word })) : Object.assign({}, item, { word }));
    });

    const words = Array.from(map.values()).filter((item) => {
      return !(deleted[item.word] !== undefined && deleted[item.word] >= (item.updatedTime || 0));
    });
    return {
      app: 'foxbili-assistant-wordbook',
      version: 1,
      exportedAt: new Date().toISOString(),
      words,
      deleted,
    };
  }

  function exportWordbookSnapshot() {
    const doc = reloadWordbook();
    return {
      app: 'foxbili-assistant-wordbook',
      version: 1,
      exportedAt: new Date().toISOString(),
      words: doc.words,
      deleted: doc.deleted || {},
    };
  }

  function exportFileName() {
    const now = new Date();
    const pad = (value) => ('0' + value).slice(-2);
    return 'foxbili-wordbook-' + now.getFullYear() + pad(now.getMonth() + 1) + pad(now.getDate()) +
      '-' + pad(now.getHours()) + pad(now.getMinutes()) + '.json';
  }

  function exportWordbookFile() {
    try {
      if (typeof URL === 'undefined' || typeof URL.createObjectURL !== 'function') {
        throw new Error('当前浏览器不支持文件导出');
      }
      const snapshot = exportWordbookSnapshot();
      const blob = new Blob([JSON.stringify(snapshot, null, 2) + '\n'], {
        type: 'application/json;charset=utf-8',
      });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = exportFileName();
      link.style.display = 'none';
      (document.body || document.documentElement).appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      if (pageOpen) setPageStatus('已导出 ' + snapshot.words.length + ' 词', false);
      return snapshot;
    } catch (err) {
      if (pageOpen) setPageStatus('导出失败：' + errorText(err), true);
      return null;
    }
  }

  function parseImportedWordbook(text) {
    let raw;
    try {
      raw = JSON.parse(String(text || '').replace(/^\uFEFF/, ''));
    } catch (err) {
      throw new Error('JSON 格式无效');
    }
    if (Array.isArray(raw)) {
      raw = { app: 'foxbili-assistant-wordbook', version: 1, words: raw };
    }
    if (!raw || typeof raw !== 'object' || !Array.isArray(raw.words)) {
      throw new Error('文件不是有效的生词本 JSON');
    }
    const doc = normalizeDoc(raw);
    if (raw.words.length && !doc.words.length) {
      throw new Error('文件中没有有效生词');
    }
    return doc;
  }

  function importWordbookDoc(imported) {
    const current = loadWordbook();
    const merged = mergeDocs(imported, current);
    wordbookDoc = merged;
    persistWordbook();
    if (pageOpen) {
      pageSelected = '';
      renderWordbookPage();
    }
    if (currentWord) refreshTipState();
    return merged;
  }

  function importWordbookText(text) {
    const imported = parseImportedWordbook(text);
    const merged = importWordbookDoc(imported);
    return { imported: imported.words.length, total: merged.words.length };
  }

  function readImportFile(file) {
    if (file.size > WORDBOOK_IMPORT_MAX) {
      return Promise.reject(new Error('文件超过 10 MB'));
    }
    if (typeof FileReader === 'function') {
      return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('文件读取失败'));
        reader.readAsText(file, 'utf-8');
      });
    }
    if (typeof file.text === 'function') return file.text();
    return Promise.reject(new Error('当前浏览器不支持文件读取'));
  }

  function importWordbookFile(file) {
    if (!file) return Promise.resolve(null);
    if (pageOpen) setPageStatus('正在读取导入文件…', false);
    return readImportFile(file)
      .then((text) => {
        const result = importWordbookText(text);
        if (pageOpen) {
          setPageStatus('已导入 ' + result.imported + ' 条记录，当前共 ' + result.total + ' 词', false);
        }
        return result;
      })
      .catch((err) => {
        if (pageOpen) setPageStatus('导入失败：' + errorText(err), true);
        return null;
      });
  }

  const BAD_PAPER_TITLE = {
    '': 1, null: 1, undefined: 1, '粉笔': 1, '粉笔网': 1, '粉笔题库': 1,
    '题库': 1, '首页': 1, '练习': 1, '答题卡': 1, '解析': 1,
  };

  function cleanPaperTitle(value) {
    let title = clean(value || '');
    title = title.replace(/\s*[-_|—]\s*粉笔.*$/i, '').replace(/^粉笔题库\s*[-_|—]\s*/i, '').trim();
    if (!title || BAD_PAPER_TITLE[title] || title.length > 160) return '';
    if (/第\s*\d+\s*(?:[-—~～至]\s*\d+\s*)?题/.test(title)) return '';
    return title;
  }

  function paperIdFromUrl() {
    let href = location.pathname + location.search;
    try { href = decodeURIComponent(href); } catch (err) { /* 使用原地址 */ }
    const exercise = href.match(/\/exercise\/(?!answercard\/)([^?&#/\s]+)/);
    if (exercise) return exercise[1];
    const param = href.match(/[?&](?:examId|paperId)=([^&#]+)/i);
    return param ? param[1] : '';
  }

  function readPaperTitle() {
    const selectors = [
      '.header-title', '.paper-name', '.header-center .title', '.exam-title', '.paper-title',
      '.exam-name', '[class*="exam-title"]', '[class*="paper-title"]',
    ];
    for (const selector of selectors) {
      let nodes;
      try { nodes = document.querySelectorAll(selector); } catch (err) { nodes = []; }
      const limit = Math.min(nodes.length, 6);
      for (let i = 0; i < limit; i++) {
        const node = nodes[i];
        if (node.closest && node.closest('#foxbili-assistant-host, #foxbili-dict-host, #foxbili-wordbook-page-host')) continue;
        const title = cleanPaperTitle(node.getAttribute('title')) || cleanPaperTitle(node.textContent);
        if (title) return title;
      }
    }
    return cleanPaperTitle(document.title);
  }

  function currentPaperInfo() {
    const id = paperIdFromUrl();
    const title = readPaperTitle();
    const name = title || (id ? '未识别试卷（' + id + '）' : '未识别试卷');
    const key = id ? 'id:' + id : (title ? 'name:' + title : 'path:' + location.pathname);
    return { name, key };
  }

  function findWordbookEntry(word) {
    const target = clean(word);
    return loadWordbook().words.find((item) => clean(item.word) === target) || null;
  }

  function isInWordbook(word) {
    return !!findWordbookEntry(word);
  }

  function addWordToWordbook(word, data) {
    const target = clean(word);
    if (!target || !data) return false;
    const doc = loadWordbook();
    const now = Date.now();
    const existingIndex = doc.words.findIndex((item) => clean(item.word) === target);
    const existing = existingIndex >= 0 ? doc.words[existingIndex] : null;
    const paper = currentPaperInfo();
    const paperSources = normalizePaperSources(existing && existing.paperSources, now);
    let sourceAdded = false;
    if (paper && paper.key) {
      const found = paperSources.find((item) => item.key === paper.key);
      if (found) {
        if ((!found.name || /^未识别试卷/.test(found.name)) && paper.name && !/^未识别试卷/.test(paper.name)) {
          found.name = paper.name;
        }
      } else {
        paperSources.push({ name: paper.name, key: paper.key, addedAt: now });
        sourceAdded = true;
      }
    }
    const entry = Object.assign({}, existing || {}, {
      word: target,
      updatedTime: now,
      addedAt: existing && existing.addedAt ? existing.addedAt : now,
      pinyin: data.pinyin || '',
      explanation: data.explanation || '',
      usage: data.usage || '',
      derivation: data.derivation || '',
      example: data.example || '',
      similar: data.similar || '',
      opposite: data.opposite || '',
      source: data.source || '',
      paperSources,
    });
    if (existing) doc.words[existingIndex] = entry;
    else doc.words.push(entry);
    delete doc.deleted[target];
    doc.exportedAt = new Date().toISOString();
    persistWordbook();
    if (pageOpen) renderWordbookPage();
    return { added: !existing, sourceAdded, sourceCount: paperSources.length };
  }

  function removeWordFromWordbook(word) {
    const target = clean(word);
    const doc = loadWordbook();
    doc.words = doc.words.filter((item) => clean(item.word) !== target);
    doc.deleted[target] = Date.now();
    doc.exportedAt = new Date().toISOString();
    persistWordbook();
    if (pageOpen) renderWordbookPage();
  }

  function syncWordbook() {
    if (syncPromise) return syncPromise;
    const webdav = webdavModule();
    if (!webdav || !webdav.isConfigured()) {
      return Promise.resolve({ ok: false, skipped: true, error: '未配置 WebDAV' });
    }

    syncPromise = (async () => {
      const config = webdav.getConfig();
      await webdav.ensureDirectory(config);
      for (let attempt = 0; attempt < 3; attempt++) {
        const current = await webdav.readFile(config, WORDBOOK_FILE);
        let remote = emptyDoc();
        if (current.exists) {
          const parsed = parseJson(current.text);
          if (!parsed || !Array.isArray(parsed.words)) {
            throw new Error('远端生词本文件格式无效');
          }
          remote = normalizeDoc(parsed);
        }
        const merged = mergeDocs(remote, wordbookDoc || loadWordbook());
        const result = await webdav.writeFile(
          config,
          WORDBOOK_FILE,
          JSON.stringify(merged),
          { exists: current.exists, etag: current.exists ? current.etag : null }
        );
        if (result.status === 412 || result.status === 428) continue;
        if (!result.ok) throw new Error('WebDAV 写入失败（HTTP ' + result.status + '）');

        wordbookDoc = mergeDocs(merged, loadWordbook());
        persistWordbook();
        if (pageOpen) renderWordbookPage();
        return { ok: true, count: wordbookDoc.words.length };
      }
      throw new Error('云端文件冲突，重试后仍未成功');
    })();

    return syncPromise.finally(() => { syncPromise = null; });
  }

  /* ================= UI ================= */

  function configure(nextCss) {
    cssText = String(nextCss || '');
    if (styleEl) styleEl.textContent = cssText;
    if (pageStyleEl) pageStyleEl.textContent = cssText;
  }

  function ensureHost() {
    if (host && host.isConnected) return;
    host = document.createElement('div');
    host.id = HOST_ID;
    shadow = host.attachShadow({ mode: 'open' });

    styleEl = document.createElement('style');
    styleEl.textContent = cssText;
    shadow.appendChild(styleEl);

    highlightEl = document.createElement('div');
    highlightEl.className = 'ed-highlight';
    highlightEl.hidden = true;
    highlightEl.setAttribute('aria-hidden', 'true');
    shadow.appendChild(highlightEl);

    tipEl = document.createElement('div');
    tipEl.className = 'ed-tip';
    tipEl.hidden = true;
    tipEl.setAttribute('role', 'tooltip');
    tipEl.innerHTML =
      '<div class="ed-tip-head">' +
        '<span class="ed-word"></span><span class="ed-pinyin"></span>' +
        '<button class="ed-close" type="button" aria-label="关闭">×</button>' +
      '</div>' +
      '<div class="ed-tip-body"></div>' +
      '<div class="ed-tip-foot">' +
        '<button class="ed-add" type="button">加入生词本</button>' +
        '<span class="ed-add-status"></span>' +
      '</div>';
    tipEl.addEventListener('pointerdown', (event) => {
      holdSelectionUntil = Date.now() + 1500;
      event.stopPropagation();
    });
    tipEl.addEventListener('click', onTipClick);
    shadow.appendChild(tipEl);

    chipEl = document.createElement('button');
    chipEl.className = 'ed-lookup-chip';
    chipEl.type = 'button';
    chipEl.hidden = true;
    chipEl.textContent = '查词';
    chipEl.setAttribute('aria-label', '查询所选词语');
    chipEl.addEventListener('pointerdown', (event) => {
      holdSelectionUntil = Date.now() + 1500;
      event.stopPropagation();
    });
    chipEl.addEventListener('click', onChipClick);
    shadow.appendChild(chipEl);

    modeButton = document.createElement('button');
    modeButton.className = 'ed-question-mode';
    modeButton.type = 'button';
    modeButton.hidden = true;
    modeButton.setAttribute('aria-label', '退出题目自由划词，恢复手写');
    modeButton.innerHTML =
      '<span class="ed-question-mode-dot" aria-hidden="true"></span>' +
      '<span>题目划词中</span><span class="ed-question-mode-sep" aria-hidden="true">·</span>' +
      '<span class="ed-question-mode-exit">恢复手写</span>';
    modeButton.addEventListener('pointerdown', (event) => {
      holdSelectionUntil = Date.now() + 1500;
      event.stopPropagation();
    });
    modeButton.addEventListener('click', (event) => {
      event.preventDefault();
      event.stopPropagation();
      holdSelectionUntil = Date.now() + 1500;
      setQuestionLookupMode(false);
    });
    shadow.appendChild(modeButton);

    document.documentElement.appendChild(host);
    attachKeyHandler();
    syncQuestionLookupGuard();
  }

  function attachKeyHandler() {
    if (keyHandlerAttached) return;
    document.addEventListener('keydown', onGlobalKeyDown, true);
    document.addEventListener('keyup', onGlobalKeyUp, true);
    window.addEventListener('blur', onQuestionLookupBlur);
    keyHandlerAttached = true;
  }

  function onGlobalKeyDown(event) {
    if (event.key === 'Alt') {
      if (event.repeat || !enabled || pageOpen || questionLookupPinned ||
          pointerDownForSelection || touchSession) return;
      questionKeyHeld = true;
      syncQuestionLookupGuard();
      return;
    }
    if (event.key !== 'Escape') return;
    if (pageOpen) {
      if (pageQuery) {
        pageQuery = '';
        if (pageSearch) pageSearch.value = '';
        renderWordbookPage();
      }
      event.preventDefault();
      event.stopPropagation();
      return;
    } else {
      if (questionLookupPinned) {
        event.preventDefault();
        event.stopPropagation();
        setQuestionLookupMode(false);
        return;
      }
      const floatingOpen = (tipEl && !tipEl.hidden) || (chipEl && !chipEl.hidden);
      if (floatingOpen || selectionTimer) {
        if (floatingOpen) {
          event.preventDefault();
          event.stopPropagation();
        }
        holdSelectionUntil = Date.now() + 1500;
        hideTip();
      }
    }
  }

  function onGlobalKeyUp(event) {
    if (event.key !== 'Alt' || !questionKeyHeld) return;
    questionKeyHeld = false;
    syncQuestionLookupGuard();
  }

  function onQuestionLookupBlur() {
    if (!questionKeyHeld) return;
    questionKeyHeld = false;
    syncQuestionLookupGuard();
  }

  function setQuestionLookupMode(next) {
    const value = !!next;
    if (value && (!enabled || pageOpen)) return false;
    if (questionLookupPinned === value) {
      syncQuestionLookupGuard();
      return value;
    }
    questionLookupPinned = value;
    if (value) {
      questionKeyHeld = false;
      ensureHost();
    }
    syncQuestionLookupGuard();
    notifyQuestionLookupChange();
    return value;
  }

  function toggleQuestionLookupMode() {
    return setQuestionLookupMode(!questionLookupPinned);
  }

  function isQuestionLookupMode() {
    return questionLookupPinned;
  }

  function setTipStatus(text) {
    tipStatusWord = currentWord;
    tipStatusText = text || '';
    refreshTipState();
  }

  function refreshTipState() {
    if (!tipEl || !currentWord) return;
    const entry = findWordbookEntry(currentWord);
    const inBook = !!entry;
    const sources = entry ? normalizePaperSources(entry.paperSources) : [];
    const paper = currentPaperInfo();
    const currentPaperSaved = !!paper.key && sources.some((item) => item.key === paper.key);
    const add = tipEl.querySelector('.ed-add');
    const status = tipEl.querySelector('.ed-add-status');
    const canAdd = !!currentData;
    add.disabled = !canAdd || (inBook && currentPaperSaved);
    add.textContent = !inBook ? '加入生词本' : (currentPaperSaved ? '已收藏' : '添加来源');
    const fallbackStatus = !inBook
      ? '将记录来源：' + paper.name
      : currentPaperSaved
        ? '已记录 ' + sources.length + ' 套试卷来源 · 当前试卷已收藏'
        : '已记录 ' + sources.length + ' 套 · 新增：' + paper.name;
    status.textContent = tipStatusWord === currentWord
      ? tipStatusText
      : fallbackStatus;
    status.title = status.textContent;
  }

  function sectionHtml(label, value) {
    return '<div class="ed-sec"><span class="ed-key">' + esc(label) +
      '</span><span class="ed-val">' + esc(value) + '</span></div>';
  }

  function highlightSnippet(text, word) {
    const safeText = esc(text || '');
    const safeWord = esc(word || '');
    if (!safeWord) return safeText;
    return safeText.split(safeWord).join('<mark>' + safeWord + '</mark>');
  }

  function peopleUsageHtml(items, word) {
    if (!Array.isArray(items) || !items.length) return '';
    const cards = items.map((item) => {
      const href = safeExternalUrl(item && item.url);
      const source = esc((item && item.source) || '人民网');
      const date = item && item.date ? ' · ' + esc(item.date) : '';
      const meta = href
        ? '<a href="' + esc(href) + '" target="_blank" rel="noopener noreferrer">' + source + '</a>' + date
        : source + date;
      return '<div class="ed-people-item">' +
        '<div class="ed-people-quote">' + highlightSnippet(item && item.snippet, word) + '</div>' +
        '<div class="ed-people-meta">' + meta + '</div>' +
      '</div>';
    }).join('');
    return '<div class="ed-people">' +
      '<div class="ed-people-title"><span>人民网用法</span><span>' + items.length + ' 条</span></div>' +
      cards + '</div>';
  }

  function renderTip(word, data) {
    ensureHost();
    currentWord = word;
    currentData = data && !data.loading && !data.notFound ? data : null;
    tipEl.querySelector('.ed-word').textContent = word;
    tipEl.querySelector('.ed-pinyin').textContent = currentData && currentData.pinyin ? currentData.pinyin : '';
    const body = tipEl.querySelector('.ed-tip-body');
    if (!currentData) {
      body.innerHTML = '<div class="ed-muted">' +
        (data && data.notFound ? '未收录「' + esc(word) + '」' : '正在查询…') + '</div>';
    } else {
      let html = '';
      if (currentData.explanation) html += sectionHtml('释义', currentData.explanation);
      let usage = currentData.usage || '';
      if (usage && currentData.explanation && currentData.explanation.indexOf(usage) >= 0) usage = '';
      if (usage) html += sectionHtml('用法', usage);
      if (currentData.derivation) html += sectionHtml('出处', currentData.derivation);
      if (currentData.example) html += sectionHtml('例句', currentData.example);
      html += peopleUsageHtml(currentData.peopleUsage, word);
      if (currentData.similar || currentData.opposite) {
        const parts = [];
        if (currentData.similar) parts.push('近义：' + currentData.similar);
        if (currentData.opposite) parts.push('反义：' + currentData.opposite);
        html += sectionHtml('辨析', parts.join('；'));
      }
      body.innerHTML = html || '<div class="ed-muted">未收录「' + esc(word) + '」</div>';
    }
    refreshTipState();
  }

  function selectionClientRect(range) {
    let rect = null;
    try {
      const rects = range.getClientRects();
      const last = rects && rects.length ? rects[rects.length - 1] : range.getBoundingClientRect();
      if (last && (last.width || last.height)) rect = last;
    } catch (err) { rect = null; }
    return rect;
  }

  function positionFloatingElement(el, range, preferCentered) {
    if (!el || el.hidden) return;
    const rect = selectionClientRect(range);
    const width = el.offsetWidth;
    const height = el.offsetHeight;
    const viewportWidth = window.innerWidth;
    const viewportHeight = window.innerHeight;
    const gap = 10;
    let left;
    let top;
    if (rect) {
      if (preferCentered) {
        left = rect.left + (rect.width - width) / 2;
        top = rect.bottom + gap;
        if (top + height > viewportHeight - 8) top = rect.top - height - gap;
      } else if (viewportWidth <= 600) {
        left = (viewportWidth - width) / 2;
        top = rect.bottom + gap;
        if (top + height > viewportHeight - 8) top = rect.top - height - gap;
      } else {
        left = rect.right + gap;
        if (left + width > viewportWidth - 8) left = rect.left - width - gap;
        if (left < 8) left = (viewportWidth - width) / 2;
        top = rect.top - 2;
        if (top + height > viewportHeight - 8) top = rect.top - height - gap;
      }
    } else {
      left = (viewportWidth - width) / 2;
      top = (viewportHeight - height) / 2;
    }
    el.style.left = Math.round(clamp(left, 8, Math.max(8, viewportWidth - width - 8))) + 'px';
    el.style.top = Math.round(clamp(top, 8, Math.max(8, viewportHeight - height - 8))) + 'px';
  }

  function positionTip(range) {
    positionFloatingElement(tipEl, range, false);
  }

  function renderHighlight(range) {
    if (!highlightEl || !range || range.collapsed) {
      if (highlightEl) {
        highlightEl.textContent = '';
        highlightEl.hidden = true;
      }
      return;
    }
    let rects = [];
    try {
      rects = Array.from(range.getClientRects());
      if (!rects.length) rects = [range.getBoundingClientRect()];
    } catch (err) {
      rects = [];
    }
    rects = rects.filter((rect) => rect && rect.width >= 1 && rect.height >= 1).slice(0, 64);
    highlightEl.textContent = '';
    if (!rects.length) {
      highlightEl.hidden = true;
      return;
    }
    rects.forEach((rect) => {
      const mark = document.createElement('span');
      mark.className = 'ed-highlight-rect';
      mark.style.left = Math.round(rect.left) + 'px';
      mark.style.top = Math.round(rect.top) + 'px';
      mark.style.width = Math.round(rect.width) + 'px';
      mark.style.height = Math.round(rect.height) + 'px';
      highlightEl.appendChild(mark);
    });
    highlightEl.hidden = false;
  }

  function hideLookupChip() {
    chipHit = null;
    if (chipEl) chipEl.hidden = true;
    renderHighlight(null);
  }

  function showLookupChip(hit) {
    if (!hit || !hit.word) {
      hideLookupChip();
      return;
    }
    if (tipEl && !tipEl.hidden) hideTip();
    ensureHost();
    chipHit = { word: hit.word, range: hit.range };
    chipEl.hidden = false;
    chipEl.setAttribute('aria-label', '查询「' + hit.word + '」');
    positionFloatingElement(chipEl, hit.range, true);
    renderHighlight(hit.range);
  }

  function showTip(word, data, range) {
    ensureHost();
    renderTip(word, data);
    tipEl.hidden = false;
    tipEl.classList.add('is-visible');
    positionTip(range);
    renderHighlight(range);
  }

  function clearSelectionTimer() {
    clearTimeout(selectionTimer);
    selectionTimer = 0;
  }

  function hideTip() {
    clearSelectionTimer();
    hideLookupChip();
    querySeq++;
    currentWord = '';
    currentData = null;
    currentRange = null;
    tipStatusWord = '';
    tipStatusText = '';
    if (tipEl) {
      tipEl.classList.remove('is-visible');
      tipEl.hidden = true;
    }
    renderHighlight(null);
  }

  function scheduleSelectionLookup(delay) {
    clearTimeout(selectionTimer);
    selectionTimer = setTimeout(() => {
      selectionTimer = 0;
      if (!enabled || pageOpen) return;
      if (Date.now() < holdSelectionUntil) return;
      const hit = selectedTextRange();
      if (!hit) {
        hideTip();
        return;
      }
      if (usesTouchLookup()) return;
      hideLookupChip();
      if (currentWord === hit.word && tipEl && !tipEl.hidden) {
        currentRange = hit.range;
        positionTip(hit.range);
        return;
      }
      activateSelection(hit);
    }, Math.max(0, delay || 0));
  }

  function activateSelection(hit) {
    const word = hit.word;
    if (!word) return;
    const range = hit.range;
    currentRange = range;
    currentWord = word;
    tipStatusWord = '';
    tipStatusText = '';
    querySeq++;
    const seq = querySeq;

    const cached = getCached(word);
    if (cached) {
      showTip(word, cached, range);
      return;
    }
    showTip(word, { loading: true }, range);
    lookupOnline(word).then((data) => {
      if (seq !== querySeq || currentWord !== word || !enabled) return;
      if (!data) {
        renderTip(word, { notFound: true });
        positionTip(range);
        return;
      }
      saveCache(word, data);
      renderTip(word, data);
      positionTip(range);
    });
  }

  function onSelectionChange() {
    if (!enabled || pageOpen) return;
    if (pointerDownForSelection) return;
    if (Date.now() < holdSelectionUntil) return;
    // 触屏选词不再依赖原生 selectionchange；原生选区已被 touch guard 禁用。
    if (usesTouchLookup()) return;
    scheduleSelectionLookup(SELECTION_DELAY);
  }

  function onSelectionGestureEnd(event) {
    if (!enabled || pageOpen) return;
    if (event && event.key === 'Alt') return;
    const path = event.composedPath ? event.composedPath() : [];
    if (host && path.indexOf(host) >= 0) return;
    if (Date.now() < holdSelectionUntil) return;
    if (usesTouchLookup()) return;
    scheduleSelectionLookup(0);
  }

  function onPointerDown(event) {
    setInputMode(event.pointerType);
    if (event.pointerType === 'touch') return;
    const path = event.composedPath ? event.composedPath() : [];
    if (host && path.indexOf(host) >= 0) {
      holdSelectionUntil = Date.now() + 1500;
      return;
    }
    if (pageHost && path.indexOf(pageHost) >= 0) return;
    holdSelectionUntil = 0;
    const selectionPress = event.pointerType !== 'mouse' || event.button === 0;
    if (selectionPress) {
      pointerDownForSelection = true;
      if (questionLookupPinned || questionKeyHeld) {
        questionLookupSelecting = true;
        syncQuestionLookupGuard();
      }
    }
    clearSelectionTimer();
    if ((tipEl && !tipEl.hidden) || (chipEl && !chipEl.hidden)) hideTip();
  }

  function onPointerUp(event) {
    if (event.pointerType === 'touch') return;
    pointerDownForSelection = false;
    if (questionLookupSelecting) {
      questionLookupSelecting = false;
      syncQuestionLookupGuard();
    }
    onSelectionGestureEnd(event);
  }

  function findTouch(list, identifier) {
    if (!list) return null;
    for (let i = 0; i < list.length; i += 1) {
      const touch = list[i];
      if (touch && touch.identifier === identifier) return touch;
    }
    return identifier == null && list.length === 1 ? list[0] : null;
  }

  function cancelTouchSelection() {
    clearTimeout(touchHoldTimer);
    touchHoldTimer = 0;
    if (touchSession) {
      touchSession.cancelled = true;
      touchSession = null;
    }
  }

  function onTouchStart(event) {
    setInputMode('touch');
    clearSelectionTimer();
    cancelTouchSelection();
    pointerDownForSelection = false;
    const path = event.composedPath ? event.composedPath() : [];
    if (host && path.indexOf(host) >= 0) return;
    if (pageHost && path.indexOf(pageHost) >= 0) return;
    holdSelectionUntil = 0;
    // 新手势开始：清掉上一轮的按钮、词卡和高亮。
    hideTip();
    if (!enabled || pageOpen) return;
    if (event.touches && event.touches.length > 1) return;
    const touch = event.touches && event.touches[0];
    if (!touch) return;
    const session = {
      identifier: touch.identifier,
      startX: touch.clientX,
      startY: touch.clientY,
      moved: false,
      active: false,
      word: null,
      cancelled: false,
    };
    touchSession = session;
    touchHoldTimer = setTimeout(() => {
      touchHoldTimer = 0;
      if (touchSession !== session || session.cancelled || session.moved) return;
      if (!enabled || pageOpen) return;
      const point = touchCharAtPoint(session.startX, session.startY);
      if (!point) return;
      const word = naturalWordRange(point.node, point.index);
      const range = rangeForWord(word);
      if (!range) return;
      session.active = true;
      session.word = word;
      holdSelectionUntil = Date.now() + 1500;
      showLookupChip({
        word: (word.node.nodeValue || '').slice(word.start, word.end),
        range,
      });
    }, TOUCH_HOLD_DELAY);
  }

  function onTouchMove(event) {
    setInputMode('touch');
    const session = touchSession;
    if (!session || session.cancelled) return;
    const touch = findTouch(event.touches, session.identifier);
    if (!touch) return;
    if (!session.active) {
      const dx = touch.clientX - session.startX;
      const dy = touch.clientY - session.startY;
      if (Math.abs(dx) > TOUCH_MOVE_TOLERANCE || Math.abs(dy) > TOUCH_MOVE_TOLERANCE) {
        // 长按计时前明显滑动 → 滚动/拖拽，取消选词。
        session.moved = true;
        cancelTouchSelection();
      }
      return;
    }
    const word = session.word;
    if (!word) return;
    // 长按已选中：这次拖动是在扩选，别让页面跟着滚。
    if (event.cancelable) event.preventDefault();
    const point = touchCharAtPoint(touch.clientX, touch.clientY);
    if (!point || point.node !== word.node) return;
    const text = word.node.nodeValue || '';
    const start = Math.min(word.start, point.index);
    const end = Math.min(Math.max(word.end, point.index + 1), word.start + SELECTION_MAX);
    const range = rangeForWord({ node: word.node, start, end });
    if (range) showLookupChip({ word: text.slice(start, end), range });
  }

  function onTouchEnd(event) {
    setInputMode('touch');
    const path = event.composedPath ? event.composedPath() : [];
    if (host && path.indexOf(host) >= 0) {
      cancelTouchSelection();
      pointerDownForSelection = false;
      return;
    }
    const session = touchSession;
    if (!session) {
      pointerDownForSelection = false;
      return;
    }
    if (!findTouch(event.changedTouches, session.identifier)) return;
    clearTimeout(touchHoldTimer);
    touchHoldTimer = 0;
    touchSession = null;
    pointerDownForSelection = false;
    if (session.active) {
      // 保留自定义高亮和“查词”按钮，直到点按钮、点别处或主动关闭。
      holdSelectionUntil = Date.now() + 1500;
    }
  }

  function onTouchCancel() {
    const session = touchSession;
    cancelTouchSelection();
    pointerDownForSelection = false;
    if (session && session.active) hideTip();
  }

  function onViewportChange() {
    if (tipEl && !tipEl.hidden && currentRange) {
      positionTip(currentRange);
      renderHighlight(currentRange);
    }
    if (chipEl && !chipEl.hidden && chipHit) {
      positionFloatingElement(chipEl, chipHit.range, true);
      renderHighlight(chipHit.range);
    }
  }

  function onChipClick(event) {
    event.preventDefault();
    event.stopPropagation();
    const hit = chipHit;
    hideLookupChip();
    if (hit) activateSelection(hit);
  }

  function onTipClick(event) {
    const close = event.target.closest && event.target.closest('.ed-close');
    if (close) {
      event.preventDefault();
      event.stopPropagation();
      hideTip();
      return;
    }
    const add = event.target.closest && event.target.closest('.ed-add');
    if (!add || add.disabled || !currentWord || !currentData) return;
    event.preventDefault();
    event.stopPropagation();
    const word = currentWord;
    const data = currentData;
    const result = addWordToWordbook(word, data);
    const savedText = result && result.added
      ? '已加入本地生词本（' + result.sourceCount + ' 套来源）'
      : '已新增试卷来源，共 ' + (result && result.sourceCount ? result.sourceCount : 0) + ' 套';
    setTipStatus(savedText);

    if (hasWebdav()) {
      setTipStatus('同步中…');
      syncWordbook().then((result) => {
        if (currentWord !== word) return;
        if (result.ok) setTipStatus('已同步，共 ' + (result.count || 0) + ' 词');
        else if (result.skipped) setTipStatus(savedText);
        else setTipStatus('同步失败');
      }).catch((err) => {
        if (currentWord === word) setTipStatus('同步失败：' + errorText(err));
      });
    }
  }

  function attachListeners() {
    if (listenersAttached) return;
    document.addEventListener('selectionchange', onSelectionChange);
    document.addEventListener('mouseup', onSelectionGestureEnd, true);
    document.addEventListener('keyup', onSelectionGestureEnd, true);
    document.addEventListener('pointerdown', onPointerDown, true);
    document.addEventListener('pointerup', onPointerUp, true);
    document.addEventListener('pointercancel', onPointerUp, true);
    document.addEventListener('touchstart', onTouchStart, { capture: true, passive: true });
    document.addEventListener('touchmove', onTouchMove, { capture: true, passive: false });
    document.addEventListener('touchend', onTouchEnd, { capture: true, passive: true });
    document.addEventListener('touchcancel', onTouchCancel, { capture: true, passive: true });
    document.addEventListener('scroll', onViewportChange, true);
    window.addEventListener('resize', onViewportChange, { passive: true });
    listenersAttached = true;
  }

  function detachListeners() {
    if (!listenersAttached) return;
    document.removeEventListener('selectionchange', onSelectionChange);
    document.removeEventListener('mouseup', onSelectionGestureEnd, true);
    document.removeEventListener('keyup', onSelectionGestureEnd, true);
    document.removeEventListener('pointerdown', onPointerDown, true);
    document.removeEventListener('pointerup', onPointerUp, true);
    document.removeEventListener('pointercancel', onPointerUp, true);
    document.removeEventListener('touchstart', onTouchStart, true);
    document.removeEventListener('touchmove', onTouchMove, true);
    document.removeEventListener('touchend', onTouchEnd, true);
    document.removeEventListener('touchcancel', onTouchCancel, true);
    document.removeEventListener('scroll', onViewportChange, true);
    window.removeEventListener('resize', onViewportChange);
    listenersAttached = false;
  }

  function enable(nextCss) {
    if (typeof nextCss === 'string') configure(nextCss);
    enabled = true;
    attachListeners();
    attachKeyHandler();
    syncTouchGuard();
    syncQuestionLookupGuard();
  }

  function disable() {
    const wasPinned = questionLookupPinned;
    enabled = false;
    pointerDownForSelection = false;
    questionLookupPinned = false;
    questionKeyHeld = false;
    questionLookupSelecting = false;
    holdSelectionUntil = 0;
    clearSelectionTimer();
    cancelTouchSelection();
    detachListeners();
    hideTip();
    syncTouchGuard();
    syncQuestionLookupGuard();
    if (wasPinned) notifyQuestionLookupChange();
  }

  function wordbookPageUrl() {
    const url = new URL(location.href);
    url.searchParams.set('foxbili', 'wordbook');
    url.hash = 'foxbili-wordbook';
    return url.href;
  }

  function isWordbookRoute() {
    try {
      return new URL(location.href).searchParams.get('foxbili') === 'wordbook' ||
        location.hash === '#foxbili-wordbook';
    } catch (err) {
      return false;
    }
  }

  function openWordbook() {
    const url = wordbookPageUrl();
    const opened = window.open(url, '_blank');
    if (!opened) location.href = url;
  }

  function setPageStatus(message, isError) {
    if (!pageStatus) return;
    pageStatus.textContent = message || '';
    pageStatus.classList.toggle('is-error', !!isError);
  }

  function formatDate(timestamp) {
    const time = Number(timestamp) || 0;
    if (!time) return '';
    const date = new Date(time);
    if (Number.isNaN(date.getTime())) return '';
    return date.getFullYear() + '-' + ('0' + (date.getMonth() + 1)).slice(-2) +
      '-' + ('0' + date.getDate()).slice(-2);
  }

  function hideUnderlyingPage() {
    document.documentElement.classList.add('foxbili-wordbook-route');
    let routeStyle = document.getElementById('foxbili-wordbook-route-style');
    if (!routeStyle) {
      routeStyle = document.createElement('style');
      routeStyle.id = 'foxbili-wordbook-route-style';
      (document.head || document.documentElement).appendChild(routeStyle);
    }
    routeStyle.textContent =
      'html.foxbili-wordbook-route, html.foxbili-wordbook-route body{background:#f4f6f8!important;overflow:hidden!important;}' +
      'html.foxbili-wordbook-route body > *{visibility:hidden!important;}';
    document.title = '生词本 · FoxBili助手';
  }

  function ensurePageHost() {
    if (pageHost && pageHost.isConnected) return;
    pageHost = document.createElement('div');
    pageHost.id = 'foxbili-wordbook-page-host';
    pageHost.className = 'foxbili-wordbook-host';
    pageShadow = pageHost.attachShadow({ mode: 'open' });
    pageStyleEl = document.createElement('style');
    pageStyleEl.textContent = cssText;
    pageShadow.appendChild(pageStyleEl);

    pageRoot = document.createElement('div');
    pageRoot.className = 'ewb-page';
    pageRoot.innerHTML =
      '<header class="ewb-top">' +
        '<div class="ewb-brand">' +
          '<span class="ewb-mark" aria-hidden="true">词</span>' +
          '<div><h1>生词本</h1><span class="ewb-count"></span></div>' +
        '</div>' +
        '<div class="ewb-tools">' +
          '<label class="ewb-search">' +
            '<span class="ewb-sr">搜索生词</span>' +
            '<input data-role="search" type="search" placeholder="搜索词语、拼音或释义" autocomplete="off">' +
          '</label>' +
          '<select class="ewb-sort" aria-label="排序方式">' +
            '<option value="frequency">来源最多</option>' +
            '<option value="recent">最近添加</option>' +
            '<option value="word">按词语排序</option>' +
          '</select>' +
          '<button class="ewb-import" type="button" title="导入 JSON 并合并到现有生词本">导入</button>' +
          '<input class="ewb-file" type="file" accept=".json,application/json">' +
          '<button class="ewb-export" type="button" title="导出为本地 JSON 文件">导出</button>' +
          '<button class="ewb-sync" type="button">同步</button>' +
        '</div>' +
      '</header>' +
      '<div class="ewb-status" role="status"></div>' +
      '<main class="ewb-main">' +
        '<aside class="ewb-side" aria-label="生词列表"><div class="ewb-list"></div></aside>' +
        '<section class="ewb-detail" aria-live="polite"></section>' +
      '</main>';
    pageShadow.appendChild(pageRoot);
    pageList = pageRoot.querySelector('.ewb-list');
    pageDetail = pageRoot.querySelector('.ewb-detail');
    pageSearch = pageRoot.querySelector('[data-role="search"]');
    pageSort = pageRoot.querySelector('.ewb-sort');
    pageSort.value = pageSortMode;
    pageCount = pageRoot.querySelector('.ewb-count');
    pageStatus = pageRoot.querySelector('.ewb-status');
    pageSync = pageRoot.querySelector('.ewb-sync');
    pageImport = pageRoot.querySelector('.ewb-import');
    pageExport = pageRoot.querySelector('.ewb-export');
    pageFile = pageRoot.querySelector('.ewb-file');

    pageRoot.addEventListener('pointerdown', (event) => event.stopPropagation());
    pageRoot.addEventListener('click', onPageClick);
    pageRoot.addEventListener('keydown', (event) => event.stopPropagation());
    const onSearch = () => {
      pageQuery = pageSearch.value.trim();
      renderWordbookPage();
    };
    pageSearch.addEventListener('input', onSearch);
    const onSort = () => {
      pageSortMode = pageSort.value;
      renderWordbookPage();
    };
    pageSort.addEventListener('change', onSort);
    pageImport.addEventListener('click', () => pageFile.click());
    pageFile.addEventListener('change', () => {
      const file = pageFile.files && pageFile.files[0];
      if (!file) return;
      pageImport.disabled = true;
      importWordbookFile(file).finally(() => {
        pageFile.value = '';
        pageImport.disabled = false;
      });
    });
    pageExport.addEventListener('click', exportWordbookFile);
    pageSync.addEventListener('click', () => {
      setPageStatus('正在同步…', false);
      pageSync.disabled = true;
      syncWordbook().then((result) => {
        if (!pageOpen) return;
        if (result.skipped) setPageStatus('请先配置 WebDAV', true);
        else if (result.ok) setPageStatus('已同步，共 ' + result.count + ' 词', false);
        renderWordbookPage();
      }).catch((err) => {
        if (pageOpen) setPageStatus('同步失败：' + errorText(err), true);
      }).finally(() => {
        pageSync.disabled = false;
      });
    });

    document.documentElement.appendChild(pageHost);
    attachKeyHandler();
    window.addEventListener('focus', refreshPageFromStorage);
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') refreshPageFromStorage();
    });
  }

  function refreshPageFromStorage() {
    if (!pageOpen) return;
    reloadWordbook();
    renderWordbookPage();
  }

  function onPageClick(event) {
    const item = event.target.closest && event.target.closest('.ewb-item');
    if (item) {
      pageSelected = item.getAttribute('data-word') || '';
      renderWordbookPage();
      return;
    }
    const remove = event.target.closest && event.target.closest('[data-action="delete"]');
    if (!remove) return;
    const word = remove.getAttribute('data-word') || pageSelected;
    if (!word) return;
    removeWordFromWordbook(word);
    if (currentWord === word) refreshTipState();
    pageSelected = '';
    setPageStatus(hasWebdav() ? '正在同步…' : '已删除', false);
    renderWordbookPage();
    if (hasWebdav()) {
      syncWordbook().then((result) => {
        if (!pageOpen) return;
        if (result.ok) setPageStatus('已同步，共 ' + result.count + ' 词', false);
        else if (result.skipped) setPageStatus('已删除，当前仅本地保存', false);
        renderWordbookPage();
      }).catch((err) => {
        if (pageOpen) setPageStatus('同步失败：' + errorText(err), true);
      });
    }
  }

  function filteredWords(doc) {
    const query = pageQuery.toLowerCase();
    const words = doc.words.filter((item) => {
      if (!query) return true;
      const paperNames = normalizePaperSources(item.paperSources).map((source) => source.name).join(' ');
      return [item.word, item.pinyin, item.explanation, item.usage, item.derivation, paperNames]
        .join(' ').toLowerCase().indexOf(query) >= 0;
    });
    words.sort((a, b) => {
      if (pageSortMode === 'word') return String(a.word || '').localeCompare(String(b.word || ''), 'zh-Hans-CN');
      if (pageSortMode === 'frequency') {
        const diff = paperSourceCount(b) - paperSourceCount(a);
        if (diff) return diff;
      }
      const recent = (b.addedAt || b.updatedTime || 0) - (a.addedAt || a.updatedTime || 0);
      if (recent) return recent;
      return String(a.word || '').localeCompare(String(b.word || ''), 'zh-Hans-CN');
    });
    return words;
  }

  function renderPageList(words, total) {
    pageList.innerHTML = '';
    if (!total) {
      pageList.innerHTML = '<div class="ewb-empty"><b>还没有生词</b><span>在题目里选中文字后点击「加入生词本」。</span></div>';
      return;
    }
    if (!words.length) {
      pageList.innerHTML = '<div class="ewb-empty"><b>没有匹配的词</b><span>换个关键词试试。</span></div>';
      return;
    }
    const fragment = document.createDocumentFragment();
    words.forEach((item) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'ewb-item' + (item.word === pageSelected ? ' is-active' : '');
      button.setAttribute('data-word', item.word);
      button.setAttribute('aria-pressed', item.word === pageSelected ? 'true' : 'false');

      const head = document.createElement('span');
      head.className = 'ewb-item-head';
      const word = document.createElement('b');
      word.textContent = item.word;
      head.appendChild(word);
      if (item.pinyin) {
        const pinyin = document.createElement('span');
        pinyin.className = 'ewb-item-pinyin';
        pinyin.textContent = item.pinyin;
        head.appendChild(pinyin);
      }
      button.appendChild(head);

      const meaning = document.createElement('span');
      meaning.className = 'ewb-item-meaning';
      meaning.textContent = item.explanation || '暂无释义';
      button.appendChild(meaning);

      const count = document.createElement('span');
      const sourceCount = paperSourceCount(item);
      count.className = 'ewb-item-count' + (sourceCount ? '' : ' is-zero');
      count.textContent = sourceCount ? sourceCount + ' 套' : '无来源';
      count.title = '来自 ' + sourceCount + ' 套试卷';
      button.appendChild(count);
      fragment.appendChild(button);
    });
    pageList.appendChild(fragment);
  }

  function detailSection(label, value) {
    if (!value) return '';
    return '<div class="ewb-section"><h3>' + esc(label) + '</h3><p>' + esc(value) + '</p></div>';
  }

  function renderPageDetail(item) {
    if (!item) {
      pageDetail.innerHTML =
        '<div class="ewb-detail-empty"><span class="ewb-detail-mark">词</span>' +
        '<h2>选择一个词查看释义</h2><p>左侧可以搜索、排序和浏览全部生词。</p></div>';
      return;
    }
    let sections = '';
    sections += detailSection('释义', item.explanation);
    let usage = item.usage || '';
    if (usage && item.explanation && item.explanation.indexOf(usage) >= 0) usage = '';
    sections += detailSection('用法', usage);
    sections += detailSection('出处', item.derivation);
    sections += detailSection('例句', item.example);
    if (item.similar) sections += detailSection('近义', item.similar);
    if (item.opposite) sections += detailSection('反义', item.opposite);
    if (!sections) sections = '<div class="ewb-section"><p>暂无更多释义。</p></div>';
    const added = formatDate(item.addedAt || item.updatedTime);
    const paperSources = normalizePaperSources(item.paperSources);
    const paperHtml = paperSources.length
      ? '<div class="ewb-paper-block">' +
          '<div class="ewb-paper-head"><span>试卷来源</span><b>' + paperSources.length + ' 套</b></div>' +
          '<div class="ewb-paper-list">' + paperSources.map((source) => {
            const date = formatDate(source.addedAt);
            return '<div class="ewb-paper-item">' +
              '<span class="ewb-paper-name">' + esc(source.name || source.key) + '</span>' +
              (date ? '<span class="ewb-paper-date">' + esc(date) + '</span>' : '') +
            '</div>';
          }).join('') + '</div>' +
        '</div>'
      : '<div class="ewb-paper-empty">尚未记录试卷来源</div>';
    pageDetail.innerHTML =
      '<article class="ewb-card">' +
        '<div class="ewb-detail-head">' +
          '<div><h2>' + esc(item.word) + '</h2>' +
          (item.pinyin ? '<span class="ewb-detail-pinyin">' + esc(item.pinyin) + '</span>' : '') +
          '</div>' +
          '<button class="ewb-delete" type="button" data-action="delete" data-word="' + esc(item.word) + '">删除</button>' +
        '</div>' +
        (added ? '<div class="ewb-detail-meta">加入于 ' + esc(added) + ' · 词典来源 ' + esc(item.source || '汉典') + '</div>' : '') +
        paperHtml +
        '<div class="ewb-sections">' + sections + '</div>' +
      '</article>';
  }

  function renderWordbookPage() {
    if (!pageOpen || !pageList || !pageDetail) return;
    const doc = loadWordbook();
    pageCount.textContent = doc.words.length + ' 词';
    const words = filteredWords(doc);
    if (!words.some((item) => item.word === pageSelected)) {
      pageSelected = words.length ? words[0].word : '';
    }
    const selected = doc.words.find((item) => item.word === pageSelected) || null;
    renderPageList(words, doc.words.length);
    renderPageDetail(selected);
  }

  function mountWordbookPage() {
    if (!isWordbookRoute()) return;
    const wasPinned = questionLookupPinned;
    pageOpen = true;
    questionLookupPinned = false;
    questionKeyHeld = false;
    questionLookupSelecting = false;
    syncQuestionLookupGuard();
    if (wasPinned) notifyQuestionLookupChange();
    hideUnderlyingPage();
    ensurePageHost();
    reloadWordbook();
    renderWordbookPage();
    setPageStatus(hasWebdav() ? '本地已加载，点击同步可合并 WebDAV' : '仅保存在本机', false);
  }

  globalThis.__FoxBiliAssistantModules = globalThis.__FoxBiliAssistantModules || {};
  globalThis.__FoxBiliAssistantModules.hoverDict = {
    configure,
    enable,
    disable,
    isQuestionLookupMode,
    setQuestionLookupMode,
    toggleQuestionLookupMode,
    openWordbook,
    mountWordbookPage,
    isWordbookRoute,
    getWordbook: reloadWordbook,
    exportWordbook: exportWordbookFile,
    importWordbookText,
  };
})();
