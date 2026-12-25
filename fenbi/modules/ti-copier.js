/*!
 * FoxBili 助手功能模块
 * @author zeemood
 */
(function () {
  'use strict';

  const STYLE_ID = 'foxbili-ti-copier-style';
  const BUTTON_CLASS = 'foxbili-copy-question-btn';
  const FALLBACK_CLASS = 'foxbili-copy-question-btn-fallback';
  const TOAST_ID = 'foxbili-ti-copier-toast';
  const REL_ATTR = 'data-foxbili-copy-relative';
  const PREV_POS_ATTR = 'data-foxbili-copy-prev-position';
  const CHOICE_ITEM_SELECTOR = '.choice-radio, .choice-checkbox, li.choice-radio';
  const ANALYSIS_SELECTOR = '.analysis, .question-analysis, .solution, .parse';
  const TOOLBAR_SELECTOR = [
    '.title-right', '.tools', '.tool-list',
    `.${BUTTON_CLASS}`, `.${FALLBACK_CLASS}`,
  ].join(',');
  const CAPTURE_REMOVE_SELECTOR = [
    '.title-right', '.tools', '.tool-list',
    `.${BUTTON_CLASS}`, `.${FALLBACK_CLASS}`,
    'script', 'style', 'noscript', 'template', 'iframe', 'object', 'embed',
    'button', 'input', 'select', 'textarea', 'video', 'audio', 'canvas', '[hidden]',
  ].join(',');
  const SKIP_TEXT_TAGS = {
    SCRIPT: true, STYLE: true, NOSCRIPT: true, TEMPLATE: true, IFRAME: true,
    OBJECT: true, EMBED: true, SVG: true, CANVAS: true, VIDEO: true, AUDIO: true,
    BUTTON: true, INPUT: true, SELECT: true, TEXTAREA: true,
  };
  const BLOCK_TEXT_TAGS = {
    ADDRESS: true, ARTICLE: true, ASIDE: true, BLOCKQUOTE: true, DD: true, DIV: true,
    DL: true, DT: true, FIELDSET: true, FIGCAPTION: true, FIGURE: true, FOOTER: true,
    FORM: true, H1: true, H2: true, H3: true, H4: true, H5: true, H6: true, HEADER: true,
    HR: true, LI: true, MAIN: true, NAV: true, OL: true, P: true, PRE: true,
    SECTION: true, TABLE: true, TBODY: true, TD: true, TFOOT: true, TH: true,
    THEAD: true, TR: true, UL: true,
  };
  const PARAGRAPH_TEXT_TAGS = {
    P: true, H1: true, H2: true, H3: true, H4: true, H5: true, H6: true,
    BLOCKQUOTE: true, PRE: true,
  };
  const CELL_TEXT_TAGS = { TD: true, TH: true };
  const PARAGRAPH_BREAK = '\u0001';
  const IMAGE_SRC_ATTRS = [
    'data-src', 'data-original', 'data-lazy-src', 'data-url', 'data-actualsrc',
  ];
  const IMAGE_WAIT_MS = 8000;
  const MAX_CANVAS_EDGE = 16000;
  const FALLBACK_CAPTURE_WIDTH = 820;
  const busyContainers = new WeakSet();

  let enabled = false;
  let cssText = '';
  let shouldRun = () => /\/ti\/exam\/(?:solution|exercise)\//.test(location.pathname);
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

  function isNodeHidden(node, stopAt) {
    let current = node;
    while (current && current.nodeType === 1) {
      if (current.hasAttribute('hidden') || current.getAttribute('aria-hidden') === 'true') return true;
      const inlineStyle = current.style;
      if (inlineStyle && (inlineStyle.display === 'none' || inlineStyle.visibility === 'hidden')) {
        return true;
      }
      const view = current.ownerDocument && current.ownerDocument.defaultView;
      if (view && typeof view.getComputedStyle === 'function') {
        try {
          const computed = view.getComputedStyle(current);
          if (computed && (computed.display === 'none' || computed.visibility === 'hidden')) {
            return true;
          }
        } catch (err) {
          // 游离节点无法计算样式时仅按属性判断。
        }
      }
      if (current === stopAt) break;
      current = current.parentElement;
    }
    return false;
  }

  function rawPlainText(node) {
    if (!node) return '';
    if (node.nodeType === 3) return String(node.nodeValue || '').replace(/\u00a0/g, ' ');
    if (node.nodeType !== 1 && node.nodeType !== 11) return '';
    if (node.nodeType === 1) {
      const tag = String(node.tagName || '').toUpperCase();
      if (SKIP_TEXT_TAGS[tag] || isNodeHidden(node)) return '';
      if (tag === 'BR') return '\n';
      if (tag === 'IMG') return '';
    }
    let out = '';
    Array.from(node.childNodes || []).forEach((child) => {
      out += rawPlainText(child);
    });
    if (node.nodeType === 1) {
      const tag = String(node.tagName || '').toUpperCase();
      if (CELL_TEXT_TAGS[tag]) return out.trim() + '\t';
      if (PARAGRAPH_TEXT_TAGS[tag]) {
        return '\n' + PARAGRAPH_BREAK + out + PARAGRAPH_BREAK + '\n';
      }
      if (BLOCK_TEXT_TAGS[tag]) return '\n' + out + '\n';
    }
    return out;
  }

  function normalizePlainChunk(value) {
    return String(value == null ? '' : value)
      .replace(/\r\n?/g, '\n')
      .replace(/\u00a0/g, ' ')
      .split('\n')
      .map((line) => line
        .replace(/[ \f\v]+/g, ' ')
        .replace(/\t+/g, '\t')
        .replace(/^[ \t]+|[ \t]+$/g, ''))
      .join('\n')
      .replace(/\n+/g, '\n')
      .trim();
  }

  function cleanPlainText(value) {
    return String(value == null ? '' : value)
      .split(PARAGRAPH_BREAK)
      .map(normalizePlainChunk)
      .filter(Boolean)
      .join('\n\n');
  }

  function plainTextOf(node) {
    if (!node) return '';
    return cleanPlainText(rawPlainText(node));
  }

  function hasCopyButton(container) {
    return !!container.querySelector(
      `.${BUTTON_CLASS}, .${FALLBACK_CLASS}, li.copy-question-btn`
    );
  }

  function getQuestionScope(container) {
    return container.querySelector('.question-choice-container') ||
      container.querySelector('.question') ||
      container;
  }

  function findStemElement(questionContainer) {
    const explicit = questionContainer.querySelector('.question-stem, .stem');
    if (explicit) return explicit;
    const candidates = Array.from(questionContainer.querySelectorAll('app-format-html'));
    return candidates.find((node) => !node.closest(
      'li.choice-radio, li.choice-checkbox, .choice-radio, .choice-checkbox, ' +
      '.analysis, .question-analysis, .solution, .parse, .title-right'
    )) || null;
  }

  function getChoiceBody(item) {
    return item.querySelector('.input-text') ||
      item.querySelector('app-format-html') ||
      item.querySelector('.choice-content');
  }

  function getChoiceLabel(item, fallbackIndex) {
    let label = '';
    const marker = item.querySelector('.input-radio, .input-checkbox');
    if (marker) label = textOf(marker).replace(/[.、．:：]\s*$/, '');
    if (!/^[A-Za-z]$/.test(label) && fallbackIndex >= 0 && fallbackIndex < 26) {
      label = String.fromCharCode(65 + fallbackIndex);
    }
    return /^[A-Za-z]$/.test(label) ? label.toUpperCase() : '';
  }

  function formatChoiceLine(label, content) {
    const cleanContent = cleanPlainText(content);
    if (!label) return cleanContent;
    if (!cleanContent || label === cleanContent) return cleanContent || label;
    const lines = cleanContent.split('\n');
    return `${label}. ${lines[0]}` +
      lines.slice(1).map((line) => '\n  ' + line).join('');
  }

  function extractQuestionText(container) {
    if (!container) return '';
    const questionContainer = getQuestionScope(container);
    const result = [];

    const stemEl = findStemElement(questionContainer);
    let stem = stemEl ? plainTextOf(stemEl) : '';
    if (!stem) {
      const clone = questionContainer.cloneNode(true);
      clone.querySelectorAll([
        TOOLBAR_SELECTOR, '.choice-radios', '.choice-checkboxs', '.choice-checkbox',
        '.choice-radio', '.choice-checkbox', ANALYSIS_SELECTOR,
      ].join(',')).forEach((node) => node.remove());
      stem = plainTextOf(clone);
    }
    if (stem) result.push(stem);

    const options = [];
    container.querySelectorAll(CHOICE_ITEM_SELECTOR).forEach((item) => {
      if (isNodeHidden(item, container)) return;
      const label = getChoiceLabel(item, options.length);
      const bodyNode = getChoiceBody(item);
      let content = bodyNode ? plainTextOf(bodyNode).replace(/\n{2,}/g, '\n') : '';
      if (!content && !label) {
        content = cleanPlainText(textOf(item)).replace(/^[A-D]\s*/, '');
      }
      const line = formatChoiceLine(label, content);
      if (line) options.push(line);
    });
    if (options.length) {
      result.push('');
      result.push(...options);
    }

    return result.join('\n').trim();
  }

  function getQuestionContentRoots(container) {
    const roots = [];
    const choiceContainer = container.querySelector('.question-choice-container');
    if (choiceContainer) {
      roots.push(choiceContainer);
    } else {
      roots.push(container.querySelector('.question') || container);
    }
    const stemEl = findStemElement(getQuestionScope(container));
    if (stemEl) roots.push(stemEl);
    container.querySelectorAll(CHOICE_ITEM_SELECTOR).forEach((item) => roots.push(item));
    return roots;
  }

  function getQuestionImages(container) {
    if (!container) return [];
    const images = [];
    const seen = new Set();
    getQuestionContentRoots(container).forEach((root) => {
      const candidates = [];
      if (root.nodeType === 1 && String(root.tagName || '').toUpperCase() === 'IMG') {
        candidates.push(root);
      }
      root.querySelectorAll('img').forEach((img) => candidates.push(img));
      candidates.forEach((img) => {
        if (seen.has(img)) return;
        if (img.closest(TOOLBAR_SELECTOR)) return;
        if (isNodeHidden(img, container)) return;
        seen.add(img);
        images.push(img);
      });
    });
    return images;
  }

  function resolveImageSource(img) {
    const candidates = [];
    if (img.currentSrc) candidates.push(img.currentSrc);
    IMAGE_SRC_ATTRS.forEach((name) => {
      if (img.hasAttribute(name)) candidates.push(img.getAttribute(name));
    });
    if (img.hasAttribute('src')) candidates.push(img.getAttribute('src'));
    ['srcset', 'data-srcset'].forEach((name) => {
      const srcset = String(img.getAttribute(name) || '').trim();
      if (srcset) candidates.push(srcset.split(',')[0].trim().split(/\s+/)[0]);
    });
    const baseUrl = (img.ownerDocument && img.ownerDocument.baseURI) || location.href;
    for (let i = 0; i < candidates.length; i++) {
      const value = String(candidates[i] || '').trim();
      if (!value) continue;
      try {
        const resolved = new URL(value, baseUrl);
        if (/^(?:https?:|blob:|data:image\/)/i.test(resolved.href)) return resolved.href;
      } catch (err) {
        // 忽略无效地址。
      }
    }
    return '';
  }

  function waitForImage(img, timeout) {
    if (!img || !img.getAttribute('src')) return Promise.resolve();
    if (img.complete) return Promise.resolve();
    return new Promise((resolve) => {
      let settled = false;
      const finish = () => {
        if (settled) return;
        settled = true;
        img.removeEventListener('load', finish);
        img.removeEventListener('error', finish);
        clearTimeout(timer);
        resolve();
      };
      const timer = setTimeout(finish, timeout);
      img.addEventListener('load', finish);
      img.addEventListener('error', finish);
    });
  }

  function blobToDataUrl(blob) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(reader.error || new Error('读取题目图片失败'));
      reader.readAsDataURL(blob);
    });
  }

  function gmRequestBlob(url) {
    let gmRequest = null;
    try {
      if (typeof GM_xmlhttpRequest === 'function') gmRequest = GM_xmlhttpRequest;
    } catch (err) {
      gmRequest = null;
    }
    if (!gmRequest) {
      try {
        gmRequest = typeof globalThis.GM_xmlhttpRequest === 'function'
          ? globalThis.GM_xmlhttpRequest
          : null;
      } catch (err) {
        gmRequest = null;
      }
    }
    if (!gmRequest) return Promise.reject(new Error('当前脚本管理器不支持读取跨域图片'));
    return new Promise((resolve, reject) => {
      gmRequest({
        method: 'GET',
        url,
        responseType: 'blob',
        timeout: 12000,
        onload: (response) => {
          if (response && response.status >= 200 && response.status < 300 && response.response) {
            resolve(response.response);
          } else {
            reject(new Error('图片请求失败'));
          }
        },
        onerror: () => reject(new Error('图片请求失败')),
        ontimeout: () => reject(new Error('图片请求超时')),
      });
    });
  }

  async function imageUrlToDataUrl(url) {
    let lastError = null;
    if (typeof fetch === 'function') {
      try {
        const response = await fetch(url, {
          mode: 'cors',
          credentials: 'omit',
          cache: 'force-cache',
        });
        if (response && response.ok) {
          const blob = await response.blob();
          return await blobToDataUrl(blob);
        }
      } catch (err) {
        lastError = err;
      }
    }
    try {
      return await blobToDataUrl(await gmRequestBlob(url));
    } catch (err) {
      throw lastError || err;
    }
  }

  function prepareCapture(container) {
    const doc = container.ownerDocument || document;
    const rect = container.getBoundingClientRect();
    let width = Math.round(rect && rect.width);
    if (!Number.isFinite(width) || width < 320 || width > 1400) {
      width = FALLBACK_CAPTURE_WIDTH;
    }

    const wrapper = doc.createElement('div');
    wrapper.className = 'foxbili-ti-copy-capture';
    wrapper.setAttribute('aria-hidden', 'true');
    Object.assign(wrapper.style, {
      position: 'fixed',
      left: '-100000px',
      top: '0',
      zIndex: '-1',
      width: width + 'px',
      padding: '24px',
      boxSizing: 'content-box',
      background: '#ffffff',
      color: '#222222',
      pointerEvents: 'none',
      visibility: 'visible',
      display: 'block',
      overflow: 'visible',
    });

    const clone = container.cloneNode(true);
    const originalNodes = [container, ...container.querySelectorAll('*')];
    const clonedNodes = [clone, ...clone.querySelectorAll('*')];
    const originalToClone = new Map();
    originalNodes.forEach((node, index) => {
      if (clonedNodes[index]) originalToClone.set(node, clonedNodes[index]);
    });
    const keep = new Set([clone]);
    getQuestionContentRoots(container).forEach((root) => {
      const clonedRoot = originalToClone.get(root);
      if (!clonedRoot) return;
      let current = clonedRoot;
      while (current && !keep.has(current)) {
        keep.add(current);
        current = current.parentElement;
      }
      clonedRoot.querySelectorAll('*').forEach((node) => keep.add(node));
    });
    originalNodes.forEach((node, index) => {
      const clonedNode = clonedNodes[index];
      if (clonedNode && clonedNode !== clone && !keep.has(clonedNode)) clonedNode.remove();
    });
    const originalImages = Array.from(container.querySelectorAll('img'));
    originalImages.forEach((original) => {
      const cloned = originalToClone.get(original);
      if (!cloned) return;
      const source = resolveImageSource(original);
      if (source) cloned.setAttribute('src', source);
      cloned.removeAttribute('srcset');
      cloned.removeAttribute('data-srcset');
      cloned.removeAttribute('loading');
    });
    clone.querySelectorAll(CAPTURE_REMOVE_SELECTOR).forEach((node) => {
      if (node !== clone) node.remove();
    });
    clone.style.margin = '0';

    wrapper.appendChild(clone);
    (doc.body || doc.documentElement).appendChild(wrapper);
    return {
      wrapper,
      images: Array.from(clone.querySelectorAll('img')),
    };
  }

  async function inlineCaptureImages(prepared) {
    const cache = new Map();
    await Promise.all(prepared.images.map(async (img) => {
      const source = String(img.getAttribute('src') || '');
      if (!/^https?:\/\//i.test(source)) {
        await waitForImage(img, IMAGE_WAIT_MS);
        return;
      }
      try {
        if (!cache.has(source)) cache.set(source, imageUrlToDataUrl(source));
        const dataUrl = await cache.get(source);
        if (!dataUrl || !/^data:image\//i.test(dataUrl)) throw new Error('图片数据无效');
        img.setAttribute('src', dataUrl);
        img.removeAttribute('crossorigin');
        await waitForImage(img, IMAGE_WAIT_MS);
      } catch (err) {
        // 读取失败时保留原地址；跨域图片若无法读取，由截图引擎降级处理。
        await waitForImage(img, IMAGE_WAIT_MS);
      }
    }));
  }

  function getSnapDOM() {
    try {
      if (typeof globalThis.snapdom === 'function') return globalThis.snapdom;
    } catch (err) {
      // 继续检查裸全局变量。
    }
    try {
      if (typeof snapdom === 'function') return snapdom;
    } catch (err) {
      // 未加载。
    }
    return null;
  }

  async function renderQuestionBlob(container) {
    if (!container) throw new Error('未找到题目内容');
    const renderer = getSnapDOM();
    if (!renderer) throw new Error('题目图片组件未加载，请刷新页面后重试');
    const prepared = prepareCapture(container);
    try {
      await inlineCaptureImages(prepared);
      const rect = prepared.wrapper.getBoundingClientRect();
      const height = Math.max(1, Math.ceil(rect.height || prepared.wrapper.scrollHeight || 1));
      const scale = Math.min(2, Math.max(0.75, MAX_CANVAS_EDGE / height));
      const capture = await renderer(prepared.wrapper, {
        scale,
        dpr: 1,
        backgroundColor: '#ffffff',
      });
      const blob = await capture.toBlob({ format: 'png' });
      if (!blob) throw new Error('题目图片生成失败');
      return blob;
    } finally {
      prepared.wrapper.remove();
    }
  }

  function getClipboardItemCtor() {
    try {
      if (typeof ClipboardItem === 'function') return ClipboardItem;
    } catch (err) {
      // 继续检查全局对象上的挂载。
    }
    try {
      return typeof globalThis.ClipboardItem === 'function' ? globalThis.ClipboardItem : null;
    } catch (err) {
      return null;
    }
  }

  async function copyQuestionImage(container) {
    const clipboard = navigator.clipboard;
    const ClipboardItemCtor = getClipboardItemCtor();
    if (!clipboard || typeof clipboard.write !== 'function' || !ClipboardItemCtor) {
      throw new Error('当前浏览器不支持复制图片到剪贴板');
    }
    const blobPromise = renderQuestionBlob(container);
    try {
      await clipboard.write([new ClipboardItemCtor({ 'image/png': blobPromise })]);
      return await blobPromise;
    } catch (err) {
      let blob;
      try {
        blob = await blobPromise;
      } catch (renderErr) {
        throw renderErr;
      }
      // 少数浏览器不接受 Promise 形式的 ClipboardItem，拿到 Blob 后再试一次。
      await clipboard.write([new ClipboardItemCtor({ 'image/png': blob })]);
      return blob;
    }
  }

  function shareQuestionToAi(payload) {
    try {
      const origin = window.location && window.location.origin && window.location.origin !== 'null'
        ? window.location.origin
        : '*';
      window.postMessage({
        source: 'foxbili-fenbi-assistant',
        type: 'FOXBILI_AI_QUESTION',
        payload
      }, origin);
    } catch (err) {
        console.warn('[FoxBili助手] 发送题目到 AI 侧栏失败', err);
    }
  }

  function showToast(message) {
    if (!document.body) return;
    let toast = document.getElementById(TOAST_ID);
    if (!toast) {
      toast = document.createElement('div');
      toast.id = TOAST_ID;
      toast.className = 'foxbili-ti-copier-toast';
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

  async function copyPlainText(text) {
    const clipboard = navigator.clipboard;
    if (clipboard && typeof clipboard.writeText === 'function') {
      try {
        await clipboard.writeText(text);
        return true;
      } catch (err) {
        // 降级到 execCommand。
      }
    }

    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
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
    return copied;
  }

  async function copyCurrentQuestion(container, options) {
    if (!container || busyContainers.has(container)) return false;
    const opts = options && typeof options === 'object' ? options : {};
    const notify = typeof opts.notify === 'function' ? opts.notify : showToast;
    const reportError = typeof opts.onError === 'function'
      ? opts.onError
      : (message) => alert(message);
    busyContainers.add(container);
    const button = container.querySelector(`.${BUTTON_CLASS}, .${FALLBACK_CLASS}`);
    if (button) {
      button.classList.add('is-busy');
      button.setAttribute('aria-busy', 'true');
    }
    try {
      if (getQuestionImages(container).length) {
        notify('正在生成题目图片…');
        try {
          const blob = await copyQuestionImage(container);
          notify('含图题目已复制为图片');
          blobToDataUrl(blob).then((dataUrl) => {
            shareQuestionToAi({
              kind: 'image',
              dataUrl,
              fileName: 'foxbili-question-' + Date.now() + '.png'
            });
          }).catch((err) => {
            console.warn('[FoxBili助手] 读取题目图片失败，无法发送到 AI 侧栏', err);
          });
          return true;
        } catch (err) {
          console.warn('[FoxBili助手] 复制题目图片失败', err);
          reportError('复制题目图片失败：' +
            (err && err.message ? err.message : '请检查浏览器剪贴板权限后重试'));
          return false;
        }
      }

      const text = extractQuestionText(container);
      if (!text) {
        reportError('未找到题目内容，请确认当前在练习/解析页面');
        return false;
      }
      const copied = await copyPlainText(text);
      if (copied) {
        notify('题目已复制到剪贴板');
        shareQuestionToAi({ kind: 'text', text });
        return true;
      }
      reportError('复制失败，请手动选择复制：\n\n' + text);
      return false;
    } finally {
      busyContainers.delete(container);
      if (button) {
        button.classList.remove('is-busy');
        button.removeAttribute('aria-busy');
      }
    }
  }

  function createCopyButton() {
    const li = document.createElement('li');
    li.setAttribute('title', '复制题目（含图时复制为图片）');
    li.setAttribute('aria-label', '复制题目');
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
    fallback.setAttribute('title', '复制题目（含图时复制为图片）');
    fallback.setAttribute('aria-label', '复制题目');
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

  globalThis.__FoxBiliAssistantModules = globalThis.__FoxBiliAssistantModules || {};
  globalThis.__FoxBiliAssistantModules.tiCopier = {
    enable,
    disable,
    extractQuestionText,
    hasQuestionImages: (container) => getQuestionImages(container).length > 0,
    copyCurrentQuestion,
    renderQuestionBlob,
    isEnabled: () => enabled,
  };
})();
