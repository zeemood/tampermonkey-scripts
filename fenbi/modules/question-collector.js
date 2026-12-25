/*!
 * FoxBili 助手功能模块
 * @author zeemood
 */
(function () {
  'use strict';

  const HOST_ID = 'foxbili-question-collector-host';
  let cssText = '';
  let active = null;

  function configure(css) {
    cssText = String(css || '');
    if (active && active.styleEl) active.styleEl.textContent = cssText;
  }

  function moduleApi(name) {
    try { return globalThis.__FoxBiliAssistantModules && globalThis.__FoxBiliAssistantModules[name]; }
    catch (err) { return null; }
  }

  function isOpen() {
    return !!active;
  }

  function cleanup(state) {
    if (!state) return;
    if (state.host && state.host.parentNode) state.host.parentNode.removeChild(state.host);
    if (active === state) active = null;
  }

  function close(force) {
    if (!active) return true;
    const state = active;
    if (state.pickerOpen) {
      const selector = moduleApi('questionSelector');
      if (selector && typeof selector.close === 'function') {
        return selector.close(!!force);
      }
    }
    state.cancelled = true;
    cleanup(state);
    return true;
  }

  function loadingMarkup() {
    return (
      '<div class="eps-dialog eps-collect-dialog" role="dialog" aria-modal="true" aria-label="题目收藏">' +
        '<header class="eps-head">' +
          '<div class="eps-head-title"><span class="eps-title">题目收藏</span><small class="eps-badge">行测整卷</small></div>' +
          '<button type="button" class="eps-x" data-collect-close aria-label="关闭">×</button>' +
        '</header>' +
        '<div class="eps-collect-msg" data-collect-msg>正在读取整卷题目…</div>' +
      '</div>'
    );
  }

  async function open() {
    if (active) return true;
    const extractor = moduleApi('printExtract');
    const selector = moduleApi('questionSelector');
    if (!extractor || typeof extractor.extractWholePaper !== 'function' ||
        !selector || typeof selector.open !== 'function') {
      return false;
    }

    const host = document.createElement('div');
    host.id = HOST_ID;
    host.style.cssText = 'position:fixed;inset:0;z-index:2147483647;pointer-events:none;';
    const shadow = host.attachShadow({ mode: 'open' });
    const styleEl = document.createElement('style');
    styleEl.textContent = cssText;
    shadow.appendChild(styleEl);
    const mask = document.createElement('div');
    mask.className = 'eps-mask';
    mask.innerHTML = loadingMarkup();
    shadow.appendChild(mask);
    document.documentElement.appendChild(host);

    const state = {
      host,
      shadow,
      styleEl,
      mask,
      pickerOpen: false,
      cancelled: false,
    };
    active = state;
    const msgEl = mask.querySelector('[data-collect-msg]');

    function cancelLoading() {
      state.cancelled = true;
      cleanup(state);
    }

    mask.querySelector('[data-collect-close]').addEventListener('click', cancelLoading);

    let result = null;
    try {
      result = await extractor.extractWholePaper((message) => {
        if (active === state && msgEl && msgEl.isConnected && message) msgEl.textContent = message;
      });
    } catch (err) {
      result = null;
    }
    if (state.cancelled || active !== state) return true;

    if (!result || !result.questionCount) {
      if (msgEl) msgEl.textContent = '没有读取到题目，请先进入行测做题或解析页后重试。';
      return true;
    }

    if (mask.parentNode) mask.parentNode.removeChild(mask);
    state.pickerOpen = true;
    const opened = selector.open({
      shadow,
      result,
      mode: 'collect',
      options: { title: result.title || '' },
      onClose: () => cleanup(state),
    });
    if (!opened) cleanup(state);
    return true;
  }

  globalThis.__FoxBiliAssistantModules = globalThis.__FoxBiliAssistantModules || {};
  globalThis.__FoxBiliAssistantModules.questionCollector = {
    configure,
    open,
    close,
    isOpen,
  };
})();
