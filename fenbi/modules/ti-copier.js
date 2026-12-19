(function () {
  'use strict';

  const STYLE_ID = 'elien-ti-copier-style';
  const BUTTON_CLASS = 'elien-copy-question-btn';
  const FALLBACK_CLASS = 'elien-copy-question-btn-fallback';
  const TOAST_ID = 'elien-ti-copier-toast';
  const REL_ATTR = 'data-elien-copy-relative';
  const PREV_POS_ATTR = 'data-elien-copy-prev-position';

  let enabled = false;
  let cssText = '';
  let shouldRun = () => /\/ti\/exam\/solution\//.test(location.pathname);
  let observer = null;
  let scanTimer = 0;
  let retryTimers = [];
  let toastTimer = 0;
  let toastLeaveTimer = 0;

  function textOf(node) {
    if (!node) return '';
    return String(node.innerText != null ? node.innerText : node.textContent || '')
      .trim()
      .replace(/\s+/g, ' ');
  }

  function hasCopyButton(container) {
    return !!container.querySelector(
      `.${BUTTON_CLASS}, .${FALLBACK_CLASS}, li.copy-question-btn`
    );
  }

  function extractQuestionText(container) {
    if (!container) return null;

    const questionContainer =
      container.querySelector('.question-choice-container') ||
      container.querySelector('.question') ||
      container;
    const result = [];

    const stemEl =
      questionContainer.querySelector('app-format-html div p') ||
      questionContainer.querySelector('app-format-html div') ||
      questionContainer.querySelector('.question-stem, .stem');
    const stemText = textOf(stemEl);
    if (stemText) result.push(stemText);

    const options = [];
    const choiceItems = questionContainer.querySelectorAll(
      '.choice-radio, .choice-checkbox, li.choice-radio'
    );

    choiceItems.forEach((item) => {
      let label = '';
      const radioDiv = item.querySelector('.input-radio');
      const textEl = item.querySelector('.input-text, app-format-html div, p.input-text');

      if (radioDiv) {
        const letter = textOf(radioDiv);
        if (letter && letter.length <= 2) label = letter;
      }

      if (!label) {
        const trueFalseText = textOf(item.querySelector('app-format-html div'));
        if (trueFalseText === '正确' || trueFalseText === '错误') {
          label = trueFalseText;
        }
      }

      let content = textOf(textEl);
      if (!content) {
        content = textOf(item).replace(/^[A-D]\s*/, '');
      }

      let line = '';
      if (label && content && label !== content) line = `${label}. ${content}`;
      else if (content) line = content;
      else if (label) line = label;

      if (line) options.push(line);
    });

    if (options.length) {
      result.push('');
      result.push(...options);
    }

    const analysis = container.querySelector(
      '.analysis, .question-analysis, .solution, .parse'
    );
    if (analysis) {
      const analysisText = textOf(analysis);
      if (analysisText && analysisText.length > 10) {
        result.push('');
        result.push('【解析】');
        result.push(analysisText);
      }
    }

    return result.join('\n').trim();
  }

  function showToast(message) {
    if (!document.body) return;
    let toast = document.getElementById(TOAST_ID);
    if (!toast) {
      toast = document.createElement('div');
      toast.id = TOAST_ID;
      toast.className = 'elien-ti-copier-toast';
      toast.setAttribute('role', 'status');
      document.body.appendChild(toast);
    }

    clearTimeout(toastTimer);
    clearTimeout(toastLeaveTimer);
    toast.textContent = message;
    toast.classList.remove('is-leaving');
    toastTimer = setTimeout(() => {
      toast.classList.add('is-leaving');
      toastLeaveTimer = setTimeout(() => toast.remove(), 200);
    }, 1800);
  }

  async function copyCurrentQuestion(container) {
    const text = extractQuestionText(container);
    if (!text) {
      alert('未找到题目内容，请确认当前在练习/解析页面');
      return;
    }

    try {
      await navigator.clipboard.writeText(text);
      showToast('题目已复制到剪贴板');
      return;
    } catch (err) {
      // 降级到 execCommand。
    }

    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.select();
    let copied = false;
    try {
      copied = document.execCommand('copy');
    } catch (err) {
      copied = false;
    }
    textarea.remove();

    if (copied) showToast('题目已复制到剪贴板');
    else alert('复制失败，请手动选择复制：\n\n' + text);
  }

  function createCopyButton() {
    const li = document.createElement('li');
    li.setAttribute('apptooltip', '复制题目');
    li.setAttribute('tooltipposition', 'bottom');
    li.setAttribute('role', 'button');
    li.tabIndex = 0;
    li.className = 'tool ' + BUTTON_CLASS;
    li.innerHTML =
      '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
      '<rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect>' +
      '<path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path>' +
      '</svg>';

    const run = (event) => {
      event.stopPropagation();
      event.preventDefault();
      copyCurrentQuestion(li.closest('div.ti-container'));
    };

    li.addEventListener('click', run);
    li.addEventListener('keydown', (event) => {
      if (event.key !== 'Enter' && event.key !== ' ') return;
      run(event);
    });
    return li;
  }

  function createFallbackButton(container) {
    if (
      getComputedStyle(container).position === 'static' &&
      !container.hasAttribute(REL_ATTR)
    ) {
      container.setAttribute(REL_ATTR, '1');
      container.setAttribute(PREV_POS_ATTR, container.style.position || '');
      container.style.position = 'relative';
    }

    const fallback = document.createElement('div');
    fallback.className = FALLBACK_CLASS;
    fallback.textContent = '复制题目';
    fallback.setAttribute('role', 'button');
    fallback.tabIndex = 0;

    const run = (event) => {
      event.stopPropagation();
      event.preventDefault();
      copyCurrentQuestion(container);
    };
    fallback.addEventListener('click', run);
    fallback.addEventListener('keydown', (event) => {
      if (event.key !== 'Enter' && event.key !== ' ') return;
      run(event);
    });
    container.appendChild(fallback);
  }

  function removeOwnButtons() {
    document.querySelectorAll(`.${BUTTON_CLASS}, .${FALLBACK_CLASS}`).forEach((node) => {
      node.remove();
    });
    document.querySelectorAll(`[${REL_ATTR}="1"]`).forEach((container) => {
      const previous = container.getAttribute(PREV_POS_ATTR) || '';
      container.style.position = previous;
      container.removeAttribute(REL_ATTR);
      container.removeAttribute(PREV_POS_ATTR);
    });
  }

  function ensureStyle() {
    if (!cssText) return;
    let style = document.getElementById(STYLE_ID);
    if (!style) {
      style = document.createElement('style');
      style.id = STYLE_ID;
      (document.head || document.documentElement).appendChild(style);
    }
    if (style.textContent !== cssText) style.textContent = cssText;
  }

  function tryInsertButton() {
    if (!enabled) return;

    let active = false;
    try {
      active = !!shouldRun();
    } catch (err) {
      active = false;
    }
    if (!active) {
      removeOwnButtons();
      return;
    }

    document.querySelectorAll('div.ti-container').forEach((container) => {
      if (hasCopyButton(container)) return;

      let titleRight = container.querySelector('ul.title-right');
      if (!titleRight) {
        titleRight = container.querySelector(
          '.title-right, .tools, .tool-list, ul[class*="title"]'
        );
      }

      if (titleRight) titleRight.appendChild(createCopyButton());
      else createFallbackButton(container);
    });
  }

  function scheduleInsert() {
    if (!enabled || scanTimer) return;
    scanTimer = setTimeout(() => {
      scanTimer = 0;
      if (enabled) tryInsertButton();
    }, 80);
  }

  function attachObserver() {
    if (observer) return;
    const target = document.body || document.documentElement;
    if (!target) return;
    observer = new MutationObserver(scheduleInsert);
    observer.observe(target, { childList: true, subtree: true });
  }

  function clearRetryTimers() {
    retryTimers.forEach((timer) => clearTimeout(timer));
    retryTimers = [];
  }

  function enable(nextCss, pageMatcher) {
    if (typeof nextCss === 'string' && nextCss) cssText = nextCss;
    if (typeof pageMatcher === 'function') shouldRun = pageMatcher;

    if (!enabled) {
      enabled = true;
      ensureStyle();
      attachObserver();
      retryTimers = [0, 800, 2000, 4000].map((delay) =>
        setTimeout(() => {
          if (enabled) tryInsertButton();
        }, delay)
      );
    } else {
      ensureStyle();
      scheduleInsert();
    }
  }

  function disable() {
    enabled = false;
    if (observer) {
      observer.disconnect();
      observer = null;
    }
    if (scanTimer) {
      clearTimeout(scanTimer);
      scanTimer = 0;
    }
    clearRetryTimers();
    clearTimeout(toastTimer);
    clearTimeout(toastLeaveTimer);
    toastTimer = 0;
    toastLeaveTimer = 0;
    removeOwnButtons();

    const style = document.getElementById(STYLE_ID);
    if (style) style.remove();
    const toast = document.getElementById(TOAST_ID);
    if (toast) toast.remove();
  }

  globalThis.__ElienAssistantModules = globalThis.__ElienAssistantModules || {};
  globalThis.__ElienAssistantModules.tiCopier = {
    enable,
    disable,
    extractQuestionText,
    isEnabled: () => enabled,
  };
})();
