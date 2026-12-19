(function () {
  'use strict';

  const HOST_ID = 'elien-dict-host';
  const CACHE_KEY = 'elien.dict.cache.v1';
  const WORDBOOK_KEY = 'elien.wordbook.v1';
  const WORDBOOK_FILE = 'wordbook.json';
  const QUERY_BASE = 'https://www.zdic.net/hans/';
  const QUERY_TIMEOUT = 8000;
  const CACHE_TTL = 30 * 24 * 60 * 60 * 1000;
  const CACHE_MAX = 500;
  const HOVER_DELAY = 180;
  const HIDE_DELAY = 180;
  const ZONE_SEL = [
    'app-ti', '.question-multiple', '.questions-single-container', '.ti-content',
    '.solution-choice-container', '.question-choice-container', '.app-format-html',
    '[class*="question"]', '[class*="option"]', '[class*="choice"]',
    '[class*="stem"]', '[class*="material"]', '[class*="passage"]',
    '[class*="ti-container"]', '[class*="tiku"]', '[class*="exercise"]', '[class*="practice"]',
  ].join(',');
  const STOP_WORDS = {
    '这个': 1, '那个': 1, '我们': 1, '他们': 1, '你们': 1, '什么': 1, '这样': 1, '那样': 1,
    '因为': 1, '所以': 1, '但是': 1, '如果': 1, '可以': 1, '没有': 1, '就是': 1, '已经': 1,
    '一个': 1, '不是': 1, '这些': 1, '那些': 1, '以及': 1, '并且': 1, '而且': 1, '于是': 1,
  };
  const FUZZY_CH_RE = /[的了着过在是和与及或而就都也又很更最太把被对从向给让使能会要可不等中上下里时后前]/;
  const HANZI_RE = /^[\u3400-\u9fff]+$/;

  let cssText = '';
  let enabled = false;
  let host = null;
  let shadow = null;
  let styleEl = null;
  let tipEl = null;
  let bookMask = null;
  let bookList = null;
  let bookCount = null;
  let bookStatus = null;
  let bookOpen = false;
  let hoverTimer = 0;
  let pendingWord = '';
  let pendingHit = null;
  let hideTimer = 0;
  let querySeq = 0;
  let lastX = 0;
  let lastY = 0;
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

  let segmenter = null;
  try {
    if (typeof Intl !== 'undefined' && typeof Intl.Segmenter === 'function') {
      segmenter = new Intl.Segmenter('zh-CN', { granularity: 'word' });
    }
  } catch (err) { segmenter = null; }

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

  function isHanzi(ch) {
    return /[\u3400-\u9fff]/.test(ch);
  }

  function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
  }

  function webdavModule() {
    try {
      return globalThis.__ElienAssistantModules && globalThis.__ElienAssistantModules.webdav;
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

  /* ================= 取词 ================= */

  function inContentZone(element) {
    if (!element || element.nodeType !== 1) return false;
    if (element.closest('#elien-assistant-host, #elien-webdav-settings-host, #elien-dict-host')) return false;
    if (element.closest('input, textarea, select, button, a, script, style, noscript, code, pre, [contenteditable="true"]')) return false;
    return !!element.closest(ZONE_SEL);
  }

  function caretAt(x, y) {
    let node = null;
    let offset = 0;
    try {
      if (document.caretRangeFromPoint) {
        const range = document.caretRangeFromPoint(x, y);
        if (range && range.startContainer && range.startContainer.nodeType === 3) {
          node = range.startContainer;
          offset = range.startOffset;
        }
      } else if (document.caretPositionFromPoint) {
        const pos = document.caretPositionFromPoint(x, y);
        if (pos && pos.offsetNode && pos.offsetNode.nodeType === 3) {
          node = pos.offsetNode;
          offset = pos.offset;
        }
      }
    } catch (err) { return null; }
    return node ? { node, offset } : null;
  }

  function hanziRunAt(text, offset) {
    if (!text) return null;
    const length = text.length;
    let index = offset;
    if (index >= length || !isHanzi(text.charAt(index))) index = offset - 1;
    if (index < 0 || index >= length || !isHanzi(text.charAt(index))) return null;
    let start = index;
    let end = index + 1;
    while (start > 0 && isHanzi(text.charAt(start - 1))) start--;
    while (end < length && isHanzi(text.charAt(end))) end++;
    return { text: text.slice(start, end), start, end };
  }

  function segmentAt(run, relativeOffset) {
    if (segmenter) {
      let best = null;
      const segments = Array.from(segmenter.segment(run.text));
      for (const item of segments) {
        const word = item.segment;
        if (!HANZI_RE.test(word) || word.length < 2) continue;
        const start = item.index;
        const end = start + word.length;
        let tier = 0;
        if (relativeOffset > start && relativeOffset < end) tier = 3;
        else if (relativeOffset === start) tier = 3;
        else if (relativeOffset === end) tier = 2;
        if (!tier) continue;
        const score = tier * 100 + word.length;
        if (!best || score > best.score) best = { word, start, end, score };
      }
      if (best) return best;
    }

    if (run.text.length >= 2 && run.text.length <= 4) {
      if (STOP_WORDS[run.text] || FUZZY_CH_RE.test(run.text)) return null;
      return { word: run.text, start: 0, end: run.text.length };
    }
    return null;
  }

  function pickWordFromText(text, offset) {
    const run = hanziRunAt(text, offset);
    if (!run) return null;
    const offsets = [];
    if (offset > run.start) offsets.push(offset);
    offsets.push(offset);
    if (offset > run.start) offsets.push(offset - 1);
    for (const current of offsets) {
      const relative = clamp(current - run.start, 0, run.text.length);
      const hit = segmentAt(run, relative);
      if (hit) {
        return {
          word: hit.word,
          start: run.start + hit.start,
          end: run.start + hit.end,
          runStart: run.start,
          runEnd: run.end,
        };
      }
    }
    return null;
  }

  function pickWordAt(x, y) {
    const pos = caretAt(x, y);
    if (!pos || !pos.node || pos.node.nodeType !== 3) return null;
    const parent = pos.node.parentElement;
    if (!parent || !inContentZone(parent)) return null;
    const hit = pickWordFromText(pos.node.textContent || '', pos.offset);
    if (!hit) return null;
    hit.node = pos.node;
    return hit;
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
    return item.data || null;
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

  function lookupOnline(word) {
    if (inflight.has(word)) return inflight.get(word);
    const request = new Promise((resolve) => {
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
    inflight.set(word, request);
    request.then(() => inflight.delete(word), () => inflight.delete(word));
    return request;
  }

  /* ================= 生词本 ================= */

  function emptyDoc() {
    return {
      app: 'elien-assistant-wordbook',
      version: 1,
      exportedAt: '',
      words: [],
      deleted: {},
    };
  }

  function normalizeDoc(raw) {
    const doc = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
    const words = Array.isArray(doc.words)
      ? doc.words.filter((item) => item && typeof item === 'object' && clean(item.word))
      : [];
    const deleted = doc.deleted && typeof doc.deleted === 'object' && !Array.isArray(doc.deleted)
      ? doc.deleted
      : {};
    return {
      app: 'elien-assistant-wordbook',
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
    remote.words.forEach((item) => {
      const word = clean(item.word);
      if (!word) return;
      const current = map.get(word);
      if (!current || (item.updatedTime || 0) > (current.updatedTime || 0)) {
        map.set(word, Object.assign({}, item, { word }));
      }
    });

    const words = Array.from(map.values()).filter((item) => {
      return !(deleted[item.word] !== undefined && deleted[item.word] >= (item.updatedTime || 0));
    });
    return {
      app: 'elien-assistant-wordbook',
      version: 1,
      exportedAt: new Date().toISOString(),
      words,
      deleted,
    };
  }

  function isInWordbook(word) {
    const target = clean(word);
    return loadWordbook().words.some((item) => clean(item.word) === target);
  }

  function addWordToWordbook(word, data) {
    const target = clean(word);
    if (!target || !data) return false;
    const doc = loadWordbook();
    const now = Date.now();
    const existing = doc.words.find((item) => clean(item.word) === target);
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
    });
    if (existing) doc.words[doc.words.indexOf(existing)] = entry;
    else doc.words.push(entry);
    delete doc.deleted[target];
    doc.exportedAt = new Date().toISOString();
    persistWordbook();
    if (bookOpen) renderWordbook();
    return true;
  }

  function removeWordFromWordbook(word) {
    const target = clean(word);
    const doc = loadWordbook();
    doc.words = doc.words.filter((item) => clean(item.word) !== target);
    doc.deleted[target] = Date.now();
    doc.exportedAt = new Date().toISOString();
    persistWordbook();
    if (bookOpen) renderWordbook();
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
        if (bookOpen) renderWordbook();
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
  }

  function ensureHost() {
    if (host && host.isConnected) return;
    host = document.createElement('div');
    host.id = HOST_ID;
    shadow = host.attachShadow({ mode: 'open' });

    styleEl = document.createElement('style');
    styleEl.textContent = cssText;
    shadow.appendChild(styleEl);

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
    tipEl.addEventListener('mouseenter', cancelHide);
    tipEl.addEventListener('mouseleave', scheduleHide);
    tipEl.addEventListener('pointerdown', (event) => event.stopPropagation());
    tipEl.addEventListener('click', onTipClick);
    shadow.appendChild(tipEl);

    bookMask = document.createElement('div');
    bookMask.className = 'ed-book-mask';
    bookMask.hidden = true;
    bookMask.innerHTML =
      '<div class="ed-book-dialog" role="dialog" aria-modal="true" aria-label="生词本">' +
        '<div class="ed-book-head">' +
          '<span class="ed-book-title">生词本<span class="ed-book-count"></span></span>' +
          '<button class="ed-book-sync" type="button">同步</button>' +
          '<button class="ed-book-close" type="button" aria-label="关闭">×</button>' +
        '</div>' +
        '<div class="ed-book-status" role="status"></div>' +
        '<div class="ed-book-list"></div>' +
      '</div>';
    bookMask.addEventListener('pointerdown', (event) => event.stopPropagation());
    bookMask.addEventListener('click', (event) => {
      event.stopPropagation();
      if (event.target === bookMask) closeWordbook();
    });
    bookMask.querySelector('.ed-book-close').addEventListener('click', closeWordbook);
    bookMask.querySelector('.ed-book-sync').addEventListener('click', () => {
      setBookStatus('正在同步…', false);
      syncWordbook().then((result) => {
        if (!bookOpen) return;
        if (result.skipped) setBookStatus('请先配置 WebDAV', true);
        else if (result.ok) setBookStatus('已同步，共 ' + result.count + ' 词', false);
        renderWordbook();
      }).catch((err) => {
        if (bookOpen) setBookStatus('同步失败：' + errorText(err), true);
      });
    });
    shadow.appendChild(bookMask);
    bookList = bookMask.querySelector('.ed-book-list');
    bookCount = bookMask.querySelector('.ed-book-count');
    bookStatus = bookMask.querySelector('.ed-book-status');

    document.documentElement.appendChild(host);
    attachKeyHandler();
  }

  function attachKeyHandler() {
    if (keyHandlerAttached) return;
    document.addEventListener('keydown', onGlobalKeyDown, true);
    keyHandlerAttached = true;
  }

  function onGlobalKeyDown(event) {
    if (event.key !== 'Escape') return;
    if (bookOpen) {
      event.preventDefault();
      event.stopPropagation();
      closeWordbook();
    } else if (tipEl && !tipEl.hidden) {
      event.preventDefault();
      event.stopPropagation();
      hideTip();
    }
  }

  function setTipStatus(text) {
    tipStatusWord = currentWord;
    tipStatusText = text || '';
    refreshTipState();
  }

  function refreshTipState() {
    if (!tipEl || !currentWord) return;
    const inBook = isInWordbook(currentWord);
    const add = tipEl.querySelector('.ed-add');
    const status = tipEl.querySelector('.ed-add-status');
    const canAdd = !!currentData;
    add.disabled = inBook || !canAdd;
    add.textContent = inBook ? '已加入' : '加入生词本';
    status.textContent = tipStatusWord === currentWord ? tipStatusText : (inBook ? '已在生词本' : '');
  }

  function sectionHtml(label, value) {
    return '<div class="ed-sec"><span class="ed-key">' + esc(label) +
      '</span><span class="ed-val">' + esc(value) + '</span></div>';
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

  function positionTip(range) {
    if (!tipEl || tipEl.hidden) return;
    let rect = null;
    try {
      const domRange = document.createRange();
      domRange.setStart(range.node, range.start);
      domRange.setEnd(range.node, Math.min(range.end, range.node.textContent.length));
      const first = domRange.getClientRects()[0] || domRange.getBoundingClientRect();
      if (first && (first.width || first.height)) rect = first;
    } catch (err) { rect = null; }

    const width = tipEl.offsetWidth;
    const height = tipEl.offsetHeight;
    const viewportWidth = window.innerWidth;
    const viewportHeight = window.innerHeight;
    const gap = 10;
    let left;
    let top;
    if (rect) {
      left = rect.right + gap;
      if (left + width > viewportWidth - 8) left = rect.left - width - gap;
      top = rect.top - 2;
      if (top + height > viewportHeight - 8) top = rect.top - height - gap;
    } else {
      left = lastX + 14;
      if (left + width > viewportWidth - 8) left = lastX - width - 14;
      top = lastY + 12;
      if (top + height > viewportHeight - 8) top = lastY - height - 12;
    }
    tipEl.style.left = Math.round(clamp(left, 8, Math.max(8, viewportWidth - width - 8))) + 'px';
    tipEl.style.top = Math.round(clamp(top, 8, Math.max(8, viewportHeight - height - 8))) + 'px';
  }

  function showTip(word, data, range) {
    ensureHost();
    renderTip(word, data);
    tipEl.hidden = false;
    tipEl.classList.add('is-visible');
    positionTip(range);
  }

  function cancelHide() {
    if (hideTimer) {
      clearTimeout(hideTimer);
      hideTimer = 0;
    }
  }

  function clearPendingHover() {
    clearTimeout(hoverTimer);
    hoverTimer = 0;
    pendingWord = '';
    pendingHit = null;
  }

  function hideTip() {
    clearPendingHover();
    clearTimeout(hideTimer);
    hideTimer = 0;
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
  }

  function scheduleHide() {
    if (hideTimer) return;
    hideTimer = setTimeout(() => {
      hideTimer = 0;
      if (enabled) hideTip();
    }, HIDE_DELAY);
  }

  function activateCandidate(hit) {
    cancelHide();
    const word = hit.word;
    if (!word) return;
    const range = { node: hit.node, start: hit.start, end: hit.end };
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

  function onMouseMove(event) {
    lastX = event.clientX;
    lastY = event.clientY;
    const path = event.composedPath ? event.composedPath() : [];
    if (host && path.indexOf(host) >= 0) {
      clearPendingHover();
      cancelHide();
      return;
    }
    if (!enabled) return;
    const target = event.target && event.target.nodeType === 1
      ? event.target : event.target && event.target.parentElement;
    if (!inContentZone(target)) {
      clearPendingHover();
      scheduleHide();
      return;
    }
    const hit = pickWordAt(event.clientX, event.clientY);
    if (!hit) {
      clearPendingHover();
      scheduleHide();
      return;
    }
    cancelHide();
    if (currentWord === hit.word && tipEl && !tipEl.hidden) {
      clearPendingHover();
      return;
    }
    if (pendingWord === hit.word && hoverTimer) {
      pendingHit = hit;
      return;
    }
    clearPendingHover();
    pendingWord = hit.word;
    pendingHit = hit;
    hoverTimer = setTimeout(() => {
      const next = pendingHit;
      clearPendingHover();
      if (enabled && next) activateCandidate(next);
    }, HOVER_DELAY);
  }

  function onPointerDown(event) {
    const path = event.composedPath ? event.composedPath() : [];
    if (host && path.indexOf(host) >= 0) return;
    if (tipEl && !tipEl.hidden) hideTip();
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
    addWordToWordbook(word, data);
    setTipStatus('已加入本地生词本');

    if (hasWebdav()) {
      setTipStatus('同步中…');
      syncWordbook().then((result) => {
        if (currentWord !== word) return;
        if (result.ok) setTipStatus('已同步');
        else if (result.skipped) setTipStatus('已加入本地生词本');
        else setTipStatus('同步失败');
      }).catch((err) => {
        if (currentWord === word) setTipStatus('同步失败：' + errorText(err));
      });
    }
  }

  function attachListeners() {
    if (listenersAttached) return;
    document.addEventListener('mousemove', onMouseMove, { capture: true, passive: true });
    document.addEventListener('pointerdown', onPointerDown, true);
    listenersAttached = true;
  }

  function detachListeners() {
    if (!listenersAttached) return;
    document.removeEventListener('mousemove', onMouseMove, true);
    document.removeEventListener('pointerdown', onPointerDown, true);
    listenersAttached = false;
  }

  function enable(nextCss) {
    if (typeof nextCss === 'string') configure(nextCss);
    enabled = true;
    attachListeners();
  }

  function disable() {
    enabled = false;
    detachListeners();
    hideTip();
  }

  function setBookStatus(message, isError) {
    if (!bookStatus) return;
    bookStatus.textContent = message || '';
    bookStatus.classList.toggle('is-error', !!isError);
  }

  function renderWordbook() {
    if (!bookList) return;
    const doc = loadWordbook();
    if (bookCount) bookCount.textContent = '（' + doc.words.length + '）';
    bookList.innerHTML = '';
    if (!doc.words.length) {
      const empty = document.createElement('div');
      empty.className = 'ed-book-empty';
      empty.textContent = '生词本还是空的';
      bookList.appendChild(empty);
      return;
    }
    const words = doc.words.slice().sort((a, b) => {
      return (b.addedAt || b.updatedTime || 0) - (a.addedAt || a.updatedTime || 0);
    });
    words.forEach((item) => {
      const row = document.createElement('div');
      row.className = 'ed-book-item';

      const head = document.createElement('div');
      head.className = 'ed-book-item-head';
      const word = document.createElement('b');
      word.className = 'ed-book-word';
      word.textContent = item.word;
      head.appendChild(word);
      if (item.pinyin) {
        const pinyin = document.createElement('span');
        pinyin.className = 'ed-book-pinyin';
        pinyin.textContent = item.pinyin;
        head.appendChild(pinyin);
      }
      const remove = document.createElement('button');
      remove.type = 'button';
      remove.className = 'ed-book-remove';
      remove.textContent = '删除';
      remove.addEventListener('click', () => {
        removeWordFromWordbook(item.word);
        if (currentWord === item.word) refreshTipState();
        setBookStatus(hasWebdav() ? '正在同步…' : '已从生词本删除', false);
        if (hasWebdav()) {
          syncWordbook().then((result) => {
            if (!bookOpen) return;
            if (result.ok) setBookStatus('已同步，共 ' + result.count + ' 词', false);
            else setBookStatus('同步失败', true);
          }).catch((err) => {
            if (bookOpen) setBookStatus('同步失败：' + errorText(err), true);
          });
        }
      });
      head.appendChild(remove);
      row.appendChild(head);

      const meaning = document.createElement('div');
      meaning.className = 'ed-book-meaning';
      meaning.textContent = item.explanation || '暂无释义';
      row.appendChild(meaning);
      bookList.appendChild(row);
    });
  }

  function openWordbook() {
    ensureHost();
    bookOpen = true;
    bookMask.hidden = false;
    renderWordbook();
    if (!hasWebdav()) {
      setBookStatus('未配置 WebDAV，当前仅本地保存', false);
      return;
    }
    setBookStatus('正在同步…', false);
    syncWordbook().then((result) => {
      if (!bookOpen) return;
      if (result.ok) setBookStatus('已同步，共 ' + result.count + ' 词', false);
      else setBookStatus('同步失败', true);
      renderWordbook();
    }).catch((err) => {
      if (bookOpen) setBookStatus('同步失败：' + errorText(err), true);
    });
  }

  function closeWordbook() {
    bookOpen = false;
    if (bookMask) bookMask.hidden = true;
  }

  globalThis.__ElienAssistantModules = globalThis.__ElienAssistantModules || {};
  globalThis.__ElienAssistantModules.hoverDict = {
    configure,
    enable,
    disable,
    openWordbook,
    closeWordbook,
    pickWordFromText,
    getWordbook: loadWordbook,
  };
})();
