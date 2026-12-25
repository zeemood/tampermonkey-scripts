/*!
 * FoxBili 助手功能模块
 * @author zeemood
 */
(function () {
  'use strict';

  const STYLE_ID = 'foxbili-solution-video-hide-style';
  const HIDE_CSS = 'div.solution-video-container.medium{display:none!important;}';
  let styleEl = null;
  let active = false;

  function ensureStyle() {
    if (!styleEl || !styleEl.isConnected) {
      styleEl = document.getElementById(STYLE_ID);
      if (!styleEl) {
        styleEl = document.createElement('style');
        styleEl.id = STYLE_ID;
        (document.head || document.documentElement).appendChild(styleEl);
      }
    }
    if (styleEl.textContent !== HIDE_CSS) styleEl.textContent = HIDE_CSS;
  }

  function removeStyle() {
    if (styleEl && styleEl.parentNode) styleEl.parentNode.removeChild(styleEl);
    styleEl = null;
    const stale = document.getElementById(STYLE_ID);
    if (stale && stale.parentNode) stale.parentNode.removeChild(stale);
  }

  function enable() {
    active = true;
    ensureStyle();
  }

  function disable() {
    active = false;
    removeStyle();
  }

  function isEnabled() {
    return active && !!styleEl && styleEl.isConnected;
  }

  globalThis.__FoxBiliAssistantModules = globalThis.__FoxBiliAssistantModules || {};
  globalThis.__FoxBiliAssistantModules.solutionVideoHider = {
    enable,
    disable,
    isEnabled,
  };
})();
