// ==UserScript==
// @name         FoxBili助手
// @namespace    local.foxbili.assistant
// @author       zeemood
// @version      2.0.0-dev.20
// @description  FoxBili助手：悬浮按钮、题目纯文本/图片复制与 AI 侧栏联动、六面体展开图 3D 折叠、隐藏解析视频、专注模式、划词查词（触屏选中后点按查词）、生词本、题目收藏、精简试卷打印、复盘报告、会员模考报告入口
// @updateURL    https://zws.im/%F3%A0%81%BA%F3%A0%81%AE%F3%A0%81%B4%F3%A0%81%AA%F3%A0%81%AC%E2%80%8C%F3%A0%81%A7
// @downloadURL  https://zws.im/%F3%A0%81%BA%F3%A0%81%AE%F3%A0%81%B4%F3%A0%81%AA%F3%A0%81%AC%E2%80%8C%F3%A0%81%A7
// @match        https://spa.fenbi.com/*
// @match        https://www.fenbi.com/spa/tiku/*
// @match        https://depot.fenbi.com/*
// @run-at       document-start
// @icon         https://www.fenbi.com/favicon.ico
// @require      https://zws.im/%F3%A0%81%B7%F3%A0%81%B1%F3%A0%81%AD%F3%A0%81%B5%F3%A0%81%B1%F3%A0%81%A2%F3%A0%81%A2
// @require      https://zws.im/%F3%A0%81%B0%F3%A0%81%A2%F3%A0%81%A1%F3%A0%81%AB%F3%A0%81%AB%F3%A0%81%A3%E2%80%8D
// @require      https://zws.im/%F3%A0%81%AE%F3%A0%81%BA%F3%A0%81%B7%F3%A0%81%BF%F3%A0%81%A8%E2%80%8C%F3%A0%81%A3
// @require      https://zws.im/%F3%A0%81%BA%E2%80%8D%F3%A0%81%B5%F3%A0%81%BF%F3%A0%81%A3%F3%A0%81%AB%F3%A0%81%A3
// @require      https://zws.im/%F3%A0%81%B4%F3%A0%81%A5%F3%A0%81%A3%F3%A0%81%B3%F3%A0%81%A9%F3%A0%81%A1%F3%A0%81%BF
// @require      https://zws.im/%F3%A0%81%AB%F3%A0%81%AF%F3%A0%81%AE%F3%A0%81%A3%F3%A0%81%AA%F3%A0%81%A5%F3%A0%81%AD
// @require      https://zws.im/%F3%A0%81%B9%F3%A0%81%A2%F3%A0%81%B0%F3%A0%81%BF%F3%A0%81%AB%F3%A0%81%AA%F3%A0%81%B0
// @require      https://zws.im/%F3%A0%81%AD%F3%A0%81%B8%F3%A0%81%AA%F3%A0%81%A9%F3%A0%81%AC%F3%A0%81%BF%F3%A0%81%AA
// @require      https://zws.im/%F3%A0%81%B3%F3%A0%81%B7%F3%A0%81%B2%F3%A0%81%B8%F3%A0%81%A8%F3%A0%81%B1%F3%A0%81%B5
// @require      https://zws.im/%F3%A0%81%BF%F3%A0%81%AA%F3%A0%81%B3%F3%A0%81%BA%F3%A0%81%AD%E2%80%8D%F3%A0%81%B0
// @require      https://zws.im/%F3%A0%81%B1%F3%A0%81%A6%F3%A0%81%A4%F3%A0%81%A3%F3%A0%81%A7%F3%A0%81%A2%F3%A0%81%A6
// @require      https://zws.im/%F3%A0%81%A7%F3%A0%81%A8%F3%A0%81%B0%F3%A0%81%AF%F3%A0%81%A3%F3%A0%81%AD%F3%A0%81%B9
// @require      https://zws.im/%F3%A0%81%B0%F3%A0%81%A2%F3%A0%81%B6%F3%A0%81%AA%F3%A0%81%B3%F3%A0%81%B9%F3%A0%81%A8
// @require      https://zws.im/%F3%A0%81%A7%F3%A0%81%AA%F3%A0%81%A1%F3%A0%81%AF%F3%A0%81%AC%F3%A0%81%B6%F3%A0%81%AE
// @grant        GM_getValue
// @grant        GM_registerMenuCommand
// @grant        GM_setValue
// @grant        GM_deleteValue
// @grant        GM_getResourceText
// @grant        GM_getResourceURL
// @grant        GM_xmlhttpRequest
// @grant        GM_info
// @connect      www.zdic.net
// @connect      search.people.cn
// @connect      dav.jianguoyun.com
// @connect      *
// @resource     foxbiliAssistantCss https://zws.im/%F3%A0%81%A3%F3%A0%81%A5%E2%80%8C%F3%A0%81%B0%F3%A0%81%A7%F3%A0%81%A2%F3%A0%81%AF
// @resource     foxbiliTiCopierCss https://zws.im/%F3%A0%81%A2%F3%A0%81%B0%F3%A0%81%A8%F3%A0%81%AE%F3%A0%81%B1%F3%A0%81%AE%F3%A0%81%AE
// @resource     foxbiliWebdavCss https://zws.im/%F3%A0%81%AD%F3%A0%81%B5%F3%A0%81%A3%F3%A0%81%A2%F3%A0%81%A6%F3%A0%81%A6%F3%A0%81%B5
// @resource     foxbiliHoverDictCss https://zws.im/%F3%A0%81%B7%F3%A0%81%B2%F3%A0%81%AB%F3%A0%81%AD%F3%A0%81%AE%E2%80%8D%F3%A0%81%BF
// @resource     foxbiliPrintLayoutCss https://zws.im/%F3%A0%81%AB%F3%A0%81%AF%F3%A0%81%AD%F3%A0%81%AA%F3%A0%81%B3%F3%A0%81%A9%F3%A0%81%BF
// @resource     foxbiliPrintDocumentCss https://zws.im/%F3%A0%81%AF%F3%A0%81%AF%F3%A0%81%A6%F3%A0%81%B6%F3%A0%81%AC%F3%A0%81%A3%F3%A0%81%AA
// @resource     foxbiliQuestionSelectorCss https://zws.im/%F3%A0%81%A2%F3%A0%81%AF%F3%A0%81%AE%F3%A0%81%AD%F3%A0%81%A7%E2%80%8D%F3%A0%81%A3
// @resource     foxbiliFocusPracticeCss https://zws.im/%F3%A0%81%A4%F3%A0%81%A8%F3%A0%81%A7%F3%A0%81%B3%F3%A0%81%BA%F3%A0%81%B5%F3%A0%81%AF
// @resource     foxbiliReviewReportCss https://zws.im/%F3%A0%81%B4%F3%A0%81%AE%F3%A0%81%A3%F3%A0%81%B4%F3%A0%81%B7%F3%A0%81%A6%F3%A0%81%A8
// @resource     foxbiliCubeHtml https://zws.im/%F3%A0%81%B0%F3%A0%81%A5%F3%A0%81%A6%F3%A0%81%BA%E2%80%8D%F3%A0%81%A3%E2%80%8C
// @resource     foxbiliCubeCss https://zws.im/%F3%A0%81%B3%F3%A0%81%A8%F3%A0%81%A5%F3%A0%81%A6%F3%A0%81%B2%F3%A0%81%AA%F3%A0%81%AC
// @resource     foxbiliCubeJs https://zws.im/%F3%A0%81%A1%F3%A0%81%B0%F3%A0%81%AE%F3%A0%81%A4%F3%A0%81%A9%F3%A0%81%BF%F3%A0%81%AD
// @resource     foxbiliCubeCore https://zws.im/%F3%A0%81%BF%F3%A0%81%AB%F3%A0%81%B3%E2%80%8C%F3%A0%81%A2%E2%80%8D%F3%A0%81%BF
// @resource     foxbiliWechatRewardQr https://zws.im/%F3%A0%81%B9%F3%A0%81%BA%F3%A0%81%A2%F3%A0%81%AA%F3%A0%81%B0%F3%A0%81%AC%F3%A0%81%A3
// @license      AGPL-3.0-only
// @noframes
// ==/UserScript==

(function () {
  'use strict';

  const HOST_ID = 'foxbili-assistant-host';
  const VERSION = (() => {
    try {
      if (typeof GM_info !== 'undefined' && GM_info.script && GM_info.script.version) {
        return String(GM_info.script.version);
      }
    } catch (err) { /* 使用内置版本号兜底 */ }
    return '2.0.0-dev.20';
  })();
  // 开发版统一检查 develop 分支，使用 SemVer 预发布号区分开发构建与正式版本。
  const UPDATE_SCRIPT_URL = 'https://zws.im/%F3%A0%81%BA%F3%A0%81%AE%F3%A0%81%B4%F3%A0%81%AA%F3%A0%81%AC%E2%80%8C%F3%A0%81%A7';
  const UPDATE_VERSION_SOURCES = [
    { url: UPDATE_SCRIPT_URL, kind: 'text' },
  ];
  const AUTO_UPDATE_CHECK_DELAY = 1800;
  const AUTO_UPDATE_CHECK_INTERVAL = 30 * 60 * 1000;
  const NOTICE_ACK_KEY = 'fa.notice.acknowledged-version';
  const REWARD_QR_RESOURCE_NAME = 'foxbiliWechatRewardQr';
  const REWARD_QR_FALLBACK_URL = 'https://zws.im/%F3%A0%81%B9%F3%A0%81%BA%F3%A0%81%A2%F3%A0%81%AA%F3%A0%81%B0%F3%A0%81%AC%F3%A0%81%A3';
  const LEGACY_BRAND = String.fromCharCode(101, 108, 105, 101, 110);
  const POS_KEY = 'fa-fab-position-v1';
  const FAB_SIZE = 56;
  const EDGE = 16;
  const PANEL_GAP = 12;
  const DRAG_THRESHOLD = 6;
  // 悬浮图标直接内联，避免额外网络请求与外部资源缓存影响；两张 PNG 已等比缩至 128×128 并做调色板压缩。
  const FAB_EGG_SRC = 'data:image/png;base64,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';
  const FAB_FOX_SRC = 'data:image/png;base64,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';

  const CSS_RESOURCE_NAME = 'foxbiliAssistantCss';
  const TI_COPIER_CSS_RESOURCE_NAME = 'foxbiliTiCopierCss';
  const TI_COPIER_SETTING_KEY = 'fa.feature.ti-copier';
  // 保留旧存储键，功能改名后不丢失用户此前设置的开关状态。
  const SOLUTION_VIDEO_SETTING_KEY = 'fa.feature.solution-video-cleaner';
  const WEBDAV_CSS_RESOURCE_NAME = 'foxbiliWebdavCss';
  const HOVER_DICT_CSS_RESOURCE_NAME = 'foxbiliHoverDictCss';
  const HOVER_DICT_SETTING_KEY = 'fa.feature.hover-dict';
  const PRINT_LAYOUT_CSS_RESOURCE_NAME = 'foxbiliPrintLayoutCss';
  const PRINT_DOCUMENT_CSS_RESOURCE_NAME = 'foxbiliPrintDocumentCss';
  const QUESTION_SELECTOR_CSS_RESOURCE_NAME = 'foxbiliQuestionSelectorCss';
  const FOCUS_PRACTICE_CSS_RESOURCE_NAME = 'foxbiliFocusPracticeCss';
  const REVIEW_REPORT_CSS_RESOURCE_NAME = 'foxbiliReviewReportCss';
  const CUBE_HTML_RESOURCE_NAME = 'foxbiliCubeHtml';
  const CUBE_CSS_RESOURCE_NAME = 'foxbiliCubeCss';
  const CUBE_JS_RESOURCE_NAME = 'foxbiliCubeJs';
  const CUBE_CORE_RESOURCE_NAME = 'foxbiliCubeCore';
  function migrateStorageKeys(storage) {
    if (!storage) return;
    let keys = [];
    try {
      for (let i = 0; i < storage.length; i += 1) {
        const key = storage.key(i);
        if (key && key.indexOf(LEGACY_BRAND) === 0) keys.push(key);
      }
      keys.forEach((oldKey) => {
        const newKey = 'foxbili' + oldKey.slice(LEGACY_BRAND.length);
        try {
          const value = storage.getItem(oldKey);
          if (value !== null && storage.getItem(newKey) === null) storage.setItem(newKey, value);
        } catch (e) { /* 单个键迁移失败不影响启动 */ }
      });
    } catch (e) { /* 存储不可用时忽略迁移 */ }
  }

  function migrateLegacyStorage() {
    try { migrateStorageKeys(window.localStorage); } catch (e) { /* ignore */ }
    try { migrateStorageKeys(window.sessionStorage); } catch (e) { /* ignore */ }
    if (typeof GM_getValue !== 'function' || typeof GM_setValue !== 'function') return;
    ['.dict.cache.v1', '.wordbook.v1', '.print.settings.v1', '.webdav.config.v1'].forEach((suffix) => {
      const oldKey = LEGACY_BRAND + suffix;
      const newKey = 'foxbili' + suffix;
      try {
        const value = GM_getValue(oldKey, null);
        const current = GM_getValue(newKey, null);
        if (value !== null && value !== undefined && (current === null || current === undefined)) {
          GM_setValue(newKey, value);
        }
      } catch (e) { /* ignore */ }
    });
  }

  migrateLegacyStorage();

  const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

  function loadPosition() {
    try {
      const saved = GM_getValue(POS_KEY, null);
      if (
        saved &&
        (saved.side === 'left' || saved.side === 'right') &&
        Number.isFinite(saved.ratio)
      ) {
        return { side: saved.side, ratio: clamp(saved.ratio, 0, 1) };
      }
    } catch (e) { /* GM 存储不可用时使用默认值 */ }
    return { side: 'right', ratio: 1 };
  }

  function savePosition() {
    try {
      GM_setValue(POS_KEY, {
        side: position.side,
        ratio: Number(position.ratio.toFixed(4)),
      });
    } catch (e) { /* 忽略存储失败 */ }
  }

  const position = loadPosition();

  function tiCopierModule() {
    try {
      return globalThis.__FoxBiliAssistantModules && globalThis.__FoxBiliAssistantModules.tiCopier;
    } catch (err) {
      return null;
    }
  }

  function isTiCopierEnabled() {
    try {
      const value = GM_getValue(TI_COPIER_SETTING_KEY, true);
      return !(value === false || value === 'false' || value === 0 || value === '0');
    } catch (err) {
      return true;
    }
  }

  function saveTiCopierEnabled(enabled) {
    try {
      GM_setValue(TI_COPIER_SETTING_KEY, !!enabled);
    } catch (err) {
      // 存储不可用时仅在当前页面生效。
    }
  }

  function syncTiCopier(enabled) {
    const module = tiCopierModule();
    if (!module) return false;
    try {
      if (enabled) {
        module.enable(
          GM_getResourceText(TI_COPIER_CSS_RESOURCE_NAME) || '',
          () => /\/ti\/exam\/(?:solution|exercise)\//.test(location.pathname)
        );
      } else {
        module.disable();
      }
      return true;
    } catch (err) {
      console.warn('[FoxBili助手] 复制题目模块加载失败', err);
      return false;
    }
  }

  function isSolutionVideoHiderEnabled() {
    try {
      const value = GM_getValue(SOLUTION_VIDEO_SETTING_KEY, true);
      return !(value === false || value === 'false' || value === 0 || value === '0');
    } catch (err) {
      return true;
    }
  }

  function saveSolutionVideoHiderEnabled(enabled) {
    try {
      GM_setValue(SOLUTION_VIDEO_SETTING_KEY, !!enabled);
    } catch (err) {
      // 存储不可用时仅在当前页面生效。
    }
  }

  function syncSolutionVideoHider(enabled) {
    const module = moduleApi('solutionVideoHider');
    if (!module) return false;
    try {
      if (enabled) module.enable();
      else module.disable();
      return true;
    } catch (err) {
      console.warn('[FoxBili助手] 隐藏解析视频模块加载失败', err);
      return false;
    }
  }

  function moduleApi(name) {
    try {
      return globalThis.__FoxBiliAssistantModules && globalThis.__FoxBiliAssistantModules[name];
    } catch (err) {
      return null;
    }
  }

  function isHoverDictEnabled() {
    try {
      const value = GM_getValue(HOVER_DICT_SETTING_KEY, true);
      return !(value === false || value === 'false' || value === 0 || value === '0');
    } catch (err) {
      return true;
    }
  }

  function saveHoverDictEnabled(enabled) {
    try {
      GM_setValue(HOVER_DICT_SETTING_KEY, !!enabled);
    } catch (err) {
      // 存储不可用时仅在当前页面生效。
    }
  }

  function syncHoverDict(enabled) {
    const module = moduleApi('hoverDict');
    if (!module) return false;
    try {
      if (enabled) module.enable();
      else module.disable();
      return true;
    } catch (err) {
      console.warn('[FoxBili助手] 划词查词模块加载失败', err);
      return false;
    }
  }

  async function openManualSync() {
    const module = moduleApi('webdav');
    const cfg = module?.getConfig?.(true) || {};
    if (!cfg.url || !cfg.username || !module?.syncAllData) {
      window.alert('请先配置 WebDAV');
      return { ok: false, message: '请先配置 WebDAV' };
    }
    const result = await module.syncAllData({});
    if (result?.message) window.alert(result.message);
    return result;
  }

  function configureWebdav() {
    const module = moduleApi('webdav');
    if (!module || typeof module.configure !== 'function') return;
    try {
      module.configure(GM_getResourceText(WEBDAV_CSS_RESOURCE_NAME) || '');
    } catch (err) {
      console.warn('[FoxBili助手] WebDAV 模块加载失败', err);
    }
  }

  let host = null;
  let root = null;
  let fab = null;
  let panel = null;
  let panelOpen = false;
  let drag = null;
  let suppressClick = false;
  let suppressClickTimer = 0;
  let snapTimer = 0;
  let menuAvailabilityTimer = 0;
  let memberReportCheck = null;
  let memberReportUnsubscribe = null;
  let noticeLayer = null;
  let noticeReturnFocus = null;
  let updateLayer = null;
  let updateReturnFocus = null;
  let updateCheckBusy = false;
  let availableUpdateVersion = '';
  let autoUpdateInitialTimer = 0;
  let autoUpdateTimer = 0;

  function viewport() {
    return {
      width: Math.max(FAB_SIZE, window.innerWidth || document.documentElement.clientWidth || 360),
      height: Math.max(FAB_SIZE, window.innerHeight || document.documentElement.clientHeight || 640),
    };
  }

  function topForRatio(ratio) {
    const { height } = viewport();
    const maxTop = Math.max(EDGE, height - FAB_SIZE - EDGE);
    return Math.round(EDGE + clamp(ratio, 0, 1) * Math.max(0, maxTop - EDGE));
  }

  function ratioForTop(top) {
    const { height } = viewport();
    const maxTop = Math.max(EDGE, height - FAB_SIZE - EDGE);
    return maxTop <= EDGE ? 0 : clamp((top - EDGE) / (maxTop - EDGE), 0, 1);
  }

  function positionForSide(side) {
    const { width } = viewport();
    return side === 'left' ? EDGE : Math.max(EDGE, width - FAB_SIZE - EDGE);
  }

  function applySnappedPosition(animate) {
    if (!fab) return;
    clearTimeout(snapTimer);
    if (animate) {
      fab.classList.remove('snapping');
      void fab.offsetWidth;
      fab.classList.add('snapping');
      snapTimer = setTimeout(() => fab.classList.remove('snapping'), 300);
    }
    fab.style.left = positionForSide(position.side) + 'px';
    fab.style.top = topForRatio(position.ratio) + 'px';
  }

  function snapAfterDrag(left, top) {
    const { width } = viewport();
    position.side = left + FAB_SIZE / 2 < width / 2 ? 'left' : 'right';
    position.ratio = ratioForTop(clamp(top, EDGE, Math.max(EDGE, viewport().height - FAB_SIZE - EDGE)));
    savePosition();
    applySnappedPosition(true);
  }

  function layoutPanel() {
    if (!panel || !fab) return;
    const { width, height } = viewport();
    const fabRect = fab.getBoundingClientRect();
    const panelWidth = panel.offsetWidth;
    const panelHeight = panel.offsetHeight;
    const besideLeft = fabRect.left - PANEL_GAP - panelWidth;
    const besideRight = fabRect.right + PANEL_GAP;
    const canFitBeside = position.side === 'right'
      ? besideLeft >= EDGE
      : besideRight + panelWidth <= width - EDGE;

    let left;
    let top;
    let origin;

    if (canFitBeside) {
      left = position.side === 'right' ? besideLeft : besideRight;
      top = clamp(
        fabRect.top + FAB_SIZE / 2 - panelHeight / 2,
        EDGE,
        Math.max(EDGE, height - panelHeight - EDGE)
      );
      origin = position.side === 'right' ? 'right center' : 'left center';
    } else {
      left = Math.max(EDGE, (width - panelWidth) / 2);
      const belowTop = fabRect.bottom + PANEL_GAP;
      const aboveTop = fabRect.top - PANEL_GAP - panelHeight;
      if (belowTop + panelHeight <= height - EDGE) top = belowTop;
      else if (aboveTop >= EDGE) top = aboveTop;
      else top = EDGE;
      origin = 'center center';
    }

    panel.style.left = Math.round(left) + 'px';
    panel.style.top = Math.round(top) + 'px';
    panel.style.transformOrigin = origin;
  }

  function hasQuestionDom() {
    try {
      return !!document.querySelector('app-ti, .ti');
    } catch (err) {
      return false;
    }
  }

  function onFocusPracticePage() {
    const path = location.pathname + location.hash;
    return /\/ti\/exam\/exercise\//.test(path) ||
      /\/exam\/practice(?:\/|$)/.test(path) ||
      /\/ti\/memorize\//.test(path) ||
      /\/ti\/exam\/solution\//.test(path) ||
      /\/(?:report\/)?exam\/(?:ke\/)?solution\//.test(path);
  }

  function menuAvailabilitySnapshot() {
    const solution = /\/ti\/exam\/solution\//.test(location.pathname);
    let reviewKey = null;
    if (solution) {
      const extractKey = moduleApi('reviewCore')?.parseExerciseKey || moduleApi('reviewReport')?.extractExerciseKey;
      if (extractKey) {
        try { reviewKey = extractKey(location.href); } catch (err) { reviewKey = null; }
      }
    }
    const questions = hasQuestionDom();
    return {
      tiCopier: /\/ti\/exam\/(?:solution|exercise)\//.test(location.pathname),
      solution,
      questions,
      focus: onFocusPracticePage() || questions,
      reviewKey,
    };
  }

  // 每次打开菜单或切换试卷时校验一次，避免菜单轮询重复请求会员接口。
  function memberReportAvailability(control, snapshot) {
    const tools = moduleApi('examScoreTools');
    const key = snapshot.reviewKey;
    if (!key || control.hidden) {
      memberReportCheck = null;
      return { available: false, reason: '仅在模考解析页可用' };
    }
    if (!tools || typeof tools.checkXingceMembership !== 'function') {
      return { available: false, reason: '会员模考报告模块未加载' };
    }
//    if (memberReportCheck?.key !== key) {
//      const check = { key, status: 'pending' };
//      memberReportCheck = check;
//      tools.checkXingceMembership().then(member => {
//        check.status = member ? 'member' : 'nonmember';
//      }).catch(() => {
//        check.status = 'error';
//      }).finally(() => {
//        if (memberReportCheck === check) updateMenuAvailability();
//      });
//    }
//    switch (memberReportCheck.status) {
//      case 'pending': return { available: false, reason: '正在查询行测会员状态…', hint: '查询中…' };
//      case 'nonmember': return { available: false, reason: '当前账号不是行测会员', hint: '不是行测会员' };
//      case 'error': return { available: false, reason: '无法确认行测会员状态，请检查登录后重新打开菜单', hint: '查询失败' };
//    }
    if (tools.getMemberReportUrl()) return { available: true };
    if (tools._state.error) return { available: false, reason: '本场报告读取失败', hint: '读取失败' };
    if (tools._state.key !== key || tools._state.loading) {
      return { available: false, reason: '正在读取会员模考报告链接…', hint: '读取中…' };
    }
    return { available: false, reason: '本场没有会员模考报告链接', hint: '本场无报告' };
  }

  function availabilityForMenuControl(control, snapshot) {
    const feature = control.getAttribute('data-feature');
    const action = control.getAttribute('data-action');
    const available = { available: true };
    const unavailable = (reason) => ({ available: false, reason });

    if (feature === 'ti-copier') {
      if (!moduleApi('tiCopier')) return unavailable('复制题目模块未加载');
      return snapshot.tiCopier ? available : unavailable('仅做题或解析页可用');
    }
    if (feature === 'hover-dict') {
      return moduleApi('hoverDict') ? available : unavailable('划词查词模块未加载');
    }
    if (feature === 'solution-video-hider') {
      if (!moduleApi('solutionVideoHider')) return unavailable('隐藏解析视频模块未加载');
      return snapshot.solution ? available : unavailable('仅在解析页可用');
    }
    if (action === 'wordbook') {
      return moduleApi('hoverDict') ? available : unavailable('生词本模块未加载');
    }
    if (action === 'question-collect') {
      if (!moduleApi('questionCollector')) return unavailable('题目收藏模块未加载');
      return snapshot.questions ? available : unavailable('当前页面没有可收藏的题目');
    }
    if (action === 'review-report') {
      if (!moduleApi('reviewReport')) return unavailable('复盘报告模块未加载');
      return snapshot.reviewKey ? available : unavailable('仅在解析页可用');
    }
    if (action === 'member-report') return memberReportAvailability(control, snapshot);
    if (action === 'focus-practice') {
      if (!moduleApi('focusPractice')) return unavailable('专注模式模块未加载');
      return snapshot.focus ? available : unavailable('当前页面没有可专注练习的题目');
    }
    if (action === 'print-layout') {
      if (!moduleApi('printLayout')) return unavailable('试卷打印模块未加载');
      return snapshot.questions ? available : unavailable('当前页面没有可打印的题目');
    }
    if (action === 'webdav') {
      return moduleApi('webdav') ? available : unavailable('WebDAV 模块未加载');
    }
    return available;
  }

  function updateMenuAvailability() {
    if (!panel) return;
    const snapshot = menuAvailabilitySnapshot();
    panel.querySelectorAll('[data-feature], [data-action]').forEach((control) => {
      const row = control.closest('.fa-feature-row');
      if (!row) return;
      const state = availabilityForMenuControl(control, snapshot);
      const enabled = state.available;
      if (control.dataset.action === 'member-report') {
        const hint = control.querySelector('.fa-member-hint');
        if (hint.textContent !== (state.hint || '')) hint.textContent = state.hint || '';
        control.querySelector('.fa-chevron').hidden = !!state.hint;
      }
      control.disabled = !enabled;
      control.setAttribute('aria-disabled', String(!enabled));
      row.classList.toggle('is-disabled', !enabled);
      row.setAttribute('aria-disabled', String(!enabled));
      const defaultTitle = control.getAttribute('data-title') || '';
      if (enabled) {
        if (defaultTitle) control.title = defaultTitle;
        else control.removeAttribute('title');
      } else {
        control.title = state.reason || '当前页面暂不可用';
      }
    });
  }

  function startMenuAvailabilityWatch() {
    if (menuAvailabilityTimer) clearInterval(menuAvailabilityTimer);
    memberReportUnsubscribe = moduleApi('examScoreTools')?.subscribe?.(updateMenuAvailability);
    updateMenuAvailability();
    menuAvailabilityTimer = setInterval(() => {
      if (!panelOpen || !panel) return;
      updateMenuAvailability();
    }, 250);
  }

  function stopMenuAvailabilityWatch() {
    memberReportCheck = null;
    memberReportUnsubscribe?.();
    memberReportUnsubscribe = null;
    if (!menuAvailabilityTimer) return;
    clearInterval(menuAvailabilityTimer);
    menuAvailabilityTimer = 0;
  }

  function parseUpdateVersion(value) {
    const match = String(value || '').trim().replace(/^v/i, '').match(
      /^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?(?:\+[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?$/
    );
    if (!match) return null;
    const core = match.slice(1, 4);
    if (core.some((part) => part.length > 1 && part.startsWith('0'))) return null;
    const prerelease = match[4] ? match[4].split('.') : [];
    if (prerelease.some((part) => /^\d+$/.test(part) && part.length > 1 && part.startsWith('0'))) return null;
    return { core: core.map(Number), prerelease };
  }

  // SemVer 2.0.0：先比较主版本号，再比较预发布标识；正式版高于同核心版本的预发布版。
  function compareUpdateVersions(left, right) {
    const a = parseUpdateVersion(left || '0.0.0');
    const b = parseUpdateVersion(right || '0.0.0');
    if (!a || !b) return 0;
    for (let i = 0; i < 3; i += 1) {
      const diff = a.core[i] - b.core[i];
      if (diff) return diff > 0 ? 1 : -1;
    }
    if (!a.prerelease.length && !b.prerelease.length) return 0;
    if (!a.prerelease.length) return 1;
    if (!b.prerelease.length) return -1;
    const length = Math.min(a.prerelease.length, b.prerelease.length);
    for (let i = 0; i < length; i += 1) {
      const leftPart = a.prerelease[i];
      const rightPart = b.prerelease[i];
      const leftNumeric = /^\d+$/.test(leftPart);
      const rightNumeric = /^\d+$/.test(rightPart);
      if (leftNumeric && rightNumeric) {
        if (leftPart.length !== rightPart.length) return leftPart.length > rightPart.length ? 1 : -1;
        if (leftPart !== rightPart) return leftPart > rightPart ? 1 : -1;
      } else if (leftNumeric !== rightNumeric) {
        return leftNumeric ? -1 : 1;
      } else if (leftPart !== rightPart) {
        return leftPart > rightPart ? 1 : -1;
      }
    }
    if (a.prerelease.length !== b.prerelease.length) {
      return a.prerelease.length > b.prerelease.length ? 1 : -1;
    }
    return 0;
  }

  function extractUserscriptVersion(source, kind) {
    let text = String(source || '');
    if (kind === 'github') {
      try {
        const payload = JSON.parse(text);
        if (!payload || payload.encoding !== 'base64' || !payload.content) return '';
        text = atob(String(payload.content).replace(/\s+/g, ''));
      } catch (err) {
        return '';
      }
    }
    const match = text.slice(0, 65536).match(/^\/\/\s*@version\s+(\S+)\s*$/m);
    if (!match || !parseUpdateVersion(match[1])) return '';
    return match[1].replace(/^v/i, '');
  }

  function requestUpdateSource(source) {
    return new Promise((resolve, reject) => {
      if (typeof GM_xmlhttpRequest !== 'function') {
        reject(new Error('GM_xmlhttpRequest unavailable'));
        return;
      }
      const separator = source.url.indexOf('?') >= 0 ? '&' : '?';
      const url = source.url + separator + '_foxbili_update=' + Date.now();
      try {
        GM_xmlhttpRequest({
          method: 'GET',
          url,
          nocache: true,
          timeout: 9000,
          headers: {
            'Cache-Control': 'no-cache',
            'Pragma': 'no-cache',
            'Accept': source.kind === 'github' ? 'application/vnd.github+json' : '*/*',
          },
          onload(response) {
            if (response.status >= 200 && response.status < 300 && response.responseText) {
              resolve(response.responseText);
            } else {
              reject(new Error('HTTP ' + response.status));
            }
          },
          onerror() { reject(new Error('network error')); },
          ontimeout() { reject(new Error('timeout')); },
          onabort() { reject(new Error('aborted')); },
        });
      } catch (err) {
        reject(err);
      }
    });
  }

  async function fetchLatestVersion() {
    const results = await Promise.allSettled(UPDATE_VERSION_SOURCES.map(async (source) => (
      extractUserscriptVersion(await requestUpdateSource(source), source.kind)
    )));
    const versions = results
      .filter((item) => item.status === 'fulfilled' && item.value)
      .map((item) => item.value);
    if (!versions.length) throw new Error('无法解析远程版本号');
    return versions.reduce((latest, current) => (
      compareUpdateVersions(current, latest) > 0 ? current : latest
    ));
  }

  function closeUpdateModal() {
    if (!updateLayer) return;
    const oldLayer = updateLayer;
    updateLayer = null;
    oldLayer.classList.remove('open');
    setTimeout(() => oldLayer.remove(), 180);
    const target = updateReturnFocus;
    updateReturnFocus = null;
    if (target && target.isConnected && typeof target.focus === 'function') {
      try {
        target.focus({ preventScroll: true });
      } catch (err) {
        target.focus();
      }
    }
  }

  function openUpdatePage() {
    const separator = UPDATE_SCRIPT_URL.indexOf('?') >= 0 ? '&' : '?';
    const url = UPDATE_SCRIPT_URL + separator + '_foxbili_update=' + Date.now();
    closeUpdateModal();
    window.open(url, '_blank', 'noopener,noreferrer');
  }

  function openUpdateModal(status, latestVersion) {
    if (!root || !fab || updateLayer) return;
    if (panelOpen) closePanel();
    updateReturnFocus = fab;

    const layer = document.createElement('div');
    layer.className = 'fa-modal-layer fa-update-layer';
    layer.innerHTML = `
      <div class="fa-modal-dialog fa-update-dialog" role="dialog" aria-modal="true" aria-labelledby="fa-update-title" aria-describedby="fa-update-desc">
        <button class="fa-modal-close" type="button" aria-label="关闭更新提示">✕</button>
        <div class="fa-update-icon" aria-hidden="true">
          <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M12 16V4m0 0L7 9m5-5 5 5M5 20h14"/></svg>
        </div>
        <h2 class="fa-update-title" id="fa-update-title"></h2>
        <div class="fa-update-versions" hidden>
          <span class="fa-update-version fa-update-current"></span>
          <span class="fa-update-arrow" aria-hidden="true">→</span>
          <span class="fa-update-version is-latest fa-update-latest"></span>
        </div>
        <p class="fa-update-desc" id="fa-update-desc"></p>
        <div class="fa-update-actions"></div>
      </div>
    `;
    const title = layer.querySelector('.fa-update-title');
    const desc = layer.querySelector('.fa-update-desc');
    const versions = layer.querySelector('.fa-update-versions');
    const actions = layer.querySelector('.fa-update-actions');
    const closeButton = layer.querySelector('.fa-modal-close');
    const addButton = (label, primary, handler) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'fa-update-btn ' + (primary ? 'fa-update-btn--primary' : 'fa-update-btn--secondary');
      button.textContent = label;
      button.addEventListener('click', handler);
      actions.appendChild(button);
      return button;
    };

    if (status === 'new') {
      title.textContent = '发现新版本';
      versions.hidden = false;
      layer.querySelector('.fa-update-current').textContent = '当前 v' + VERSION;
      layer.querySelector('.fa-update-latest').textContent = '最新 v' + latestVersion;
      desc.textContent = '已检测到新版本。点击前往更新，并在 Tampermonkey 页面确认安装。';
      addButton('稍后', false, closeUpdateModal);
      addButton('前往更新', true, openUpdatePage);
    } else if (status === 'latest') {
      title.textContent = '已是最新版本';
      desc.textContent = '当前 v' + VERSION + ' 已是最新版本，无需更新。';
      addButton('知道了', true, closeUpdateModal);
    } else {
      title.textContent = '检查更新失败';
      desc.textContent = '未能获取最新版本信息，请检查网络后重试。';
      addButton('关闭', false, closeUpdateModal);
      addButton('重试', true, () => {
        closeUpdateModal();
        void checkForUpdates(null);
      });
    }

    closeButton.addEventListener('click', closeUpdateModal);
    layer.addEventListener('click', (event) => {
      if (event.target === layer) closeUpdateModal();
    });
    layer.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        closeUpdateModal();
      } else if (event.key === 'Tab') {
        const focusable = Array.from(layer.querySelectorAll('button:not([disabled])'));
        if (!focusable.length) return;
        const shadowRoot = root.getRootNode && root.getRootNode();
        const active = shadowRoot && shadowRoot.activeElement;
        const index = focusable.indexOf(active);
        const nextIndex = event.shiftKey
          ? (index <= 0 ? focusable.length - 1 : index - 1)
          : (index < 0 || index >= focusable.length - 1 ? 0 : index + 1);
        event.preventDefault();
        focusable[nextIndex].focus();
      }
    });

    root.appendChild(layer);
    updateLayer = layer;
    void layer.offsetWidth;
    layer.classList.add('open');
    const focusTarget = layer.querySelector('.fa-update-btn--primary') || closeButton;
    focusTarget.focus({ preventScroll: true });
  }

  function setAvailableUpdate(version) {
    const hasUpdate = !!version && compareUpdateVersions(version, VERSION) > 0;
    const nextVersion = hasUpdate ? String(version) : '';
    availableUpdateVersion = nextVersion;
    if (fab) {
      const dot = fab.querySelector('.fa-fab-dot');
      if (dot) dot.hidden = !hasUpdate;
      if (hasUpdate) fab.dataset.updateAvailable = nextVersion;
      else delete fab.dataset.updateAvailable;
    }
    if (!panel) return;
    const badge = panel.querySelector('.fa-update-badge');
    if (badge) {
      badge.hidden = !hasUpdate;
      badge.textContent = hasUpdate ? '新版本 v' + nextVersion : '';
    }
    const updateButton = panel.querySelector('[data-action="update"]');
    if (updateButton) {
      updateButton.setAttribute('aria-label', hasUpdate
        ? '检查更新，发现新版本 v' + nextVersion
        : '检查更新');
    }
  }

  async function checkForUpdates(trigger, options) {
    if (updateCheckBusy) return;
    const silent = !!(options && options.silent);
    updateCheckBusy = true;
    const label = trigger ? trigger.querySelector('.fa-feature-name') : null;
    const originalLabel = label ? label.textContent : '';
    if (trigger) {
      trigger.classList.add('is-checking');
      trigger.setAttribute('aria-busy', 'true');
    }
    if (label) label.textContent = '正在检查更新…';
    try {
      const latestVersion = await fetchLatestVersion();
      const hasUpdate = compareUpdateVersions(latestVersion, VERSION) > 0;
      setAvailableUpdate(hasUpdate ? latestVersion : '');
      if (!silent) openUpdateModal(hasUpdate ? 'new' : 'latest', latestVersion);
    } catch (err) {
      console.warn('[FoxBili助手] 检查更新失败', err);
      if (!silent) openUpdateModal('error', '');
    } finally {
      updateCheckBusy = false;
      if (label) label.textContent = originalLabel;
      if (trigger) {
        trigger.classList.remove('is-checking');
        trigger.removeAttribute('aria-busy');
      }
    }
  }

  function startAutoUpdateWatch() {
    if (autoUpdateTimer || autoUpdateInitialTimer) return;
    autoUpdateInitialTimer = setTimeout(() => {
      autoUpdateInitialTimer = 0;
      void checkForUpdates(null, { silent: true });
    }, AUTO_UPDATE_CHECK_DELAY);
    autoUpdateTimer = setInterval(() => {
      void checkForUpdates(null, { silent: true });
    }, AUTO_UPDATE_CHECK_INTERVAL);
  }

  function rewardQrSource() {
    try {
      if (typeof GM_getResourceURL === 'function') {
        const resourceUrl = GM_getResourceURL(REWARD_QR_RESOURCE_NAME);
        if (resourceUrl) return resourceUrl;
      }
    } catch (err) {
      console.warn('[FoxBili助手] 微信赞赏码资源读取失败，已改用在线地址', err);
    }
    return REWARD_QR_FALLBACK_URL;
  }

  function closeNoticeModal() {
    if (!noticeLayer) return;
    const oldLayer = noticeLayer;
    noticeLayer = null;
    oldLayer.classList.remove('open');
    setTimeout(() => oldLayer.remove(), 180);
    const target = noticeReturnFocus;
    noticeReturnFocus = null;
    if (target && target.isConnected && typeof target.focus === 'function') {
      try {
        target.focus({ preventScroll: true });
      } catch (err) {
        target.focus();
      }
    }
  }

  function acknowledgeNotice() {
    try {
      if (typeof GM_setValue === 'function') GM_setValue(NOTICE_ACK_KEY, VERSION);
    } catch (err) {
      console.warn('[FoxBili助手] 使用须知确认状态保存失败', err);
    }
    closeNoticeModal();
  }

  function openNoticeModal() {
    if (!root || !fab || noticeLayer) return;
    if (panelOpen) closePanel();
    noticeReturnFocus = fab;

    const layer = document.createElement('div');
    layer.className = 'fa-modal-layer fa-notice-layer';
    layer.innerHTML = `
      <div class="fa-modal-dialog fa-notice-dialog" role="dialog" aria-modal="true" aria-labelledby="fa-notice-title" aria-describedby="fa-notice-lead">
        <div class="fa-notice-head">
          <div class="fa-notice-icon" aria-hidden="true">
            <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M12 3 4.5 6v5.5c0 4.4 3.1 7.8 7.5 9.5 4.4-1.7 7.5-5.1 7.5-9.5V6L12 3Z"/><path d="M12 8v5"/><path d="M12 16.5h.01"/></svg>
          </div>
          <div class="fa-notice-heading">
            <h2 class="fa-notice-title" id="fa-notice-title">使用须知</h2>
            <p class="fa-notice-subtitle" id="fa-notice-lead">先看重点，再决定是否继续使用</p>
          </div>
        </div>
        <div class="fa-notice-content">
        <div class="fa-notice-reward">
          <figure class="fa-notice-qr">
            <img alt="微信赞赏码" draggable="false">
          </figure>
          <div class="fa-notice-reward-copy">
            <p class="fa-notice-reward-title">如果它帮到了你</p>
            <p class="fa-notice-reward-desc">欢迎微信扫码赞赏，金额随心，完全自愿。</p>
            <p class="fa-notice-reward-note">赞赏不购买功能或服务，也不构成任何承诺。</p>
          </div>
        </div>
        <section class="fa-notice-changelog" tabindex="0" aria-labelledby="fa-changelog-title">
          <h3 id="fa-changelog-title">更新日志</h3>
          <ol class="fa-changelog-timeline">
            <li>
              <h4>2.0.0-dev.19 <time datetime="2026-12-31">2026-12-31</time></h4>
              <p>悬浮球菜单恢复「会员模考报告」入口。行测会员可在解析页打开本场报告，非会员会看到禁用提示。</p>
              <p>「使用须知」中的更新日志改为时间线，最新版本排在最前。</p>
            </li>
            <li>
              <h4>2.0.0-dev.18 <time datetime="2026-12-31">2026-12-31</time></h4>
              <p>悬浮球菜单新增「同步专注模式草稿」。停笔后草稿仅保存在本地，启用同步后，退出专注模式时会在后台同步。</p>
              <p>复盘支持按单题用时与所在模块全站平均每题用时的秒差筛选。</p>
            </li>
            <li>
              <h4>2.0.0-dev.16 <time datetime="2026-12-29">2026-12-29</time></h4>
              <p>加宽功能菜单。可在篡改猴的「FoxBili 菜单管理」中隐藏入口或「恢复默认」，隐藏入口不影响功能。</p>
              <p>专注模式支持全屏和双行工具栏，优化平板手写，修复交卷按钮识别问题。</p>
              <p>练习页和解析页可恢复同卷草稿，WebDAV 草稿同步默认关闭。</p>
              <p>复盘、打印和收藏支持筛选错题与未做题，复盘切换范围时保留作答进度。</p>
            </li>
          </ol>
        </section>
        <div class="fa-notice-body" tabindex="0">
          <ul class="fa-notice-points">
            <li><strong>仅供学习研究</strong>：第三方开源辅助脚本，与粉笔官方无隶属、合作或授权关系。</li>
            <li><strong>使用风险自担</strong>：脚本可能失效或与平台规则冲突，账号限制、数据丢失、成绩异常等损失由使用者自行承担。脚本按“现状”提供，不保证可用性或结果，不同意请卸载。</li>
            <li><strong>请勿滥用</strong>：不得批量抓取、刷量、绕过付费或权限、干扰平台或侵犯版权，请遵守法律法规及平台规则。</li>
            <li><strong>开源协议</strong>：AGPL-3.0-only；本脚本按“现状”提供，不附带任何明示或暗示的担保。分发修改版或通过网络向用户提供修改版服务时，须保留版权与许可声明、标明修改，并以首选修改形式提供完整的对应源码。</li>
            <li><strong>鸣谢</strong>：开发过程中参考了以下开源工作——试卷打印作者火焰百合；专注模式参考 PaperPage 的设计，原作者 VVCY。感谢以上作者的开源分享，与原作者及平台均无隶属、合作或授权关系。</li>
          </ul>
        </div>
        </div>
        <button class="fa-notice-ack" type="button">我已阅读并同意</button>
      </div>
    `;
    layer.querySelector('.fa-notice-qr img').src = rewardQrSource();
    const acknowledgeButton = layer.querySelector('.fa-notice-ack');
    acknowledgeButton.addEventListener('click', acknowledgeNotice);
    layer.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
      } else if (event.key === 'Tab') {
        const stops = [...layer.querySelectorAll('[tabindex="0"],button')];
        const index = stops.indexOf(layer.getRootNode().activeElement);
        event.preventDefault();
        stops[(index + (event.shiftKey ? -1 : 1) + stops.length) % stops.length].focus();
      }
    });

    root.appendChild(layer);
    noticeLayer = layer;
    void layer.offsetWidth;
    layer.classList.add('open');
    acknowledgeButton.focus({ preventScroll: true });
  }

  function maybeShowNotice() {
    let acknowledgedVersion = '';
    try {
      if (typeof GM_getValue === 'function') {
        acknowledgedVersion = String(GM_getValue(NOTICE_ACK_KEY, '') || '');
      }
    } catch (err) {
      console.warn('[FoxBili助手] 使用须知确认状态读取失败', err);
    }
    if (acknowledgedVersion !== String(VERSION)) openNoticeModal();
  }

  function buildCubePageHtml() {
    const template = GM_getResourceText(CUBE_HTML_RESOURCE_NAME) || '';
    const css = GM_getResourceText(CUBE_CSS_RESOURCE_NAME) || '';
    const js = GM_getResourceText(CUBE_JS_RESOURCE_NAME) || '';
    const core = GM_getResourceText(CUBE_CORE_RESOURCE_NAME) || '';
    if (!template || !css || !js || !core) return '';
    // blob: 文档的地址没有层级，无法解析 ./cube-core.js 这类相对脚本地址；
    // 组装页面时把样式、核心模块与主脚本都内联为经典脚本。
    const styleTag = '<style>\n' + css.replace(/<\/style/gi, '<\\/style') + '\n</style>';
    const makeScriptTag = (code) => '<script>\n' + code.replace(/<\/script/gi, '<\\/script') + '\n</' + 'script>';
    const coreTag = makeScriptTag(core);
    const jsTag = makeScriptTag(js);
    const html = template
      .replace(/<link\b[^>]*\bhref="\.\/cube\/cube\.css(?:\?[^"]*)?"[^>]*>/i, () => styleTag)
      .replace(/<script\b[^>]*\bsrc="\.\/cube\/cube-core\.js(?:\?[^"]*)?"[^>]*><\/script>/i, () => coreTag)
      .replace(/<script\b[^>]*\bsrc="\.\/cube\/cube\.js(?:\?[^"]*)?"[^>]*><\/script>/i, () => jsTag);
    return html.includes('<style>') && html.includes(coreTag) && html.includes(jsTag) ? html : '';
  }

  function openCubePage() {
    const html = buildCubePageHtml();
    if (!html) {
      window.alert('六面体页面资源尚未加载，请更新 FoxBili 助手后重试。');
      return;
    }
    try {
      // Tampermonkey 资源由扩展本地读取，组装为 Blob 才能以 text/html 打开并执行内联经典脚本。
      const url = URL.createObjectURL(new Blob([html], { type: 'text/html;charset=utf-8' }));
      window.open(url, '_blank', 'noopener,noreferrer');
    } catch (err) {
      console.warn('[FoxBili助手] 六面体页面启动失败', err);
      window.alert('六面体页面启动失败，请更新 FoxBili 助手后重试。');
    }
  }

  function openPanel() {
    if (panelOpen || !root || !fab) return;
    panelOpen = true;
    const copyEnabled = isTiCopierEnabled();
    const dictEnabled = isHoverDictEnabled();
    const videoHiderEnabled = isSolutionVideoHiderEnabled();

    panel = document.createElement('section');
    panel.id = 'fa-panel';
    panel.className = 'fa-panel';
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-label', 'FoxBili助手面板');
    panel.innerHTML = `
      <div class="fa-head">
        <span class="fa-title">FoxBili助手</span>
        <span class="fa-ver">v${VERSION}</span>
        <span class="fa-spacer"></span>
        <button class="fa-close" type="button" aria-label="关闭">✕</button>
      </div>
      <div class="fa-body">
        <div class="fa-feature-list">
          <div class="fa-feature-row">
            <span class="fa-feature-name">复制题目</span>
            <button class="fa-switch" type="button" role="switch" data-feature="ti-copier" aria-label="复制题目" aria-checked="${copyEnabled}" data-title="复制题目"><span class="fa-switch-thumb" aria-hidden="true"></span></button>
          </div>
          <div class="fa-feature-row">
            <span class="fa-feature-name">划词查词</span>
            <button class="fa-switch" type="button" role="switch" data-feature="hover-dict" aria-label="划词查词" aria-checked="${dictEnabled}" data-title="划词查词"><span class="fa-switch-thumb" aria-hidden="true"></span></button>
          </div>
          <div class="fa-feature-row">
            <span class="fa-feature-name">隐藏解析视频</span>
            <button class="fa-switch" type="button" role="switch" data-feature="solution-video-hider" aria-label="隐藏解析视频" aria-checked="${videoHiderEnabled}" data-title="隐藏解析视频"><span class="fa-switch-thumb" aria-hidden="true"></span></button>
          </div>
          <button class="fa-feature-row fa-action" type="button" data-action="wordbook" data-title="打开生词本">
            <span class="fa-feature-name">生词本</span>
            <span class="fa-chevron" aria-hidden="true">›</span>
          </button>
          <button class="fa-feature-row fa-action" type="button" data-action="cube" data-title="打开六面体">
            <span class="fa-feature-name">六面体</span>
            <span class="fa-chevron" aria-hidden="true">↗</span>
          </button>
          <button class="fa-feature-row fa-action" type="button" data-action="question-collect" data-title="打开题目收藏">
            <span class="fa-feature-name">题目收藏</span>
            <span class="fa-chevron" aria-hidden="true">›</span>
          </button>
          <button class="fa-feature-row fa-action" type="button" data-action="review-report" data-title="打开复盘报告">
            <span class="fa-feature-name">复盘报告</span>
            <span class="fa-chevron" aria-hidden="true">›</span>
          </button>
          <button class="fa-feature-row fa-action" type="button" data-action="member-report" data-title="打开本场会员模考报告" disabled>
            <span class="fa-feature-name">会员模考报告</span>
            <span class="fa-member-hint"></span>
            <span class="fa-chevron" aria-hidden="true">↗</span>
          </button>
          <button class="fa-feature-row fa-action" type="button" data-action="focus-practice" data-title="打开专注模式">
            <span class="fa-feature-name">专注模式</span>
            <span class="fa-chevron" aria-hidden="true">›</span>
          </button>
          <button class="fa-feature-row fa-action" type="button" data-action="print-layout" data-title="打开试卷打印">
            <span class="fa-feature-name">试卷打印</span>
            <span class="fa-chevron" aria-hidden="true">›</span>
          </button>
           <button class="fa-feature-row fa-action" type="button" data-action="webdav" data-title="打开 WebDAV 设置">
             <span class="fa-feature-name">WebDAV设置</span>
             <span class="fa-chevron" aria-hidden="true">›</span>
           </button>
           <button class="fa-feature-row fa-action" type="button" data-action="draft-sync" data-title="同步专注模式草稿">
             <span class="fa-feature-name">同步专注模式草稿</span>
             <span class="fa-chevron" aria-hidden="true">↻</span>
           </button>
          <button class="fa-feature-row fa-action" type="button" data-action="notice" aria-label="使用须知（查看使用风险、免责声明与开源协议）" data-title="使用须知">
            <span class="fa-feature-name">使用须知</span>
            <span class="fa-chevron" aria-hidden="true">›</span>
          </button>
          <button class="fa-feature-row fa-action" type="button" data-action="update" aria-label="检查更新" data-title="检查更新">
            <span class="fa-feature-name">检查更新</span>
            <span class="fa-feature-trailing">
              <span class="fa-update-badge" hidden></span>
              <span class="fa-chevron" aria-hidden="true">↗</span>
            </span>
          </button>
        </div>
      </div>
    `;
    panel.addEventListener('pointerdown', (e) => e.stopPropagation());
    panel.addEventListener('click', (e) => e.stopPropagation());
    panel.querySelector('.fa-close').addEventListener('click', closePanel);
    panel.querySelectorAll('.fa-switch').forEach((switchEl) => {
      switchEl.addEventListener('click', () => {
        if (switchEl.disabled) return;
        const feature = switchEl.getAttribute('data-feature');
        const next = switchEl.getAttribute('aria-checked') !== 'true';
        switchEl.setAttribute('aria-checked', String(next));
        if (feature === 'ti-copier') {
          saveTiCopierEnabled(next);
          syncTiCopier(next);
        } else if (feature === 'hover-dict') {
          saveHoverDictEnabled(next);
          syncHoverDict(next);
        } else if (feature === 'solution-video-hider') {
          saveSolutionVideoHiderEnabled(next);
          syncSolutionVideoHider(next);
        }
      });
    });
    panel.querySelector('[data-action="wordbook"]').addEventListener('click', () => {
      const module = moduleApi('hoverDict');
      closePanel();
      if (module && typeof module.openWordbook === 'function') module.openWordbook();
    });
    panel.querySelector('[data-action="cube"]').addEventListener('click', () => {
      closePanel();
      openCubePage();
    });
    panel.querySelector('[data-action="print-layout"]').addEventListener('click', () => {
      const module = moduleApi('printLayout');
      closePanel();
      if (module && typeof module.open === 'function') module.open();
    });
    panel.querySelector('[data-action="question-collect"]').addEventListener('click', () => {
      const module = moduleApi('questionCollector');
      closePanel();
      if (module && typeof module.open === 'function') module.open();
    });
    panel.querySelector('[data-action="review-report"]').addEventListener('click', () => {
      const module = moduleApi('reviewReport');
      closePanel();
      if (module && typeof module.open === 'function') module.open();
    });
    panel.querySelector('[data-action="member-report"]').addEventListener('click', (event) => {
      // 路由可能在两次菜单刷新之间切换，点击时再次核对当前场次。
      if (!memberReportAvailability(event.currentTarget, menuAvailabilitySnapshot()).available) return;
      if (moduleApi('examScoreTools').openMemberReport()) closePanel();
    });
    panel.querySelector('[data-action="focus-practice"]').addEventListener('click', () => {
      const module = moduleApi('focusPractice');
      closePanel();
      if (module && typeof module.open === 'function') module.open();
    });
    panel.querySelector('[data-action="webdav"]').addEventListener('click', () => {
      const module = moduleApi('webdav');
      closePanel();
      if (module && typeof module.openSettings === 'function') module.openSettings();
    });
    panel.querySelector('[data-action="draft-sync"]').addEventListener('click', async () => {
      closePanel();
      await openManualSync();
    });
    panel.querySelector('[data-action="notice"]').addEventListener('click', openNoticeModal);
    const updateButton = panel.querySelector('[data-action="update"]');
    updateButton.addEventListener('click', () => {
      void checkForUpdates(updateButton);
    });

    const hidden = readHiddenMenu();
    menuItems().forEach(({row, id}) => { row.hidden = hidden.has(id); });
    root.appendChild(panel);
    if (availableUpdateVersion) setAvailableUpdate(availableUpdateVersion);
    startMenuAvailabilityWatch();
    layoutPanel();
    void panel.offsetWidth;
    panel.classList.add('open');
    fab.classList.add('open');
    fab.setAttribute('aria-label', '关闭FoxBili助手');
    fab.setAttribute('aria-expanded', 'true');
  }

  const HIDDEN_MENU_KEY = 'fa.menu.hidden';

  function readHiddenMenu() {
    try {
      const value = GM_getValue(HIDDEN_MENU_KEY, []);
      return new Set(Array.isArray(value) && value.every(id => typeof id === 'string') ? value : []);
    } catch { return new Set(); }
  }

  function menuItems() {
    return Array.from(panel.querySelectorAll('.fa-feature-row'), row => ({
      row, id: row.dataset.action || row.querySelector('[data-feature]').dataset.feature,
      name: row.querySelector('.fa-feature-name').textContent,
    }));
  }

  function openMenuManager() {
    if (root.querySelector('.fa-menu-manager')) return;
    if (noticeLayer) { noticeLayer.querySelector('.fa-notice-ack').focus(); return; }
    openPanel();
    const dialog = document.createElement('dialog');
    dialog.className = 'fa-menu-manager';
    dialog.setAttribute('aria-labelledby', 'fa-menu-heading');
    dialog.innerHTML = `<h2 id="fa-menu-heading">FoxBili 菜单管理</h2>
      <p>勾选要显示的入口。隐藏入口不会关闭功能。</p><div class="fa-menu-list"></div>
      <footer><output></output><button type="button" data-menu-reset>恢复默认</button><button type="button" data-menu-close>完成</button></footer>`;
    const list = dialog.querySelector('.fa-menu-list');
    const items = menuItems().map(item => {
      const label = document.createElement('label');
      const box = document.createElement('input');
      box.type = 'checkbox'; box.checked = !item.row.hidden;
      label.append(box, item.name); list.append(label);
      return {...item, box};
    });
    const output = dialog.querySelector('output');
    const count = () => { output.textContent = `已显示 ${items.filter(i => i.box.checked).length} / ${items.length} 项`; };
    function save() {
      try { GM_setValue(HIDDEN_MENU_KEY, items.filter(i => !i.box.checked).map(i => i.id)); }
      catch { items.forEach(i => { i.box.checked = !i.row.hidden; }); output.textContent = '保存失败，请重试'; return; }
      items.forEach(i => { i.row.hidden = !i.box.checked; });
      count(); layoutPanel();
    }
    list.addEventListener('change', save);
    dialog.querySelector('[data-menu-reset]').onclick = () => { items.forEach(i => { i.box.checked = true; }); save(); };
    dialog.querySelector('[data-menu-close]').onclick = () => dialog.close();
    dialog.addEventListener('close', () => { dialog.remove(); fab.focus(); }, {once:true});
    count(); root.append(dialog); dialog.showModal();
  }

  function closePanel() {
    if (!panelOpen) return;
    panelOpen = false;
    stopMenuAvailabilityWatch();
    const oldPanel = panel;
    panel = null;
    fab.classList.remove('open');
    fab.setAttribute('aria-label', '打开FoxBili助手');
    fab.setAttribute('aria-expanded', 'false');
    if (oldPanel) {
      oldPanel.classList.remove('open');
      setTimeout(() => oldPanel.remove(), 180);
    }
  }

  function togglePanel() {
    if (panelOpen) closePanel();
    else openPanel();
  }

  function finishDrag(event) {
    if (!drag || event.pointerId !== drag.pointerId) return;
    const current = drag;
    drag = null;

    if (fab.hasPointerCapture(event.pointerId)) {
      fab.releasePointerCapture(event.pointerId);
    }
    fab.classList.remove('dragging');

    if (current.moved) {
      suppressClick = true;
      clearTimeout(suppressClickTimer);
      suppressClickTimer = setTimeout(() => { suppressClick = false; }, 80);
      const draggedLeft = parseFloat(fab.style.left);
      const draggedTop = parseFloat(fab.style.top);
      snapAfterDrag(
        Number.isFinite(draggedLeft) ? draggedLeft : current.originLeft,
        Number.isFinite(draggedTop) ? draggedTop : current.originTop
      );
      if (panelOpen) layoutPanel();
    } else if (event.type === 'pointerup') {
      suppressClick = true;
      clearTimeout(suppressClickTimer);
      suppressClickTimer = setTimeout(() => { suppressClick = false; }, 80);
      togglePanel();
    }
  }

  function createFab() {
    fab = document.createElement('button');
    fab.id = 'fa-fab';
    fab.className = 'fa-fab';
    fab.type = 'button';
  fab.title = 'FoxBili助手：点击打开，拖动可吸附';
  fab.setAttribute('aria-label', '打开FoxBili助手');
    fab.setAttribute('aria-controls', 'fa-panel');
    fab.setAttribute('aria-expanded', 'false');
    fab.innerHTML = `
      <span class="fa-fab-icon" aria-hidden="true">
        <img class="fa-fab-art fa-fab-art--egg" src="${FAB_EGG_SRC}" alt="" draggable="false">
        <img class="fa-fab-art fa-fab-art--fox" src="${FAB_FOX_SRC}" alt="" draggable="false">
      </span>
      <span class="fa-fab-burst" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i></span>
      <span class="fa-fab-dot" aria-hidden="true" hidden></span>
    `;

    fab.addEventListener('pointerdown', (event) => {
      if (!event.isPrimary || event.button !== 0) return;
      event.stopPropagation();
      drag = {
        pointerId: event.pointerId,
        startX: event.clientX,
        startY: event.clientY,
        originLeft: parseFloat(fab.style.left) || fab.getBoundingClientRect().left,
        originTop: parseFloat(fab.style.top) || fab.getBoundingClientRect().top,
        moved: false,
      };
      try { fab.setPointerCapture(event.pointerId); } catch (e) { /* 忽略 */ }
    });

    fab.addEventListener('pointermove', (event) => {
      if (!drag || event.pointerId !== drag.pointerId) return;
      const dx = event.clientX - drag.startX;
      const dy = event.clientY - drag.startY;
      if (!drag.moved && Math.hypot(dx, dy) < DRAG_THRESHOLD) return;
      if (!drag.moved) {
        drag.moved = true;
        clearTimeout(snapTimer);
        fab.classList.remove('snapping');
        fab.classList.add('dragging');
        if (panelOpen) closePanel();
      }
      event.preventDefault();
      const { width, height } = viewport();
      const left = clamp(drag.originLeft + dx, 0, Math.max(0, width - FAB_SIZE));
      const top = clamp(drag.originTop + dy, 0, Math.max(0, height - FAB_SIZE));
      fab.style.left = Math.round(left) + 'px';
      fab.style.top = Math.round(top) + 'px';
    });

    fab.addEventListener('pointerup', finishDrag);
    fab.addEventListener('pointercancel', finishDrag);

    fab.addEventListener('click', (event) => {
      event.preventDefault();
      event.stopPropagation();
      if (suppressClick) {
        suppressClick = false;
        clearTimeout(suppressClickTimer);
        return;
      }
      if (event.detail === 0) togglePanel();
    });

    root.appendChild(fab);
  }

  function handleViewportChange() {
    if (drag) return;
    applySnappedPosition(false);
    if (panelOpen) layoutPanel();
  }

  function init() {
    if (document.getElementById(HOST_ID)) return;

    host = document.createElement('div');
    host.id = HOST_ID;
    const shadow = host.attachShadow({ mode: 'open' });

    const style = document.createElement('style');
    style.textContent = GM_getResourceText(CSS_RESOURCE_NAME) || '';
    shadow.appendChild(style);

    root = document.createElement('div');
    shadow.appendChild(root);
    createFab();
    document.body.appendChild(host);
    if (typeof GM_registerMenuCommand === 'function') GM_registerMenuCommand('FoxBili 菜单管理', openMenuManager);
    applySnappedPosition(false);

    window.addEventListener('resize', handleViewportChange, { passive: true });
    window.addEventListener('orientationchange', () => {
      setTimeout(handleViewportChange, 120);
    }, { passive: true });

    const hoverDict = moduleApi('hoverDict');
    if (hoverDict && typeof hoverDict.configure === 'function') {
      hoverDict.configure(GM_getResourceText(HOVER_DICT_CSS_RESOURCE_NAME) || '');
    }
    configureWebdav();
    const printLayout = moduleApi('printLayout');
    if (printLayout && typeof printLayout.configure === 'function') {
      printLayout.configure(
        GM_getResourceText(PRINT_LAYOUT_CSS_RESOURCE_NAME) || '',
        GM_getResourceText(PRINT_DOCUMENT_CSS_RESOURCE_NAME) || ''
      );
    }
    const selectorCss = GM_getResourceText(QUESTION_SELECTOR_CSS_RESOURCE_NAME) || '';
    const questionSelector = moduleApi('questionSelector');
    if (questionSelector && typeof questionSelector.configure === 'function') {
      questionSelector.configure(selectorCss);
    }
    const questionCollector = moduleApi('questionCollector');
    if (questionCollector && typeof questionCollector.configure === 'function') {
      questionCollector.configure(selectorCss);
    }
    const focusPractice = moduleApi('focusPractice');
    if (focusPractice && typeof focusPractice.configure === 'function') {
      focusPractice.configure(GM_getResourceText(FOCUS_PRACTICE_CSS_RESOURCE_NAME) || '');
    }
    const reviewReport = moduleApi('reviewReport');
    if (reviewReport && typeof reviewReport.configure === 'function') {
      reviewReport.configure({ css: GM_getResourceText(REVIEW_REPORT_CSS_RESOURCE_NAME) || '' });
    }
    const examScoreTools = moduleApi('examScoreTools');
    if (examScoreTools && typeof examScoreTools.start === 'function') examScoreTools.start();
    syncTiCopier(isTiCopierEnabled());
    syncHoverDict(isHoverDictEnabled());
    syncSolutionVideoHider(isSolutionVideoHiderEnabled());
    maybeShowNotice();
    startAutoUpdateWatch();
  }

  function boot() {
    if (!document.body) {
      setTimeout(boot, 100);
      return;
    }
    try {
      // 会员报告页不提供助手，不挂载界面、不轮询、不请求或改写分数。
      if (new URL(location.href).hostname.toLowerCase() === 'depot.fenbi.com') return;
    } catch (err) { /* 无法解析地址时仍按普通页面启动 */ }
    let wordbookPage = false;
    try {
      wordbookPage =
        new URL(location.href).searchParams.get('foxbili') === 'wordbook' ||
        location.hash === '#foxbili-wordbook';
    } catch (err) { /* 忽略无效地址 */ }
    if (wordbookPage) {
      const dict = moduleApi('hoverDict');
      if (dict && typeof dict.configure === 'function') {
        dict.configure(GM_getResourceText(HOVER_DICT_CSS_RESOURCE_NAME) || '');
      }
      if (dict && typeof dict.mountWordbookPage === 'function') dict.mountWordbookPage();
      return;
    }
    init();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot, { once: true });
  } else {
    boot();
  }
})();
