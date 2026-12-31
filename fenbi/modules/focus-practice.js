/*!
 * FoxBili 助手功能模块
 * @author zeemood
 */
(function () {
  'use strict';

  const HOST_ID = 'foxbili-focus-host';
  const SESSION_PREFIX = 'foxbili-focus-session-v1:';
  const SCAN_INTERVAL = 220;
  const SCAN_TIMEOUT = 20000;
  const READBACK_LIMIT = 20;
  const READBACK_INTERVAL = 250;
  const DRAFT_PREFIX = 'foxbili-focus-draft-v1:';
  const DRAFT_BRUSH_KEY = 'foxbili-focus-draft-brush-v1';
  const LBOX_POS_KEY = 'foxbili-focus-lbox-pos-v1';
  const DRAFT_MAX_STROKES = 300;
  const DRAFT_MAX_POINTS = 1200;
  const DRAFT_SAVE_DELAY = 350;
  const DRAFT_COLORS = [
    ['#111827', '黑色'],
    ['#2563eb', '蓝色'],
    ['#dc2626', '红色'],
  ];
  const DRAFT_SIZES = [
    ['thin', '细', 1.5, 22],
    ['medium', '中', 2.4, 38],
    ['thick', '粗', 3.8, 56],
  ];
  const DRAFT_ERASER_LABELS = { thin: '小号', medium: '中号', thick: '大号' };
  const TEX_BASE_PX = 18;
  const TEX_CHAR_MID_REF = 0.39;
  const OFFICIAL_ACTIONS = [
    { kind: 'mark', action: 'official-mark', label: '标记' },
    { kind: 'collect', action: 'official-collect', label: '收藏' },
  ];
  const OFFICIAL_SYNC_TRIES = 10;
  const OFFICIAL_SYNC_INTERVAL = 200;

  let cssText = '';
  let active = null;
  // 计时仍由粉笔原页驱动；这里只记录转发点击后的显示状态，关闭专注层再打开也不丢。
  let timerPaused = false;

  function configure(css) {
    cssText = String(css || '');
    if (active && active.styleEl) active.styleEl.textContent = cssText;
  }

  function isOpen() {
    return !!(active && active.host && active.host.isConnected);
  }

  function clean(value) {
    return String(value == null ? '' : value).replace(/\s+/g, ' ').trim();
  }

  function esc(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, (ch) => (
      { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]
    ));
  }

  function hashString(value) {
    const text = String(value == null ? '' : value);
    let hash = 2166136261;
    for (let i = 0; i < text.length; i++) {
      hash ^= text.charCodeAt(i);
      hash = Math.imul(hash, 16777619);
    }
    return (hash >>> 0).toString(36);
  }

  function stripTags(html) {
    return clean(String(html == null ? '' : html).replace(/<[^>]*>/g, ' '));
  }

  function pick(root, selectors) {
    for (let i = 0; i < selectors.length; i++) {
      let node = null;
      try { node = root.querySelector(selectors[i]); } catch (err) { node = null; }
      if (node) return node;
    }
    return null;
  }

  function pageLabel() {
    const path = location.pathname + location.hash;
    if (/\/ti\/exam\/exercise\//.test(path) || /\/exam\/practice(?:\/|$)/.test(path)) return '刷题页';
    if (/\/ti\/memorize\//.test(path)) return '背题页';
    if (/\/ti\/exam\/solution\//.test(path) || /\/(?:report\/)?exam\/(?:ke\/)?solution\//.test(path)) return '解析页';
    return '';
  }

  function isExercisePage() {
    return /^\/ti\/exam\/exercise(?:\/|$)/.test(location.pathname);
  }

  function isSolutionPage() {
    return /^\/ti\/exam\/solution(?:\/|$)/.test(location.pathname);
  }

  function questionRoots() {
    let roots = Array.from(document.querySelectorAll('app-ti')).filter((node) => !node.closest('app-ti app-ti'));
    if (!roots.length) {
      roots = Array.from(document.querySelectorAll('.ti')).filter((node) => !node.closest('.ti .ti'));
    }
    return roots;
  }

  function isPagedPaper() {
    const roots = document.querySelectorAll('app-ti');
    if (roots.length !== 1) return false;
    const tabs = Array.from(document.querySelectorAll('a.choose-tab'))
      .filter((node) => /^\d+题$/.test(clean(node.textContent)));
    return tabs.length > 1;
  }

  // 粉笔的公式图带 flag="tex"。普通配图可以独立成行，但公式永远属于所在段落的内容流；
  // 按内部字号 18px 等比换算成 em，分数等瘦高公式会自然撑开行高，不会被压扁或裁掉下半截。
  function texAspectOf(img) {
    const widthAttr = parseFloat(img.getAttribute('width') || '');
    const heightAttr = parseFloat(img.getAttribute('height') || '');
    const candidates = [
      img.getAttribute('data-rich-ar'),
      img.getAttribute('data-fp-tex-ar'),
      img.getAttribute('data-fp-ar'),
      img.style && img.style.aspectRatio,
      (img.naturalWidth > 0 && img.naturalHeight > 0)
        ? (img.naturalWidth + ' / ' + img.naturalHeight)
        : '',
      (widthAttr > 0 && heightAttr > 0) ? (widthAttr + ' / ' + heightAttr) : '',
    ];
    for (let i = 0; i < candidates.length; i++) {
      const match = String(candidates[i] || '').match(/(\d+(?:\.\d+)?)\s*(?:\/|x)\s*(\d+(?:\.\d+)?)/i);
      if (!match) continue;
      const width = parseFloat(match[1]);
      const height = parseFloat(match[2]);
      if (width > 0 && height > 0) return { width, height };
    }
    return null;
  }

  function formatTexImage(img) {
    img.classList.add('efp-tex-img');
    img.setAttribute('data-rich-img', 'inline');
    const size = texAspectOf(img);
    if (!size) return;
    const widthEm = size.width / TEX_BASE_PX;
    const heightEm = size.height / TEX_BASE_PX;
    img.setAttribute('data-rich-ar', size.width + '/' + size.height);
    const important = 'important';
    img.style.setProperty('aspect-ratio', 'auto', important);
    img.style.setProperty('display', 'inline', important);
    img.style.setProperty('max-width', 'none', important);
    img.style.setProperty('max-height', 'none', important);
    img.style.setProperty('object-fit', 'contain', important);
    img.style.setProperty('width', widthEm.toFixed(4) + 'em', important);
    img.style.setProperty('height', heightEm.toFixed(4) + 'em', important);
    // 让公式图的视觉中线对齐旁边文字的视觉中线；负的 vertical-align 正是分数向下伸出的部分。
    img.style.setProperty('vertical-align', (TEX_CHAR_MID_REF - heightEm / 2).toFixed(4) + 'em', important);
  }

  function isStandaloneFigure(img) {
    const parent = img.parentElement;
    if (!parent || !/^(P|DIV|SECTION)$/.test(parent.tagName)) return false;
    for (let i = 0; i < parent.childNodes.length; i++) {
      const node = parent.childNodes[i];
      if (node === img) continue;
      if (node.nodeType === 1 && node.tagName !== 'BR') return false;
      if (node.nodeType === 3 && String(node.textContent || '').replace(/[\s\u00a0\u3000]/g, '')) return false;
    }
    return true;
  }

  function formatRichImages(fragment) {
    fragment.querySelectorAll('img').forEach((img) => {
      const flag = String(img.getAttribute('flag') || '').toLowerCase();
      if (flag === 'tex' || img.classList.contains('efp-tex-img')) {
        formatTexImage(img);
        return;
      }
      if (isStandaloneFigure(img)) {
        img.classList.add('efp-figure-img');
        img.setAttribute('data-rich-img', 'block');
      } else {
        img.classList.add('efp-inline-img');
        img.setAttribute('data-rich-img', 'inline');
      }
    });
  }

  // 粉笔有时把同一行拆成多个块：<p>用浓度为</p><p><img flag="tex"></p><p>的生长素…</p>。
  // 选项本身就是一段连续的作答文字，遇到这种「公式被单独包成块」的情况要把这些纯行内壳拆开，
  // 让前后文字与公式回到同一行内流；带独立配图、表格、列表的选项保持原块结构。
  function flattenOptionFlow(fragment) {
    const blocks = 'p,div,section,article,app-format-html,h1,h2,h3,h4,h5,h6,li,dd,dt';
    let changed = true;
    while (changed) {
      changed = false;
      const nodes = Array.from(fragment.querySelectorAll(blocks));
      for (let i = 0; i < nodes.length; i++) {
        const node = nodes[i];
        if (!node.parentNode) continue;
        if (node.closest('table,ul,ol,dl,pre,.efp-figure-img')) continue;
        if (node.querySelector('table,ul,ol,dl,pre,.efp-figure-img')) continue;
        const parent = node.parentNode;
        while (node.firstChild) parent.insertBefore(node.firstChild, node);
        parent.removeChild(node);
        changed = true;
      }
    }
  }

  function sanitizeRich(raw, options) {
    const template = document.createElement('template');
    template.innerHTML = String(raw == null ? '' : raw);
    template.content.querySelectorAll(
      'script,style,noscript,template,iframe,object,embed,link,meta,form,' +
      '[class*="marvis"],[class*="fb-mk-"],.fpz-lbox,.fpz-tools,.fpz-top'
    ).forEach((node) => node.remove());
    template.content.querySelectorAll('*').forEach((node) => {
      Array.from(node.attributes || []).forEach((attr) => {
        const name = String(attr.name || '').toLowerCase();
        const value = String(attr.value || '');
        if (name.indexOf('on') === 0 || name.indexOf('data-efp-') === 0 ||
            ((name === 'href' || name === 'src' || name === 'xlink:href') && /^\s*javascript:/i.test(value))) {
          node.removeAttribute(attr.name);
        }
      });
      if (/^(P|DIV|LI)$/.test(node.tagName) && node.style) {
        node.style.removeProperty('text-indent');
        node.style.removeProperty('text-align');
      }
    });
    formatRichImages(template.content);
    if (options && options.flow) flattenOptionFlow(template.content);
    return template.innerHTML;
  }

  function stemNodeOf(root) {
    const choiceStem = pick(root, ['.question-choice-container app-format-html']);
    const hasChoice = !!(
      root.querySelector('ul.choice-radios, ul.choice-checkboxs, ul.choice-checkbox') ||
      root.querySelector('app-choice-checkbox, app-choice-radio, app-solution-choice') ||
      root.querySelector('li.choice-radio, li.choice-checkbox')
    );
    if (hasChoice && choiceStem) return choiceStem;
    const solution = pick(root, ['section[id^="section-reference"]', 'section[id^="section-solution"]']);
    if (solution) {
      return pick(root, ['.ti-content article.content', '.ti-content', '.question-content', '.question-choice-container app-format-html']);
    }
    return pick(root, ['.question-choice-container app-format-html', 'article.content', 'app-format-html', '.question-content']);
  }

  function materialHtmlOf(root) {
    const group = root.closest('app-resizable');
    if (!group) return '';
    const material = group.querySelector('.left-section app-materials, .left-section .material-body, app-materials, .material-body');
    if (!material || !clean(material.textContent)) return '';
    const clone = material.cloneNode(true);
    clone.querySelectorAll([
      'app-expand', '.tooltip-container', '.label-tab', '.material-tabs', '.material-tab',
      '.tabs', '.tabs-content', '.tab-list', '.material-nav', '.material-select', '.select-material',
      '.marvis-cv-tools', 'button', '[title*="草稿"]', '[title*="分栏"]',
    ].join(',')).forEach((node) => node.remove());
    clone.querySelectorAll('[class*="marvis"]').forEach((node) => {
      const rest = String(node.className || '').split(/\s+/).filter((name) => name && !/marvis/.test(name)).join(' ');
      if (rest) node.className = rest;
      else node.removeAttribute('class');
    });
    return sanitizeRich(clone.innerHTML);
  }

  function optionNodesOf(root) {
    // 粉笔实际 DOM：单选列表是 ul.choice-radios，多选列表是 ul.choice-checkboxs，
    // 两类选项都是 li.choice-radio / li.choice-checkbox；不能只认单选那套选择器。
    return Array.from(root.querySelectorAll('li.choice-radio, li.choice-checkbox, .option-item'));
  }

  function readAnswerPair(root) {
    const answerNode = pick(root, ['span.overall-item-value.correct-answer', '.correct-answer']);
    const yourNode = pick(root, ['.your-answer', 'span.overall-item-value.your-answer']);
    let answer = clean(answerNode ? answerNode.textContent : '');
    let your = clean(yourNode ? yourNode.textContent : '');
    if (!answer || answer === '—') answer = '';
    if (!your || your === '—') your = '';
    const container = root.querySelector('.ti-container');
    const containerClass = container ? String(container.className || '') : '';
    const didCorrect = /(^|\s)correct(\s|$)/.test(containerClass);
    const didWrong = /(^|\s)wrong(\s|$)/.test(containerClass);
    if (!your && didCorrect && answer) your = answer;
    return { answer, your, didCorrect, didWrong };
  }

  function readCheckedIndexes(root) {
    const nodes = optionNodesOf(root);
    const selected = [];
    nodes.forEach((node, index) => {
      const input = node.querySelector('input[type="radio"], input[type="checkbox"]');
      if (input && input.checked) selected.push(index);
    });
    return selected;
  }

  function extractQuestion(root, index) {
    const stemNode = stemNodeOf(root);
    const stem = stemNode ? sanitizeRich(stemNode.innerHTML) : sanitizeRich(root.innerText || root.textContent || '');
    const options = optionNodesOf(root).map((node, optionIndex) => {
      const text = clean(node.innerText || node.textContent || '');
      const keyNode = pick(node, ['.input-radio', '.input-checkbox', '.option-key']);
      let key = clean(keyNode ? keyNode.textContent : '').charAt(0).toUpperCase();
      if (!/^[A-Z]$/.test(key)) key = String.fromCharCode(65 + optionIndex);
      const bodyNode = node.querySelector('app-format-html') || node.querySelector('.choice-content');
      let bodyHtml = bodyNode ? sanitizeRich(bodyNode.innerHTML, { flow: true }) : '';
      if (!bodyHtml) {
        const fallback = text.replace(new RegExp('^' + key + '\\s*[.、]?\\s*'), '');
        bodyHtml = esc(fallback);
      }
      const className = String(node.className || '');
      return {
        key,
        text,
        html: bodyHtml,
        correct: !!node.querySelector('.correct, .correctLost, .input-radio.correct, .input-radio.correctLost') ||
          /\bcorrect\b/.test(className),
        wrong: !!node.querySelector('.wrong, .input-radio.wrong') || /\bwrong\b/.test(className),
      };
    }).filter((option) => option.text || option.html);

    const answerPair = readAnswerPair(root);
    const checkedIndexes = readCheckedIndexes(root);
    const checkedKeys = checkedIndexes.map((i) => options[i] && options[i].key || String.fromCharCode(65 + i)).join('');
    const correctKeys = options.filter((option) => option.correct).map((option) => option.key).join('');
    const answer = answerPair.answer || correctKeys;
    const your = answerPair.your || checkedKeys;
    const analysisNode = pick(root, ['section[id^="section-solution"] .content', 'app-result-common .content', 'section[id^="section-reference"] app-format-html']);
    const multiple = !!root.querySelector(
      'app-choice-checkbox, li.choice-checkbox, .choice-checkbox-label input[type="checkbox"], ul.choice-radios > li input[type="checkbox"]'
    );
    return {
      num: clean(pick(root, ['.title-index', '.ti-index'])?.textContent || '') || String(index + 1),
      qkey: root.getAttribute('data-question-key') || '',
      originalStatus: globalThis.__FoxBiliAssistantModules?.questionSelector?.originalStatus?.(root) || 'unknown',
      sourceIndex: index,
      root,
      multiple,
      material: materialHtmlOf(root),
      stem,
      options,
      answer,
      your,
      analysis: analysisNode ? sanitizeRich(analysisNode.innerHTML) : '',
      wrong: answerPair.didWrong || options.some((option) => option.wrong),
    };
  }

  function scrape(roots) {
    return (roots || questionRoots()).map((root, index) => extractQuestion(root, index));
  }

  function sessionKey() {
    return SESSION_PREFIX + location.pathname + location.search;
  }

  function sessionKeysOf(questions) {
    return questions.map((q, index) => q.qkey || ('#' + index + ':' + q.num));
  }

  function readSession(questions) {
    try {
      const raw = localStorage.getItem(sessionKey());
      if (!raw) return null;
      const data = JSON.parse(raw);
      if (!data || data.v !== 1 || data.count !== questions.length) return null;
      if (!Array.isArray(data.picked) || data.picked.length !== questions.length) return null;
      if (!Array.isArray(data.keys) || data.keys.length !== questions.length) return null;
      const keys = sessionKeysOf(questions);
      if (keys.some((key, index) => key !== data.keys[index])) return null;
      return data;
    } catch (err) {
      return null;
    }
  }

  function saveSession() {
    if (!active || !active.ready || !active.questions) return;
    try {
      const picked = active.questions.map((q, index) => {
        if (Array.isArray(active.picked[index])) return active.picked[index].slice();
        return selectedIndexes(q, index);
      });
      const review = isSolutionPage() && active.review ? {
        on: !!active.review.on,
        range: active.review.range,
        entries: active.questions.map((q, index) => {
          const entry = active.review.entries[index] || {};
          const picks = normalizeReviewPicks(q, entry.picks);
          return { picks, judged: !!entry.judged && picks.length > 0 };
        }),
      } : null;
      localStorage.setItem(sessionKey(), JSON.stringify({
        v: 1,
        updatedAt: Date.now(),
        count: active.questions.length,
        keys: sessionKeysOf(active.questions),
        idx: active.idx,
        picked,
        boardOpen: !!active.boardOpen,
        draftOpen: !!active.draftOpen,
        collapsedMaterials: Array.from(active.collapsedMaterials || []),
        ...(review ? { review } : {}),
      }));
    } catch (err) { /* 本地存储不可用时，仅保留当前页面内的进度 */ }
  }

  function normalizeReviewPicks(q, list) {
    if (!q || !q.options || !Array.isArray(list)) return [];
    return Array.from(new Set(list.filter((value) => (
      Number.isInteger(value) && value >= 0 && value < q.options.length
    )))).sort((a, b) => a - b);
  }

  function emptyReviewEntry() {
    return { picks: [], judged: false };
  }

  function reviewActive() {
    return !!(active && active.review && active.review.on && isSolutionPage());
  }

  // 复盘只在视图层遮住官方判分；原题对象、原页选项与官方结果都不改动。
  function viewQuestion(raw, index) {
    if (!raw) return raw;
    if (!reviewActive()) return raw;
    const entry = (active.review.entries && active.review.entries[index]) || emptyReviewEntry();
    const picks = normalizeReviewPicks(raw, entry.picks);
    const judged = !!entry.judged && picks.length > 0;
    const view = Object.assign({}, raw, {
      __review: true,
      __reviewJudged: judged,
      __reviewPicks: picks,
      your: lettersOf(raw, picks),
    });
    if (!judged) {
      view.answer = '';
      view.analysis = '';
      view.wrong = false;
      view.options = (raw.options || []).map((option) => (
        Object.assign({}, option, { correct: false, wrong: false })
      ));
      return view;
    }
    const answerLetters = clean(raw.answer).toUpperCase().replace(/[^A-Z]/g, '');
    view.options = (raw.options || []).map((option, optionIndex) => {
      const key = String(option.key || String.fromCharCode(65 + optionIndex)).toUpperCase();
      const correct = answerLetters ? answerLetters.indexOf(key) >= 0 : !!option.correct;
      return Object.assign({}, option, {
        correct,
        wrong: picks.indexOf(optionIndex) >= 0 && !correct,
      });
    });
    return view;
  }

  function selectedIndexes(q, index) {
    if (!q) return [];
    if (q.__review) return normalizeReviewPicks(q, q.__reviewPicks);
    const letters = clean(q.your).toUpperCase().replace(/[^A-Z]/g, '');
    if (letters) {
      const indexes = [];
      q.options.forEach((option, optionIndex) => {
        const key = String(option.key || String.fromCharCode(65 + optionIndex)).toUpperCase();
        if (letters.indexOf(key) >= 0) indexes.push(optionIndex);
      });
      if (indexes.length) return indexes;
    }
    const list = active && active.picked ? active.picked[index] : null;
    if (!Array.isArray(list)) return [];
    return Array.from(new Set(list.filter((value) => (
      Number.isInteger(value) && value >= 0 && value < q.options.length
    )))).sort((a, b) => a - b);
  }

  function lettersOf(q, indexes) {
    return indexes.map((index) => q.options[index]?.key || String.fromCharCode(65 + index)).join('');
  }

  function answerStatus(q, index) {
    if (!q) return 'todo';
    const picked = selectedIndexes(q, index);
    const your = clean(q.your).toUpperCase().replace(/[^A-Z]/g, '');
    const answer = clean(q.answer).toUpperCase().replace(/[^A-Z]/g, '');
    if (q.__review) {
      if (!q.__reviewJudged) return 'todo';
      const mine = (your || lettersOf(q, picked).toUpperCase()).split('').sort().join('');
      const expected = answer.split('').sort().join('');
      if (expected) return mine === expected ? 'ok' : 'bad';
      return 'done';
    }
    if (isSolutionPage()) {
      if (q.originalStatus === 'correct') return 'ok';
      if (q.originalStatus === 'wrong') return 'bad';
      if (q.originalStatus === 'unanswered') return 'todo';
    }
    if (picked.length || your) {
      if (answer) return (your || lettersOf(q, picked).toUpperCase()) === answer ? 'ok' : 'bad';
      return 'done';
    }
    if (q.wrong) return 'bad';
    return 'todo';
  }

  function answeredCount() {
    if (!active) return 0;
    return reviewIndexes().filter(index => (
      answerStatus(viewQuestion(active.questions[index], index), index) !== 'todo'
    )).length;
  }

  function nativeTimerText() {
    const box = document.querySelector('app-timer .timer-container, app-timer');
    if (!box) return '';
    const match = clean(box.textContent || '').match(/\d{1,3}:\d{2}(?::\d{2})?/);
    return match ? match[0] : '';
  }

  function nativeTimerControl() {
    const box = document.querySelector('app-timer .timer-container, app-timer');
    if (!box) return null;
    // 粉笔原有暂停/继续是同一颗按钮，常见类名为 continue-btn；也兼容图标或按钮 class 带 pause/play 的版本。
    const legacy = box.querySelector('.continue-btn');
    if (legacy) return legacy.closest('button, [role="button"], a') || legacy;
    const buttons = Array.from(box.querySelectorAll('button, [role="button"], a'));
    return buttons.find((button) => /暂停|继续|pause|play|resume/i.test([
      typeof button.className === 'string' ? button.className : button.getAttribute('class'),
      button.getAttribute('aria-label'), button.getAttribute('title'), button.textContent,
    ].join(' '))) || (buttons.length === 1 ? buttons[0] : null);
  }

  function nativeTimerPaused(control) {
    if (!control) return null;
    const box = control.closest('app-timer') || document.querySelector('app-timer .timer-container, app-timer');
    const legacy = box && box.querySelector('.continue-btn');
    if (legacy) {
      // 实测粉笔运行中在 .continue-btn 内渲染 svg.stop-svg（暂停图标）；暂停后该图标移除。
      if (legacy.querySelector('.stop-svg, [class*="pause"], [class*="stop"]')) return false;
      if (legacy.querySelector('[class*="play"]')) return true;
      if (!legacy.querySelector('svg')) return true;
    }
    const hint = [control.getAttribute('aria-label'), control.getAttribute('title'), control.textContent].join(' ');
    if (/已暂停|继续|恢复|resume|paused/i.test(hint)) return true;
    if (/暂停|pause|running|正在计时/i.test(hint)) return false;
    return null;
  }

  function syncTimerUi() {
    if (!active) return;
    const timer = active.root.querySelector('[data-efp-timer]');
    if (!timer) return;
    const paused = !!active.timerPaused;
    const action = paused ? '继续计时' : '暂停计时';
    timer.classList.toggle('paused', paused);
    timer.title = paused ? '计时已暂停，点击继续' : '粉笔原页计时，点击暂停';
    const label = timer.querySelector('.efp-timer-label');
    if (label) label.textContent = paused ? '已暂停' : '耗时';
    const button = timer.querySelector('.efp-timer-toggle');
    if (!button) return;
    button.title = action;
    button.setAttribute('aria-label', action);
    button.setAttribute('aria-pressed', String(paused));
    button.innerHTML = draftIcon(paused ? 'play' : 'pause');
  }

  function updateElapsed() {
    if (!active) return;
    const text = nativeTimerText();
    if (text) active.elapsed = text;
    const node = active.root.querySelector('[data-efp-timer-value]');
    if (node) node.textContent = active.elapsed || '--:--';
  }

  function toggleTimer() {
    if (!active || !active.ready) return;
    const control = nativeTimerControl();
    if (!control) {
      notice('原页没有可暂停的计时');
      return;
    }
    if (control.disabled || control.getAttribute('aria-disabled') === 'true') {
      notice('当前无法控制原页计时');
      return;
    }
    try {
      control.click();
    } catch (err) {
      notice('原页计时控制失败');
      return;
    }
    timerPaused = !active.timerPaused;
    active.timerPaused = timerPaused;
    updateElapsed();
    syncTimerUi();
    notice(timerPaused ? '计时已暂停' : '计时已继续');
  }

  // 草稿纸按题目隔离；题号、题型或页面顺序变化时，优先使用粉笔稳定的题目键。
  function paperId() {
    const exam = location.pathname.match(/^\/ti\/exam\/(?:exercise|solution)\/([^/]+)/);
    if (exam) return hashString([location.host, 'exam', exam[1]].join('|'));
    return hashString([location.host, location.pathname, location.search].join('|'));
  }

  function legacyPaperIds() {
    const paths = ['exercise','solution'].map(mode => location.pathname.replace(/^\/ti\/exam\/(exercise|solution)\//, '/ti/exam/' + mode + '/'));
    const searches = [location.search, ''];
    if (/^\/ti\/exam\/(exercise|solution)\//.test(location.pathname)) {
      const params = new URLSearchParams(location.search);
      const pair = new URLSearchParams();
      for (const k of ['routecs', 'examcatid']) if (params.has(k)) pair.set(k, params.get(k));
      if (pair.toString()) searches.push('?' + pair);
      // 旧行测练习链接的固定参数，解析页跳转时可能已丢失。
      searches.push('?routecs=xingce&examcatid=1000343');
    }
    return [...new Set(paths.flatMap(path => searches.map(search => hashString([location.host,path,search].join('|')))))];
  }

  function questionDraftKey(q) {
    if (!q) return '';
    const identity = q.qkey
      ? 'key|' + q.qkey
      : 'content|' + [q.num, q.stem, q.options.map((option) => option.key + ':' + option.text).join('|')].join('|');
    const paper = active?.paper || paperId();
    return DRAFT_PREFIX + paper + (active?.draftNamespace || '') + ':question:' + hashString(identity);
  }

  // 材料的折叠状态仍按材料内容单独记忆。
  function materialDraftKey(q) {
    if (!q || !q.material) return '';
    return DRAFT_PREFIX + paperId() + ':material:' + hashString('material|' + q.material);
  }

  function currentDraftScope() {
    if (!active || !active.ready) return null;
    return { kind: 'question', key: questionDraftKey(active.questions[active.idx]) };
  }

  function loadDraftBrush() {
    const fallback = {
      color: DRAFT_COLORS[0][0],
      penSize: DRAFT_SIZES[1][0],
      eraserSize: DRAFT_SIZES[1][0],
    };
    try {
      const raw = JSON.parse(localStorage.getItem(DRAFT_BRUSH_KEY) || 'null');
      if (!raw) return fallback;
      const validSize = (value) => DRAFT_SIZES.some((item) => item[0] === value);
      // 旧版只有 size 一个字段；升级时把它迁移到笔尖和橡皮两个独立档位。
      const legacy = validSize(raw.size) ? raw.size : '';
      return {
        color: DRAFT_COLORS.some((item) => item[0] === raw.color) ? raw.color : fallback.color,
        penSize: validSize(raw.penSize) ? raw.penSize : (legacy || fallback.penSize),
        eraserSize: validSize(raw.eraserSize) ? raw.eraserSize : (legacy || fallback.eraserSize),
      };
    } catch (err) {
      return fallback;
    }
  }

  function saveDraftBrush() {
    if (!active) return;
    try {
      localStorage.setItem(DRAFT_BRUSH_KEY, JSON.stringify(active.draftBrush));
    } catch (err) { /* 笔刷配置不是关键数据，存储失败时继续使用当前选择 */ }
  }

  function loadLetterBoxPos() {
    try {
      const raw = JSON.parse(localStorage.getItem(LBOX_POS_KEY) || 'null');
      if (raw && Number.isFinite(raw.x) && Number.isFinite(raw.y)) {
        return { x: Math.round(raw.x), y: Math.round(raw.y) };
      }
    } catch (err) { /* 位置只是使用偏好，损坏时回到默认位置 */ }
    return null;
  }

  function saveLetterBoxPos(pos) {
    if (!pos || !Number.isFinite(pos.x) || !Number.isFinite(pos.y)) return;
    try {
      localStorage.setItem(LBOX_POS_KEY, JSON.stringify({ x: Math.round(pos.x), y: Math.round(pos.y) }));
    } catch (err) { /* 记录不到位置不影响作答 */ }
  }

  function draftSizeInfo(name) {
    return DRAFT_SIZES.find((item) => item[0] === name) || DRAFT_SIZES[1];
  }

  // 橡皮擦轮廓跟着实际落笔直径走，避免大橡皮擦下去才发现范围超出预期。
  function draftCursorCss() {
    if (!active) return '';
    // 橡皮擦由画布上的可见圆形轮廓实时显示实际直径，不再只靠鼠标 SVG 指针。
    if (active.draftErasing) return 'none';
    const size = draftSizeInfo(active.draftBrush.penSize);
    const diameter = Math.max(14, Math.min(40, Math.round(size[2] * 5 + 8)));
    const radius = diameter / 2;
    const stroke = active.draftBrush.color;
    const fill = 'none';
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="' + diameter + '" height="' + diameter +
      '" viewBox="0 0 ' + diameter + ' ' + diameter + '"><circle cx="' + radius + '" cy="' + radius +
      '" r="' + Math.max(1, radius - 1) + '" fill="' + fill + '" stroke="' + stroke +
      '" stroke-width="1.25"/></svg>';
    return 'url("data:image/svg+xml,' + encodeURIComponent(svg) + '") ' + radius + ' ' + radius + ', ' +
      'crosshair';
  }

  function sanitizeDraftRecord(raw) {
    if (!raw || !Array.isArray(raw.strokes)) return [];
    const out = [];
    raw.strokes.forEach((stroke) => {
      if (!stroke || typeof stroke !== 'object') return;
      if (stroke.type === 'clear') {
        out.push({ type: 'clear' });
        return;
      }
      if ((stroke.type !== 'ink' && stroke.type !== 'erase') || !Array.isArray(stroke.pts)) return;
      const pts = [];
      for (let i = 0; i < stroke.pts.length && pts.length < DRAFT_MAX_POINTS; i++) {
        const point = stroke.pts[i];
        if (!Array.isArray(point) || point.length < 2) continue;
        const x = Number(point[0]);
        const y = Number(point[1]);
        if (Number.isFinite(x) && Number.isFinite(y)) pts.push([x, y]);
      }
      if (!pts.length) return;
      const width = Number(stroke.width);
      out.push({
        type: stroke.type,
        anchor: Number.isFinite(stroke.anchor) ? stroke.anchor : undefined,
        color: /^#[0-9a-f]{6}$/i.test(String(stroke.color)) ? String(stroke.color) : DRAFT_COLORS[0][0],
        width: Number.isFinite(width) ? Math.min(64, Math.max(0.5, width)) : DRAFT_SIZES[1][2],
        pts,
      });
    });
    return out.slice(-DRAFT_MAX_STROKES);
  }

  // 旧版把整场练习画在同一张纸上。升级后只把这幅画迁到本次首先打开的那道题，绝不复刻到所有题。
  function migrateSharedPaperDraft(key) {
    try {
      if (key.includes(':account:')) return;
      if (localStorage.getItem(key) !== null) return;
      const ids = legacyPaperIds();
      const suffix = key.slice(key.indexOf(':question:'));
      for (const id of ids) {
        const old = localStorage.getItem(DRAFT_PREFIX + id + suffix);
        if (!old) continue;
        try {
          const raw = JSON.parse(old);
          if (!Array.isArray(raw?.strokes)) continue;
          localStorage.setItem(key, JSON.stringify({v:3, strokes:sanitizeDraftRecord(raw), updatedAt:raw.updatedAt}));
          return;
        } catch (err) { /* 尝试下一条旧记录 */ }
      }
      for (const id of ids) {
        const marker = DRAFT_PREFIX + id + ':question-migrated';
        if (localStorage.getItem(marker) !== null) continue;
        const strokes = sanitizeDraftRecord(JSON.parse(localStorage.getItem(DRAFT_PREFIX + id + ':paper') || 'null'));
        if (!strokes.length) continue;
        localStorage.setItem(key, JSON.stringify({v:3, strokes, updatedAt:Date.now()}));
        localStorage.setItem(marker, '1');
        return;
      }
    } catch (err) { /* 旧草稿损坏或存储不可用时，按空白草稿开始 */ }
  }

  function draftRevision(data) {
    return data ? data.rev || 'legacy:' + hashString(JSON.stringify(data)) : null;
  }

  function getDraftRecord(key) {
    let record = active.draftCache.get(key);
    if (record) return record;
    migrateSharedPaperDraft(key);
    let strokes = [], revision = null;
    try {
      const data = JSON.parse(localStorage.getItem(key));
      revision = draftRevision(data);
      if (data) strokes = sanitizeDraftRecord(data);
    } catch (err) { strokes = []; }
    record = { strokes, at: strokes.length, revision };
    active.draftCache.set(key, record);
    return record;
  }

  function draftOwner(config) {
    return config?.draftSync && config.url && config.username
      ? hashString(JSON.stringify([config.url, config.directory, config.username])) : '';
  }

  function bindDraftAccount(session, config) {
    session.draftOwner = draftOwner(config);
    const prefix = DRAFT_PREFIX + session.paper;
    // 首次启用沿用原本地记录。切换账号后使用独立空间，关闭同步仍能离线访问。
    try {
      const first = localStorage.getItem(prefix + ':first-owner');
      const owner = session.draftOwner || (first && draftOwner({...config, draftSync:true})) || localStorage.getItem(prefix + ':last-owner');
      if (owner && !first) localStorage.setItem(prefix + ':first-owner', owner);
      if (owner) localStorage.setItem(prefix + ':last-owner', owner);
      session.draftNamespace = first && owner !== first ? ':account:' + owner : '';
    } catch (err) {
      session.draftOwner = '';
      session.syncMessage = '本地存储不可用，暂停同步';
    }
  }

  function queueDraftSync(delay = 2500) {
    if (!active?.draftOwner) return;
    // 停笔只保留本地记录；同步由退出流程或显式手动入口触发。
    active.draftSyncPending = true;
  }

  function cloudStrokes(record) {
    const strokes = sanitizeDraftRecord(record);
    // 清空前的撤销历史只留在本机。
    return strokes.slice(strokes.map(s => s.type).lastIndexOf('clear') + 1);
  }

  async function syncDraftPaper() {
    const session = active;
    const dav = globalThis.__FoxBiliAssistantModules?.webdav;
    if (!session || !dav) return;
    const cfg = dav.getConfig(true);
    const owner = draftOwner(cfg);
    if (!owner || owner !== session.draftOwner) return;
    const paper = session.paper;
    const isCurrent = () => active === session && paper === paperId() && owner === draftOwner(dav.getConfig(true));
    if (!isCurrent()) return;
    if (session.syncing || session.draftPointer || session.draftDirty.size) return queueDraftSync();
    session.syncing = true;
    const file = `focus-${owner}-${paper}.json`;
    try {
      for (let attempt = 0; attempt < 2; attempt++) {
        const res = await dav.readFile(cfg, file);
        if (!isCurrent()) return;
        if (session.draftPointer || session.draftDirty.size) return queueDraftSync();
        const doc = res.exists ? JSON.parse(res.text) : {v:1, paper, questions:{}};
        if (doc?.v !== 1 || doc.paper !== paper || !doc.questions || typeof doc.questions !== 'object' || Array.isArray(doc.questions)) throw Error();
        const pending = new Map();
        let conflict = false;
        for (const q of session.questions) {
          const key = questionDraftKey(q);
          const cached = session.draftCache.get(key);
          if (cached?.conflictKey) continue;
          const id = key.split(':').pop();
          const remote = doc.questions[id];
          if (remote !== undefined && (!remote || typeof remote.rev !== 'string' || !/^[\w-]{1,80}$/.test(remote.rev) || !Array.isArray(remote.strokes) || sanitizeDraftRecord(remote).length !== remote.strokes.length)) throw Error();
          migrateSharedPaperDraft(key);
          const text = localStorage.getItem(key);
          if (!text && !remote) continue;
          const local = text ? JSON.parse(text) : null;
          if (local && (!Array.isArray(local.strokes) || (local.owner && local.owner !== owner))) continue;
          if (local && !local.owner) {
            const revision = draftRevision(local);
            local.owner = owner;
            local.rev = crypto.randomUUID();
            localStorage.setItem(key, JSON.stringify(local));
            if (cached?.revision === revision) cached.revision = local.rev;
          }
          if (remote && local?.upload === remote.rev) {
            local.base = remote.rev;
            delete local.upload;
            localStorage.setItem(key, JSON.stringify(local));
          }
          if (remote && (!local || (local.rev === local.base && remote.rev !== local.rev))) {
            const strokes = cloudStrokes(remote);
            localStorage.setItem(key, JSON.stringify({v:3, owner, rev:remote.rev, base:remote.rev, strokes, updatedAt:Date.now()}));
            const record = session.draftCache.get(key);
            if (record) {
              Object.assign(record, { strokes, at:strokes.length, revision:remote.rev });
              session.draftLayers.filter(layer => layer.key === key).forEach(replayDraftLayer);
            }
          } else if (remote && remote.rev === local.rev) {
            if (local.base !== local.rev) localStorage.setItem(key, JSON.stringify({...local, base:local.rev}));
          } else if (remote && remote.rev !== local.base) {
            localStorage.setItem(`${key}:conflict:${owner}:${remote.rev}`, JSON.stringify(remote));
            conflict = true;
          } else {
            doc.questions[id] = {rev:local.rev, strokes:cloudStrokes(local)};
            pending.set(key, local.rev);
          }
        }
        session.syncMessage = conflict ? '草稿冲突：已保留本地和远端副本' : '';
        if (!pending.size) return;
        if (res.exists && (!res.etag || /^W\//i.test(res.etag))) throw Error();
        // 持久化正在上传的版本；请求返回前继续写、关闭或断网也能识别自己的上一版。
        for (const [key, rev] of pending) {
          const current = JSON.parse(localStorage.getItem(key));
          if (current?.rev !== rev || current.owner !== owner) return queueDraftSync();
          localStorage.setItem(key, JSON.stringify({...current, upload:rev}));
        }
        const result = await dav.writeFile(cfg, file, JSON.stringify(doc), {exists:res.exists, etag:res.etag, isCurrent});
        if (!isCurrent()) return;
        if (result.status === 412 && !attempt) continue;
        if (!result.ok) throw Error();
        for (const [key, rev] of pending) {
          const latest = JSON.parse(localStorage.getItem(key));
          if (latest?.owner === owner && latest.upload === rev) {
            delete latest.upload;
            localStorage.setItem(key, JSON.stringify({...latest, base:rev}));
            if (latest.rev !== rev) queueDraftSync();
          }
        }
        return;
      }
    } catch (err) {
      if (isCurrent()) {
        session.syncMessage = '草稿同步待重试';
        queueDraftSync(60000);
      }
    } finally {
      session.syncing = false;
      if (active === session && !session.draftPointer && session.status === 'ready') syncDraftControls();
    }
  }

  function persistDraftRecord(key) {
    if (!active) return;
    const record = active.draftCache.get(key);
    if (!record) return;
    // 只落盘当前有效笔迹，避免刷新后把已撤销的笔画又恢复出来。
    const visible = record.strokes.slice(0, record.at);
    try {
      // v3：横坐标按画纸宽度取比例、纵坐标取画纸内像素；每道题独立保存。
      const previous = JSON.parse(localStorage.getItem(key) || 'null');
      const owner = previous?.owner || active.draftOwner;
      const rev = crypto.randomUUID();
      const data = { v:3, strokes:visible, updatedAt:Date.now(), rev };
      // 另一标签已保存：旧画布不能借用新版本的同步基线。
      if (record.conflictKey || record.revision !== draftRevision(previous)) {
        record.conflictKey ||= `${key}:conflict:local:${rev}`;
        localStorage.setItem(record.conflictKey, JSON.stringify(data));
        active.localConflict = '其他标签已修改草稿，本页笔迹另存为本地副本';
      } else {
        if (owner) Object.assign(data, {owner, base:previous?.base, upload:previous?.upload});
        localStorage.setItem(key, JSON.stringify(data));
        record.revision = rev;
        queueDraftSync();
      }
      active.draftDirty.delete(key);
      active.failedDraftKeys?.delete(key);
      active.draftSaveError = !!active.failedDraftKeys?.size;
    } catch (err) {
      active.draftDirty.add(key);
      (active.failedDraftKeys ||= new Set()).add(key);
      active.draftSaveError = true;
      const session = active;
      clearTimeout(session.draftSaveTimers.get(key));
      session.draftSaveTimers.set(key, setTimeout(() => {
        if (session === active) scheduleDraftSave({key});
      }, 30000));
    }
    syncDraftControls();
  }

  function flushDraftSaves() {
    if (!active) return;
    active.draftSaveTimers.forEach((timer) => clearTimeout(timer));
    active.draftSaveTimers.clear();
    const keys = Array.from(active.draftDirty);
    keys.forEach(persistDraftRecord);
  }

  function persistNow() {
    if (!active) return;
    try { saveSession(); } catch (err) { /* 忽略 */ }
    try { flushDraftSaves(); } catch (err) { /* 忽略 */ }
  }

  function compareDraftRemote(sessionSnapshot) {
    const snapshot = sessionSnapshot || active;
    if (!snapshot) return { status: 'clean', local: null, remote: null };
    const local = snapshot.local || snapshot.draft || null;
    const remote = snapshot.remote || null;
    if (!local && !remote) return { status: 'clean', local, remote };
    if (!remote) return { status: 'upload', local, remote };
    if (!local) return { status: 'download', local, remote };
    if (local.rev && remote.rev === local.rev) return { status: 'clean', local, remote };
    if (local.base && remote.rev === local.base) return { status: 'upload', local, remote };
    return { status: 'conflict', local, remote };
  }

  function applyDraftSyncChoice(snapshot, choice) {
    const result = compareDraftRemote(snapshot);
    if (choice === 'cancel') return { ok: false, cancelled: true, ...result };
    if (choice !== 'local' && choice !== 'remote') return { ok: false, ...result };
    if (choice === 'local' && result.local && result.remote) {
      result.remote.rev = result.local.rev;
      result.remote.strokes = result.local.strokes;
    } else if (choice === 'remote' && result.remote && result.local) {
      result.local.rev = result.remote.rev;
      result.local.base = result.remote.rev;
      result.local.strokes = result.remote.strokes;
    }
    return { ok: true, choice, ...compareDraftRemote(snapshot) };
  }

  async function syncDraftOnExit(session) {
    if (!session) return { ok: false, conflict: false, message: '没有可同步的草稿' };
    if (active === session) {
      try { flushDraftSaves(); } catch (err) { return { ok: false, conflict: false, message: '草稿本地保存失败' }; }
    }
    if (!session.draftOwner) return { ok: true, conflict: false, message: '未配置草稿同步' };
    try {
      await syncDraftPaper();
      return { ok: !session.syncMessage, conflict: /冲突/.test(session.syncMessage || ''), message: session.syncMessage || '草稿同步完成' };
    } catch (err) {
      return { ok: false, conflict: false, message: '草稿同步失败' };
    }
  }

  function scheduleDraftSave(layer) {
    if (!active || !layer) return;
    const {key} = layer;
    const current = active;
    const old = active.draftSaveTimers.get(key);
    if (old) clearTimeout(old);
    active.draftDirty.add(key);
    const save = () => {
      if (active !== current) return;
      if (active.draftPointer) return scheduleDraftSave({ key });
      active.draftSaveTimers.delete(key);
      persistDraftRecord(key);
    };
    active.draftSaveTimers.set(key, setTimeout(save, DRAFT_SAVE_DELAY));
  }

  function draftTarget() {
    if (!active || active.status !== 'ready') return null;
    const scope = currentDraftScope();
    if (!scope) return null;
    const layer = active.draftLayers.find((item) => item.key === scope.key) || null;
    return {
      kind: scope.kind,
      key: scope.key,
      layer,
      record: layer ? layer.record : getDraftRecord(scope.key),
    };
  }

  function hideEraserCursor() {
    if (!active) return;
    active.root.querySelectorAll('[data-efp-eraser-cursor].on').forEach((cursor) => cursor.classList.remove('on'));
  }

  function moveEraserCursor(layer, event, rect) {
    if (!active || !active.draftErasing || !active.draftOpen) return;
    const cursor = layer && layer.eraserCursor;
    if (!cursor) return;
    const p = draftPoint(layer, event, rect);
    if (!p) return;
    cursor.style.transform = `translate3d(${p[0] * layer.width}px,${p[1]}px,0) translate(-50%,-50%)`;
    cursor.classList.add('on');
  }

  function cancelClearConfirm(sync) {
    if (!active) return;
    if (active.clearConfirmTimer) {
      clearTimeout(active.clearConfirmTimer);
      active.timers.delete(active.clearConfirmTimer);
      active.clearConfirmTimer = 0;
    }
    if (!active.clearConfirm) return;
    active.clearConfirm = '';
    if (sync) syncDraftControls();
  }

  function armClearConfirm(target) {
    cancelClearConfirm(false);
    active.clearConfirm = target.key;
    active.clearConfirmTimer = later(() => {
      if (!active || active.clearConfirm !== target.key) return;
      active.clearConfirmTimer = 0;
      active.clearConfirm = '';
      syncDraftControls();
    }, 3500);
  }

  // 清空先用问号进入待确认态，3.5 秒内再次点击才清空；清空仍可撤销。
  function requestClearDraft() {
    const target = draftTarget();
    if (!target || target.record.at <= 0) return;
    if (active.clearConfirm === target.key) {
      cancelClearConfirm(false);
      clearDraft();
      notice('已清空草稿');
      return;
    }
    armClearConfirm(target);
    syncDraftControls();
  }

  function syncDraftControls() {
    if (!active) return;
    const root = active.root;
    const erasing = !!active.draftErasing;
    const mode = erasing ? 'erase' : 'pen';
    const app = root.querySelector('.efp-app');
    if (app) {
      app.classList.toggle('erasing', erasing);
      app.classList.toggle('draft-open', !!active.draftOpen);
    }
    root.querySelectorAll('[data-efp-draft-mode]').forEach((button) => {
      const on = button.getAttribute('data-efp-draft-mode') === mode;
      button.classList.toggle('on', on);
      button.setAttribute('aria-pressed', String(on));
    });
    root.querySelectorAll('[data-efp-draft-size]').forEach((button) => {
      const eraser = button.getAttribute('data-efp-size-kind') === 'eraser';
      const selected = eraser ? active.draftBrush.eraserSize : active.draftBrush.penSize;
      const on = button.getAttribute('data-efp-draft-size') === selected;
      button.classList.toggle('on', on);
      button.setAttribute('aria-pressed', String(on));
    });
    root.querySelectorAll('[data-efp-size-set]').forEach((set) => {
      const on = set.getAttribute('data-efp-size-set') === (erasing ? 'eraser' : 'pen');
      set.hidden = !on;
    });
    const colorGroup = root.querySelector('[data-efp-color-group]');
    if (colorGroup) colorGroup.hidden = erasing;
    root.querySelectorAll('[data-efp-draft-color]').forEach((button) => {
      const on = button.getAttribute('data-efp-draft-color') === active.draftBrush.color;
      button.classList.toggle('on', on && !erasing);
      button.setAttribute('aria-pressed', String(on && !erasing));
    });
    const current = draftTarget();
    root.querySelectorAll('[data-efp-draft-op]').forEach((button) => {
      const op = button.getAttribute('data-efp-draft-op');
      const at = current ? current.record.at : 0;
      const total = current ? current.record.strokes.length : 0;
      if (op === 'undo') button.disabled = !current || at <= 0;
      else if (op === 'redo') button.disabled = !current || at >= total;
      else if (op === 'clear') {
        const armed = !!current && active.clearConfirm === current.key;
        const hasInk = !!current && current.record.at > 0;
        button.classList.toggle('confirm', armed);
        button.title = armed
          ? '再点一次将清空整张草稿纸（3.5 秒内有效）'
          : (hasInk ? '清空整张草稿纸（点击后需要再次确认）' : '当前没有可清空的草稿');
        button.setAttribute('aria-label', armed ? '再点一次确认清空草稿' : '清空草稿');
        button.disabled = !hasInk;
      }
    });
    const diameter = draftSizeInfo(active.draftBrush.eraserSize)[3];
    active.draftLayers.forEach((item) => {
      item.canvas.classList.toggle('efp-draft-erasing', erasing);
      item.canvas.style.cursor = draftCursorCss();
      if (item.eraserCursor) {
        item.eraserCursor.style.width = diameter + 'px';
        item.eraserCursor.style.height = diameter + 'px';
      }
    });
    if (!erasing || !active.draftOpen) hideEraserCursor();
    const status = root.querySelector('[data-efp-draft-status]');
    if (status) status.textContent = active.draftSaveError ? '草稿保存失败：本地空间不足' : active.localConflict || active.syncMessage || '';
  }

  function commitDraftTarget(target) {
    if (!target) return;
    if (target.layer) replayDraftLayer(target.layer);
    if (target.layer && target.layer.key === target.key) scheduleDraftSave(target.layer);
    else persistDraftRecord(target.key);
    syncDraftControls();
  }

  function undoDraft() {
    const target = draftTarget();
    if (!target || target.record.at <= 0) return;
    cancelClearConfirm(false);
    target.record.at -= 1;
    commitDraftTarget(target);
  }

  function redoDraft() {
    const target = draftTarget();
    if (!target || target.record.at >= target.record.strokes.length) return;
    cancelClearConfirm(false);
    target.record.at += 1;
    commitDraftTarget(target);
  }

  function clearDraft() {
    const target = draftTarget();
    if (!target || target.record.at <= 0) return;
    cancelClearConfirm(false);
    target.record.strokes.length = target.record.at;
    target.record.strokes.push({ type: 'clear' });
    target.record.at = target.record.strokes.length;
    capDraftRecord(target.record);
    commitDraftTarget(target);
  }

  function findRoot(q) {
    const roots = questionRoots();
    if (!q) return null;
    if (q.qkey) {
      const byKey = roots.find((root) => root.getAttribute('data-question-key') === q.qkey);
      if (byKey) return byKey;
    }
    return roots[q.sourceIndex] || null;
  }

  function officialToolIn(root, kind) {
    return root && typeof root.querySelector === 'function' ? root.querySelector('li.' + kind + '.tool') : null;
  }

  function officialToolOn(tool) {
    return !!(tool && (tool.classList.contains('active') || tool.querySelector('.active')));
  }

  // 标记、收藏由粉笔原页维护；这里只找到当前题的原生按钮并回读它的真实状态。
  function officialToolFor(q, kind) {
    if (!q || (kind !== 'mark' && kind !== 'collect')) return null;
    const root = findRoot(q) || q.root;
    const local = officialToolIn(root, kind) || officialToolIn(q.root, kind);
    if (local) return local;
    // 有些页面的工具栏不在题目容器里，仍允许回退到题外的公共工具栏；
    // 但不能跨题借用：当前题缺少按钮时，其他题的按钮不属于它。
    const candidates = [...document.querySelectorAll('li.' + kind + '.tool')];
    if (!root) return candidates[0] || null;
    const otherRoots = questionRoots().filter((item) => item !== root);
    return candidates.find((tool) => !otherRoots.some((item) => item.contains(tool))) || null;
  }

  function officialAction(kind) {
    return OFFICIAL_ACTIONS.find((item) => item.kind === kind) || null;
  }

  function syncOfficialButtons() {
    if (!active || !active.ready) return;
    const q = active.questions[active.idx];
    if (!q) return;
    active.root.querySelectorAll('[data-efp-official-actions] [data-efp-act]').forEach((button) => {
      const meta = OFFICIAL_ACTIONS.find((item) => item.action === button.getAttribute('data-efp-act'));
      if (!meta) return;
      const tool = officialToolFor(q, meta.kind);
      const available = !!tool;
      const on = available && officialToolOn(tool);
      button.disabled = !available;
      button.classList.toggle('is-on', on);
      button.setAttribute('aria-pressed', String(on));
      button.setAttribute('title', available
        ? (on ? '取消' + meta.label : meta.label + '本题') + '（与粉笔原页同步）'
        : '当前页面没有可用的官方' + meta.label + '按钮');
      button.setAttribute('aria-label', available
        ? meta.label + '，当前' + (on ? '已' : '未') + meta.label + '，与原页同步'
        : meta.label + '，当前页面不可用');
    });
    syncCopyButton();
  }

  function copyModule() {
    try {
      const module = globalThis.__FoxBiliAssistantModules && globalThis.__FoxBiliAssistantModules.tiCopier;
      if (!module || typeof module.copyCurrentQuestion !== 'function') return null;
      if (typeof module.isEnabled === 'function' && !module.isEnabled()) return null;
      return module;
    } catch (err) {
      return null;
    }
  }

  function currentCopyContainer(q) {
    if (!q) return null;
    const root = findRoot(q) || q.root;
    if (!root || root.isConnected === false || typeof root.querySelector !== 'function') return null;
    if (typeof root.matches === 'function' && root.matches('div.ti-container')) return root;
    return root.querySelector('div.ti-container');
  }

  function isCopyingQuestion(q) {
    return !!(active && active.copying && q && active.copying.has(q));
  }

  function copyButtonText(busy) {
    return busy ? '复制中…' : '复制题目';
  }

  function syncCopyButton() {
    if (!active || !active.ready) return;
    const q = active.questions[active.idx];
    const button = active.root.querySelector('.efp-copy-btn');
    if (!button) return;
    const module = copyModule();
    const available = !!(module && q && currentCopyContainer(q));
    const busy = available && isCopyingQuestion(q);
    button.hidden = !module;
    button.disabled = !available || busy;
    button.classList.toggle('is-busy', busy);
    button.setAttribute('aria-busy', String(busy));
    button.setAttribute('aria-label', busy ? '正在复制题目' : '复制题目');
    button.setAttribute('title', !available
      ? '当前页面没有可复制的题目内容'
      : busy
        ? '正在生成题目图片…'
        : '复制题目（含图时复制为图片）');
    const label = button.querySelector('span');
    if (label) label.textContent = copyButtonText(busy);
  }

  async function copyFocusedQuestion() {
    if (!active || !active.ready) return;
    const owner = active;
    const q = owner.questions[owner.idx];
    const module = copyModule();
    if (!q) return;
    if (!module) {
      notice('复制题目功能未开启');
      syncOfficialButtons();
      return;
    }
    const container = currentCopyContainer(q);
    if (!container) {
      notice('当前页面没有可复制的题目内容');
      syncOfficialButtons();
      return;
    }
    if (!owner.copying) owner.copying = new Set();
    if (owner.copying.has(q)) return;
    owner.copying.add(q);
    syncOfficialButtons();
    const isCurrent = () => active === owner && owner.questions[owner.idx] === q;
    const notify = (message) => {
      if (isCurrent()) notice(message);
    };
    try {
      await module.copyCurrentQuestion(container, {
        notify,
        onError: (message) => {
          if (isCurrent()) notice(String(message || '复制题目失败').split('\n')[0]);
        },
      });
    } catch (err) {
      if (isCurrent()) {
        notice('复制题目失败：' + (err && err.message ? err.message : '请稍后重试'));
      }
    } finally {
      owner.copying.delete(q);
      if (active === owner) syncOfficialButtons();
    }
  }

  function toggleOfficial(kind) {
    if (!active || !active.ready) return;
    const q = active.questions[active.idx];
    const meta = officialAction(kind);
    if (!q || !meta) return;
    const tool = officialToolFor(q, kind);
    if (!tool) {
      syncOfficialButtons();
      notice('当前页面没有可用的官方' + meta.label + '按钮');
      return;
    }
    if (tool.disabled || tool.getAttribute('aria-disabled') === 'true') {
      syncOfficialButtons();
      notice('官方' + meta.label + '按钮当前不可用');
      return;
    }
    const before = officialToolOn(tool);
    const owner = active;
    try {
      tool.click();
    } catch (err) {
      notice('调用官方' + meta.label + '按钮失败');
      return;
    }
    let tries = 0;
    const readBack = () => {
      // 草稿纸、切题或关闭后原题已不在眼前，不再让迟到的回读弹到当前题上。
      if (active !== owner || owner.questions[owner.idx] !== q) return;
      syncOfficialButtons();
      const now = officialToolOn(officialToolFor(q, kind));
      if (now !== before) {
        const text = kind === 'mark'
          ? (now ? '已标记本题' : '已取消标记')
          : (now ? '已收藏本题' : '已取消收藏');
        notice(text + '，已与粉笔原页同步');
        return;
      }
      if (tries < OFFICIAL_SYNC_TRIES) {
        tries += 1;
        later(readBack, OFFICIAL_SYNC_INTERVAL);
      }
    };
    readBack();
  }

  function later(fn, ms) {
    if (!active) return 0;
    const timer = setTimeout(() => {
      if (!active) return;
      active.timers.delete(timer);
      fn();
    }, ms);
    active.timers.add(timer);
    return timer;
  }

  function notice(message) {
    if (!active) return;
    active.notice = String(message || '');
    syncNotice();
    if (active.noticeTimer) clearTimeout(active.noticeTimer);
    active.noticeTimer = later(() => {
      if (active) {
        active.notice = '';
        active.noticeTimer = 0;
        syncNotice();
      }
    }, 2400);
  }

  function syncNotice() {
    if (!active) return;
    const app = active.root.querySelector('.efp-app');
    if (!app) return;
    let toast = app.querySelector('[data-efp-toast]');
    if (!active.notice) {
      if (toast) toast.remove();
      return;
    }
    if (!toast) {
      toast = document.createElement('div');
      toast.className = 'efp-toast';
      toast.setAttribute('role', 'status');
      toast.setAttribute('data-efp-toast', '');
      app.appendChild(toast);
    }
    toast.textContent = active.notice;
  }

  function chooseOption(qi, oi) {
    if (!active || !active.ready) return;
    const q = active.questions[qi];
    if (!q || !q.options[oi]) return;
    if (reviewActive()) {
      if (!active.review.entries[qi]) active.review.entries[qi] = emptyReviewEntry();
      const entry = active.review.entries[qi];
      if (entry.judged) {
        notice('本题已判分，可点「重新开始」重做整套题');
        return;
      }
      const picks = normalizeReviewPicks(q, entry.picks);
      if (q.multiple) {
        const at = picks.indexOf(oi);
        if (at >= 0) picks.splice(at, 1);
        else picks.push(oi);
        entry.picks = normalizeReviewPicks(q, picks);
        entry.judged = false;
      } else {
        entry.picks = [oi];
        entry.judged = true;
      }
      saveSession();
      refreshQuestionState(qi);
      return;
    }
    if (clean(q.answer)) {
      notice('本题已有判分结果，不能修改答案');
      return;
    }
    if (q.wrong) {
      notice('本题已有判分结果，不能修改答案');
      return;
    }
    const root = findRoot(q);
    if (!root) {
      notice('原页题目未找到，无法作答');
      return;
    }
    const li = optionNodesOf(root)[oi];
    const label = li && (
      li.querySelector('label.choice-radio-label, label.choice-checkbox-label') ||
      li.querySelector('label') ||
      li
    );
    if (!label) {
      notice('未找到原页选项，请到原页作答');
      return;
    }
    q.root = root;
    label.click();
    const checked = readCheckedIndexes(root);
    const immediate = checked.length || q.multiple ? checked : [oi];
    active.picked[qi] = immediate;
    q.your = immediate.map((index) => q.options[index] && q.options[index].key || String.fromCharCode(65 + index)).join('');
    saveSession();
    refreshQuestionState(qi);
    readBack(qi, 0);
  }

  function submitReviewQuestion(qi) {
    if (!active || !active.ready || !reviewActive()) return;
    const q = active.questions[qi];
    const entry = active.review.entries[qi];
    if (!q || !q.multiple || !entry || entry.judged) return;
    const picks = normalizeReviewPicks(q, entry.picks);
    if (!picks.length) {
      notice('请先选择答案，再提交本题');
      return;
    }
    entry.picks = picks;
    entry.judged = true;
    saveSession();
    refreshQuestionState(qi);
  }

  function reviewIndexes(range = reviewActive() ? active.review.range : []) {
    return active.questions.map((_, i) => i).filter(i => !range?.length || range.includes(active.questions[i].originalStatus));
  }

  function adjacent(step) {
    const indexes = reviewIndexes();
    return indexes[indexes.indexOf(active.idx) + step];
  }

  function chooseReviewRange() {
    if (active.draftPointer || active.root.querySelector('.efp-range')) return;
    const dialog = document.createElement('dialog');
    dialog.className = 'efp-range';
    dialog.setAttribute('aria-label', '复盘重做范围');
    dialog.innerHTML = '<strong>复盘重做</strong>' + ['wrong','unanswered'].map(key =>
      '<label><input type="checkbox" value="' + key + '"' + (active.review.range?.includes(key) ? ' checked' : '') + '>' +
      (key === 'wrong' ? '错题' : '未做题') + ' · ' + reviewIndexes([key]).length + ' 题</label>').join('') +
      '<small>按原始交卷结果筛选，不勾选则重做全部</small><p></p><button type="button">取消</button>' +
      '<button type="button" class="efp-range-start">' + (reviewActive() ? '应用范围' : '开始重做') + '</button>';
    const start = dialog.querySelector('.efp-range-start');
    const values = () => Array.from(dialog.querySelectorAll(':checked'), input => input.value);
    dialog.onchange = () => {
      const count = reviewIndexes(values()).length;
      start.disabled = !count;
      dialog.querySelector('p').textContent = count ? '本次重做：' + count + ' / ' + active.questions.length + ' 题' : '没有符合条件的题目';
    };
    dialog.onchange();
    dialog.onclose = () => dialog.remove();
    dialog.querySelector('button').onclick = () => dialog.close();
    start.onclick = () => {
      const indexes = reviewIndexes(values());
      if (!indexes.length) return;
      active.review.range = values();
      active.review.on = true;
      if (!indexes.includes(active.idx)) active.idx = indexes[0];
      dialog.close();
      saveSession();
      render();
    };
    active.root.appendChild(dialog);
    dialog.showModal();
  }

  function toggleReview() {
    if (!active || !active.ready || !isSolutionPage()) return;
    if (!active.review) {
      active.review = { on: false, entries: active.questions.map(emptyReviewEntry) };
    }
    if (!active.review.on) return chooseReviewRange();
    active.review.on = false;
    saveSession();
    render();
    notice('已退出复盘，恢复原页判分结果');
  }

  function resetReview() {
    if (!active || !active.ready || !reviewActive()) return;
    reviewIndexes().forEach(i => { active.review.entries[i] = emptyReviewEntry(); });
    saveSession();
    render();
    notice('已清空复盘作答，重新开始');
  }

  function findNativeSubmit() {
    const nodes = [
      ...document.querySelectorAll('app-nav-header .submit-btn, .header-right .submit-btn'),
      ...document.querySelectorAll('button, a, [role="button"], input[type="button"], input[type="submit"]'),
    ];
    for (let i = 0; i < nodes.length; i++) {
      const el = nodes[i];
      if (!el.isConnected || el.disabled || el.getAttribute('aria-disabled') === 'true') continue;
      if (el.closest('#' + HOST_ID + ', dialog, [role="dialog"], [aria-modal="true"], [hidden], [inert]')) continue;
      const text = el.tagName === 'INPUT' ? el.value : (el.innerText || el.textContent || '');
      if (!/^(交卷|提交试卷)$/.test(clean(text))) continue;
      const style = window.getComputedStyle(el);
      if (style.display === 'none' || style.visibility === 'hidden' || style.pointerEvents === 'none') continue;
      const rect = el.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) continue;
      return el;
    }
    return null;
  }

  function submitExercise() {
    if (!active || !active.ready || !isExercisePage()) return;
    const total = active.questions.length;
    const answered = answeredCount();
    if (answered < total && !window.confirm('还有 ' + (total - answered) + ' 题未作答，确定交卷？')) return;
    const target = findNativeSubmit();
    if (!target) {
      notice('未找到原页交卷按钮，请退出专注模式后交卷');
      return;
    }
    const exerciseUrl = location.href;
    close();
    // 关闭后重新检查原页入口，不能点击旧题或确认弹窗。
    setTimeout(() => {
      if (isOpen() || location.href !== exerciseUrl) return;
      const native = findNativeSubmit();
      if (native && native.isConnected && !native.disabled) {
        native.click();
        return;
      }
      if (!isSolutionPage()) {
        open();
        setTimeout(() => {
          if (active) notice('未找到原页交卷按钮，请退出专注模式后交卷');
        }, 350);
      }
    }, 100);
  }

  function readBack(qi, tries) {
    if (!active || !active.ready) return;
    later(() => {
      if (!active || !active.ready) return;
      const q = active.questions[qi];
      if (!q) return;
      const root = findRoot(q);
      if (!root) {
        if (tries + 1 < READBACK_LIMIT) readBack(qi, tries + 1);
        return;
      }
      const fresh = extractQuestion(root, qi);
      const next = {
        answer: fresh.answer || q.answer,
        your: fresh.your || q.your,
        analysis: fresh.analysis || q.analysis,
        wrong: q.wrong || fresh.wrong,
        options: fresh.options,
      };
      const changed = JSON.stringify([
        next.answer, next.your, next.analysis, next.wrong,
        next.options.map((option) => [option.correct, option.wrong]),
      ]) !== JSON.stringify([
        q.answer, q.your, q.analysis, q.wrong,
        q.options.map((option) => [option.correct, option.wrong]),
      ]);
      Object.assign(q, fresh, next);
      const checked = readCheckedIndexes(root);
      if (fresh.your || checked.length) active.picked[qi] = checked;
      if (changed) {
        saveSession();
        refreshQuestionState(qi);
      }
      if (!q.analysis && tries + 1 < READBACK_LIMIT) readBack(qi, tries + 1);
    }, tries === 0 ? 220 : READBACK_INTERVAL);
  }

  function gotoQuestion(index, keepBoardScroll) {
    if (!active || !active.ready) return;
    if (!reviewIndexes().includes(index)) return;
    if (index === active.idx) {
      setJumpError('');
      if (keepBoardScroll) scrollBoardToCurrent(true);
      return;
    }
    if (active.draftPointer) return;
    setJumpError('');
    cancelClearConfirm(false);
    flushDraftSaves();
    const scroller = active.root.querySelector('.efp-scroll');
    if (!scroller) {
      active.idx = index;
      render();
      return;
    }
    const flow = scroller.querySelector('[data-efp-flow]');
    if (!flow) {
      active.idx = index;
      render();
      return;
    }
    const reading = flow.querySelector('[data-efp-reading]');
    if (!reading) {
      active.idx = index;
      render();
      return;
    }
    active.idx = index;
    active.resetScroll = true;
    // 草稿是每题独立的一层纸，进入下一题时总是自动展开，不继承上一题的收起状态。
    active.draftOpen = true;
    saveSession();
    // 只换题面区；透明草稿的 canvas 原地复用，切入该题自己的笔迹。
    reading.innerHTML = renderReading();
    scroller.scrollTop = 0;
    scroller.classList.remove('efp-page-enter');
    void scroller.offsetWidth;
    scroller.classList.add('efp-page-enter');
    active.resetScroll = false;
    if (!active.draftLayers.length) mountDraftLayers();
    else syncDraftSource();
    syncShell();
    scrollBoardToCurrent(true);
  }

  // 答题卡和草稿纸分别记忆开关；答题卡是覆盖层，只遮住右缘，不参与主区宽度计算。
  function setBoardOpen(next) {
    if (!active || !active.ready) return;
    next = !!next;
    if (active.boardOpen === next) return;
    cancelClearConfirm(false);
    active.boardOpen = next;
    setJumpError('');
    saveSession();
    syncShell();
    if (next) scrollBoardToCurrent(true);
  }

  function toggleBoard(force) {
    if (!active || !active.ready) return;
    setBoardOpen(typeof force === 'boolean' ? force : !active.boardOpen);
  }

  function closeBoard() {
    setBoardOpen(false);
  }

  // 草稿纸切换只改透明叠加层与顶栏工具的显隐，不重建画布，也不动各题自己的笔迹。
  function toggleDraft(force) {
    if (!active || !active.ready || active.draftPointer) return;
    const next = typeof force === 'boolean' ? force : !active.draftOpen;
    if (active.draftOpen === next) return;
    cancelClearConfirm(false);
    flushDraftSaves();
    active.draftOpen = next;
    setJumpError('');
    saveSession();
    syncShell();
    if (next) mountDraftLayers();
  }

  // 材料可收起，只隐藏阅读区里的材料；草稿按题目独立保存，折叠阅读不影响它。
  function toggleMaterial() {
    if (!active || !active.ready) return;
    const key = materialDraftKey(active.questions[active.idx]);
    if (!key) return;
    flushDraftSaves();
    if (active.collapsedMaterials.has(key)) active.collapsedMaterials.delete(key);
    else active.collapsedMaterials.add(key);
    saveSession();
    const scroller = active.root.querySelector('.efp-scroll');
    const flow = scroller && scroller.querySelector('[data-efp-flow]');
    if (!flow) {
      render();
      return;
    }
    const reading = flow.querySelector('[data-efp-reading]');
    if (!reading) {
      render();
      return;
    }
    const scrollTop = scroller.scrollTop;
    reading.innerHTML = renderReading();
    scroller.scrollTop = scrollTop;
    active.draftLayers.forEach(sizeDraftLayer);
    syncScrollThumb();
    syncShell();
  }

  function nextUnanswered() {
    if (!active || !active.ready || !active.questions.length) return;
    const indexes = reviewIndexes();
    const pos = indexes.indexOf(active.idx);
    for (let step = 1; step <= indexes.length; step++) {
      const index = indexes[(pos + step) % indexes.length];
      const q = viewQuestion(active.questions[index], index);
      if (answerStatus(q, index) === 'todo') {
        if (index === active.idx) return;
        gotoQuestion(index);
        return;
      }
    }
    notice('所有题目都已作答');
  }

  function renderRich(html, fallback) {
    return html || esc(fallback || '');
  }

  function renderResult(q, index) {
    const picks = selectedIndexes(q, index);
    if (q.__review && !q.__reviewJudged) return '';
    const yourKeys = clean(q.your).replace(/[^A-Za-z]/g, '').toUpperCase() || lettersOf(q, picks);
    const answerKeys = clean(q.answer).replace(/[^A-Za-z]/g, '').toUpperCase();
    if (!answerKeys && !yourKeys && !q.analysis && !q.wrong) return '';
    const status = answerStatus(q, index);
    let statusClass = 'done';
    let statusLabel = '已作答';
    if (status === 'ok') { statusClass = 'ok'; statusLabel = '回答正确'; }
    else if (status === 'bad') { statusClass = 'bad'; statusLabel = '回答错误'; }
    else if (status === 'todo' && q.originalStatus === 'unanswered') { statusClass = 'neutral'; statusLabel = '未作答'; }
    else if (!yourKeys && answerKeys) { statusClass = 'neutral'; statusLabel = '参考答案'; }
    return (
      '<section class="efp-result">' +
        '<div class="efp-result-head">' +
          '<span class="efp-status ' + statusClass + '">' + esc(statusLabel) + '</span>' +
          (answerKeys ? '<span class="efp-answer-item">正确答案 <b>' + esc(answerKeys) + '</b></span>' : '') +
          (yourKeys ? '<span class="efp-answer-item">你的答案 <b>' + esc(yourKeys) + '</b></span>' : '') +
        '</div>' +
        (q.analysis ? '<div class="efp-analysis efp-rich"><div class="efp-label">解析</div>' + q.analysis + '</div>' : '') +
      '</section>'
    );
  }

  function optionStateClass(base, option, selected) {
    const classes = [base];
    if (selected) classes.push('selected');
    if (option.correct) classes.push('correct');
    if (option.wrong) classes.push('wrong');
    return classes.join(' ');
  }

  function renderReviewSubmit(q, index, extraClass) {
    if (!q.__review || q.__reviewJudged || !q.multiple) return '';
    const readyToSubmit = selectedIndexes(q, index).length > 0;
    return (
      '<button type="button" class="efp-review-submit ' + extraClass + '" data-efp-act="review-submit" ' +
        'data-efp-qi="' + index + '" title="' + (readyToSubmit ? '确认所选答案并判分' : '选好答案后可提交判分') + '" ' +
        'aria-label="提交第 ' + esc(q.num) + ' 题并判分"' + (readyToSubmit ? '' : ' disabled') + '>' +
        '<svg class="efp-review-submit-icon" viewBox="0 0 16 16" aria-hidden="true" focusable="false">' +
          '<path d="M3.4 8.4l3 3 6.2-6.8" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>' +
        '</svg>' +
        '<span class="efp-review-submit-text">提交</span>' +
      '</button>'
    );
  }

  function renderOption(q, index, option, optionIndex, picks) {
    const selected = picks.indexOf(optionIndex) >= 0;
    return (
      '<div class="' + optionStateClass('efp-option', option, selected) + '" data-efp-option-row="' + optionIndex + '">' +
        '<span class="efp-option-key">' + esc(option.key) + '</span>' +
        '<span class="efp-option-body efp-rich">' + renderRich(option.html, option.text) + '</span>' +
      '</div>'
    );
  }

  // 作答或回读判分结果时只改受影响的选项、结果区、浮动选项和答题卡行，题面与草稿画布保持原样。
  function refreshQuestionState(qi) {
    if (!active) return;
    const raw = active.questions[qi];
    if (!raw) return;
    const q = viewQuestion(raw, qi);
    const picks = selectedIndexes(q, qi);
    const root = active.root;
    if (qi === active.idx) {
      root.querySelectorAll('.efp-question [data-efp-option-row]').forEach((row) => {
        const optionIndex = Number(row.getAttribute('data-efp-option-row'));
        const option = q.options[optionIndex];
        if (!option) return;
        row.className = optionStateClass('efp-option', option, picks.indexOf(optionIndex) >= 0);
      });
      const resultSlot = root.querySelector('[data-efp-result]');
      if (resultSlot) resultSlot.innerHTML = renderResult(q, qi);
      root.querySelectorAll('[data-efp-lbox] [data-efp-opt]').forEach((button) => {
        const optionIndex = Number(button.getAttribute('data-efp-opt'));
        const option = q.options[optionIndex];
        if (!option) return;
        const selected = picks.indexOf(optionIndex) >= 0;
        button.className = optionStateClass('efp-lbox-key', option, selected);
        button.setAttribute('aria-pressed', String(selected));
      });
      const lbox = root.querySelector('[data-efp-lbox]');
      const lboxSubmit = lbox && lbox.querySelector('.efp-lbox-submit');
      if (lboxSubmit) {
        if (q.__review && !q.__reviewJudged && q.multiple) {
          lboxSubmit.disabled = picks.length === 0;
          lboxSubmit.title = picks.length ? '确认所选答案并判分' : '选好答案后可提交判分';
        } else {
          lboxSubmit.remove();
          lbox.classList.remove('has-submit');
        }
      }
    }
    const row = root.querySelector('.efp-brow[data-efp-row="' + qi + '"]');
    if (row) {
      row.className = 'efp-brow' + (qi === active.idx ? ' current' : '') + ' ' + answerStatus(q, qi);
      const canSubmit = !!(q.__review && !q.__reviewJudged && q.multiple);
      row.classList.toggle('has-submit', canSubmit);
      const rowSubmit = row.querySelector('.efp-bubble-submit');
      if (rowSubmit) {
        if (canSubmit) {
          rowSubmit.disabled = picks.length === 0;
          rowSubmit.title = picks.length ? '确认所选答案并判分' : '选好答案后可提交判分';
        }
        else rowSubmit.remove();
      }
      row.querySelectorAll('.efp-bubble[data-efp-opt]').forEach((button) => {
        const optionIndex = Number(button.getAttribute('data-efp-opt'));
        const option = q.options[optionIndex];
        if (!option) return;
        const selected = picks.indexOf(optionIndex) >= 0;
        button.className = optionStateClass('efp-bubble', option, selected);
        button.setAttribute('aria-pressed', String(selected));
      });
    }
    syncAnsweredCounters();
  }

  function renderLetterBox() {
    if (!active || !active.ready || active.boardOpen) return '';
    const raw = active.questions[active.idx];
    const q = viewQuestion(raw, active.idx);
    if (!q || !q.options.length) return '';
    const picks = selectedIndexes(q, active.idx);
    const keys = q.options.map((option, optionIndex) => {
      const selected = picks.indexOf(optionIndex) >= 0;
      return (
        '<button type="button" class="' + optionStateClass('efp-lbox-key', option, selected) + '" ' +
          'data-efp-opt="' + optionIndex + '" data-efp-qi="' + active.idx + '" ' +
          'aria-label="第 ' + esc(q.num) + ' 题选择 ' + esc(option.key) + '" aria-pressed="' + selected + '">' +
          esc(option.key) +
        '</button>'
      );
    }).join('');
    const atStart = adjacent(-1) == null;
    const atEnd = adjacent(1) == null;
    const submit = renderReviewSubmit(q, active.idx, 'efp-lbox-submit');
    return (
      '<div class="efp-lbox' + (submit ? ' has-submit' : '') + '" data-efp-lbox role="group" aria-label="第 ' + esc(q.num) + ' 题快速选项">' +
        '<button type="button" class="efp-lbox-grip" data-efp-lbox-drag ' +
          'aria-label="拖动浮动选项栏" title="拖动浮动选项栏">⋮⋮</button>' +
        '<button type="button" class="efp-lbox-nav" data-efp-act="prev" aria-label="上一题" title="上一题"' +
          (atStart ? ' disabled' : '') + '>‹</button>' +
        '<div class="efp-lbox-keys">' + keys + '</div>' +
        submit +
        '<button type="button" class="efp-lbox-nav" data-efp-act="next" aria-label="下一题" title="下一题"' +
          (atEnd ? ' disabled' : '') + '>›</button>' +
      '</div>'
    );
  }

  function renderOfficialActions(q) {
    const buttons = OFFICIAL_ACTIONS.map((meta) => {
      const tool = officialToolFor(q, meta.kind);
      const available = !!tool;
      const on = available && officialToolOn(tool);
      const icon = meta.kind === 'mark'
        ? '<path d="M6 3.5v17"/><path class="efp-official-glyph" d="M6 4.5h11l-2.2 4 2.2 4H6z"/>'
        : '<path class="efp-official-glyph" d="M12 3.4l2.65 5.37 5.93.86-4.29 4.18 1.01 5.9L12 16.92l-5.3 2.79 1.01-5.9-4.29-4.18 5.93-.86z"/>';
      const title = available
        ? (on ? '取消' + meta.label : meta.label + '本题') + '（与粉笔原页同步）'
        : '当前页面没有可用的官方' + meta.label + '按钮';
      const aria = available
        ? meta.label + '，当前' + (on ? '已' : '未') + meta.label + '，与原页同步'
        : meta.label + '，当前页面不可用';
      return (
        '<button type="button" class="efp-official-btn' + (on ? ' is-on' : '') + '" ' +
          'data-efp-act="' + meta.action + '" aria-pressed="' + on + '" aria-label="' + esc(aria) + '" ' +
          'title="' + esc(title) + '"' + (available ? '' : ' disabled') + '>' +
          '<svg class="efp-official-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">' + icon + '</svg>' +
          '<span>' + meta.label + '</span>' +
        '</button>'
      );
    }).join('');
    return '<div class="efp-qactions" data-efp-official-actions="">' + buttons + renderCopyButton(q) + '</div>';
  }

  function renderCopyButton(q) {
    if (!copyModule()) return '';
    const available = !!currentCopyContainer(q);
    const busy = available && isCopyingQuestion(q);
    const title = !available
      ? '当前页面没有可复制的题目内容'
      : busy
        ? '正在生成题目图片…'
        : '复制题目（含图时复制为图片）';
    return (
      '<button type="button" class="efp-official-btn efp-copy-btn' + (busy ? ' is-busy' : '') + '" ' +
        'data-efp-act="copy-question" aria-label="' + (busy ? '正在复制题目' : '复制题目') + '" ' +
        'title="' + esc(title) + '" aria-busy="' + busy + '"' + (available && !busy ? '' : ' disabled') + '>' +
        '<svg class="efp-official-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">' +
          '<rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect>' +
          '<path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path>' +
        '</svg>' +
        '<span>' + copyButtonText(busy) + '</span>' +
      '</button>'
    );
  }

  function renderQuestion() {
    const raw = active.questions[active.idx];
    if (!raw) return '<div class="efp-empty">没有可显示的题目。</div>';
    const q = viewQuestion(raw, active.idx);
    const picks = selectedIndexes(q, active.idx);
    const materialKey = materialDraftKey(q);
    const materialCollapsed = !!materialKey && active.collapsedMaterials.has(materialKey);
    const material = q.material
      ? '<section class="efp-material' + (materialCollapsed ? ' is-collapsed' : '') + '" ' +
          'data-efp-material-key="' + esc(materialKey) + '">' +
          '<div class="efp-material-head">' +
            '<div class="efp-label">材料</div>' +
            '<button type="button" class="efp-material-toggle" data-efp-act="toggle-material" ' +
              'aria-expanded="' + !materialCollapsed + '">' + (materialCollapsed ? '展开材料' : '收起材料') + '</button>' +
          '</div>' +
          '<div class="efp-material-content" data-efp-material-content' + (materialCollapsed ? ' hidden' : '') + '>' +
            '<div class="efp-rich">' + q.material + '</div>' +
          '</div>' +
        '</section>'
      : '';
    const options = q.options.length
      ? '<div class="efp-options">' + q.options.map((option, optionIndex) => (
          renderOption(q, active.idx, option, optionIndex, picks)
        )).join('') + '</div>'
      : '<div class="efp-no-options">本题没有可作答选项，可查看下方参考答案。</div>';
    return (
      '<article class="efp-card' + (q.material ? ' has-material' : '') + '">' +
        material +
        '<div class="efp-question">' +
          '<div class="efp-qhead">' +
            '<span class="efp-num">' + esc(q.num) + '</span>' +
            (q.multiple ? '<span class="efp-badge">多选题</span>' : '') +
            renderOfficialActions(raw) +
          '</div>' +
          '<div class="efp-stem efp-rich">' + renderRich(q.stem, '（题干加载失败）') + '</div>' +
          options +
          '<div class="efp-result-slot" data-efp-result>' + renderResult(q, active.idx) + '</div>' +
        '</div>' +
      '</article>'
    );
  }

  function renderSizeButtons(kind) {
    const eraser = kind === 'eraser';
    const selected = eraser ? active.draftBrush.eraserSize : active.draftBrush.penSize;
    return DRAFT_SIZES.map(([name, label, penWidth, eraserWidth]) => {
      const on = selected === name;
      const value = eraser ? eraserWidth : penWidth;
      const word = eraser ? (DRAFT_ERASER_LABELS[name] || label) : label;
      const readable = eraser ? word + '橡皮擦，直径 ' + value + ' 像素' : word + '笔尖，线宽 ' + value + ' 像素';
      // 顶栏只放图标：用不同大小的圆点表示笔尖/橡皮档位，文字只留在 title 和 aria-label。
      const preview = eraser ? Math.round(eraserWidth * 0.45) : Math.max(5, Math.round(penWidth * 2.8));
      return (
        '<button type="button" class="efp-size-btn' + (on ? ' on' : '') + '" ' +
          'data-efp-draft-size="' + name + '" data-efp-size-kind="' + kind + '" ' +
          'aria-pressed="' + on + '" aria-label="' + readable + '" title="' + readable + '">' +
          '<span class="efp-size-dot ' + (eraser ? 'efp-size-eraser' : 'efp-size-pen') + '" aria-hidden="true" ' +
            'style="width:' + preview + 'px;height:' + preview + 'px"></span>' +
        '</button>'
      );
    }).join('');
  }

  function draftIcon(name) {
    const paths = {
      pen: '<path d="M4 20l4.2-1 10.6-10.6a2.2 2.2 0 0 0-3.1-3.1L5.1 15.8 4 20Z"/><path d="M14.5 6.5l3 3"/>',
      eraser: '<path d="M8.5 19H19"/><path d="M4.9 14.3l8.8-8.8a2 2 0 0 1 2.8 0l1.6 1.6a2 2 0 0 1 0 2.8L10.5 19H7.3l-2.4-2.4a1.6 1.6 0 0 1 0-2.3Z"/><path d="M9.7 9.5l5.3 5.3"/>',
      undo: '<path d="M9 7L4 12l5 5"/><path d="M4 12h9a6 6 0 0 1 6 6v1"/>',
      redo: '<path d="M15 7l5 5-5 5"/><path d="M20 12h-9a6 6 0 0 0-6 6v1"/>',
      trash: '<path d="M4 7h16"/><path d="M9 7V4.8h6V7"/><path d="M6.5 7l.9 12.2h9.2L17.5 7"/><path d="M10 11v4.5M14 11v4.5"/>',
      question: '<path d="M8.7 9.1a3.3 3.3 0 1 1 5.2 2.7c-1.1.8-1.9 1.4-1.9 2.8"/><path d="M12 17.4v.1"/>',
      pause: '<path d="M9 6.2v11.6M15 6.2v11.6"/>',
      play: '<path d="M8.4 5.4l10 6.6-10 6.6Z"/>',
    };
    return '<svg class="efp-svg" viewBox="0 0 24 24" aria-hidden="true" focusable="false">' + (paths[name] || '') + '</svg>';
  }

  function renderDraftTools() {
    const erasing = !!active.draftErasing;
    const colors = DRAFT_COLORS.map(([value, label]) => (
      '<button type="button" class="efp-tool-color' + (!erasing && active.draftBrush.color === value ? ' on' : '') + '" ' +
        'style="background:' + value + '" data-efp-draft-color="' + value + '" title="' + label + '" ' +
        'aria-label="' + label + '画笔" aria-pressed="' + (!erasing && active.draftBrush.color === value) + '"></button>'
    )).join('');
    return (
      '<div class="efp-draft-tools" data-efp-draft-tools role="toolbar" aria-label="草稿工具"' +
        (active.draftOpen ? '' : ' hidden') + '>' +
        '<div class="efp-tool-group efp-mode-group" role="group" aria-label="画笔或橡皮擦">' +
          '<button type="button" class="efp-tool-btn efp-mode-btn' + (!erasing ? ' on' : '') + '" ' +
            'data-efp-draft-mode="pen" aria-label="画笔" title="画笔" aria-pressed="' + !erasing + '">' +
            draftIcon('pen') + '</button>' +
          '<button type="button" class="efp-tool-btn efp-mode-btn' + (erasing ? ' on' : '') + '" ' +
            'data-efp-draft-mode="erase" aria-label="橡皮擦" title="橡皮擦" aria-pressed="' + erasing + '">' +
            draftIcon('eraser') + '</button>' +
        '</div>' +
        '<div class="efp-tool-group efp-color-group" data-efp-color-group role="group" aria-label="画笔颜色"' +
          (erasing ? ' hidden' : '') + '>' + colors + '</div>' +
        '<div class="efp-tool-group efp-size-group" role="group" aria-label="笔尖或橡皮大小">' +
          '<div class="efp-size-set" data-efp-size-set="pen"' + (erasing ? ' hidden' : '') + '>' +
            renderSizeButtons('pen') + '</div>' +
          '<div class="efp-size-set" data-efp-size-set="eraser"' + (erasing ? '' : ' hidden') + '>' +
            renderSizeButtons('eraser') + '</div>' +
        '</div>' +
        '<div class="efp-tool-group efp-op-group" role="group" aria-label="草稿编辑">' +
          '<button type="button" class="efp-tool-btn efp-op-btn" data-efp-draft-op="undo" aria-label="撤销" title="撤销">' +
            draftIcon('undo') + '</button>' +
          '<button type="button" class="efp-tool-btn efp-op-btn" data-efp-draft-op="redo" aria-label="重做" title="重做">' +
            draftIcon('redo') + '</button>' +
          '<button type="button" class="efp-tool-btn efp-op-btn efp-clear-btn" data-efp-draft-op="clear" ' +
            'aria-label="清空草稿" title="清空草稿">' +
            '<span class="efp-clear-idle">' + draftIcon('trash') + '</span>' +
            '<span class="efp-clear-confirm">' + draftIcon('question') + '</span>' +
          '</button>' +
        '</div>' +
      '</div>' +
      '<div class="efp-draft-status" data-efp-draft-status role="status" aria-live="polite"></div>'
    );
  }

  function capDraftRecord(record) {
    if (!record) return;
    while (record.strokes.length > DRAFT_MAX_STROKES) {
      record.strokes.shift();
      record.at = Math.max(0, record.at - 1);
    }
  }

  function paintDraftStroke(layer, stroke, start = 0) {
    const ctx = layer.ctx;
    if (!ctx || !stroke) return;
    if (stroke.type === 'clear') {
      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, layer.canvas.width, layer.canvas.height);
      ctx.restore();
      return;
    }
    const pts = stroke.pts;
    if (!pts || !pts.length) return;
    ctx.save();
    const dy = Number.isFinite(stroke.anchor) ? layer.anchor - stroke.anchor : 0;
    ctx.setTransform(layer.dpr, 0, 0, layer.dpr, 0, dy * layer.dpr);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.lineWidth = stroke.width;
    ctx.globalCompositeOperation = stroke.type === 'erase' ? 'destination-out' : 'source-over';
    ctx.strokeStyle = stroke.type === 'erase' ? '#000000' : stroke.color;
    ctx.fillStyle = stroke.type === 'erase' ? '#000000' : stroke.color;
    if (pts.length === 1) {
      ctx.beginPath();
      ctx.arc(pts[0][0] * layer.width, pts[0][1], Math.max(0.7, stroke.width / 2), 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.beginPath();
      ctx.moveTo(pts[start][0] * layer.width, pts[start][1]);
      for (let i = start + 1; i < pts.length; i++) {
        ctx.lineTo(pts[i][0] * layer.width, pts[i][1]);
      }
      ctx.stroke();
    }
    ctx.restore();
  }

  function replayDraftLayer(layer) {
    const ctx = layer && layer.ctx;
    if (!ctx) return;
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, layer.canvas.width, layer.canvas.height);
    ctx.restore();
    const record = layer.record;
    if (!record) return;
    for (let i = 0; i < record.at && i < record.strokes.length; i++) {
      paintDraftStroke(layer, record.strokes[i]);
    }
  }

  function sizeDraftLayer(layer) {
    if (!active || !layer || !active.draftOpen || !layer.canvas.isConnected) return;
    if (active.draftPointer && active.draftPointer.layer === layer) {
      layer.needsResize = true;
      return;
    }
    const host = layer.canvas.parentElement;
    if (!host) return;
    // 透明草稿纸放在题面滚动容器内，纵向覆盖 scrollHeight 的全部内容。
    // 先把上次撑开的高度收回视口高度，再读取题面自然高度；答题卡打开或关闭都不参与这段计算。
    const view = host.parentElement;
    const scroller = view && view.closest('.efp-scroll');
    if (!view || !scroller) return;
    const viewportHeight = Math.max(1, Math.round(scroller.clientHeight || 0));
    view.style.height = viewportHeight + 'px';
    let contentHeight = Math.max(viewportHeight, Math.ceil(scroller.scrollHeight || 0));
    view.style.height = contentHeight + 'px';
    const settledHeight = Math.max(viewportHeight, Math.ceil(scroller.scrollHeight || 0));
    if (settledHeight !== contentHeight) {
      contentHeight = settledHeight;
      view.style.height = contentHeight + 'px';
    }
    const rect = view.getBoundingClientRect();
    const width = Math.max(1, Math.round(rect.width || host.clientWidth || 0));
    const height = Math.max(1, Math.round(rect.height || host.clientHeight || 0));
    const dpr = Math.min(Math.max(window.devicePixelRatio || 1, 1), 2,
      navigator.maxTouchPoints ? Math.sqrt(12000000 / (width * height)) : Infinity);
    const stem = scroller.querySelector('.efp-stem');
    const anchor = stem ? Math.round(stem.getBoundingClientRect().top - rect.top) : 0;
    const changed = layer.anchor !== anchor;
    layer.anchor = anchor;
    if (layer.width === width && layer.height === height && layer.dpr === dpr &&
        layer.canvas.width === Math.round(width * dpr) && layer.canvas.height === Math.round(height * dpr)) {
      if (changed) replayDraftLayer(layer);
      return;
    }
    layer.width = width;
    layer.height = height;
    layer.dpr = dpr;
    layer.canvas.width = Math.max(1, Math.round(width * dpr));
    layer.canvas.height = Math.max(1, Math.round(height * dpr));
    if (!layer.ctx && layer.canvas.getContext) {
      try { layer.ctx = layer.canvas.getContext('2d', { alpha:true, desynchronized:false }); } catch (err) { /* 兼容旧内核 */ }
      if (!layer.ctx) layer.ctx = layer.canvas.getContext('2d');
    }
    layer.needsResize = false;
    replayDraftLayer(layer);
    // 画布像素缓冲随滚动内容高度和宽度变化时原地重建并重放；纵坐标保留为内容绝对位置。
  }

  function draftPoint(layer, event, rect = layer.canvas.getBoundingClientRect()) {
    if (!rect.width || !rect.height) return null;
    return [
      Number(((event.clientX - rect.left) / rect.width).toFixed(4)),
      Number((event.clientY - rect.top).toFixed(2)),
    ];
  }

  function onDraftPointerDown(layer, event) {
    if (!active || !active.draftOpen || !active.ready || active.draftPointer) return;
    if (event.isPrimary === false) return;
    if (event.button !== undefined && event.button !== 0) return;
    const rect = layer.canvas.getBoundingClientRect();
    const point = draftPoint(layer, event, rect);
    if (!point) return;
    event.preventDefault();
    cancelClearConfirm(false);
    const record = layer.record;
    if (record.at < record.strokes.length) record.strokes.length = record.at;
    const size = draftSizeInfo(active.draftErasing ? active.draftBrush.eraserSize : active.draftBrush.penSize);
    const stroke = {
      type: active.draftErasing ? 'erase' : 'ink',
      color: active.draftBrush.color,
      width: active.draftErasing ? size[3] : size[2],
      pts: [point],
      anchor: point[1] >= layer.anchor ? layer.anchor : undefined,
    };
    record.strokes.push(stroke);
    record.at = record.strokes.length;
    capDraftRecord(record);
    active.draftPointer = { layer, pointerId: event.pointerId, stroke };
    active.draftDirty.add(layer.key);
    paintDraftStroke(layer, stroke);
    try { layer.canvas.setPointerCapture(event.pointerId); } catch (err) { /* 忽略 */ }
    moveEraserCursor(layer, event, rect);
  }

  function onDraftPointerMove(layer, event) {
    if (!active || !active.draftOpen) return;
    const pointer = active.draftPointer;
    if (!pointer && !active.draftErasing) return;
    const rect = layer.canvas.getBoundingClientRect();
    if (active.draftErasing) moveEraserCursor(layer, event, rect);
    if (!pointer || pointer.layer !== layer || pointer.pointerId !== event.pointerId) return;
    event.preventDefault();
    let events = [event];
    try {
      const coalesced = typeof event.getCoalescedEvents === 'function' ? event.getCoalescedEvents() : null;
      if (coalesced && coalesced.length) events = coalesced;
    } catch (err) { events = [event]; }
    const pts = pointer.stroke.pts;
    const start = pts.length - 1;
    for (let i = 0; i < events.length; i++) {
      const point = draftPoint(layer, events[i], rect);
      if (!point) continue;
      const last = pts[pts.length - 1];
      if (last) {
        const dx = (point[0] - last[0]) * layer.width;
        const dy = point[1] - last[1];
        if (dx * dx + dy * dy < 0.25) continue;
      }
      if (pts.length >= DRAFT_MAX_POINTS) break;
      pts.push(point);
    }
    if (pts.length > start + 1) paintDraftStroke(layer, pointer.stroke, start);
  }

  function onDraftPointerEnd(layer, event) {
    if (!active) return;
    const pointer = active.draftPointer;
    if (!pointer || pointer.layer !== layer) return;
    if (event && event.pointerId !== undefined && event.pointerId !== pointer.pointerId) return;
    active.draftPointer = null;
    scheduleDraftSave(layer);
    hideEraserCursor();
    if (layer.needsResize) sizeDraftLayer(layer);
    syncDraftControls();
    if (active.pendingRender) {
      active.pendingRender = false;
      render();
    }
  }

  // 画布覆盖题面时仍让鼠标滚轮滚动底层题面；平板单指默认书写，滚动用右侧滑块。
  function onDraftWheel(event) {
    if (!active || !active.draftOpen) return;
    const scroller = active.root.querySelector('.efp-scroll');
    if (!scroller) return;
    event.preventDefault();
    const unit = event.deltaMode === 1 ? 18 : (event.deltaMode === 2 ? scroller.clientHeight : 1);
    scroller.scrollTop += event.deltaY * unit;
    syncScrollThumb();
  }

  function detachDraftLayer(layer) {
    if (!layer) return;
    layer.canvas.removeEventListener('pointerdown', layer.onDown);
    layer.canvas.removeEventListener('pointermove', layer.onMove);
    layer.canvas.removeEventListener('pointerrawupdate', layer.onRawMove);
    layer.canvas.removeEventListener('pointerup', layer.onEnd);
    layer.canvas.removeEventListener('pointercancel', layer.onEnd);
    layer.canvas.removeEventListener('lostpointercapture', layer.onEnd);
    layer.canvas.removeEventListener('pointerleave', hideEraserCursor);
    layer.canvas.removeEventListener('wheel', onDraftWheel);
  }

  function releaseDraftLayers() {
    if (!active) return;
    if (active.draftResizeObserver) {
      try { active.draftResizeObserver.disconnect(); } catch (err) { /* 忽略 */ }
      active.draftResizeObserver = null;
    }
    active.draftLayers.forEach(detachDraftLayer);
    active.draftLayers = [];
  }

  // 切题时复用同一 DOM canvas，但把数据源切到当前题目自己的草稿记录。
  function syncDraftSource() {
    if (!active || !active.draftOpen) return;
    const layer = active.draftLayers[0];
    if (!layer || !layer.canvas.isConnected) return;
    const scope = currentDraftScope();
    if (!scope) return;
    const changed = layer.key !== scope.key;
    layer.kind = scope.kind;
    layer.key = scope.key;
    layer.record = getDraftRecord(scope.key);
    if (changed) replayDraftLayer(layer);
    sizeDraftLayer(layer);
    syncScrollThumb();
    syncDraftControls();
  }

  function mountDraftLayers() {
    if (!active || !active.ready || active.status !== 'ready' || !active.draftOpen) return;
    const canvas = active.root.querySelector('.efp-draft-paper canvas[data-efp-draft="sheet"]');
    const scope = currentDraftScope();
    if (!canvas || !scope) {
      releaseDraftLayers();
      return;
    }
    let layer = active.draftLayers.find((item) => item.canvas === canvas);
    if (!layer) {
      active.draftLayers.forEach(detachDraftLayer);
      active.draftLayers = [];
      const paper = canvas.parentElement;
      layer = {
        kind: scope.kind,
        key: scope.key,
        canvas,
        ctx: null,
        record: getDraftRecord(scope.key),
        eraserCursor: paper ? paper.querySelector('[data-efp-eraser-cursor]') : null,
        width: 0,
        height: 0,
        dpr: 0,
        needsResize: false,
      };
      layer.onDown = (event) => onDraftPointerDown(layer, event);
      layer.onMove = (event) => onDraftPointerMove(layer, event);
      // Huawei tablet browsers can deliver pen pointermove one frame late.
      // pointerrawupdate is earlier in the pen pipeline. Keep pointermove as
      // the fallback and let the existing point de-duplication handle overlap.
      layer.onRawMove = (event) => {
        if (event.pointerType === 'pen') onDraftPointerMove(layer, event);
      };
      layer.onEnd = (event) => onDraftPointerEnd(layer, event);
      canvas.addEventListener('pointerdown', layer.onDown, { passive: false });
      canvas.addEventListener('pointermove', layer.onMove, { passive: false });
      canvas.addEventListener('pointerrawupdate', layer.onRawMove, { passive: false });
      canvas.addEventListener('pointerup', layer.onEnd);
      canvas.addEventListener('pointercancel', layer.onEnd);
      canvas.addEventListener('lostpointercapture', layer.onEnd);
      canvas.addEventListener('pointerleave', hideEraserCursor);
      canvas.addEventListener('wheel', onDraftWheel, { passive: false });
      active.draftLayers = [layer];
    } else {
      const changed = layer.key !== scope.key;
      layer.kind = scope.kind;
      layer.key = scope.key;
      layer.record = getDraftRecord(scope.key);
      if (changed) replayDraftLayer(layer);
    }
    sizeDraftLayer(layer);
    if (typeof ResizeObserver === 'function') {
      if (active.draftResizeObserver) {
        try { active.draftResizeObserver.disconnect(); } catch (err) { /* 忽略 */ }
      }
      active.draftResizeObserver = new ResizeObserver(() => {
        if (!active || !active.draftOpen) return;
        active.draftLayers.forEach(sizeDraftLayer);
        syncScrollThumb();
      });
      const scroller = active.root.querySelector('.efp-scroll');
      const content = scroller ? scroller.querySelector('.efp-flow') : null;
      if (scroller) active.draftResizeObserver.observe(scroller);
      if (content) active.draftResizeObserver.observe(content);
    }
    syncScrollThumb();
    syncDraftControls();
  }

  function normalizeJumpNumber(value) {
    return String(value == null ? '' : value)
      .replace(/[０-９]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0xfee0))
      .replace(/\s+/g, '')
      .replace(/^第/, '')
      .replace(/[题號号.。、．:：]+$/g, '');
  }

  function setJumpError(message) {
    if (!active) return;
    active.jumpError = String(message || '');
    const error = active.root.querySelector('[data-efp-jump-error]');
    const input = active.root.querySelector('[data-efp-jump-input]');
    if (error) {
      error.textContent = active.jumpError;
      error.hidden = !active.jumpError;
    }
    if (input) {
      if (active.jumpError) input.setAttribute('aria-invalid', 'true');
      else input.removeAttribute('aria-invalid');
    }
  }

  function jumpToTypedQuestion() {
    if (!active || !active.ready) return;
    const input = active.root.querySelector('[data-efp-jump-input]');
    const raw = clean(input ? input.value : '');
    const focusInput = (select) => {
      if (!input) return;
      input.focus();
      if (select) input.select();
    };
    if (!raw) {
      setJumpError('请输入题号');
      focusInput(false);
      return;
    }
    const normalized = normalizeJumpNumber(raw);
    if (!/^\d+$/.test(normalized)) {
      setJumpError('题号仅支持阿拉伯数字');
      focusInput(true);
      return;
    }
    const number = Number(normalized);
    if (!Number.isSafeInteger(number) || number <= 0) {
      setJumpError('请输入大于 0 的有效题号');
      focusInput(true);
      return;
    }
    let target = active.questions.findIndex((q) => {
      const label = normalizeJumpNumber(q.num);
      return /^\d+$/.test(label) && Number(label) === number;
    });
    if (target < 0 && !reviewActive() && number <= active.questions.length) target = number - 1;
    if (!reviewIndexes().includes(target)) {
      setJumpError('没有第 ' + number + ' 题');
      focusInput(true);
      return;
    }
    setJumpError('');
    if (input) {
      input.value = '';
      input.blur();
    }
    gotoQuestion(target);
  }

  function bindJumpInput() {
    if (!active) return;
    const input = active.root.querySelector('[data-efp-jump-input]');
    if (!input) return;
    input.addEventListener('keydown', (event) => {
      if (event.key !== 'Enter' || event.isComposing || event.keyCode === 229) return;
      event.preventDefault();
      event.stopPropagation();
      jumpToTypedQuestion();
    });
    input.addEventListener('input', () => {
      if (active && active.jumpError) setJumpError('');
    });
  }

  function renderBoard() {
    const rows = reviewIndexes().map(index => {
      const raw = active.questions[index];
      const q = viewQuestion(raw, index);
      const picks = selectedIndexes(q, index);
      const status = answerStatus(q, index);
      const bubbles = q.options.map((option, optionIndex) => {
        const selected = picks.indexOf(optionIndex) >= 0;
        const classes = ['efp-bubble'];
        if (selected) classes.push('selected');
        if (option.correct) classes.push('correct');
        if (option.wrong) classes.push('wrong');
        return (
          '<button type="button" class="' + classes.join(' ') + '" data-efp-opt="' + optionIndex + '" ' +
            'data-efp-qi="' + index + '" aria-label="第 ' + esc(q.num) + ' 题选项 ' + esc(option.key) + '" ' +
            'aria-pressed="' + selected + '">' + esc(option.key) + '</button>'
        );
      }).join('');
      const submit = renderReviewSubmit(q, index, 'efp-bubble-submit');
      return (
        '<div class="efp-brow' + (index === active.idx ? ' current' : '') + ' ' + status + (submit ? ' has-submit' : '') + '" data-efp-row="' + index + '">' +
          '<button type="button" class="efp-bnum" data-efp-go="' + index + '" title="跳到第 ' + esc(q.num) + ' 题">' +
            esc(q.num) + '</button>' +
          '<div class="efp-bubbles">' + bubbles + '</div>' +
          submit +
        '</div>'
      );
    }).join('');
    const count = answeredCount() + ' / ' + reviewIndexes().length;
    return (
      '<aside class="efp-board" data-efp-board aria-label="答题卡"' + (active.boardOpen ? '' : ' hidden') + '>' +
        '<div class="efp-board-head">' +
          '<div class="efp-board-title"><strong>答题卡</strong><span class="efp-board-count" data-efp-answered>' +
            count + '</span></div>' +
          '<button type="button" class="efp-board-close" data-efp-act="close-board" ' +
            'aria-label="收起答题卡" title="收起答题卡">×</button>' +
        '</div>' +
        '<div class="efp-board-scroll">' + rows + '</div>' +
        '<div class="efp-board-foot">' +
          '<div class="efp-jump" role="group" aria-label="题号跳转">' +
            '<div class="efp-jump-row">' +
              '<input type="text" inputmode="numeric" enterkeyhint="go" autocomplete="off" spellcheck="false" ' +
                'data-efp-jump-input placeholder="输入题号跳转" aria-label="输入题号跳转" ' +
                'aria-describedby="efp-jump-error"' + (active.jumpError ? ' aria-invalid="true"' : '') + '>' +
              '<button type="button" data-efp-act="jump-question">跳转</button>' +
            '</div>' +
            '<div class="efp-jump-error" id="efp-jump-error" data-efp-jump-error role="alert" aria-live="assertive"' +
              (active.jumpError ? '' : ' hidden') + '>' + esc(active.jumpError) + '</div>' +
          '</div>' +
          '<button type="button" data-efp-act="next-unanswered">下一道未答</button>' +
        '</div>' +
      '</aside>'
    );
  }

  function renderDraftView() {
    return (
      '<div class="efp-draft-view" data-efp-draft-view' + (active.draftOpen ? '' : ' hidden') + '>' +
        '<div class="efp-draft-paper" data-efp-draft-paper>' +
          '<canvas class="efp-draft-sheet" data-efp-draft="sheet" aria-label="草稿纸书写区域"></canvas>' +
          '<div class="efp-eraser-cursor" data-efp-eraser-cursor aria-hidden="true"></div>' +
        '</div>' +
      '</div>'
    );
  }

  function renderReading() {
    return '<div class="efp-wrap">' + renderQuestion() + '</div>';
  }

  function renderTop() {
    const ready = active.ready && active.status === 'ready';
    const indexes = reviewIndexes();
    const total = indexes.length;
    const position = indexes.indexOf(active.idx);
    const paused = !!active.timerPaused;
    const timerAction = paused ? '继续计时' : '暂停计时';
    return (
      '<header class="efp-top">' +
        '<div class="efp-brand">' +
          '<span class="efp-mark" aria-hidden="true">专</span>' +
          '<div><strong>专注模式</strong><small>' +
            esc((pageLabel() || 'FoxBili') + (reviewActive() ? ' · 复盘重做' : '')) +
          '</small></div>' +
        '</div>' +
        (ready
          ? '<span class="efp-timer' + (paused ? ' paused' : '') + '" data-efp-timer ' +
              'title="' + (paused ? '计时已暂停，点击继续' : '粉笔原页计时，点击暂停') + '">' +
              '<svg class="efp-timer-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">' +
                '<circle cx="12" cy="13" r="7.5"></circle><path d="M12 9v4.2l2.5 1.6M9.5 3.5h5M12 3.5v2"></path>' +
              '</svg>' +
              '<span class="efp-timer-label">' + (paused ? '已暂停' : '耗时') + '</span>' +
              '<strong class="efp-timer-value" data-efp-timer-value>' + esc(active.elapsed || '--:--') + '</strong>' +
              '<button type="button" class="efp-timer-toggle" data-efp-act="timer" aria-label="' + timerAction + '" ' +
                'title="' + timerAction + '" aria-pressed="' + paused + '">' + draftIcon(paused ? 'play' : 'pause') + '</button>' +
            '</span>'
          : '') +
        (ready ? '<div class="efp-count" data-efp-count>第 ' + (position + 1) + ' / ' + total + ' 题</div>' : '') +
        (ready ? renderDraftTools() : '') +
        '<div class="efp-top-actions">' +
          (ready
            ? '<button type="button" data-efp-act="prev"' + (position <= 0 ? ' disabled' : '') + '>上一题</button>' +
              '<button type="button" data-efp-act="next"' + (position >= total - 1 ? ' disabled' : '') + '>下一题</button>' +
              '<button type="button" class="efp-top-mode efp-top-board' + (active.boardOpen ? ' on' : '') + '" ' +
                'data-efp-act="board" aria-pressed="' + !!active.boardOpen + '" title="打开或收起答题卡">答题卡</button>' +
              '<button type="button" class="efp-top-mode efp-top-draft' + (active.draftOpen ? ' on' : '') + '" ' +
                'data-efp-act="draft" aria-pressed="' + !!active.draftOpen + '" title="打开或收起满屏草稿纸">草稿纸</button>'
            : '') +
          (ready && isSolutionPage()
            ? '<button type="button" class="efp-top-mode efp-top-review' + (reviewActive() ? ' on' : '') + '" ' +
                'data-efp-act="review-toggle" aria-pressed="' + reviewActive() + '" ' +
                'title="' + (reviewActive() ? '退出复盘，恢复原页判分结果' : '遮住判分结果，重新做一遍这套题') + '">' +
                (reviewActive() ? '退出复盘' : '复盘重做') + '</button>' +
              (reviewActive()
                ? '<button type="button" class="efp-range-open" data-efp-act="range">范围</button>' +
                  '<button type="button" class="efp-top-reset" data-efp-act="review-reset" ' +
                    'title="清空本次复盘作答，重新开始">重新开始</button>'
                : '')
            : '') +
          (ready && isExercisePage()
            ? '<button type="button" class="efp-top-submit" data-efp-act="submit-paper" ' +
                'title="结束后交给粉笔原页确认交卷">交卷</button>'
            : '') +
          '<button type="button" data-efp-act="fullscreen" aria-label="切换全屏" aria-pressed="' + (document.fullscreenElement === active.host) + '" title="切换全屏">⛶</button>' +
          '<button type="button" class="efp-exit" data-efp-act="close">退出</button>' +
        '</div>' +
      '</header>'
    );
  }

  function renderBody() {
    if (active.status === 'loading') {
      return (
        '<div class="efp-state">' +
          '<span class="efp-spinner" aria-hidden="true"></span>' +
          '<strong>正在读取题目</strong>' +
          '<p>不会刷新原页，也不会改变你的作答。</p>' +
        '</div>'
      );
    }
    if (active.status === 'error') {
      return (
        '<div class="efp-state error">' +
          '<span class="efp-state-mark" aria-hidden="true">!</span>' +
          '<strong>暂时无法进入</strong>' +
          '<p>' + esc(active.message || '没有读取到题目。') + '</p>' +
          '<div class="efp-state-actions">' +
            '<button type="button" data-efp-act="retry">重新读取</button>' +
            '<button type="button" data-efp-act="close">返回原页</button>' +
          '</div>' +
        '</div>'
      );
    }
    return '<div class="efp-reading" data-efp-reading>' + renderReading() + '</div>';
  }

  function syncAnsweredCounters() {
    if (!active) return;
    const text = answeredCount() + ' / ' + reviewIndexes().length;
    active.root.querySelectorAll('[data-efp-answered]').forEach((node) => { node.textContent = text; });
  }

  function syncLetterBox() {
    if (!active) return;
    const existing = active.root.querySelector('[data-efp-lbox]');
    const wanted = active.ready && active.status === 'ready' && !active.boardOpen;
    if (!wanted) {
      if (existing) existing.remove();
      return;
    }
    if (existing) existing.remove();
    const host = active.root.querySelector('.efp-app');
    const q = active.questions[active.idx];
    if (!host || !q || !q.options.length) return;
    host.insertAdjacentHTML('beforeend', renderLetterBox());
    placeLetterBox(false);
    bindLetterBoxDrag();
  }

  // 顶栏、答题卡和各工具只同步状态与可见性；题面区局部更新，草稿 canvas 始终原地保留。
  function syncShell() {
    if (!active || !active.ready) return;
    const root = active.root;
    const app = root.querySelector('.efp-app');
    if (!app) return;
    app.classList.toggle('board-open', !!active.boardOpen);
    app.classList.toggle('draft-open', !!active.draftOpen);
    const board = root.querySelector('[data-efp-board]');
    if (board) {
      board.hidden = !active.boardOpen;
      board.setAttribute('aria-hidden', String(!active.boardOpen));
    }
    const draftView = root.querySelector('[data-efp-draft-view]');
    if (draftView) draftView.hidden = !active.draftOpen;
    const draftTools = root.querySelector('[data-efp-draft-tools]');
    if (draftTools) draftTools.hidden = !active.draftOpen;
    root.querySelectorAll('[data-efp-act="board"]').forEach((button) => {
      button.classList.toggle('on', !!active.boardOpen);
      button.setAttribute('aria-pressed', String(!!active.boardOpen));
    });
    root.querySelectorAll('[data-efp-act="draft"]').forEach((button) => {
      button.classList.toggle('on', !!active.draftOpen);
      button.setAttribute('aria-pressed', String(!!active.draftOpen));
    });
    const indexes = reviewIndexes();
    root.querySelectorAll('[data-efp-act="prev"]').forEach((button) => { button.disabled = active.idx === indexes[0]; });
    root.querySelectorAll('[data-efp-act="next"]').forEach((button) => {
      button.disabled = active.idx === indexes[indexes.length - 1];
    });
    const count = root.querySelector('[data-efp-count]');
    if (count) count.textContent = '第 ' + (indexes.indexOf(active.idx) + 1) + ' / ' + indexes.length + ' 题';
    root.querySelectorAll('.efp-brow[data-efp-row]').forEach((row) => {
      row.classList.toggle('current', Number(row.getAttribute('data-efp-row')) === active.idx);
    });
    syncAnsweredCounters();
    syncLetterBox();
    syncDraftControls();
    syncOfficialButtons();
    syncScrollThumb();
    placeLetterBox(false);
  }

  function placeLetterBox(persist) {
    if (!active || !active.lboxPos) return;
    const box = active.root.querySelector('[data-efp-lbox]');
    if (!box) return;
    const rect = box.getBoundingClientRect();
    const width = rect.width || box.offsetWidth;
    const height = rect.height || box.offsetHeight;
    if (!width || !height) return;
    const topbar = active.root.querySelector('.efp-top');
    const topbarBottom = topbar ? topbar.getBoundingClientRect().bottom : 0;
    const freeBottom = Math.max(8, window.innerHeight - height - 8);
    const minY = Math.min(Math.max(8, topbarBottom + 8), freeBottom);
    const maxX = Math.max(8, window.innerWidth - width - 8);
    const x = Math.min(Math.max(8, active.lboxPos.x), maxX);
    const y = Math.min(Math.max(minY, active.lboxPos.y), freeBottom);
    box.style.left = Math.round(x) + 'px';
    box.style.top = Math.round(y) + 'px';
    box.style.right = 'auto';
    box.style.bottom = 'auto';
    if (persist && (Math.round(x) !== active.lboxPos.x || Math.round(y) !== active.lboxPos.y)) {
      active.lboxPos = { x: Math.round(x), y: Math.round(y) };
      saveLetterBoxPos(active.lboxPos);
    }
  }

  function bindLetterBoxDrag() {
    if (!active) return;
    const box = active.root.querySelector('[data-efp-lbox]');
    const grip = box && box.querySelector('[data-efp-lbox-drag]');
    if (!box || !grip) return;
    grip.addEventListener('pointerdown', (event) => {
      if (!active || event.isPrimary === false) return;
      if (event.button !== undefined && event.button !== 0) return;
      const rect = box.getBoundingClientRect();
      const width = rect.width || box.offsetWidth;
      const height = rect.height || box.offsetHeight;
      if (!width || !height) return;
      const start = {
        pointerId: event.pointerId,
        x: event.clientX,
        y: event.clientY,
        left: rect.left,
        top: rect.top,
      };
      let moved = false;
      event.preventDefault();
      try { grip.setPointerCapture(event.pointerId); } catch (err) { /* 没有捕获时仍可直接拖动把手 */ }
      const onMove = (moveEvent) => {
        if (!active || moveEvent.pointerId !== start.pointerId) return;
        const dx = moveEvent.clientX - start.x;
        const dy = moveEvent.clientY - start.y;
        if (!moved && Math.abs(dx) + Math.abs(dy) < 3) return;
        moved = true;
        const topbar = active.root.querySelector('.efp-top');
        const topbarBottom = topbar ? topbar.getBoundingClientRect().bottom : 0;
        const freeBottom = Math.max(8, window.innerHeight - height - 8);
        const minY = Math.min(Math.max(8, topbarBottom + 8), freeBottom);
        const maxX = Math.max(8, window.innerWidth - width - 8);
        const x = Math.min(Math.max(8, start.left + dx), maxX);
        const y = Math.min(Math.max(minY, start.top + dy), freeBottom);
        active.lboxPos = { x: Math.round(x), y: Math.round(y) };
        box.style.left = active.lboxPos.x + 'px';
        box.style.top = active.lboxPos.y + 'px';
        box.style.right = 'auto';
        box.style.bottom = 'auto';
        moveEvent.preventDefault();
      };
      const onEnd = (endEvent) => {
        if (endEvent.pointerId !== undefined && endEvent.pointerId !== start.pointerId) return;
        grip.removeEventListener('pointermove', onMove);
        grip.removeEventListener('pointerup', onEnd);
        grip.removeEventListener('pointercancel', onEnd);
        grip.removeEventListener('lostpointercapture', onEnd);
        if (moved && active && active.lboxPos) saveLetterBoxPos(active.lboxPos);
      };
      grip.addEventListener('pointermove', onMove);
      grip.addEventListener('pointerup', onEnd);
      grip.addEventListener('pointercancel', onEnd);
      grip.addEventListener('lostpointercapture', onEnd);
    });
  }

  function scrollBoardToCurrent(force) {
    if (!active || !active.boardOpen) return;
    const scroller = active.root.querySelector('.efp-board-scroll');
    const row = scroller ? scroller.querySelector('.efp-brow.current') : null;
    if (!scroller || !row) return;
    const view = scroller.getBoundingClientRect();
    const rect = row.getBoundingClientRect();
    if (!view.height || !rect.height) return;
    const inside = rect.top >= view.top + 6 && rect.bottom <= view.bottom - 6;
    if (!force && inside) return;
    const rowTop = rect.top - view.top + scroller.scrollTop;
    const target = rowTop - (scroller.clientHeight - rect.height) / 2;
    const max = Math.max(0, scroller.scrollHeight - scroller.clientHeight);
    scroller.scrollTop = Math.max(0, Math.min(max, target));
  }

  function renderScrollRail() {
    return (
      '<div class="efp-scroll-rail" data-efp-scroll-rail hidden>' +
        '<button type="button" class="efp-scroll-thumb" data-efp-scroll-thumb role="scrollbar" ' +
          'aria-orientation="vertical" aria-controls="efp-reader" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0" ' +
          'aria-label="拖动滚动题面" title="拖动滚动题面"></button>' +
      '</div>'
    );
  }

  function scrollThumbMetrics() {
    if (!active) return null;
    const root = active.root;
    const scroller = root.querySelector('.efp-scroll');
    const rail = root.querySelector('[data-efp-scroll-rail]');
    const thumb = root.querySelector('[data-efp-scroll-thumb]');
    if (!scroller || !rail || !thumb) return null;
    const viewHeight = Number(scroller.clientHeight) || 0;
    const contentHeight = Number(scroller.scrollHeight) || 0;
    const maxScroll = Math.max(0, contentHeight - viewHeight);
    return { scroller, rail, thumb, viewHeight, contentHeight, maxScroll };
  }

  // 透明画布会截获手指，所以滚动用独立的可拖动滑块；它不参与画布尺寸计算。
  function syncScrollThumb() {
    const metrics = scrollThumbMetrics();
    if (!metrics) return;
    const { scroller, rail, thumb, viewHeight, contentHeight, maxScroll } = metrics;
    const unavailable = !active.ready || active.status !== 'ready' || active.boardOpen || viewHeight <= 0 || maxScroll <= 0.5;
    if (unavailable) {
      rail.hidden = true;
      thumb.style.height = '';
      thumb.style.top = '0px';
      thumb.setAttribute('aria-valuenow', '0');
      return;
    }
    // 先显示滑轨才能量到它的实际高度。
    rail.hidden = false;
    const railHeight = Number(rail.clientHeight) || 0;
    if (railHeight <= 0) {
      rail.hidden = true;
      return;
    }
    const thumbHeight = Math.min(railHeight, Math.max(56, Math.round(railHeight * viewHeight / contentHeight)));
    const travel = Math.max(0, railHeight - thumbHeight);
    const progress = Math.min(1, Math.max(0, scroller.scrollTop / maxScroll));
    thumb.style.height = Math.round(thumbHeight) + 'px';
    thumb.style.top = (progress * travel).toFixed(1) + 'px';
    thumb.setAttribute('aria-valuenow', String(Math.round(progress * 100)));
  }

  function bindScrollThumb() {
    if (!active) return;
    const thumb = active.root.querySelector('[data-efp-scroll-thumb]');
    if (!thumb) return;
    thumb.addEventListener('pointerdown', (event) => {
      if (!active || event.isPrimary === false) return;
      if (event.button !== undefined && event.button !== 0) return;
      const metrics = scrollThumbMetrics();
      const rail = metrics && metrics.rail;
      const railHeight = rail ? Number(rail.clientHeight) || 0 : 0;
      const thumbHeight = parseFloat(thumb.style.height) || thumb.getBoundingClientRect().height || 0;
      if (!metrics || metrics.maxScroll <= 0 || railHeight <= 0 || thumbHeight <= 0) return;
      const travel = Math.max(0, railHeight - thumbHeight);
      if (travel <= 0) return;
      const drag = thumb;
      const start = {
        pointerId: event.pointerId,
        y: event.clientY,
        top: parseFloat(thumb.style.top) || 0,
      };
      event.preventDefault();
      drag.classList.add('dragging');
      try { drag.setPointerCapture(event.pointerId); } catch (err) { /* 没有捕获时仍可直接拖动滑块 */ }
      const onMove = (moveEvent) => {
        if (!active || moveEvent.pointerId !== start.pointerId) return;
        const nextTop = Math.min(travel, Math.max(0, start.top + moveEvent.clientY - start.y));
        metrics.scroller.scrollTop = metrics.maxScroll * nextTop / travel;
        syncScrollThumb();
        moveEvent.preventDefault();
      };
      const onEnd = (endEvent) => {
        if (endEvent.pointerId !== undefined && endEvent.pointerId !== start.pointerId) return;
        drag.removeEventListener('pointermove', onMove);
        drag.removeEventListener('pointerup', onEnd);
        drag.removeEventListener('pointercancel', onEnd);
        drag.removeEventListener('lostpointercapture', onEnd);
        drag.classList.remove('dragging');
      };
      drag.addEventListener('pointermove', onMove, { passive: false });
      drag.addEventListener('pointerup', onEnd);
      drag.addEventListener('pointercancel', onEnd);
      drag.addEventListener('lostpointercapture', onEnd);
    });
  }

  function render() {
    if (!active) return;
    if (active.draftPointer) {
      active.pendingRender = true;
      return;
    }
    const oldScroller = active.root.querySelector('.efp-scroll');
    const oldScrollTop = oldScroller ? oldScroller.scrollTop : 0;
    releaseDraftLayers();
    const page = (active.status === 'ready' ? renderDraftView() : '') +
      '<div class="efp-flow" data-efp-flow>' + renderBody() + '</div>';
    active.root.innerHTML = (
      '<div class="efp-app' + (active.draftOpen ? ' draft-open' : '') +
        (active.boardOpen ? ' board-open' : '') + (active.draftErasing ? ' erasing' : '') +
        (reviewActive() ? ' review-on' : '') + '">' +
        renderTop() +
        (active.status === 'ready'
          ? '<div class="efp-stage">' +
              '<main class="efp-scroll" id="efp-reader">' + page + '</main>' +
              renderScrollRail() +
              renderBoard() +
            '</div>'
          : '<main class="efp-scroll">' + page + '</main>') +
        (active.notice ? '<div class="efp-toast" role="status" data-efp-toast>' + esc(active.notice) + '</div>' : '') +
      '</div>'
    );
    const scroller = active.root.querySelector('.efp-scroll');
    if (scroller) {
      scroller.scrollTop = active.resetScroll ? 0 : oldScrollTop;
      scroller.addEventListener('scroll', () => {
        if (active) syncScrollThumb();
      }, { passive: true });
    }
    active.resetScroll = false;
    updateElapsed();
    mountDraftLayers();
    syncShell();
    bindScrollThumb();
    bindJumpInput();
    scrollBoardToCurrent(true);
  }

  function fail(message) {
    if (!active) return;
    active.status = 'error';
    active.message = message;
    render();
  }

  function finishLoading(roots) {
    if (!active) return;
    const questions = scrape(roots);
    if (!questions.length) {
      fail('没有读取到题目。请确认原题已经加载后重试。');
      return;
    }
    active.questions = questions;
    active.paper = paperId();
    bindDraftAccount(active, globalThis.__FoxBiliAssistantModules?.webdav?.getConfig?.(true));
    queueDraftSync();
    active.copying = new Set();
    active.ready = true;
    active.status = 'ready';
    active.idx = 0;
    active.picked = {};
    active.boardOpen = true;
    active.draftOpen = true;
    active.review = { on: false, entries: questions.map(emptyReviewEntry) };
    const saved = readSession(questions);
    if (saved) {
      active.idx = Number.isInteger(saved.idx) && saved.idx >= 0 && saved.idx < questions.length ? saved.idx : 0;
      active.boardOpen = typeof saved.boardOpen === 'boolean' ? saved.boardOpen : true;
      // 草稿默认随专注模式打开；旧会话里记录的“已收起”不再影响初始化。
      active.draftOpen = true;
      active.collapsedMaterials = new Set(
        Array.isArray(saved.collapsedMaterials)
          ? saved.collapsedMaterials.filter((key) => typeof key === 'string')
          : []
      );
      saved.picked.forEach((list, index) => {
        if (Array.isArray(list)) active.picked[index] = list.filter((value) => (
          Number.isInteger(value) && value >= 0 && value < questions[index].options.length
        ));
      });
      if (isSolutionPage() && saved.review && typeof saved.review === 'object') {
        active.review.on = !!saved.review.on;
        if (Array.isArray(saved.review.range)) {
          active.review.range = saved.review.range.filter(k => ['wrong','unanswered'].includes(k));
          const indexes = reviewIndexes();
          if (!indexes.length) active.review.on = false;
          else if (!indexes.includes(active.idx)) active.idx = indexes[0];
        }
        if (Array.isArray(saved.review.entries)) {
          saved.review.entries.forEach((entry, index) => {
            if (!entry || !questions[index]) return;
            const picks = normalizeReviewPicks(questions[index], entry.picks);
            active.review.entries[index] = {
              picks,
              judged: !!entry.judged && picks.length > 0,
            };
          });
        }
      }
    }
    render();
    updateElapsed();
  }

  function beginScan() {
    if (!active) return;
    if (active.scanTimer) clearTimeout(active.scanTimer);
    active.scanTimer = 0;
    active.status = 'loading';
    active.ready = false;
    active.message = '';
    render();

    if (!pageLabel() && !questionRoots().length) {
      fail('未识别到题目。请先进入粉笔的刷题或解析页，再打开专注模式。');
      return;
    }
    if (isPagedPaper()) {
      fail('检测到分页式申论题。当前 P0 暂不支持逐页读取，请使用行测刷题或解析页。');
      return;
    }
    const startedAt = Date.now();
    let lastCount = -1;
    let stableCount = 0;

    const tick = () => {
      if (!active) return;
      active.scanTimer = 0;
      const roots = questionRoots();
      if (roots.length) {
        if (roots.length === lastCount) stableCount += 1;
        else { lastCount = roots.length; stableCount = 0; }
        if (stableCount >= 1) {
          finishLoading(roots);
          return;
        }
      } else {
        lastCount = -1;
        stableCount = 0;
      }
      if (Date.now() - startedAt >= SCAN_TIMEOUT) {
        fail('等待超时，仍未读取到题目。请确认原题已加载后点「重新读取」。');
        return;
      }
      active.scanTimer = setTimeout(tick, SCAN_INTERVAL);
    };
    tick();
  }

  function onRootClick(event) {
    if (!active) return;
    const path = typeof event.composedPath === 'function' ? event.composedPath() : [];
    const target = path[0] instanceof Element ? path[0] : (event.target instanceof Element ? event.target : null);
    if (!target) return;
    const option = target.closest('[data-efp-opt]');
    if (option) {
      event.preventDefault();
      event.stopPropagation();
      const qi = option.hasAttribute('data-efp-qi') ? Number(option.getAttribute('data-efp-qi')) : active.idx;
      chooseOption(qi, Number(option.getAttribute('data-efp-opt')));
      return;
    }
    const go = target.closest('[data-efp-go]');
    if (go) {
      event.preventDefault();
      gotoQuestion(Number(go.getAttribute('data-efp-go')));
      return;
    }
    const draftMode = target.closest('[data-efp-draft-mode]');
    if (draftMode) {
      event.preventDefault();
      active.draftErasing = draftMode.getAttribute('data-efp-draft-mode') === 'erase';
      syncDraftControls();
      return;
    }
    const draftColor = target.closest('[data-efp-draft-color]');
    if (draftColor) {
      event.preventDefault();
      const color = draftColor.getAttribute('data-efp-draft-color');
      if (DRAFT_COLORS.some((item) => item[0] === color)) {
        active.draftBrush.color = color;
        active.draftErasing = false;
        saveDraftBrush();
        syncDraftControls();
      }
      return;
    }
    const draftSize = target.closest('[data-efp-draft-size]');
    if (draftSize) {
      event.preventDefault();
      const size = draftSize.getAttribute('data-efp-draft-size');
      if (DRAFT_SIZES.some((item) => item[0] === size)) {
        if (draftSize.getAttribute('data-efp-size-kind') === 'eraser') active.draftBrush.eraserSize = size;
        else active.draftBrush.penSize = size;
        saveDraftBrush();
        syncDraftControls();
      }
      return;
    }
    const draftOp = target.closest('[data-efp-draft-op]');
    if (draftOp) {
      event.preventDefault();
      const op = draftOp.getAttribute('data-efp-draft-op');
      if (op === 'undo') undoDraft();
      else if (op === 'redo') redoDraft();
      else if (op === 'clear') requestClearDraft();
      return;
    }
    const action = target.closest('[data-efp-act]');
    if (!action) return;
    event.preventDefault();
    const name = action.getAttribute('data-efp-act');
    if (name === 'prev') gotoQuestion(adjacent(-1));
    else if (name === 'next') gotoQuestion(adjacent(1));
    else if (name === 'range') chooseReviewRange();
    else if (name === 'fullscreen') toggleFullscreen(active, false);
    else if (name === 'board') toggleBoard();
    else if (name === 'draft') toggleDraft();
    else if (name === 'timer') toggleTimer();
    else if (name === 'close-board') closeBoard();
    else if (name === 'toggle-material') toggleMaterial();
    else if (name === 'official-mark') toggleOfficial('mark');
    else if (name === 'official-collect') toggleOfficial('collect');
    else if (name === 'copy-question') copyFocusedQuestion();
    else if (name === 'jump-question') jumpToTypedQuestion();
    else if (name === 'close') close();
    else if (name === 'retry') beginScan();
    else if (name === 'next-unanswered') nextUnanswered();
    else if (name === 'review-submit') {
      const qi = action.hasAttribute('data-efp-qi') ? Number(action.getAttribute('data-efp-qi')) : active.idx;
      submitReviewQuestion(qi);
    }
    else if (name === 'review-toggle') toggleReview();
    else if (name === 'review-reset') resetReview();
    else if (name === 'submit-paper') submitExercise();
  }

  function onGlobalKeyDown(event) {
    if (!active) return;
    if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey) return;
    const path = typeof event.composedPath === 'function' ? event.composedPath() : [];
    const target = path[0];
    if (active.root.querySelector('.efp-range[open]')) return;
    if (target && target.tagName && /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName)) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      if (active.boardOpen) closeBoard();
      else if (active.draftOpen) toggleDraft(false);
      else close();
      return;
    }
    if (!active.ready) return;
    if (event.key === 'ArrowLeft') { event.preventDefault(); gotoQuestion(adjacent(-1)); return; }
    if (event.key === 'ArrowRight') { event.preventDefault(); gotoQuestion(adjacent(1)); return; }
    const key = String(event.key || '').toLowerCase();
    if (key === 'b') { event.preventDefault(); toggleBoard(); return; }
    if (key === 'd') { event.preventDefault(); toggleDraft(); return; }
  }

  async function toggleFullscreen(current, automatic) {
    if (current.fullscreenPending) return;
    current.fullscreenPending = true;
    try {
      if (document.fullscreenElement === current.host) {
        if (!automatic) await document.exitFullscreen();
      } else if (!document.fullscreenElement) {
        await current.host.requestFullscreen({ navigationUI: 'hide' });
        if (active !== current && document.fullscreenElement === current.host) await document.exitFullscreen();
      } else if (!automatic) notice('请先退出原页面全屏');
    } catch (err) {
      if (!automatic && active === current) notice('浏览器未允许全屏，可继续做题');
    } finally {
      current.fullscreenPending = false;
      if (active === current) current.onFullscreen();
    }
  }

  function cleanup() {
    const current = active;
    if (!current) return;
    try { persistNow(); } catch (err) { /* 忽略 */ }
    void syncDraftOnExit(current);
    if (current.draftResizeObserver) {
      try { current.draftResizeObserver.disconnect(); } catch (err) { /* 忽略 */ }
    }
    clearTimeout(current.syncTimer);
    active = null;
    document.removeEventListener('fullscreenchange', current.onFullscreen);
    if (document.fullscreenElement === current.host) document.exitFullscreen().catch(() => {});
    if (current.scanTimer) clearTimeout(current.scanTimer);
    if (current.timerId) clearInterval(current.timerId);
    current.timers.forEach((timer) => clearTimeout(timer));
    current.timers.clear();
    if (current.noticeTimer) clearTimeout(current.noticeTimer);
    document.removeEventListener('keydown', current.onKeyDown, true);
    window.removeEventListener('resize', current.onResize);
    window.removeEventListener('beforeunload', current.onBeforeUnload);
    window.removeEventListener('pagehide', current.onPageHide);
    if (current.host && current.host.parentNode) current.host.parentNode.removeChild(current.host);
    try {
      document.documentElement.style.overflow = current.htmlOverflow;
      if (document.body) document.body.style.overflow = current.bodyOverflow;
      window.scrollTo(current.scrollX, current.scrollY);
    } catch (err) { /* 忽略恢复失败 */ }
    if (current.activeElement && current.activeElement.isConnected && typeof current.activeElement.focus === 'function') {
      try { current.activeElement.focus({ preventScroll: true }); } catch (err) { /* 忽略 */ }
    }
  }

  function close() {
    if (!active) return true;
    cleanup();
    return true;
  }

  function open() {
    if (isOpen()) return true;
    const host = document.createElement('div');
    host.id = HOST_ID;
    const shadow = host.attachShadow({ mode: 'open' });
    const styleEl = document.createElement('style');
    styleEl.textContent = cssText;
    shadow.appendChild(styleEl);
    const root = document.createElement('div');
    root.className = 'efp-root';
    root.setAttribute('tabindex', '-1');
    root.setAttribute('role', 'dialog');
    root.setAttribute('aria-modal', 'true');
    root.setAttribute('aria-label', '专注模式');
    shadow.appendChild(root);

    const htmlEl = document.documentElement;
    const activeElement = document.activeElement;
    const nativePaused = nativeTimerPaused(nativeTimerControl());
    if (nativePaused !== null) timerPaused = nativePaused;
    const current = {
      host,
      shadow,
      styleEl,
      root,
      status: 'loading',
      ready: false,
      message: '',
      questions: [],
      idx: 0,
      picked: {},
      boardOpen: true,
      draftOpen: true,
      review: { on: false, entries: [] },
      collapsedMaterials: new Set(),
      jumpError: '',
      notice: '',
      resetScroll: false,
      copying: new Set(),
      timers: new Set(),
      scanTimer: 0,
      timerId: 0,
      elapsed: '',
      timerPaused,
      draftBrush: loadDraftBrush(),
      draftErasing: false,
      draftLayers: [],
      draftCache: new Map(),
      draftDirty: new Set(),
      draftSaveTimers: new Map(),
      draftResizeObserver: null,
      draftPointer: null,
      pendingRender: false,
      draftSaveError: false,
      clearConfirm: '',
      clearConfirmTimer: 0,
      htmlOverflow: htmlEl.style.overflow,
      bodyOverflow: document.body ? document.body.style.overflow : '',
      scrollX: window.scrollX,
      scrollY: window.scrollY,
      activeElement,
      lboxPos: loadLetterBoxPos(),
      onKeyDown: null,
      onResize: null,
      onBeforeUnload: null,
      onPageHide: null,
    };
    active = current;
    current.onKeyDown = onGlobalKeyDown;
    current.onResize = () => {
      if (!active) return;
      placeLetterBox(true);
      active.draftLayers.forEach(sizeDraftLayer);
      syncScrollThumb();
    };
    current.onRootClick = onRootClick;
    current.onBeforeUnload = persistNow;
    current.onPageHide = persistNow;
    root.addEventListener('click', current.onRootClick);
    document.addEventListener('keydown', current.onKeyDown, true);
    window.addEventListener('resize', current.onResize);
    window.addEventListener('beforeunload', current.onBeforeUnload);
    window.addEventListener('pagehide', current.onPageHide);
    htmlEl.style.overflow = 'hidden';
    if (document.body) document.body.style.overflow = 'hidden';
    htmlEl.appendChild(host);
    current.onFullscreen = () => {
      const button = root.querySelector('[data-efp-act="fullscreen"]');
      if (!button) return;
      const full = document.fullscreenElement === host;
      button.setAttribute('aria-pressed', String(full));
      button.title = full ? '退出全屏' : '进入全屏';
      button.classList.toggle('on', full);
    };
    document.addEventListener('fullscreenchange', current.onFullscreen);
    if (/Android|HarmonyOS|iPad|Mobile/i.test(navigator.userAgent) ||
        (navigator.maxTouchPoints > 1 && window.matchMedia?.('(pointer: coarse)').matches)) {
      toggleFullscreen(current, true);
    }
    try { root.focus({ preventScroll: true }); } catch (err) { /* 忽略 */ }
    beginScan();
    active.timerId = setInterval(updateElapsed, 500);
    return true;
  }

  globalThis.__FoxBiliAssistantModules = globalThis.__FoxBiliAssistantModules || {};
  globalThis.__FoxBiliAssistantModules.focusPractice = {
    configure,
    open,
    close,
    isOpen,
    syncDraftOnExit,
    compareDraftRemote,
    applyDraftSyncChoice,
  };
})();
