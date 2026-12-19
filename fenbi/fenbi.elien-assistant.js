// ==UserScript==
// @name         Elien助手
// @namespace    local.elien.assistant
// @version      0.6.0
// @description  Elien助手：悬浮按钮、题目复制、划词查词、人民网用法与生词本来源排序
// @match        https://spa.fenbi.com/*
// @match        https://www.fenbi.com/spa/tiku/*
// @run-at       document-idle
// @icon         https://www.fenbi.com/favicon.ico
// @require      https://gh-proxy.org/https://github.com/zeemood/tampermonkey-scripts/blob/feature/elien-assistant/fenbi/modules/ti-copier.js
// @require      https://gh-proxy.org/https://github.com/zeemood/tampermonkey-scripts/blob/feature/elien-assistant/fenbi/modules/webdav.js
// @require      https://gh-proxy.org/https://github.com/zeemood/tampermonkey-scripts/blob/feature/elien-assistant/fenbi/modules/hover-dict.js
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_deleteValue
// @grant        GM_getResourceText
// @grant        GM_xmlhttpRequest
// @connect      *
// @resource     elienAssistantCss https://gh-proxy.org/https://github.com/zeemood/tampermonkey-scripts/blob/feature/elien-assistant/fenbi/styles/elien-assistant.css
// @resource     elienTiCopierCss https://gh-proxy.org/https://github.com/zeemood/tampermonkey-scripts/blob/feature/elien-assistant/fenbi/styles/ti-copier.css
// @resource     elienWebdavCss https://gh-proxy.org/https://github.com/zeemood/tampermonkey-scripts/blob/feature/elien-assistant/fenbi/styles/webdav.css
// @resource     elienHoverDictCss https://gh-proxy.org/https://github.com/zeemood/tampermonkey-scripts/blob/feature/elien-assistant/fenbi/styles/hover-dict.css
// @license      MIT
// @noframes
// ==/UserScript==

(function () {
  'use strict';

  const HOST_ID = 'elien-assistant-host';
  const VERSION = '0.6.0';
  const POS_KEY = 'fa-fab-position-v1';
  const FAB_SIZE = 56;
  const EDGE = 16;
  const PANEL_GAP = 12;
  const DRAG_THRESHOLD = 6;
  const WAIXINGREN_SVG = '<svg class="fa-waixingren" aria-hidden="true" focusable="false" viewBox="0 0 1024 1024" version="1.1" xmlns="http://www.w3.org/2000/svg"><path d="M512 512m-511.862 0a511.862 511.862 0 1 0 1023.724 0 511.862 511.862 0 1 0-1023.724 0Z" fill="#323653"></path><path d="M694.91 284.8c2.612 9.77-2.68 20.082-11.798 23.04-9.13 2.948-18.638-2.59-21.248-12.366-2.606-9.776 2.676-20.094 11.79-23.032 9.128-2.948 18.644 2.59 21.256 12.358z" fill="#F2F2F2"></path><path d="M667.298 248.61l7.56 42.662 14.616 40.39-7.564-42.664z" fill="#F2F2F2"></path><path d="M639.614 302.658l39.772-8.738 37.758-16.302-39.772 8.748zM543.7 918.81c1.26 4.708-1.29 9.664-5.676 11.086-4.392 1.424-8.972-1.238-10.23-5.948-1.258-4.708 1.29-9.672 5.678-11.09 4.392-1.422 8.974 1.246 10.228 5.952z" fill="#F2F2F2"></path><path d="M530.404 901.394l3.644 20.536 7.034 19.438-3.636-20.536z" fill="#F2F2F2"></path><path d="M517.084 927.408l19.152-4.212 18.17-7.84-19.146 4.204z" fill="#F2F2F2"></path><path d="M904.26 753.028c1.262 4.708-1.288 9.664-5.674 11.086-4.392 1.424-8.972-1.238-10.23-5.948-1.258-4.708 1.29-9.672 5.678-11.09 4.392-1.424 8.974 1.244 10.226 5.952z" fill="#F2F2F2"></path><path d="M890.966 735.612l3.646 20.534 7.032 19.438-3.636-20.536z" fill="#F2F2F2"></path><path d="M877.646 761.626l19.15-4.214 18.172-7.84-19.146 4.206z" fill="#F2F2F2"></path><path d="M135.574 316.12c1.872 7.018-1.92 14.424-8.47 16.542s-13.384-1.858-15.256-8.874c-1.876-7.022 1.92-14.43 8.468-16.542 6.552-2.12 13.382 1.854 15.258 8.874z" fill="#F2F2F2"></path><path d="M115.75 290.136l5.426 30.638 10.49 28.996-5.424-30.636z" fill="#F2F2F2"></path><path d="M95.87 328.94l28.562-6.274 27.112-11.706-28.562 6.28z" fill="#F2F2F2"></path><path d="M226.46 936.926c36.966 24.806 77.78 45.198 121.994 60.106 267.876 90.322 558.254-53.612 648.578-321.486a521.532 521.532 0 0 0 7.704-24.898l-174.776-174.778-18.438 9.164-69.118-12.902h-81.208l-130.792 36.29-127.042 234.854-176.902 193.65z" opacity=".1"></path><path d="M308.592 874.76c-4.554 4.876-10.586 6.644-13.478 3.946l-38.89-36.29c-2.892-2.698-1.546-8.838 3.006-13.714 4.556-4.88 10.588-6.648 13.48-3.952l38.89 36.288c2.894 2.698 1.548 8.838-3.008 13.722z" fill="#41A197"></path><path d="M300.348 883.594c-4.552 4.878-10.586 6.644-13.476 3.948l-38.892-36.29c-2.892-2.698-1.544-8.84 3.006-13.714 4.556-4.884 10.59-6.648 13.48-3.954l38.892 36.29c2.892 2.698 1.546 8.836-3.01 13.72z" fill="#41A197"></path><path d="M292.106 892.428c-4.554 4.876-10.588 6.644-13.478 3.95l-38.89-36.292c-2.892-2.696-1.546-8.838 3.006-13.714 4.556-4.882 10.588-6.652 13.48-3.956l38.89 36.29c2.892 2.698 1.546 8.84-3.008 13.722zM374.542 804.08c-4.554 4.88-10.586 6.648-13.478 3.952l-38.89-36.29c-2.89-2.698-1.544-8.84 3.008-13.718 4.556-4.882 10.588-6.646 13.48-3.954l38.89 36.292c2.892 2.696 1.544 8.84-3.01 13.718z" fill="#41A197"></path><path d="M366.298 812.916c-4.552 4.88-10.586 6.646-13.476 3.95l-38.892-36.29c-2.89-2.7-1.544-8.838 3.008-13.716 4.556-4.884 10.588-6.652 13.48-3.954l38.892 36.29c2.89 2.698 1.544 8.84-3.012 13.72z" fill="#41A197"></path><path d="M358.054 821.752c-4.552 4.876-10.586 6.646-13.476 3.948l-38.892-36.29c-2.89-2.696-1.544-8.838 3.008-13.716 4.554-4.884 10.588-6.648 13.48-3.952l38.89 36.29c2.892 2.696 1.546 8.838-3.01 13.72z" fill="#41A197"></path><path d="M349.81 830.586c-4.554 4.878-10.586 6.646-13.478 3.948l-38.89-36.29c-2.892-2.696-1.544-8.838 3.008-13.716 4.556-4.88 10.588-6.65 13.48-3.952l38.892 36.29c2.888 2.696 1.544 8.838-3.012 13.72z" fill="#41A197"></path><path d="M341.566 839.422c-4.552 4.878-10.586 6.646-13.476 3.948l-38.892-36.29c-2.89-2.698-1.542-8.842 3.008-13.716 4.558-4.882 10.59-6.648 13.48-3.954l38.892 36.29c2.89 2.698 1.544 8.838-3.012 13.722z" fill="#41A197"></path><path d="M333.324 848.254c-4.552 4.88-10.586 6.648-13.478 3.952l-38.89-36.292c-2.892-2.696-1.544-8.84 3.006-13.716 4.556-4.882 10.588-6.648 13.48-3.954l38.89 36.29c2.892 2.698 1.546 8.84-3.008 13.72z" fill="#41A197"></path><path d="M325.078 857.09c-4.552 4.878-10.584 6.646-13.476 3.948l-38.89-36.288c-2.892-2.698-1.544-8.84 3.008-13.718 4.556-4.882 10.588-6.648 13.478-3.952l38.892 36.29c2.89 2.698 1.546 8.838-3.012 13.72z" fill="#41A197"></path><path d="M316.834 865.926c-4.55 4.876-10.584 6.646-13.476 3.948l-38.892-36.29c-2.89-2.696-1.544-8.842 3.006-13.716 4.558-4.882 10.59-6.648 13.482-3.954l38.89 36.292c2.892 2.696 1.546 8.836-3.01 13.72z" fill="#41A197"></path><path d="M358.106 772.218l-19.444-18.148c-2.892-2.694-8.924-0.93-13.48 3.954a18.606 18.606 0 0 0-3.396 5.094 18.572 18.572 0 0 0-4.848 3.742 18.612 18.612 0 0 0-3.396 5.092 18.66 18.66 0 0 0-4.848 3.742 18.53 18.53 0 0 0-3.396 5.094 18.53 18.53 0 0 0-4.848 3.74 18.626 18.626 0 0 0-3.396 5.092 18.632 18.632 0 0 0-4.85 3.744 18.588 18.588 0 0 0-3.394 5.092 18.58 18.58 0 0 0-4.848 3.742 18.642 18.642 0 0 0-3.396 5.092 18.626 18.626 0 0 0-4.848 3.742 18.55 18.55 0 0 0-3.394 5.094 18.59 18.59 0 0 0-4.85 3.742 18.62 18.62 0 0 0-3.396 5.094 18.52 18.52 0 0 0-4.848 3.74 18.634 18.634 0 0 0-3.394 5.092 18.58 18.58 0 0 0-4.848 3.744 18.512 18.512 0 0 0-3.394 5.092 18.506 18.506 0 0 0-4.848 3.742c-4.552 4.876-5.898 11.02-3.006 13.714l19.444 18.146 98.922-106.014z" opacity=".1"></path><path d="M669.932 584.87c-11.736 73.928-69.368 183.3-59 203.002-31.972 29.114-66.968 66.756-108.296 98.406-124.728-19.802-334.444-239.764-314.642-364.49C207.796 397.06 324.96 312 449.688 331.802s240.046 128.338 220.244 253.068z" fill="#4AB5AA"></path><path d="M611.374 768.838c-43.228 27.542-94.874 43.57-150.364 43.57-50.538 0-97.886-13.292-138.592-36.472 59.398 57.708 127.42 101.958 180.218 110.342 41.328-31.65 76.324-69.292 108.296-98.406-1.892-3.602-1.512-10.208 0.442-19.034z" opacity=".05"></path><path d="M587.228501 642.919045a29.116 69.982 9.021 1 0 57.511725 9.130571 29.116 69.982 9.021 1 0-57.511725-9.130571Z" fill="#323653"></path><path d="M626.986 578.354c-0.046-0.008-0.094-0.006-0.14-0.014 9.974 10.958 14.106 38.156 9.26 68.694-6.042 38.06-23.746 66.896-39.592 64.564 2.496 2.74 5.35 4.482 8.526 4.986 15.88 2.52 33.668-26.38 39.73-64.552 6.058-38.17-1.902-71.158-17.784-73.678z" opacity=".2"></path><path d="M602.816 786.824m-4.074 0a4.074 4.074 0 1 0 8.148 0 4.074 4.074 0 1 0-8.148 0Z" fill="#323653"></path><path d="M574.172 515.872s142.168-68.896 237.35-30.84c-64.404-34.52-163.122-45.806-265.074 11.902 0.186 24.322 27.724 18.938 27.724 18.938z" fill="#379189"></path><path d="M580.324 513.584s146.142-64.528 241.326-26.47c-64.404-34.518-166.898-45.392-265.492 14.536 0.19 24.322 24.166 11.934 24.166 11.934z" fill="#379189"></path><path d="M573.082 512.434s146.146-64.526 241.33-26.47c-64.404-34.518-157.302-45.334-259.256 12.374 0.188 24.322 17.926 14.096 17.926 14.096z" fill="#4AB5AA"></path><path d="M619.956 515.57c41.316-1.554 94.658 5.412 150.542 36.548-49.394-30.686-94.074-53.266-151.046-55.336-9.494-0.344-58.22 3.218-63.932 6.746 2.468 28.216 54.188 12.43 64.436 12.042z" fill="#4AB5AA"></path><path d="M818.818 490.628m-18.496 0a18.496 18.496 0 1 0 36.992 0 18.496 18.496 0 1 0-36.992 0Z" fill="#4AB5AA"></path><path d="M818.818 490.628m-18.496 0a18.496 18.496 0 1 0 36.992 0 18.496 18.496 0 1 0-36.992 0Z" fill="#4AB5AA"></path><path d="M800.55 487.728a18.448 18.448 0 0 0 4.228 14.924 18.494 18.494 0 0 0 24.95-14.34 18.448 18.448 0 0 0-4.228-14.924 18.472 18.472 0 0 0-3.784-1.026c-10.088-1.602-19.562 5.278-21.166 15.366z" fill="#3F9D94"></path><path d="M777.86 555.742m-11.748 0a11.748 11.748 0 1 0 23.496 0 11.748 11.748 0 1 0-23.496 0Z" fill="#4AB5AA"></path><path d="M777.86 555.742m-11.748 0a11.748 11.748 0 1 0 23.496 0 11.748 11.748 0 1 0-23.496 0Z" fill="#4AB5AA"></path><path d="M766.258 553.898a11.726 11.726 0 0 0 2.684 9.48 11.748 11.748 0 0 0 15.848-9.11 11.714 11.714 0 0 0-2.686-9.478 11.748 11.748 0 0 0-15.846 9.108z" fill="#3F9D94"></path><path d="M232.106 481.244m-7.998 0a7.998 7.998 0 1 0 15.996 0 7.998 7.998 0 1 0-15.996 0Z" fill="#41A197"></path><path d="M263.634 442.048m-6.332 0a6.332 6.332 0 1 0 12.664 0 6.332 6.332 0 1 0-12.664 0Z" fill="#41A197"></path><path d="M277.278 529.244m-6.332 0a6.332 6.332 0 1 0 12.664 0 6.332 6.332 0 1 0-12.664 0Z" fill="#41A197"></path><path d="M386.544 573.248m-6.332 0a6.332 6.332 0 1 0 12.664 0 6.332 6.332 0 1 0-12.664 0Z" fill="#41A197"></path><path d="M467.342 442.628m-6.332 0a6.332 6.332 0 1 0 12.664 0 6.332 6.332 0 1 0-12.664 0Z" fill="#41A197"></path><path d="M305.582 391.346m-6.332 0a6.332 6.332 0 1 0 12.664 0 6.332 6.332 0 1 0-12.664 0Z" fill="#41A197"></path><path d="M332.816 497.232m-6.332 0a6.332 6.332 0 1 0 12.664 0 6.332 6.332 0 1 0-12.664 0Z" fill="#41A197"></path><path d="M287.372 643.206m-6.332 0a6.332 6.332 0 1 0 12.664 0 6.332 6.332 0 1 0-12.664 0Z" fill="#41A197"></path><path d="M348.684 437.668m-13.708 0a13.708 13.708 0 1 0 27.416 0 13.708 13.708 0 1 0-27.416 0Z" fill="#41A197"></path><path d="M217.268 574.716m-13.706 0a13.706 13.706 0 1 0 27.412 0 13.706 13.706 0 1 0-27.412 0Z" fill="#41A197"></path><path d="M359.178 371.574m-6.332 0a6.332 6.332 0 1 0 12.664 0 6.332 6.332 0 1 0-12.664 0Z" fill="#41A197"></path><path d="M430.602 376.502m-6.332 0a6.332 6.332 0 1 0 12.664 0 6.332 6.332 0 1 0-12.664 0Z" fill="#41A197"></path><path d="M506.772 368.064m-6.332 0a6.332 6.332 0 1 0 12.664 0 6.332 6.332 0 1 0-12.664 0Z" fill="#41A197"></path><path d="M348.454 997.032a516.282 516.282 0 0 0 74.632 19.106c-15.654-15.744-53-55.72-98.638-121.24-60.22-86.454-189.682-39.12-191.238-38.546 56.694 62.476 129.624 111.81 215.244 140.68zM580.524 1019.33c8.028-48.472 92.044-127.716 125.924-121.436 33.624 3.004 33.514 3.68 48.01-2.318 10.774-4.458 33.802-18.91-1.19-46.668 2.64-15.228 118.634-13.996 113.636-21.994-62.984-15.996-163.958 9.23-163.958 9.23L438.584 1018.64a508.05 508.05 0 0 0 141.94 0.69z" fill="#4AB5AA"></path><path d="M324.448 894.896c-60.22-86.454-189.682-39.12-191.238-38.546a509.74 509.74 0 0 0 63.54 59.048c30.41-8.078 89.514-15.766 155.728 18.06a1166.756 1166.756 0 0 1-28.03-38.562z" opacity=".05"></path><path d="M760.444 893.206c4.46-1.846 9.906-8.694 12.458-16.54-8.484 8.65-26.834 16.276-60.996 21.694 28.85 2.33 34.866 0.502 48.538-5.154zM523.36 1023.824a509.984 509.984 0 0 0 57.164-4.494c7.224-43.63 76.012-112.18 114.39-120.862-71.83 7.352-149.344 97.66-171.554 125.356zM794.924 830.95c-4.606 0.822-6.996 3.548-8.292 7.054 24.502-3.332 56.836-4.85 71.958-7.402-16.288-3.302-51.156-1.888-63.666 0.348z" opacity=".05"></path></svg>';

  const CSS_RESOURCE_NAME = 'elienAssistantCss';
  const TI_COPIER_CSS_RESOURCE_NAME = 'elienTiCopierCss';
  const TI_COPIER_SETTING_KEY = 'fa.feature.ti-copier';
  const WEBDAV_CSS_RESOURCE_NAME = 'elienWebdavCss';
  const HOVER_DICT_CSS_RESOURCE_NAME = 'elienHoverDictCss';
  const HOVER_DICT_SETTING_KEY = 'fa.feature.hover-dict';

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
      return globalThis.__ElienAssistantModules && globalThis.__ElienAssistantModules.tiCopier;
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
          () => /\/ti\/exam\/solution\//.test(location.pathname)
        );
      } else {
        module.disable();
      }
      return true;
    } catch (err) {
      console.warn('[Elien助手] 复制题目模块加载失败', err);
      return false;
    }
  }

  function moduleApi(name) {
    try {
      return globalThis.__ElienAssistantModules && globalThis.__ElienAssistantModules[name];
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
      console.warn('[Elien助手] 划词查词模块加载失败', err);
      return false;
    }
  }

  function configureWebdav() {
    const module = moduleApi('webdav');
    if (!module || typeof module.configure !== 'function') return;
    try {
      module.configure(GM_getResourceText(WEBDAV_CSS_RESOURCE_NAME) || '');
    } catch (err) {
      console.warn('[Elien助手] WebDAV 模块加载失败', err);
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

  function openPanel() {
    if (panelOpen || !root || !fab) return;
    panelOpen = true;
    const copyEnabled = isTiCopierEnabled();
    const dictEnabled = isHoverDictEnabled();

    panel = document.createElement('section');
    panel.id = 'fa-panel';
    panel.className = 'fa-panel';
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-label', 'Elien助手面板');
    panel.innerHTML = `
      <div class="fa-head">
        <span class="fa-dot"></span>
        <span class="fa-title">Elien助手</span>
        <span class="fa-ver">v${VERSION}</span>
        <span class="fa-spacer"></span>
        <button class="fa-close" type="button" aria-label="关闭">✕</button>
      </div>
      <div class="fa-body">
        <div class="fa-feature-list">
          <div class="fa-feature-row">
            <span class="fa-feature-name">复制题目</span>
            <button class="fa-switch" type="button" role="switch" data-feature="ti-copier" aria-label="复制题目" aria-checked="${copyEnabled}">
              <span class="fa-switch-thumb" aria-hidden="true"></span>
            </button>
          </div>
          <div class="fa-feature-row">
            <span class="fa-feature-name">划词查词</span>
            <button class="fa-switch" type="button" role="switch" data-feature="hover-dict" aria-label="划词查词" aria-checked="${dictEnabled}">
              <span class="fa-switch-thumb" aria-hidden="true"></span>
            </button>
          </div>
          <button class="fa-feature-row fa-action" type="button" data-action="wordbook">
            <span class="fa-feature-name">生词本</span>
            <span class="fa-chevron" aria-hidden="true">›</span>
          </button>
          <button class="fa-feature-row fa-action" type="button" data-action="webdav">
            <span class="fa-feature-name">WebDAV设置</span>
            <span class="fa-chevron" aria-hidden="true">›</span>
          </button>
        </div>
      </div>
    `;
    panel.addEventListener('pointerdown', (e) => e.stopPropagation());
    panel.addEventListener('click', (e) => e.stopPropagation());
    panel.querySelector('.fa-close').addEventListener('click', closePanel);
    panel.querySelectorAll('.fa-switch').forEach((switchEl) => {
      switchEl.addEventListener('click', () => {
        const next = switchEl.getAttribute('aria-checked') !== 'true';
        switchEl.setAttribute('aria-checked', String(next));
        if (switchEl.getAttribute('data-feature') === 'ti-copier') {
          saveTiCopierEnabled(next);
          syncTiCopier(next);
        } else {
          saveHoverDictEnabled(next);
          syncHoverDict(next);
        }
      });
    });
    panel.querySelector('[data-action="wordbook"]').addEventListener('click', () => {
      const module = moduleApi('hoverDict');
      closePanel();
      if (module && typeof module.openWordbook === 'function') module.openWordbook();
    });
    panel.querySelector('[data-action="webdav"]').addEventListener('click', () => {
      const module = moduleApi('webdav');
      closePanel();
      if (module && typeof module.openSettings === 'function') module.openSettings();
    });

    root.appendChild(panel);
    layoutPanel();
    void panel.offsetWidth;
    panel.classList.add('open');
    fab.classList.add('open');
    fab.setAttribute('aria-label', '关闭Elien助手');
    fab.setAttribute('aria-expanded', 'true');
  }

  function closePanel() {
    if (!panelOpen) return;
    panelOpen = false;
    const oldPanel = panel;
    panel = null;
    fab.classList.remove('open');
    fab.setAttribute('aria-label', '打开Elien助手');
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
    fab.title = 'Elien助手：点击打开，拖动可吸附';
    fab.setAttribute('aria-label', '打开Elien助手');
    fab.setAttribute('aria-controls', 'fa-panel');
    fab.setAttribute('aria-expanded', 'false');
    fab.innerHTML = WAIXINGREN_SVG + '<span class="fa-fab-dot" aria-hidden="true"></span>';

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
    applySnappedPosition(false);

    document.addEventListener('pointerdown', (event) => {
      if (panelOpen && !event.composedPath().includes(host)) closePanel();
    }, true);

    document.addEventListener('keydown', (event) => {
      if (event.key !== 'Escape' || !panelOpen) return;
      event.preventDefault();
      event.stopPropagation();
      closePanel();
      fab.focus();
    }, true);

    window.addEventListener('resize', handleViewportChange, { passive: true });
    window.addEventListener('orientationchange', () => {
      setTimeout(handleViewportChange, 120);
    }, { passive: true });

    const hoverDict = moduleApi('hoverDict');
    if (hoverDict && typeof hoverDict.configure === 'function') {
      hoverDict.configure(GM_getResourceText(HOVER_DICT_CSS_RESOURCE_NAME) || '');
    }
    configureWebdav();
    syncTiCopier(isTiCopierEnabled());
    syncHoverDict(isHoverDictEnabled());
  }

  function boot() {
    if (!document.body) {
      setTimeout(boot, 100);
      return;
    }
    let wordbookPage = false;
    try {
      wordbookPage =
        new URL(location.href).searchParams.get('elien') === 'wordbook' ||
        location.hash === '#elien-wordbook';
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
