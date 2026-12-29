/*!
 * FoxBili 助手功能模块
 * @author zeemood
 */
(function () {
  'use strict';

  const THREE_BOARD_NAMES = ['言语理解与表达', '判断推理', '资料分析'];
  const BOARD_DEFS = [
    { name: '政治理论', keys: ['政治理论', '政治常识', '时政'] },
    { name: '常识判断', keys: ['常识判断', '常识'] },
    { name: '言语理解与表达', keys: ['言语理解与表达', '言语理解', '言语'] },
    { name: '数量关系', keys: ['数量关系', '数量', '数学运算', '数字推理'] },
    { name: '判断推理', keys: ['判断推理', '图形推理', '定义判断', '类比推理', '逻辑判断', '判断'] },
    { name: '资料分析', keys: ['资料分析', '资料'] },
  ];

  let cssText = '';
  let active = null;

  function configure(css) {
    cssText = String(css || '');
    if (active && active.styleEl) active.styleEl.textContent = cssText;
  }

  function isOpen() {
    return !!(active && active.overlay && active.overlay.isConnected);
  }

  function close(force) {
    if (!active) return true;
    if (active.busy && !force) return false;
    const state = active;
    state.closed = true;
    if (state.overlay && state.overlay.parentNode) state.overlay.parentNode.removeChild(state.overlay);
    if (state.styleEl && state.styleEl.parentNode) state.styleEl.parentNode.removeChild(state.styleEl);
    active = null;
    if (typeof state.onClose === 'function') {
      try { state.onClose(); } catch (err) { /* 忽略关闭回调错误 */ }
    }
    return true;
  }

  function moduleApi(name) {
    try { return globalThis.__FoxBiliAssistantModules && globalThis.__FoxBiliAssistantModules[name]; }
    catch (err) { return null; }
  }

  function esc(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, (ch) => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
    })[ch]);
  }

  function plainText(value) {
    const source = String(value == null ? '' : value);
    if (typeof document === 'undefined' || !document.createElement) {
      return source.replace(/<[^>]*>/g, ' ').replace(/&nbsp;/gi, ' ')
        .replace(/&amp;/gi, '&').replace(/\s+/g, ' ').trim();
    }
    const holder = document.createElement('div');
    holder.innerHTML = source;
    return String(holder.textContent || '').replace(/\s+/g, ' ').trim();
  }

  function stemSummary(html, max) {
    const holder = document.createElement('div');
    holder.innerHTML = String(html == null ? '' : html);
    holder.querySelectorAll('img').forEach((img) => {
      if (img.parentNode) img.parentNode.replaceChild(document.createTextNode('［图］'), img);
    });
    let value = String(holder.textContent || '').replace(/[\s\u00a0\u3000]+/g, ' ').trim();
    if (!value) value = '（无题干文字）';
    if (max > 0 && value.length > max) value = value.slice(0, max) + '…';
    return value;
  }

  function boardNameOf(value) {
    const raw = String(value == null ? '' : value).replace(/\s+/g, '');
    if (!raw) return '';
    for (let i = 0; i < BOARD_DEFS.length; i++) {
      const keys = BOARD_DEFS[i].keys;
      for (let j = 0; j < keys.length; j++) {
        if (raw.indexOf(keys[j]) >= 0) return BOARD_DEFS[i].name;
      }
    }
    return '';
  }

  function originalStatus(root) {
    const mine = root.querySelector('.your-answer');
    const expected = root.querySelector('.correct-answer');
    const raw = mine?.textContent.trim() || '';
    if (/未(?:作答|答|做|选)|没有作答|^[-—]+$/.test(raw) || (mine && !raw && expected?.textContent.trim())) return 'unanswered';
    const letters = text => text.toUpperCase().replace(/[^A-Z]/g, '').split('').sort().join('');
    const answer = letters(expected?.textContent || '');
    const your = letters(raw);
    if (your && answer) return your === answer ? 'correct' : 'wrong';
    if (root.querySelector('.ti-container.correct')) return 'correct';
    if (root.querySelector('li.choice-radio.wrong,li.choice-checkbox.wrong,.input-radio.wrong,.input-checkbox.wrong') ||
        (your && root.querySelector('.ti-container.wrong'))) return 'wrong';
    return 'unknown';
  }

  function buildQuestions(result) {
    const questions = [];
    const items = Array.isArray(result && result.items) ? result.items : [];
    let seq = 0;
    items.forEach((item, itemIndex) => {
      if (!item || item.kind !== 'question') return;
      seq++;
      const num = plainText(item.num);
      const numValue = /^\d+$/.test(num.replace(/[.．、\s]+$/g, ''))
        ? parseInt(num.replace(/[.．、\s]+$/g, ''), 10) : 0;
      questions.push({
        itemIndex,
        sourceIndex: Number.isInteger(item.sourceIndex) ? item.sourceIndex : questions.length,
        seq,
        num,
        numValue,
        stem: stemSummary(item.stemHtml, 74),
        board: '',
        item,
      });
    });
    return questions;
  }

  function detectBoards(result, questions) {
    const items = Array.isArray(result && result.items) ? result.items : [];
    if (!items.length || !questions.length) return [];
    const questionByItem = new Map();
    questions.forEach((q) => questionByItem.set(q.itemIndex, q));
    const boardByName = new Map();
    const boardOrder = [];

    function appendBoard(name, list) {
      const cleanName = String(name || '').trim() || '其他题目';
      let board = boardByName.get(cleanName);
      if (!board) {
        board = { name: cleanName, questionIndexes: [], _seen: new Set() };
        boardByName.set(cleanName, board);
        boardOrder.push(board);
      }
      list.forEach((q) => {
        if (!q || board._seen.has(q.itemIndex)) return;
        board._seen.add(q.itemIndex);
        board.questionIndexes.push(q.itemIndex);
      });
    }

    function finalize() {
      const out = [];
      boardOrder.forEach((board) => {
        board.questionIndexes.sort((a, b) => a - b);
        if (!board.questionIndexes.length) return;
        const seqs = board.questionIndexes.map((idx) => {
          const q = questionByItem.get(idx);
          return q ? q.seq : 0;
        }).filter((value) => value > 0);
        if (!seqs.length) return;
        board.lo = Math.min.apply(null, seqs);
        board.hi = Math.max.apply(null, seqs);
        board.count = board.questionIndexes.length;
        board.questionIndexes.forEach((idx) => {
          const q = questionByItem.get(idx);
          if (q) q.board = board.name;
        });
        board.id = 'board-' + out.length;
        out.push(board);
      });
      return out;
    }

    function chapterNameOf(item) {
      const hint = boardNameOf(plainText(item && item.hint));
      const name = boardNameOf(plainText(item && item.name));
      if (hint) return hint;
      if (name) return name;
      return plainText(item && item.name) || plainText(item && item.hint) || '其他题目';
    }

    const chapterPositions = [];
    items.forEach((item, index) => {
      if (item && item.kind === 'chapter') chapterPositions.push(index);
    });

    if (chapterPositions.length) {
      const first = chapterPositions[0];
      const before = questions.filter((q) => q.itemIndex < first);
      if (before.length) appendBoard('前置题目', before);
      chapterPositions.forEach((pos, index) => {
        const end = index + 1 < chapterPositions.length ? chapterPositions[index + 1] : items.length;
        const picks = [];
        for (let i = pos + 1; i < end; i++) {
          const q = questionByItem.get(i);
          if (q) picks.push(q);
        }
        if (picks.length) appendBoard(chapterNameOf(items[pos]), picks);
      });
      return finalize();
    }

    const mapped = questions.map((q) => boardNameOf(plainText(q.item && q.item.cat)));
    const mappedCount = mapped.filter(Boolean).length;
    const pageTitle = typeof document !== 'undefined' ? document.title : '';
    const titleBoard = boardNameOf(String((result && result.title) || pageTitle || ''));
    if (titleBoard && mappedCount < Math.ceil(questions.length * 0.6)) {
      appendBoard(titleBoard, questions);
      return finalize();
    }
    if (!mappedCount || mappedCount < Math.ceil(questions.length * 0.6)) return [];
    const other = [];
    questions.forEach((q, index) => {
      const name = mapped[index];
      if (name) appendBoard(name, [q]);
      else other.push(q);
    });
    if (other.length) appendBoard('其他题目', other);
    return finalize();
  }

  function parseRangeSpec(value) {
    const out = new Set();
    String(value == null ? '' : value).split(/[,，;；、\s]+/).forEach((segment) => {
      if (!segment) return;
      const range = segment.match(/^(\d+)\s*[-~—～－至到]\s*(\d+)$/);
      if (range) {
        let start = parseInt(range[1], 10);
        let end = parseInt(range[2], 10);
        if (start > end) {
          const tmp = start;
          start = end;
          end = tmp;
        }
        if (end - start > 500) end = start + 500;
        for (let n = start; n <= end; n++) out.add(n);
        return;
      }
      const single = parseInt(segment, 10);
      if (Number.isFinite(single) && single > 0) out.add(single);
    });
    return out;
  }

  // 题目按自身勾选保留；材料按「材料组 → 后续到下一份材料/章节之前的题目」归属；
  // 章节只要区间内仍有题目或材料就保留，避免筛出空标题。
  function filterPickedItems(items, selected) {
    const list = Array.isArray(items) ? items : [];
    const picked = selected instanceof Set ? selected : new Set(selected || []);
    const keep = new Set();
    list.forEach((item, index) => {
      if (item && item.kind === 'question' && picked.has(index)) keep.add(index);
    });

    for (let i = 0; i < list.length; i++) {
      if (!list[i] || list[i].kind !== 'material') continue;
      let end = i;
      while (end < list.length && list[end] && list[end].kind === 'material') end++;
      let used = false;
      for (let j = end; j < list.length; j++) {
        const kind = list[j] && list[j].kind;
        if (kind === 'material' || kind === 'chapter') break;
        if (kind === 'question' && picked.has(j)) {
          used = true;
          break;
        }
      }
      if (used) {
        for (let k = i; k < end; k++) keep.add(k);
      }
      i = end - 1;
    }

    const chapters = [];
    list.forEach((item, index) => {
      if (item && item.kind === 'chapter') chapters.push(index);
    });
    chapters.forEach((chapterIndex, index) => {
      const end = index + 1 < chapters.length ? chapters[index + 1] : list.length;
      for (let i = chapterIndex + 1; i < end; i++) {
        if (!keep.has(i)) continue;
        const kind = list[i] && list[i].kind;
        if (kind === 'question' || kind === 'material') {
          keep.add(chapterIndex);
          break;
        }
      }
    });

    return list.filter((item, index) => keep.has(index));
  }

  function findCollectButton(root) {
    if (!root || !root.querySelector) return null;
    const direct = root.querySelector('li.collect.tool, li.tool.collect');
    if (direct) return direct;
    const nodes = root.querySelectorAll('li, button');
    for (let i = 0; i < nodes.length; i++) {
      if (nodes[i].classList.contains('collect') && nodes[i].classList.contains('tool')) return nodes[i];
    }
    return null;
  }

  function isCollectActive(button) {
    return !!(button && (button.classList.contains('active') || button.querySelector('.active')));
  }

  function sleep(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  function buildMarkup(state) {
    const questions = state.questions;
    const boards = state.boards;
    const collectMode = state.mode === 'collect';
    const boardCards = boards.length ? boards.map((board, index) => (
      '<label class="eps-board" data-board-card="' + index + '">' +
        '<input type="checkbox" class="eps-board-cb" data-board="' + index + '">' +
        '<span class="eps-board-main">' +
          '<strong class="eps-board-name">' + esc(board.name) + '</strong>' +
          '<small class="eps-board-range">' + board.count + ' 题 · ' + board.lo + '-' + board.hi + '</small>' +
        '</span>' +
        '<span class="eps-board-selected" data-board-selected="' + index + '"></span>' +
      '</label>'
    )).join('') : '<div class="eps-empty">未识别到板块，请切换到「自由选择」按题号范围勾选。</div>';

    const rows = questions.map((q) => (
      '<label class="eps-q-row" data-row="' + q.itemIndex + '">' +
        '<input type="checkbox" class="eps-q-cb" data-item="' + q.itemIndex + '">' +
        '<span class="eps-q-seq">' + q.seq + '</span>' +
        '<span class="eps-q-num">' + (q.num ? '原题 ' + esc(q.num) : '') + '</span>' +
        '<span class="eps-q-board">' + esc(q.board || '未分组') + '</span>' +
        '<span class="eps-q-stem">' + (q.item.originalStatus === 'wrong' ? '【错题】' : q.item.originalStatus === 'unanswered' ? '【未做】' : '') + esc(q.stem) + '</span>' +
      '</label>'
    )).join('');

    return (
      '<div class="eps-dialog" role="dialog" aria-modal="true" aria-label="' +
        (collectMode ? '题目收藏' : '自选题目') + '">' +
        '<header class="eps-head">' +
          '<div class="eps-head-title"><span class="eps-title">' +
            (collectMode ? '题目收藏' : '自选题目') +
            '</span><small class="eps-badge">行测整卷</small></div>' +
          '<button type="button" class="eps-x" data-act="close" aria-label="关闭">×</button>' +
        '</header>' +
        '<div class="eps-main">' +
          '<div class="eps-tabs" role="tablist" aria-label="选择方式">' +
            '<button type="button" class="eps-tab is-active" data-mode="boards" role="tab" aria-selected="true">分板块选择</button>' +
            '<button type="button" class="eps-tab" data-mode="free" role="tab" aria-selected="false">自由选择</button>' +
          '</div>' +
          '<div class="eps-toolbar">' +
            '<button type="button" class="eps-tool" data-act="all">全选</button>' +
            '<button type="button" class="eps-tool" data-act="none">清空</button>' +
            '<button type="button" class="eps-tool eps-tool-accent" data-act="three" title="言语理解与表达、判断推理、资料分析">选择三大块</button>' +
            '<span class="eps-toolbar-hint">三大块：言语理解 · 判断推理 · 资料分析</span>' +
          '</div>' +
          '<div class="eps-filters">作答状态：' +
            ['wrong','unanswered'].map(key => '<label><input type="checkbox" data-status="' + key + '">' +
              (key === 'wrong' ? '错题' : '未做题') + '（' + questions.filter(q => q.item.originalStatus === key).length + '）</label>').join('') +
            '<button type="button" class="eps-tool" data-act="reset-status">重置筛选</button></div>' +
          '<div class="eps-panel" data-panel="boards">' +
            '<div class="eps-board-grid">' + boardCards + '</div>' +
          '</div>' +
          '<div class="eps-panel" data-panel="free" hidden>' +
            '<div class="eps-range-row">' +
              '<input type="text" class="eps-range" placeholder="例如：1-10, 15, 20-25" autocomplete="off" aria-label="题号范围">' +
              '<button type="button" class="eps-btn eps-btn-default" data-act="range">按范围勾选</button>' +
            '</div>' +
            '<div class="eps-hint">按列表序号勾选；原题号为纯数字时也会同时匹配。</div>' +
          '</div>' +
          '<div class="eps-list-head"><span>题目列表</span><small>可单独勾选或取消</small></div>' +
          '<div class="eps-list">' + rows + '</div>' +
        '</div>' +
        '<footer class="eps-foot">' +
          '<div class="eps-status" role="status"></div>' +
          '<div class="eps-foot-row">' +
            '<span class="eps-count" data-count>已选 0 / ' + questions.length + ' 题</span>' +
            '<div class="eps-actions">' +
              '<button type="button" class="eps-btn eps-btn-text" data-act="cancel">取消</button>' +
              (collectMode
                ? '<button type="button" class="eps-btn eps-btn-danger" data-act="uncollect">取消收藏</button>' +
                  '<button type="button" class="eps-btn eps-btn-primary" data-act="collect">收藏所选</button>'
                : '<button type="button" class="eps-btn eps-btn-primary" data-act="print">打印所选</button>') +
            '</div>' +
          '</div>' +
        '</footer>' +
      '</div>'
    );
  }

  function open(options) {
    const shadow = options && options.shadow;
    const result = options && options.result;
    if (!shadow || !result || !Array.isArray(result.items)) return false;
    close(true);

    const styleEl = document.createElement('style');
    styleEl.textContent = cssText;
    shadow.appendChild(styleEl);

    const questions = buildQuestions(result);
    const boards = detectBoards(result, questions);
    const mode = options.mode === 'collect' ? 'collect' : 'print';
    const overlay = document.createElement('div');
    overlay.className = 'eps-mask';
    overlay.innerHTML = buildMarkup({ questions, boards, mode });
    shadow.appendChild(overlay);

    const state = {
      shadow,
      overlay,
      styleEl,
      result,
      options: options.options || {},
      onPrint: options.onPrint,
      onClose: options.onClose,
      mode,
      questions,
      boards,
      busy: false,
      closed: false,
    };
    active = state;

    const dialog = overlay.querySelector('.eps-dialog');
    const statusEl = overlay.querySelector('.eps-status');
    const countEl = overlay.querySelector('[data-count]');
    const qCbs = Array.prototype.slice.call(overlay.querySelectorAll('.eps-q-cb'));
    const boardEls = Array.prototype.slice.call(overlay.querySelectorAll('.eps-board-cb'));
    const boardCbs = boards.map((board) => board.questionIndexes.map((idx) => {
      const q = questions.find((item) => item.itemIndex === idx);
      if (!q) return null;
      return qCbs[questions.indexOf(q)] || null;
    }).filter(Boolean));
    const previewBtn = overlay.querySelector('[data-act="print"]');
    const collectBtn = overlay.querySelector('[data-act="collect"]');
    const uncollectBtn = overlay.querySelector('[data-act="uncollect"]');
    const rangeInput = overlay.querySelector('.eps-range');
    let panelMode = 'boards';

    function setStatus(message, tone) {
      statusEl.textContent = message || '';
      statusEl.classList.toggle('is-error', tone === 'error');
      statusEl.classList.toggle('is-success', tone === 'success');
      statusEl.classList.toggle('is-warn', tone === 'warn');
    }

    const filters = Array.from(overlay.querySelectorAll('[data-status]'));
    function applyFilters() {
      const values = filters.filter(el => el.checked).map(el => el.dataset.status);
      qCbs.forEach((cb, i) => {
        const row = cb.closest('.eps-q-row');
        row.hidden = values.length > 0 && !values.includes(questions[i].item.originalStatus);
        if (values.length) cb.checked = !row.hidden;
      });
      refresh();
      setStatus(values.length && !selectedQuestions().length ? '没有符合条件的题目' : '', 'warn');
    }
    filters.forEach(el => el.addEventListener('change', applyFilters));
    overlay.querySelector('[data-act="reset-status"]').onclick = () => {
      filters.forEach(el => { el.checked = false; });
      applyFilters();
    };

    function selectedQuestions() {
      const selected = new Set();
      qCbs.forEach((cb) => {
        if (cb.checked && !cb.disabled) selected.add(parseInt(cb.getAttribute('data-item'), 10));
      });
      return questions.filter((q) => selected.has(q.itemIndex));
    }

    function syncControls() {
      let count = 0;
      qCbs.forEach((cb) => {
        const excluded = cb.closest('.eps-q-row').hidden;
        if (excluded) cb.checked = false;
        cb.disabled = state.busy || excluded;
        if (cb.checked) count++;
        const row = cb.closest('.eps-q-row');
        if (row) row.classList.toggle('is-selected', cb.checked);
      });
      boardEls.forEach((cb, index) => {
        const list = boardCbs[index].filter(item => !item.closest('.eps-q-row').hidden);
        let checked = 0;
        list.forEach((item) => { if (item.checked) checked++; });
        cb.disabled = state.busy || !list.length;
        cb.checked = list.length > 0 && checked === list.length;
        cb.indeterminate = checked > 0 && checked < list.length;
        const card = cb.closest('.eps-board');
        if (card) card.classList.toggle('is-selected', checked > 0);
        const selectedEl = overlay.querySelector('[data-board-selected="' + index + '"]');
        if (selectedEl) selectedEl.textContent = checked ? '已选 ' + checked : '';
      });
      overlay.querySelectorAll('.eps-tool, .eps-tab, [data-act="range"], .eps-range, .eps-x, [data-act="cancel"]').forEach((el) => {
        el.disabled = state.busy;
      });
      filters.forEach(el => { el.disabled = state.busy; });
      countEl.textContent = '已选 ' + count + ' / ' + questions.length + ' 题';
      const unavailable = state.busy || count === 0;
      if (previewBtn) previewBtn.disabled = unavailable;
      if (collectBtn) collectBtn.disabled = unavailable;
      if (uncollectBtn) uncollectBtn.disabled = unavailable;
      dialog.classList.toggle('is-busy', state.busy);
    }

    function refresh() {
      syncControls();
    }

    function selectAll(value) {
      if (state.busy) return;
      qCbs.forEach((cb) => { cb.checked = !!value; });
      refresh();
      setStatus('', '');
    }

    function selectByRange() {
      if (state.busy) return;
      const spec = parseRangeSpec(rangeInput.value);
      if (!spec.size) {
        setStatus('请先输入题号范围，例如：1-10, 15, 20-25', 'error');
        return;
      }
      const selected = new Set();
      questions.forEach((q) => {
        if (spec.has(q.seq) || (q.numValue > 0 && spec.has(q.numValue))) selected.add(q.itemIndex);
      });
      qCbs.forEach((cb) => {
        cb.checked = selected.has(parseInt(cb.getAttribute('data-item'), 10));
      });
      refresh();
      const count = selectedQuestions().length;
      setStatus(count ? '已按范围勾选 ' + count + ' 题' : '没有匹配到题号，请检查范围', count ? 'success' : 'error');
    }

    function selectThreeBoards() {
      if (state.busy) return;
      const matched = new Set();
      const usedNames = [];
      boards.forEach((board) => {
        if (THREE_BOARD_NAMES.indexOf(board.name) < 0) return;
        usedNames.push(board.name);
        board.questionIndexes.forEach((idx) => matched.add(idx));
      });
      if (!matched.size) {
        setStatus('未识别到「言语理解 / 判断推理 / 资料分析」板块，请用自由选择按题号范围勾选', 'error');
        return;
      }
      qCbs.forEach((cb) => {
        cb.checked = matched.has(parseInt(cb.getAttribute('data-item'), 10));
      });
      refresh();
      setStatus('已选择：' + usedNames.join('、') + '（' + selectedQuestions().length + ' 题）', 'success');
    }

    function switchMode(nextMode) {
      if (state.busy) return;
      panelMode = nextMode === 'free' ? 'free' : 'boards';
      overlay.querySelectorAll('.eps-tab').forEach((tab) => {
        const on = tab.getAttribute('data-mode') === panelMode;
        tab.classList.toggle('is-active', on);
        tab.setAttribute('aria-selected', on ? 'true' : 'false');
      });
      overlay.querySelectorAll('.eps-panel').forEach((panel) => {
        panel.hidden = panel.getAttribute('data-panel') !== panelMode;
      });
    }

    function printSelected() {
      if (state.busy) return;
      const picked = selectedQuestions();
      if (!picked.length) {
        setStatus('请至少选择一道题目', 'error');
        return;
      }
      const selected = new Set(picked.map((q) => q.itemIndex));
      const filteredItems = filterPickedItems(result.items, selected);
      const filtered = Object.assign({}, result, {
        items: filteredItems,
        questionCount: picked.length,
        materialCount: filteredItems.filter((item) => item && item.kind === 'material').length,
      });
      const callback = state.onPrint;
      const pickedOptions = state.options;
      close(true);
      if (typeof callback === 'function') callback(filtered, pickedOptions);
    }

    async function setOfficialCollect(action) {
      if (state.busy || !active || active !== state) return;
      const picked = selectedQuestions();
      if (!picked.length) {
        setStatus('请至少选择一道题目', 'error');
        return;
      }
      const extractor = moduleApi('printExtract');
      if (!extractor || typeof extractor.getQuestionRoots !== 'function') {
        setStatus('当前页面无法调用官方收藏，请刷新后重试', 'error');
        return;
      }

      const collect = action !== 'uncollect';
      const actionText = collect ? '收藏' : '取消收藏';
      let roots = extractor.getQuestionRoots();
      const pending = [];
      let skipped = 0;
      let missing = 0;
      picked.forEach((q) => {
        const button = findCollectButton(roots[q.sourceIndex]);
        if (!button) missing++;
        else if (isCollectActive(button) === collect) skipped++;
        else pending.push(q);
      });

      if (!pending.length) {
        if (skipped && !missing) {
          setStatus(collect ? '所选题目已全部收藏' : '所选题目均未收藏', 'success');
        } else if (missing && !skipped) {
          setStatus('未找到官方收藏按钮，请在行测练习或解析页使用', 'error');
        } else {
          setStatus('所选有 ' + skipped + ' 题本来' + (collect ? '已收藏' : '未收藏') +
            '，' + missing + ' 题未找到收藏按钮', 'warn');
        }
        return;
      }

      state.busy = true;
      refresh();
      let done = 0;
      let failed = 0;
      setStatus('正在' + actionText + ' 0/' + pending.length + ' 题…', '');

      for (let i = 0; i < pending.length; i++) {
        if (!active || active !== state || state.closed) return;
        roots = extractor.getQuestionRoots();
        const root = roots[pending[i].sourceIndex];
        const button = findCollectButton(root);
        if (!button) {
          missing++;
        } else if (isCollectActive(button) === collect) {
          skipped++;
        } else {
          button.click();
          let confirmed = false;
          for (let attempt = 0; attempt < 12; attempt++) {
            await sleep(120);
            if (!active || active !== state || state.closed) return;
            const afterRoots = extractor.getQuestionRoots();
            const afterButton = findCollectButton(afterRoots[pending[i].sourceIndex] || root);
            if (afterButton && isCollectActive(afterButton) === collect) {
              confirmed = true;
              break;
            }
          }
          if (confirmed) done++;
          else failed++;
        }
        setStatus('正在' + actionText + ' ' + (i + 1) + '/' + pending.length + ' 题…', '');
      }

      if (!active || active !== state || state.closed) return;
      state.busy = false;
      refresh();
      const parts = [];
      if (done) parts.push((collect ? '已收藏 ' : '已取消收藏 ') + done + ' 题');
      if (skipped) parts.push(skipped + ' 题本来' + (collect ? '已收藏' : '未收藏'));
      if (missing) parts.push(missing + ' 题未找到收藏按钮');
      if (failed) parts.push(failed + ' 题未确认成功');
      setStatus(parts.join('，') || actionText + '操作完成', failed || missing ? 'warn' : 'success');
    }

    boardEls.forEach((cb, index) => {
      cb.addEventListener('change', () => {
        if (state.busy) return;
        (boardCbs[index] || []).forEach((item) => { item.checked = cb.checked; });
        refresh();
        setStatus('', '');
      });
    });
    qCbs.forEach((cb) => cb.addEventListener('change', () => {
      if (state.busy) return;
      refresh();
      setStatus('', '');
    }));
    overlay.querySelectorAll('.eps-tab').forEach((tab) => {
      tab.addEventListener('click', () => switchMode(tab.getAttribute('data-mode')));
    });
    overlay.querySelector('[data-act="all"]').addEventListener('click', () => selectAll(true));
    overlay.querySelector('[data-act="none"]').addEventListener('click', () => selectAll(false));
    overlay.querySelector('[data-act="three"]').addEventListener('click', selectThreeBoards);
    overlay.querySelector('[data-act="range"]').addEventListener('click', selectByRange);
    rangeInput.addEventListener('keydown', (event) => {
      if (event.key === 'Enter') {
        event.preventDefault();
        selectByRange();
      }
    });
    if (previewBtn) previewBtn.addEventListener('click', printSelected);
    if (collectBtn) collectBtn.addEventListener('click', () => setOfficialCollect('collect'));
    if (uncollectBtn) uncollectBtn.addEventListener('click', () => setOfficialCollect('uncollect'));
    overlay.querySelector('[data-act="cancel"]').addEventListener('click', () => close());
    overlay.querySelector('[data-act="close"]').addEventListener('click', () => close());
    refresh();
    return true;
  }

  globalThis.__FoxBiliAssistantModules = globalThis.__FoxBiliAssistantModules || {};
  globalThis.__FoxBiliAssistantModules.questionSelector = {
    originalStatus,
    configure,
    open,
    close,
    isOpen,
    // 暴露纯函数，便于在无网络环境下验证筛选和范围解析。
    _test: {
      parseRangeSpec,
      detectBoards,
      filterPickedItems,
    },
  };
})();
