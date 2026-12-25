/*!
 * FoxBili 助手功能模块
 * @author zeemood
 */
(function () {
  'use strict';

  const HOST_ID = 'foxbili-print-host';
  const SETTINGS_KEY = 'foxbili.print.settings.v1';
  const LEGACY_KEY = 'fenbi_print_settings';

  const FONTS = [
    {
      key: 'simsun',
      label: '宋体',
      chain: '"SimSun","STSong","Songti SC","Noto Serif CJK SC",serif',
    },
    {
      key: 'kai',
      label: '楷体',
      chain: '"KaiTi","楷体","STKaiti","Kaiti SC","Kaiti TC","AR PL UKai CN","LXGW WenKai","Noto Serif CJK SC",serif',
    },
    {
      key: 'sourcehan',
      label: '思源黑体',
      chain: '"Source Han Sans SC","Source Han Sans CN","Noto Sans SC","Noto Sans CJK SC",sans-serif',
    },
    {
      key: 'yahei',
      label: '微软雅黑',
      chain: '"Microsoft YaHei","PingFang SC","Hiragino Sans GB","Noto Sans CJK SC",sans-serif',
    },
    {
      key: 'fangsong',
      label: '仿宋',
      chain: '"FangSong","STFangsong","FangSong_GB2312",serif',
    },
    {
      key: 'fsgb2312',
      label: '仿宋_GB2312',
      chain: '"FangSong_GB2312","FangSong","STFangsong","SimSun",serif',
    },
    {
      key: 'fzssgbk',
      label: '方正书宋_GBK',
      chain: '"FZShuSong_GBK","FZShuSong-Z01S","FZShuSong-Z01","SimSun",serif',
    },
  ];
  const FONT_BY_KEY = {};
  FONTS.forEach((font) => { FONT_BY_KEY[font.key] = font; });

  const MARGINS = {
    '25mm 20mm': '宽松',
    '15mm 15mm': '标准',
    '10mm 10mm': '紧凑',
  };

  const DEFAULT_SETTINGS = {
    title: '',
    titleCustom: false,
    cover: true,
    bufferPage: true,
    coverRec: true,
    qrOnCover: true,
    paperSize: 'a4',
    margin: '15mm 15mm',
    fontFamily: 'simsun',
    fontSize: 15,
    lineHeight: 1.6,
    qSpacing: 18,
    pagination: 'smart',
    figScale: 65,
  };

  const state = {
    settings: Object.assign({}, DEFAULT_SETTINGS),
    questionCount: 0,
    persisted: true,
  };

  let layoutCss = '';
  let documentCss = '';
  let host = null;
  let shadow = null;
  let styleEl = null;
  let panelEl = null;
  let statusEl = null;
  let previewEl = null;
  let previewFrame = null;
  let previewState = null;
  let previewDebounce = 0;
  let previewRenderSeq = 0;
  let previewStatusEl = null;
  let cleanHintTimer = 0;
  let busy = false;
  let printPending = false;
  let activePrintJob = null;
  let sessionId = 0;

  function configure(nextLayoutCss, nextDocumentCss) {
    layoutCss = String(nextLayoutCss || '');
    documentCss = String(nextDocumentCss || '');
    if (styleEl) styleEl.textContent = layoutCss;
  }

  function moduleApi(name) {
    try { return globalThis.__FoxBiliAssistantModules && globalThis.__FoxBiliAssistantModules[name]; }
    catch (err) { return null; }
  }

  function boolValue(value, fallback) {
    if (value === undefined || value === null || value === '') return fallback;
    if (value === false || value === 'false' || value === 0 || value === '0') return false;
    if (value === true || value === 'true' || value === 1 || value === '1') return true;
    return fallback;
  }

  function numberValue(value, fallback, min, max) {
    const number = Number(value);
    if (!Number.isFinite(number)) return fallback;
    return Math.min(max, Math.max(min, number));
  }

  function normalizeSettings(raw) {
    const input = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
    const out = Object.assign({}, DEFAULT_SETTINGS);
    out.title = typeof input.title === 'string' ? input.title.trim().slice(0, 160) : '';
    out.titleCustom = boolValue(input.titleCustom, false);
    out.cover = boolValue(input.cover, DEFAULT_SETTINGS.cover);
    out.bufferPage = boolValue(input.bufferPage, DEFAULT_SETTINGS.bufferPage);
    out.coverRec = boolValue(input.coverRec, DEFAULT_SETTINGS.coverRec);
    out.qrOnCover = boolValue(input.qrOnCover, DEFAULT_SETTINGS.qrOnCover);
    out.paperSize = input.paperSize === 'b5' ? 'b5' : 'a4';
    out.margin = MARGINS[input.margin] ? input.margin : DEFAULT_SETTINGS.margin;
    out.fontFamily = FONT_BY_KEY[input.fontFamily] ? input.fontFamily : DEFAULT_SETTINGS.fontFamily;
    out.fontSize = numberValue(input.fontSize, DEFAULT_SETTINGS.fontSize, 10, 24);
    out.lineHeight = numberValue(input.lineHeight, DEFAULT_SETTINGS.lineHeight, 1.2, 2.4);
    out.qSpacing = numberValue(input.qSpacing, DEFAULT_SETTINGS.qSpacing, 0, 120);
    out.figScale = numberValue(input.figScale, DEFAULT_SETTINGS.figScale, 20, 100);
    out.pagination = ['smart', 'ultra', 'whole'].indexOf(input.pagination) >= 0
      ? input.pagination : DEFAULT_SETTINGS.pagination;
    return out;
  }

  function parseStoredValue(value) {
    if (value && typeof value === 'object' && !Array.isArray(value)) return value;
    try { return JSON.parse(String(value || '')); } catch (err) { return null; }
  }

  function readCurrentSettings() {
    try {
      const value = GM_getValue(SETTINGS_KEY, null);
      const parsed = parseStoredValue(value);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) return parsed;
    } catch (err) { /* 读取失败时尝试旧设置 */ }
    return null;
  }

  function migrateLegacySettings() {
    let legacy = null;
    try { legacy = parseStoredValue(localStorage.getItem(LEGACY_KEY)); }
    catch (err) { legacy = null; }
    if (!legacy || typeof legacy !== 'object' || Array.isArray(legacy)) return null;
    const migrated = {};
    [
      'cover', 'bufferPage', 'coverRec', 'qrOnCover', 'paperSize', 'margin',
      'fontFamily', 'fontSize', 'lineHeight', 'qSpacing', 'pagination', 'figScale',
    ].forEach((key) => {
      if (Object.prototype.hasOwnProperty.call(legacy, key)) migrated[key] = legacy[key];
    });
    migrated.bufferPage = boolValue(migrated.bufferPage, true);
    return migrated;
  }

  function loadSettings() {
    const current = readCurrentSettings();
    if (current) return normalizeSettings(current);
    const migrated = migrateLegacySettings();
    if (migrated) return normalizeSettings(migrated);
    return normalizeSettings(DEFAULT_SETTINGS);
  }

  function saveSettings() {
    const wasPersisted = state.persisted;
    try {
      GM_setValue(SETTINGS_KEY, JSON.stringify(state.settings));
      state.persisted = true;
      if (!wasPersisted && statusEl && statusEl.classList.contains('is-error') &&
          /未持久化/.test(statusEl.textContent || '')) {
        setStatus('', false);
      }
      return true;
    } catch (err) {
      state.persisted = false;
      if (statusEl) {
        statusEl.textContent = '当前设置未持久化，关闭页面后会丢失';
        statusEl.classList.add('is-error');
      }
      return false;
    }
  }

  function detectQuestionCount() {
    try {
      let count = document.querySelectorAll(
        '.tis-container app-ti, app-tis app-ti, app-exercise app-ti, .exercise-container app-ti, .ti app-ti'
      ).length;
      if (!count) count = document.querySelectorAll('app-ti').length;
      return count;
    } catch (err) {
      return 0;
    }
  }

  function detectPaperTitle() {
    const extract = moduleApi('printExtract');
    if (!extract || typeof extract.readPaperTitle !== 'function') return '';
    try { return String(extract.readPaperTitle() || '').trim(); }
    catch (err) { return ''; }
  }

  function optionHtml(value, label, selected) {
    return '<option value="' + value + '"' + (selected ? ' selected' : '') + '>' + label + '</option>';
  }

  function uiInput(attrs) {
    return '<input ' + attrs + '>';
  }

  function uiSelect(attrs, optionsHtml) {
    return '<select ' + attrs + '>' + optionsHtml + '</select>';
  }

  function uiCheckbox(attrs, label) {
    return '<label class="' + (attrs.indexOf('ep-inline-check') >= 0 ? 'ep-inline-check' : 'ep-check') +
      '"><input ' + attrs.replace(/class="[^"]*"\s*/g, '') + ' type="checkbox"><span>' + label + '</span></label>';
  }

  function uiButton(attrs, label, variant) {
    return '<button ' + attrs + ' type="button">' + label + '</button>';
  }

  function fontOptionsHtml(selected) {
    return FONTS.map((font) => optionHtml(font.key, font.label, font.key === selected)).join('');
  }

  function marginOptionsHtml(selected) {
    return Object.keys(MARGINS).map((value) =>
      optionHtml(value, MARGINS[value], value === selected)
    ).join('');
  }

  function setStatus(message, isError) {
    if (!statusEl) return;
    statusEl.textContent = message || '';
    statusEl.classList.toggle('is-error', !!isError);
  }

  function setActionDisabled(action, disabled) {
    if (!panelEl) return;
    const button = panelEl.querySelector('[data-action="' + action + '"]');
    if (button) button.disabled = !!disabled;
  }

  function sleep(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  function paginationForcesNoBuffer(value) {
    return value === 'ultra';
  }

  function syncMainBufferControl() {
    if (!panelEl) return;
    const pagination = panelEl.querySelector('[data-setting="pagination"]');
    const buffer = panelEl.querySelector('[data-setting="bufferPage"]');
    if (!pagination || !buffer) return;
    const forced = paginationForcesNoBuffer(pagination.value || state.settings.pagination);
    const locked = busy || printPending;
    buffer.disabled = locked || forced;
    buffer.checked = forced ? false : !!state.settings.bufferPage;
    const row = buffer.closest('.ep-check');
    if (row) row.classList.toggle('is-disabled', locked || forced);
  }

  function syncPreviewBufferControl() {
    if (!previewEl || !previewState) return;
    const pagination = previewEl.querySelector('[data-preview="pagination"]');
    const buffer = previewEl.querySelector('[data-preview="bufferPage"]');
    if (!pagination || !buffer) return;
    const forced = paginationForcesNoBuffer(pagination.value || previewState.options.pagination);
    const locked = busy || printPending;
    buffer.disabled = locked || forced;
    buffer.checked = forced ? false : !!previewState.options.bufferPage;
    const row = buffer.closest('.ep-inline-check');
    if (row) row.classList.toggle('is-disabled', locked || forced);
  }

  function syncLockedControls() {
    const locked = busy || printPending;
    const unavailable = !state.questionCount;
    setActionDisabled('preview', locked || unavailable);
    setActionDisabled('print', locked || unavailable);
    setActionDisabled('reset', locked);
    if (panelEl) {
      panelEl.querySelectorAll('[data-setting]').forEach((control) => {
        control.disabled = locked;
      });
      syncMainBufferControl();
    }
    if (previewEl) {
      previewEl.querySelectorAll('[data-preview]').forEach((control) => {
        control.disabled = locked;
      });
      previewEl.querySelectorAll(
        '[data-action="preview-print"], [data-action="preview-save"], [data-action="preview-apply"]'
      ).forEach((button) => {
        button.disabled = locked;
      });
      syncPreviewBufferControl();
    }
  }

  function setBusy(nextBusy) {
    busy = !!nextBusy;
    syncLockedControls();
  }

  function setPrintPending(nextPending) {
    printPending = !!nextPending;
    syncLockedControls();
  }

  function progressStatus(message) {
    if (!message) return;
    setStatus(String(message), false);
  }

  function isSessionActive(session) {
    return session === sessionId && !!host && host.isConnected && !!shadow;
  }

  async function extractForPrint() {
    if (busy) return null;
    const session = sessionId;
    const extractor = moduleApi('printExtract');
    if (!extractor || typeof extractor.extractWholePaper !== 'function') {
      setStatus('题目提取模块未加载', true);
      return null;
    }
    setBusy(true);
    const onProgress = (message) => {
      if (isSessionActive(session)) progressStatus(message);
    };
    try {
      let result = await extractor.extractWholePaper(onProgress);
      if (!isSessionActive(session)) return null;
      if (!result || !result.questionCount) {
        setStatus('题目尚未加载完成，正在重试…', false);
        await sleep(1200);
        if (!isSessionActive(session)) return null;
        result = await extractor.extractWholePaper(onProgress);
        if (!isSessionActive(session)) return null;
      }
      if (!result || !result.questionCount) {
        setStatus('没有抓到题目，请刷新页面后重试', true);
        return null;
      }
      state.questionCount = result.questionCount;
      return result;
    } catch (err) {
      if (isSessionActive(session)) {
        setStatus('题目提取失败：' + String(err && err.message ? err.message : err), true);
      }
      return null;
    } finally {
      if (isSessionActive(session)) setBusy(false);
    }
  }

  function refreshPageAvailability(customStatus, preserveStatus) {
    state.questionCount = detectQuestionCount();
    const available = state.questionCount > 0;
    setActionDisabled('pick', !available);
    setActionDisabled('preview', !available);
    setActionDisabled('print', !available);
    if (!available) {
      setStatus('请先进入行测做题或解析页', true);
      return;
    }
    if (preserveStatus) return;
    if (customStatus) setStatus(customStatus, false);
    else setStatus('已识别 ' + state.questionCount + ' 道题目，可开始排版', false);
  }

  function buildPanelHtml() {
    return `
      <section class="ep-panel" role="dialog" aria-label="试卷打印">
        <header class="ep-head">
          <div>
            <span class="ep-title">试卷打印</span>
            <span class="ep-subtitle">行测整卷</span>
          </div>
          ${uiButton('class="ep-close" aria-label="关闭"', '×', 'text')}
        </header>
        <div class="ep-body">
          <label class="ep-field ep-field-full"><span>试卷标题</span>
            ${uiInput('data-setting="title" type="text" maxlength="160" placeholder="正在读取当前试卷…" autocomplete="off"')}
          </label>
          <div class="ep-status" role="status"></div>
          <div class="ep-section-title">排版</div>
          <div class="ep-grid">
            <label class="ep-field"><span>纸张</span>${uiSelect('data-setting="paperSize"',
              optionHtml('a4', 'A4', false) + optionHtml('b5', 'B5', false))}</label>
            <label class="ep-field"><span>页边距</span>${uiSelect('data-setting="margin"', marginOptionsHtml(''))}</label>
            <label class="ep-field ep-field-wide"><span>正文字体</span>${uiSelect('data-setting="fontFamily"', fontOptionsHtml(''))}</label>
            <label class="ep-field"><span>字号（px）</span>${uiInput('data-setting="fontSize" type="number" min="10" max="24" step="0.5"')}</label>
            <label class="ep-field"><span>行距</span>${uiInput('data-setting="lineHeight" type="number" min="1.2" max="2.4" step="0.05"')}</label>
            <label class="ep-field"><span>题目间距（px）</span>${uiInput('data-setting="qSpacing" type="number" min="0" max="120" step="1"')}</label>
            <label class="ep-field"><span>大图缩放（%）</span>${uiInput('data-setting="figScale" type="number" min="20" max="100" step="5"')}</label>
            <label class="ep-field ep-field-wide"><span>换页方式</span>${uiSelect('data-setting="pagination"',
              optionHtml('smart', '智能平衡', false) + optionHtml('ultra', '极致省纸', false) + optionHtml('whole', '整题不拆', false))}</label>
          </div>
          <div class="ep-section-title">输出内容</div>
          <div class="ep-checks">
            ${uiCheckbox('class="ep-check" data-setting="cover"', '打印封面页')}
            ${uiCheckbox('class="ep-check" data-setting="bufferPage"', '保留封面后缓冲页')}
            ${uiCheckbox('class="ep-check" data-setting="coverRec"', '封面印答题记录表')}
            ${uiCheckbox('class="ep-check" data-setting="qrOnCover"', '封面印对答案二维码')}
          </div>
          <div class="ep-note">缓冲页会在封面后多留一整页；选择「极致省纸」时强制不保留。</div>
        </div>
        <footer class="ep-actions">
          ${uiButton('class="ep-btn primary" data-action="preview"', '调整预览', 'primary')}
          ${uiButton('class="ep-btn" data-action="pick"', '自选题目', 'default')}
          ${uiButton('class="ep-btn" data-action="print"', '直接打印', 'default')}
          ${uiButton('class="ep-btn text" data-action="reset"', '恢复默认', 'text')}
        </footer>
      </section>`;
  }

  function applySettingsToForm() {
    if (!panelEl) return;
    panelEl.querySelectorAll('[data-setting]').forEach((control) => {
      const key = control.getAttribute('data-setting');
      if (isCheckControl(control)) control.checked = !!state.settings[key];
      else control.value = state.settings[key] == null ? '' : state.settings[key];
    });
    syncMainBufferControl();
  }

  function isCheckControl(control) {
    const tag = String(control && control.tagName || '').toUpperCase();
    return tag === 'SL-CHECKBOX' || tag === 'SL-SWITCH' ||
      (tag === 'INPUT' && control.type === 'checkbox');
  }

  function isSelectControl(control) {
    const tag = String(control && control.tagName || '').toUpperCase();
    return tag === 'SELECT' || tag === 'SL-SELECT';
  }

  function controlEventName(control) {
    const isChoice = isCheckControl(control) || isSelectControl(control);
    return isChoice ? 'change' : 'input';
  }

  function readControlValue(control) {
    if (isCheckControl(control)) return !!control.checked;
    const type = control.getAttribute && control.getAttribute('type');
    if (type === 'number' || control.type === 'number') return Number(control.value);
    return control.value;
  }

  function buildPreviewMarkup(options) {
    const paperA4 = options.paperSize !== 'b5';
    return `
      <div class="ep-preview">
        <div class="ep-preview-bar">
          <div class="ep-preview-brand"><span>调整预览</span><small>行测整卷</small></div>
          <label class="ep-preview-title">标题${uiInput('data-preview="title" type="text" maxlength="160" autocomplete="off"')}</label>
          <div class="ep-preview-settings">
            <div class="ep-preview-group">
              <label>字号${uiInput('data-preview="fontSize" type="number" min="10" max="24" step="0.5"')}</label>
              <label>行距${uiInput('data-preview="lineHeight" type="number" min="1.2" max="2.4" step="0.05"')}</label>
              <label>题距${uiInput('data-preview="qSpacing" type="number" min="0" max="120" step="1"')}</label>
              <label>图缩放${uiInput('data-preview="figScale" type="number" min="20" max="100" step="5"')}</label>
              <label>换页${uiSelect('data-preview="pagination"',
                optionHtml('smart', '智能平衡', options.pagination === 'smart') +
                optionHtml('ultra', '极致省纸', options.pagination === 'ultra') +
                optionHtml('whole', '整题不拆', options.pagination === 'whole'))}</label>
            </div>
            <div class="ep-preview-group">
              <label>页边${uiSelect('data-preview="margin"', marginOptionsHtml(options.margin))}</label>
              <label>纸张${uiSelect('data-preview="paperSize"',
                optionHtml('a4', 'A4', paperA4) + optionHtml('b5', 'B5', !paperA4))}</label>
              <label>字体${uiSelect('data-preview="fontFamily"', fontOptionsHtml(options.fontFamily))}</label>
              ${uiCheckbox('class="ep-inline-check" data-preview="cover"', '封面')}
              ${uiCheckbox('class="ep-inline-check" data-preview="bufferPage"', '缓冲页')}
              ${uiCheckbox('class="ep-inline-check" data-preview="coverRec"', '记录表')}
              ${uiCheckbox('class="ep-inline-check" data-preview="qrOnCover"', '封面码')}
            </div>
          </div>
          <div class="ep-preview-actions">
            <span class="ep-preview-status" role="status"></span>
            ${uiButton('class="ep-btn primary" data-action="preview-print"', '打印', 'primary')}
            ${uiButton('class="ep-btn" data-action="preview-save"', '导出 PDF', 'default')}
            ${uiButton('class="ep-btn" data-action="preview-apply"', '保存并返回', 'default')}
            ${uiButton('class="ep-btn text" data-action="preview-close"', '关闭', 'text')}
          </div>
        </div>
        <iframe class="ep-preview-frame" title="打印预览"></iframe>
        <div class="ep-clean-hint" role="status" hidden></div>
        <button type="button" class="ep-clean-exit" data-action="clean-exit">退出纯净预览</button>
      </div>`;
  }

  function applyPreviewOptionsToControls() {
    if (!previewEl || !previewState) return;
    previewEl.querySelectorAll('[data-preview]').forEach((control) => {
      const key = control.getAttribute('data-preview');
      if (isCheckControl(control)) control.checked = !!previewState.options[key];
      else control.value = previewState.options[key] == null ? '' : previewState.options[key];
    });
    syncPreviewBufferControl();
  }

  function buildDocumentForItems(itemsResult, options) {
    const renderer = moduleApi('printRender');
    if (!renderer || typeof renderer.buildDocument !== 'function') {
      throw new Error('打印文档模块未加载');
    }
    const extractor = moduleApi('printExtract');
    const paperId = extractor && typeof extractor.getPaperId === 'function'
      ? extractor.getPaperId() : '';
    return renderer.buildDocument(itemsResult.items || [], options, {
      questionCount: itemsResult.questionCount || 0,
      documentCss,
      paperId,
    });
  }

  function buildDocumentForState(preview) {
    return buildDocumentForItems(preview, preview.options);
  }

  function setPreviewStatus(message, isError) {
    if (!previewStatusEl) return;
    previewStatusEl.textContent = message || '';
    previewStatusEl.classList.toggle('is-error', !!isError);
  }

  function isViaBrowser() {
    return /Via\//i.test(navigator.userAgent || '');
  }

  function enterCleanPreview(message) {
    if (!previewEl || !previewState) return false;
    previewEl.classList.add('is-clean-export');
    const hint = previewEl.querySelector('.ep-clean-hint');
    if (hint) {
      hint.textContent = message || '请使用浏览器菜单打印，或选择「保存页面为PDF」';
      hint.hidden = false;
      clearTimeout(cleanHintTimer);
      cleanHintTimer = setTimeout(() => { hint.hidden = true; }, 7000);
    }
    setTimeout(() => {
      try {
        if (previewFrame && previewFrame.contentWindow) previewFrame.contentWindow.focus();
      } catch (err) { /* 忽略内嵌预览聚焦失败 */ }
    }, 80);
    return true;
  }

  function exitCleanPreview() {
    if (!previewEl) return;
    previewEl.classList.remove('is-clean-export');
    clearTimeout(cleanHintTimer);
    const hint = previewEl.querySelector('.ep-clean-hint');
    if (hint) hint.hidden = true;
  }

  function setOutputStatus(message, isError) {
    if (previewEl && previewStatusEl) setPreviewStatus(message, isError);
    else setStatus(message, isError);
  }

  function focusTitleInput() {
    if (!panelEl) return;
    if (panelEl.style.display === 'none') panelEl.style.display = '';
    const input = panelEl.querySelector('[data-setting="title"]');
    if (input) {
      try { input.focus(); } catch (err) { /* 忽略聚焦失败 */ }
    }
  }

  function validatedTitle(fallback) {
    const own = String(state.settings.title || '').trim().slice(0, 160);
    if (state.settings.titleCustom) {
      if (!own) return '';
      state.settings.title = own;
      return own;
    }
    const next = String(fallback || own || '').trim().slice(0, 160);
    if (!next) return '';
    state.settings.title = next;
    return next;
  }

  function writePendingPage(win) {
    try {
      win.document.open();
      win.document.write(
        '<!doctype html><html lang="zh-CN"><head><meta charset="utf-8">' +
        '<title>正在生成试卷…</title></head>' +
        '<body style="margin:0;padding:64px 24px;text-align:center;color:#52606d;' +
        'font:14px/1.7 system-ui,Microsoft YaHei,sans-serif">正在生成试卷，请稍候…</body></html>'
      );
      win.document.close();
    } catch (err) { /* 页面加载后写正式文档时会再次校验 */ }
  }

  function closeWindowSafely(win) {
    if (!win) return;
    try { if (!win.closed) win.close(); } catch (err) { /* 忽略窗口关闭失败 */ }
  }

  function cancelActivePrintJob(job) {
    const target = job || activePrintJob;
    if (!target) return;
    target.cancelled = true;
    if (target.timer) {
      clearTimeout(target.timer);
      target.timer = null;
    }
    if (!target.printed) closeWindowSafely(target.win);
    if (activePrintJob === target) {
      activePrintJob = null;
      setPrintPending(false);
    }
  }

  function reservePrintWindow(session) {
    let win = null;
    try { win = window.open('', '_blank'); } catch (err) { win = null; }
    if (!win) {
      setOutputStatus('打印窗口被拦截，请允许弹出窗口后重试', true);
      return null;
    }
    const job = {
      win,
      session,
      cancelled: false,
      printed: false,
      timer: null,
    };
    activePrintJob = job;
    setPrintPending(true);
    writePendingPage(win);
    return job;
  }

  function finishPrintJob(job, message, isError) {
    if (job.timer) {
      clearTimeout(job.timer);
      job.timer = null;
    }
    if (activePrintJob === job) activePrintJob = null;
    setPrintPending(false);
    if (isSessionActive(job.session)) setOutputStatus(message, isError);
  }

  function printWhenReady(job, mode) {
    const started = Date.now();
    const poll = () => {
      if (!job || job.cancelled) return;
      let win = null;
      try { win = job.win; } catch (err) { win = null; }
      if (!win || win.closed) {
        finishPrintJob(job, '打印窗口已关闭', true);
        return;
      }
      let ready = false;
      try { ready = win.__fpReady === true; } catch (err) { ready = true; }
      if (!ready && Date.now() - started < 20000) {
        job.timer = setTimeout(poll, 200);
        return;
      }
      try {
        if (win.closed) throw new Error('打印窗口已关闭');
        win.focus();
        win.print();
        job.printed = true;
      } catch (err) {
        finishPrintJob(job, '无法打印：' + String(err && err.message ? err.message : err), true);
        return;
      }
      finishPrintJob(
        job,
        mode === 'pdf' ? '请在打印对话框选择「存储为 PDF」' : '已打开打印窗口',
        false
      );
    };
    job.timer = setTimeout(poll, 200);
  }

  function writeAndPrint(job, html, mode) {
    if (!job || job.cancelled) return;
    const win = job.win;
    if (!win || win.closed) {
      finishPrintJob(job, '打印窗口已关闭', true);
      return;
    }
    try {
      win.document.open();
      win.document.write(html);
      win.document.close();
    } catch (err) {
      finishPrintJob(job, '写入打印文档失败：' + String(err && err.message ? err.message : err), true);
      closeWindowSafely(win);
      return;
    }
    setOutputStatus('正在排版并等待图片就绪…', false);
    printWhenReady(job, mode);
  }

  function restorePreviewScroll(seq, lastY, tries, tightened) {
    if (!previewState || !previewFrame || seq !== previewRenderSeq) return;
    const win = previewFrame.contentWindow;
    if (!win) return;
    const ready = !!win.__fpReady;
    if (!ready && tries < 350) {
      setTimeout(() => restorePreviewScroll(seq, lastY, tries + 1, tightened), 60);
      return;
    }
    try {
      const doc = win.document;
      const max = Math.max(0, (doc.documentElement.scrollHeight || 0) - win.innerHeight);
      win.scrollTo(0, Math.max(0, Math.min(lastY, max)));
    } catch (err) { /* 忽略跨文档滚动失败 */ }
    if (!tightened && typeof win.__fpRetighten === 'function') {
      setTimeout(() => {
        if (!previewState || !previewFrame || seq !== previewRenderSeq) return;
        const current = previewFrame.contentWindow;
        if (!current || typeof current.__fpRetighten !== 'function') return;
        try {
          current.__fpRetighten();
          const now = current.scrollY || 0;
          const max = Math.max(0, (current.document.documentElement.scrollHeight || 0) - current.innerHeight);
          current.scrollTo(0, Math.max(0, Math.min(lastY || now, max)));
        } catch (err) { /* 忽略重切后的滚动恢复失败 */ }
      }, 400);
    }
  }

  function renderPreview() {
    if (!previewState || !previewFrame) return;
    const seq = ++previewRenderSeq;
    let lastY = 0;
    try {
      const win = previewFrame.contentWindow;
      lastY = win ? (win.scrollY || win.pageYOffset || 0) : 0;
    } catch (err) { lastY = 0; }
    let html;
    try {
      html = buildDocumentForState(previewState);
    } catch (err) {
      setPreviewStatus('预览生成失败：' + String(err && err.message ? err.message : err), true);
      return;
    }
    setPreviewStatus('', false);
    let doc;
    try { doc = previewFrame.contentDocument; } catch (err) { doc = null; }
    if (!doc) {
      setPreviewStatus('无法创建预览文档', true);
      return;
    }
    doc.open();
    doc.write(html);
    doc.close();
    setTimeout(() => restorePreviewScroll(seq, lastY, 0, false), 50);
  }

  function schedulePreviewRender(delay) {
    clearTimeout(previewDebounce);
    previewDebounce = setTimeout(() => {
      previewDebounce = 0;
      if (previewState) renderPreview();
    }, Math.max(0, delay == null ? 180 : delay));
  }

  function closePreview() {
    if (activePrintJob) cancelActivePrintJob();
    clearTimeout(previewDebounce);
    previewDebounce = 0;
    clearTimeout(cleanHintTimer);
    cleanHintTimer = 0;
    previewRenderSeq++;
    previewState = null;
    previewFrame = null;
    previewStatusEl = null;
    if (previewEl) previewEl.remove();
    previewEl = null;
    if (panelEl) panelEl.style.display = '';
  }

  function savePreviewAndClose() {
    if (!previewState) return;
    state.settings = normalizeSettings(previewState.options);
    applySettingsToForm();
    const saved = saveSettings();
    closePreview();
    refreshPageAvailability(saved ? '已保存预览设置' : null, !saved);
  }

  function buildPreviewUI(itemsResult, options) {
    closePreview();
    previewState = {
      items: itemsResult.items || [],
      questionCount: itemsResult.questionCount || 0,
      materialCount: itemsResult.materialCount || 0,
      title: options.title,
      options: normalizeSettings(options),
      isShenlun: false,
    };
    if (panelEl) panelEl.style.display = 'none';
    const holder = document.createElement('div');
    holder.innerHTML = buildPreviewMarkup(previewState.options);
    previewEl = holder.firstElementChild;
    previewFrame = previewEl.querySelector('.ep-preview-frame');
    previewStatusEl = previewEl.querySelector('.ep-preview-status');
    shadow.appendChild(previewEl);
    applyPreviewOptionsToControls();

    previewEl.querySelectorAll('[data-preview]').forEach((control) => {
      const eventName = controlEventName(control);
      control.addEventListener(eventName, () => {
        if (!previewState) return;
        const key = control.getAttribute('data-preview');
        const next = Object.assign({}, previewState.options);
        next[key] = readControlValue(control);
        if (key === 'title') {
          next.titleCustom = true;
          previewState.title = next[key];
        }
        previewState.options = normalizeSettings(next);
        if (key === 'pagination') syncPreviewBufferControl();
        schedulePreviewRender(180);
      });
    });
    previewEl.querySelector('[data-action="preview-print"]').addEventListener('click', () => handlePreviewOutput('print'));
    previewEl.querySelector('[data-action="preview-save"]').addEventListener('click', () => handlePreviewOutput('pdf'));
    previewEl.querySelector('[data-action="preview-apply"]').addEventListener('click', savePreviewAndClose);
    previewEl.querySelector('[data-action="preview-close"]').addEventListener('click', closePreview);
    previewEl.querySelector('[data-action="clean-exit"]').addEventListener('click', exitCleanPreview);
    renderPreview();
  }

  async function handlePreview(triggerOptions) {
    if (busy || printPending) return;
    if (!state.questionCount) {
      setStatus('请先进入行测做题或解析页', true);
      return;
    }
    if (state.settings.titleCustom && !String(state.settings.title || '').trim()) {
      setStatus('请填写试卷标题', true);
      focusTitleInput();
      return;
    }
    const session = sessionId;
    const result = await extractForPrint();
    if (!result || !isSessionActive(session)) return;
    const title = validatedTitle(result.title);
    if (!title) {
      setStatus('请填写试卷标题', true);
      focusTitleInput();
      return;
    }
    const options = normalizeSettings(Object.assign({}, state.settings, { title }));
    buildPreviewUI(result, options);
    if (triggerOptions && triggerOptions.cleanExport === true) {
      enterCleanPreview('Via 浏览器请使用菜单中的「打印」或「保存页面为PDF」');
    }
    setStatus('共 ' + result.questionCount + ' 题' +
      (result.materialCount ? '，' + result.materialCount + ' 份材料' : ''), false);
  }

  async function handlePick() {
    if (busy || printPending) return;
    if (!state.questionCount) {
      setStatus('请先进入行测做题或解析页', true);
      return;
    }
    if (state.settings.titleCustom && !String(state.settings.title || '').trim()) {
      setStatus('请填写试卷标题', true);
      focusTitleInput();
      return;
    }
    const session = sessionId;
    const result = await extractForPrint();
    if (!result || !isSessionActive(session)) return;
    const title = validatedTitle(result.title);
    if (!title) {
      setStatus('请填写试卷标题', true);
      focusTitleInput();
      return;
    }
    const options = normalizeSettings(Object.assign({}, state.settings, { title }));
    const selector = moduleApi('questionSelector');
    if (!selector || typeof selector.open !== 'function') {
      setStatus('自选题目模块未加载', true);
      return;
    }
    selector.open({
      shadow,
      result,
      mode: 'print',
      options,
      onPrint: (pickedResult, pickedOptions) => {
        if (!isSessionActive(session)) return;
        buildPreviewUI(pickedResult, pickedOptions);
      },
    });
  }

  function handlePreviewOutput(mode) {
    if (busy || printPending || !previewState) return;
    const session = sessionId;
    const title = validatedTitle(previewState.title || previewState.options.title);
    if (!title) {
      setPreviewStatus('请填写试卷标题', true);
      return;
    }
    previewState.options = normalizeSettings(Object.assign({}, previewState.options, { title }));
    previewState.title = title;
    if (isViaBrowser()) {
      enterCleanPreview('Via 浏览器请使用菜单中的「打印」或「保存页面为PDF」');
      return;
    }
    const job = reservePrintWindow(session);
    if (!job) return;
    let html;
    try {
      html = buildDocumentForState(previewState);
    } catch (err) {
      cancelActivePrintJob(job);
      setPreviewStatus('生成试卷失败：' + String(err && err.message ? err.message : err), true);
      return;
    }
    writeAndPrint(job, html, mode);
  }

  function handlePrint() {
    if (busy || printPending) return;
    if (!state.questionCount) {
      setStatus('请先进入行测做题或解析页', true);
      return;
    }
    if (state.settings.titleCustom && !String(state.settings.title || '').trim()) {
      setStatus('请填写试卷标题', true);
      focusTitleInput();
      return;
    }
    if (isViaBrowser()) {
      setStatus('Via 浏览器不支持弹窗打印，正在切换到纯净预览…', false);
      return handlePreview({ cleanExport: true });
    }
    const session = sessionId;
    const job = reservePrintWindow(session);
    if (!job) return;
    setStatus('正在提取整卷题目…', false);
    (async () => {
      const result = await extractForPrint();
      if (!result || job.cancelled || !isSessionActive(session)) {
        cancelActivePrintJob(job);
        return;
      }
      if (!job.win || job.win.closed) {
        cancelActivePrintJob(job);
        setStatus('打印窗口已关闭', true);
        return;
      }
      const title = validatedTitle(result.title);
      if (!title) {
        cancelActivePrintJob(job);
        setStatus('请填写试卷标题', true);
        focusTitleInput();
        return;
      }
      const options = normalizeSettings(Object.assign({}, state.settings, { title }));
      let html;
      try {
        html = buildDocumentForItems(result, options);
      } catch (err) {
        cancelActivePrintJob(job);
        setStatus('生成试卷失败：' + String(err && err.message ? err.message : err), true);
        return;
      }
      if (job.cancelled || !isSessionActive(session) || job.win.closed) {
        cancelActivePrintJob(job);
        return;
      }
      writeAndPrint(job, html, 'print');
    })();
  }

  function bindEvents() {
    if (!panelEl) return;
    panelEl.querySelector('.ep-close').addEventListener('click', close);
    panelEl.querySelectorAll('[data-setting]').forEach((control) => {
      const eventName = controlEventName(control);
      control.addEventListener(eventName, () => {
        const key = control.getAttribute('data-setting');
        const next = Object.assign({}, state.settings);
        next[key] = readControlValue(control);
        if (key === 'title') next.titleCustom = true;
        state.settings = normalizeSettings(next);
        if (key === 'pagination') syncMainBufferControl();
        saveSettings();
      });
    });

    panelEl.querySelector('[data-action="preview"]').addEventListener('click', handlePreview);
    panelEl.querySelector('[data-action="pick"]').addEventListener('click', handlePick);
    panelEl.querySelector('[data-action="print"]').addEventListener('click', handlePrint);
    panelEl.querySelector('[data-action="reset"]').addEventListener('click', () => {
      const detectedTitle = detectPaperTitle();
      state.settings = normalizeSettings(Object.assign({}, DEFAULT_SETTINGS, {
        title: detectedTitle,
        titleCustom: false,
      }));
      applySettingsToForm();
      const saved = saveSettings();
      refreshPageAvailability(
        saved ? (detectedTitle ? '已恢复默认设置' : '已恢复默认设置，请填写试卷标题') : null,
        !saved
      );
    });
  }

  function close() {
    sessionId++;
    cancelActivePrintJob();
    const selector = moduleApi('questionSelector');
    if (selector && typeof selector.close === 'function') selector.close(true);
    closePreview();
    if (host) host.remove();
    host = null;
    shadow = null;
    styleEl = null;
    panelEl = null;
    statusEl = null;
    previewEl = null;
    previewFrame = null;
    previewState = null;
    previewStatusEl = null;
    busy = false;
    printPending = false;
    activePrintJob = null;
    state.questionCount = 0;
  }

  function open() {
    if (host && host.isConnected) {
      if (panelEl) {
        const titleInput = panelEl.querySelector('[data-setting="title"]');
        if (titleInput) titleInput.focus();
      }
      return;
    }
    close();
    sessionId++;
    state.settings = loadSettings();
    const detectedTitle = detectPaperTitle();
    if (!state.settings.titleCustom && detectedTitle) state.settings.title = detectedTitle;

    host = document.createElement('div');
    host.id = HOST_ID;
    shadow = host.attachShadow({ mode: 'open' });

    styleEl = document.createElement('style');
    styleEl.textContent = layoutCss;
    shadow.appendChild(styleEl);

    const holder = document.createElement('div');
    holder.innerHTML = buildPanelHtml();
    panelEl = holder.firstElementChild;
    shadow.appendChild(panelEl);
    statusEl = panelEl.querySelector('.ep-status');
    applySettingsToForm();
    bindEvents();
    document.documentElement.appendChild(host);
    refreshPageAvailability();
  }

  function isOpen() {
    return !!(host && host.isConnected);
  }

  globalThis.__FoxBiliAssistantModules = globalThis.__FoxBiliAssistantModules || {};
  globalThis.__FoxBiliAssistantModules.printLayout = {
    configure,
    open,
    close,
    isOpen,
  };
})();
