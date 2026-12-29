/*!
 * FoxBili 助手功能模块
 * @author zeemood
 */
(function () {
  'use strict';

  const BAD_TITLES = {
    '': 1,
    'null': 1,
    'undefined': 1,
    '粉笔': 1,
    '粉笔网': 1,
    '粉笔题库': 1,
  };

  const FOXBILI_XNODE = '#foxbili-assistant-host,#foxbili-dict-host,#foxbili-wordbook-page-host,#foxbili-webdav-settings-host';
  const FPB_XNODE = '.marvis-lbox,.marvis-bub-ink,.marvis-fp-dock,.marvis-brush-panel,.marvis-cv-tools,.marvis-cv-toast,canvas.marvis-pen,.fb-mk-entry,.fb-mk-entry-block,.fb-mk-fav';
  const FPB_XCLS = /^(fp-ts-|marvis-|fb-mk-)/;
  const FPB_XPROPS = [
    'display', 'flex', 'flex-direction', 'flex-wrap', 'flex-grow', 'flex-shrink',
    'flex-basis', 'align-items', 'align-self', 'justify-content', 'column-gap', 'row-gap',
    'margin', 'margin-top', 'padding', 'padding-left', 'padding-right', 'list-style',
    'width', 'max-width', 'min-width', 'box-sizing', 'float', 'clear', 'text-indent',
    'text-align', 'word-spacing', 'vertical-align', 'position', 'top', 'left', 'transform', 'zoom',
  ];
  const JUNK_SELECTOR = [
    '.tooltip-container', '.label-tab', '.material-tabs', '.material-tab',
    '.tabs', '.tabs-content', '.tab-list', '.material-nav',
    '.material-select', '.select-material', '.analysis', '.answer-wrap',
  ].join(',');

  const BLANK_HTML = '<span class="fp-ul"></span>';
  const BLANK_RE1 = /(?:_{4,}|＿{2,})/g;
  const BLANK_RE2 = /(?:&nbsp;|[\u00a0\u3000]){4,}/g;

  const TEX_BASE_PX = 18;
  const TEX_REF_CHAR = '国';
  const TEX_CHAR_MID_REF = 0.39;
  const texInkCache = Object.create(null);
  const texCharMidCache = Object.create(null);

  let EXTRACT_DOC = null;

  function sleep(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  function clean(value) {
    return String(value == null ? '' : value).replace(/\s+/g, ' ').trim();
  }

  function text(el) {
    return el ? clean(el.innerText || el.textContent || '') : '';
  }

  function esc(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function normNum(value) {
    const result = value == null ? '' : String(value).trim();
    return /^null$/i.test(result) ? '' : result;
  }

  function catOf(el) {
    if (!el || !el.getAttribute) return '';
    const value = el.getAttribute('data-category') || el.getAttribute('data-type') || el.getAttribute('data-name');
    if (value) return String(value).replace(/\s+/g, '');
    const typeNode = el.querySelector && el.querySelector('.title-type-name');
    return typeNode ? text(typeNode).replace(/\s+/g, '') : '';
  }

  function typeLabelOf(ti) {
    const node = ti && ti.querySelector && ti.querySelector('.title-type-name');
    return node ? text(node).replace(/\s+/g, '') : '';
  }

  const JUDGMENT_PAIRS = [
    ['正确', '错误'], ['对', '错'], ['是', '否'], ['√', '×'], ['true', 'false'],
  ];

  function normalizeOptionPlain(html) {
    const box = document.createElement('div');
    box.innerHTML = String(html || '');
    box.querySelectorAll('.fp-ol,.input-radio,.input-checkbox').forEach((node) => node.remove());
    return String(box.textContent || '')
      .replace(/[\s\u00a0\u3000。，、,.!?！？:：]/g, '')
      .toLowerCase();
  }

  function questionKindOf(ti, category, options) {
    if (!ti || !ti.querySelector) return 'single';
    // app-ti.question-multiple 是粉笔所有普通题的通用组件名，不能据此判多选。
    // 多选的真实结构是 app-choice-checkbox / li.choice-checkbox / checkbox 输入框。
    if (ti.querySelector('app-choice-checkbox, li.choice-checkbox, .choice-checkbox-label input[type="checkbox"]')) {
      return 'multiple';
    }
    if (ti.querySelector('app-choice-true-false')) return 'judgment';
    const typeLabel = typeLabelOf(ti);
    if (/^(多选题?|多项选择题?|不定项选择题?)$/.test(typeLabel)) return 'multiple';
    if (/^(判断题?|正误题?|是非题?)$/.test(typeLabel)) return 'judgment';
    const list = Array.isArray(options) ? options : [];
    if (list.length === 2) {
      const texts = list.map((option) => normalizeOptionPlain(option && option.html));
      if (!texts.some((item) => !item) && JUDGMENT_PAIRS.some(([left, right]) =>
        (texts[0] === left && texts[1] === right) ||
        (texts[0] === right && texts[1] === left))) return 'judgment';
    }
    const normalizedCategory = String(category || '').replace(/\s+/g, '');
    if (/^(多选题?|多项选择题?|不定项选择题?)$/.test(normalizedCategory)) return 'multiple';
    if (/^(判断题?|正误题?|是非题?)$/.test(normalizedCategory)) return 'judgment';
    return 'single';
  }

  function cjkUnits(value) {
    let units = 0;
    const source = String(value || '');
    for (let i = 0; i < source.length; i++) units += source.charCodeAt(i) < 128 ? 0.55 : 1;
    return units;
  }

  function docOf() {
    return EXTRACT_DOC || document;
  }

  function viewOf() {
    const doc = docOf();
    return doc.defaultView || window;
  }

  function pickExerciseDoc() {
    if (document.querySelector('app-ti') || document.querySelector('.ti')) return document;
    let frames = [];
    try { frames = Array.from(document.querySelectorAll('iframe')); } catch (err) { frames = []; }
    for (let i = 0; i < frames.length; i++) {
      let childDoc = null;
      try { childDoc = frames[i].contentDocument; } catch (err) { childDoc = null; }
      if (childDoc && (childDoc.querySelector('app-ti') || childDoc.querySelector('.ti'))) return childDoc;
    }
    for (let i = 0; i < frames.length; i++) {
      const src = String(frames[i].src || frames[i].getAttribute('src') || '');
      if (/(?:^|\/\/)[^/]*fenbi\.com\/(?:ti\/)?(?:exam\/)?(?:exercise|practice|memorize|solution)/.test(src)) return null;
    }
    return document;
  }

  function deBridge(el) {
    if (!el || !el.querySelectorAll) return el;
    const cleanNode = (node) => {
      if (!node || !node.classList) return;
      Array.prototype.slice.call(node.classList).forEach((name) => {
        if (FPB_XCLS.test(name)) node.classList.remove(name);
      });
      if (node.style) {
        FPB_XPROPS.forEach((prop) => {
          if (node.style.getPropertyValue(prop)) node.style.removeProperty(prop);
        });
      }
      node.removeAttribute('data-fp-ts');
      node.removeAttribute('data-fp-ts-cols');
      node.removeAttribute('data-fp-ts-num');
    };
    try {
      el.querySelectorAll(FOXBILI_XNODE + ',' + FPB_XNODE).forEach((node) => node.remove());
      el.querySelectorAll('[class*="fp-ts-"],[class*="marvis-"],[class*="fb-mk-"]').forEach(cleanNode);
      cleanNode(el);
    } catch (err) { /* 清理失败不影响提取 */ }
    return el;
  }

  function blankify(html) {
    if (!html) return html;
    return String(html).split(/(<[^>]*>)/).map((segment, index) => {
      if (index % 2 === 1) return segment;
      return segment.replace(BLANK_RE1, BLANK_HTML).replace(BLANK_RE2, BLANK_HTML);
    }).join('');
  }

  function markMatInline(html) {
    if (!html || html.indexOf('<img') === -1) return html;
    const holder = document.createElement('div');
    holder.innerHTML = html;
    let marked = false;
    holder.querySelectorAll('img').forEach((img) => {
      const parent = img.parentNode;
      if (!parent) return;
      if (img.getAttribute('flag') === 'tex') {
        img.setAttribute('data-fp-inline', '1');
        marked = true;
        return;
      }
      let hasOther = false;
      for (const node of parent.childNodes) {
        if (node === img) continue;
        if (node.nodeType === 1) { hasOther = true; break; }
        if (node.nodeType === 3 && node.textContent.replace(/[\s\u00a0\u3000]/g, '').length) {
          hasOther = true;
          break;
        }
      }
      if (hasOther) {
        img.setAttribute('data-fp-inline', '1');
        marked = true;
      }
    });
    return marked ? holder.innerHTML : html;
  }

  function measureTex(img) {
    const key = img.src;
    if (key in texInkCache) return texInkCache[key];
    let result = null;
    try {
      const width = img.naturalWidth;
      const height = img.naturalHeight;
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(img, 0, 0, width, height);
      const data = ctx.getImageData(0, 0, width, height).data;
      let top = -1;
      let bottom = -1;
      for (let y = 0; y < height; y++) {
        let hasPixel = false;
        for (let x = 0; x < width; x++) {
          if (data[(y * width + x) * 4 + 3] > 24) { hasPixel = true; break; }
        }
        if (hasPixel) {
          if (top < 0) top = y;
          bottom = y;
        }
      }
      if (bottom >= 0) {
        result = {
          padBottom: height - 1 - bottom,
          inkH: bottom - top + 1,
          inkMid: (top + bottom + 1) / 2,
        };
      }
    } catch (err) {
      result = null;
    }
    texInkCache[key] = result;
    return result;
  }

  function measureCharMid(fontSize, fontFamily) {
    const key = fontSize + '|' + fontFamily;
    if (key in texCharMidCache) return texCharMidCache[key];
    let result = null;
    try {
      const size = Math.ceil(fontSize * 4);
      const baseY = Math.ceil(fontSize * 2);
      const canvas = document.createElement('canvas');
      canvas.width = size;
      canvas.height = size;
      const ctx = canvas.getContext('2d');
      ctx.font = fontSize + 'px ' + fontFamily;
      ctx.fillStyle = '#000';
      ctx.textBaseline = 'alphabetic';
      ctx.fillText(TEX_REF_CHAR, fontSize, baseY);
      const data = ctx.getImageData(0, 0, size, size).data;
      let top = -1;
      let bottom = -1;
      for (let y = 0; y < size; y++) {
        let hasPixel = false;
        for (let x = 0; x < size; x++) {
          if (data[(y * size + x) * 4 + 3] > 24) { hasPixel = true; break; }
        }
        if (hasPixel) {
          if (top < 0) top = y;
          bottom = y;
        }
      }
      if (bottom >= 0) result = ((baseY - top) - (bottom - baseY)) / 2;
    } catch (err) {
      result = null;
    }
    texCharMidCache[key] = result;
    return result;
  }

  function texAlignEm(img, imgHeightEm, ink) {
    let style = null;
    try { style = getComputedStyle(img); } catch (err) { style = null; }
    const fontSize = style ? parseFloat(style.fontSize) : NaN;
    if (!(fontSize > 0)) return null;
    const fontFamily = style && style.fontFamily ? style.fontFamily : 'serif';
    const charMid = measureCharMid(fontSize, fontFamily);
    if (charMid === null) return null;
    const inkMidEm = ink ? (ink.inkMid / TEX_BASE_PX) : (imgHeightEm / 2);
    const value = (charMid / fontSize) - imgHeightEm + inkMidEm;
    return Number.isFinite(value) ? value.toFixed(4) + 'em' : null;
  }

  function texNatSize(img) {
    const candidates = [
      img.getAttribute('data-fp-tex-ar'),
      img.getAttribute('data-fp-ar'),
      img.style.aspectRatio,
      (img.naturalWidth > 0 && img.naturalHeight > 0)
        ? (img.naturalWidth + '/' + img.naturalHeight) : '',
    ];
    for (let i = 0; i < candidates.length; i++) {
      const match = String(candidates[i] || '')
        .match(/(\d+(?:\.\d+)?)\s*\/\s*(\d+(?:\.\d+)?)/);
      if (!match) continue;
      const width = parseFloat(match[1]);
      const height = parseFloat(match[2]);
      if (width > 0 && height > 0) return { w: width, h: height };
    }
    return null;
  }

  function tagTexFracImg(img) {
    const size = texNatSize(img);
    if (!size) return;
    const important = 'important';
    const scale = 1 / TEX_BASE_PX;
    const widthEm = size.w * scale;
    const heightEm = size.h * scale;
    img.style.setProperty('aspect-ratio', 'auto', important);
    img.style.setProperty('max-width', 'none', important);
    img.style.setProperty('max-height', 'none', important);
    img.style.setProperty('object-fit', 'contain', important);
    img.style.setProperty('width', widthEm.toFixed(4) + 'em', important);
    img.style.setProperty('height', heightEm.toFixed(4) + 'em', important);
    const alignment = texAlignEm(img, heightEm, measureTex(img));
    img.style.setProperty(
      'vertical-align',
      alignment || (TEX_CHAR_MID_REF - heightEm / 2).toFixed(4) + 'em',
      important
    );
    img.classList.remove('fp-tex-frac');
  }

  function markTexFrac(html) {
    const holder = document.createElement('div');
    holder.innerHTML = html || '';
    holder.querySelectorAll('img[flag="tex"]').forEach(tagTexFracImg);
    return holder.innerHTML;
  }

  function cleanClone(node) {
    const clone = node.cloneNode(true);
    clone.querySelectorAll(JUNK_SELECTOR).forEach((item) => item.remove());
    deBridge(clone);
    clone.querySelectorAll('*').forEach((item) => {
      const value = text(item);
      if (value && /材料\s*[一二三四五六七八九十\d]+[\s\S]*材料\s*[一二三四五六七八九十\d]+/.test(value)) {
        item.remove();
        return;
      }
      if (!item.children.length && /^请选择材料$|^选择材料$/.test(value)) item.remove();
    });
    return clone;
  }

  function pickStem(ti) {
    let formatNode = null;
    ti.querySelectorAll('app-format-html').forEach((node) => {
      if (!formatNode && !node.closest('app-result-common')) formatNode = node;
    });
    const box = formatNode || ti.querySelector('article.content');
    if (!box) return '';
    const holder = document.createElement('div');
    holder.innerHTML = blankify(box.innerHTML);
    deBridge(holder);
    return markTexFrac(holder.innerHTML);
  }

  function pickOptions(ti) {
    const nodes = ti.querySelectorAll('li[class*="choice"], .option-item');
    const empty = {
      options: [], allImage: false, hasBigImg: false, anyImg: false, maxUnits: 0, maxImgW: 0,
      judgment: false, multiple: false,
    };
    if (!nodes.length) return empty;

    let allImage = true;
    let anyImg = false;
    const raw = [];
    nodes.forEach((option, index) => {
      const labelNode = option.querySelector('.choice-checkbox-label, .choice-radio-label') || option;
      const clone = labelNode.cloneNode(true);
      const letter = String.fromCharCode(65 + index);

      // 选项前的装饰图标/单选圆圈统一移除，序号由渲染层补一次。
      // .input-radio/.input-checkbox 里是原始序号或判断题的对错 SVG，统一清掉。
      clone.querySelectorAll('.input-radio, .input-checkbox, .fp-ol, input, button, canvas').forEach((node) => node.remove());
      clone.querySelectorAll('i').forEach((node) => {
        if (!(node.textContent || '').trim()) node.remove();
      });
      deBridge(clone);
      // 只移除页面自己的字母节点；选项正文可能本身以 A./A 开头，不能按文本猜删。

      const plain = (clone.textContent || '').replace(/[\s\u00a0\u3000]+/g, '');
      const hasMedia = !!clone.querySelector('img, svg, canvas, picture');
      if (hasMedia) anyImg = true;
      if (plain.length > 0 && !hasMedia) allImage = false;

      let imgW = 0;
      clone.querySelectorAll('img').forEach((img) => {
        const width = parseInt(img.getAttribute('width') || img.style.width || '', 10);
        if (Number.isFinite(width) && width > 0 && width > imgW) imgW = width;
      });
      raw.push({ clone, letter, hasMedia, units: cjkUnits(plain), imgW });
    });

    const options = raw.map(({ clone, letter, units, imgW }) => {
      const holder = document.createElement('div');
      holder.innerHTML = clone.innerHTML.trim();
      deBridge(holder);
      // 只补一次字母，原 DOM 里的 A./B. 或 .input-radio 字母都已清掉。
      holder.insertAdjacentHTML('afterbegin', '<span class="fp-ol">' + esc(letter) + '.</span>');
      holder.querySelectorAll('img[flag="tex"]').forEach(tagTexFracImg);
      return { letter: esc(letter), html: holder.innerHTML.trim(), units, imgW };
    });

    let maxUnits = 0;
    let maxImgW = 0;
    options.forEach((option) => {
      if (option.units > maxUnits) maxUnits = option.units;
      if (option.imgW > maxImgW) maxImgW = option.imgW;
    });
    const kind = questionKindOf(ti, catOf(ti), options);
    return {
      options,
      allImage,
      hasBigImg: maxImgW > 120,
      anyImg,
      maxUnits,
      maxImgW,
      judgment: kind === 'judgment',
      multiple: kind === 'multiple',
    };
  }

  function tiRoot() {
    const doc = docOf();
    const selectors = ['.tis-container', 'app-tis', 'app-exercise', '.exercise-container', '.paper-container'];
    for (let i = 0; i < selectors.length; i++) {
      let node = null;
      try { node = doc.querySelector(selectors[i]); } catch (err) { node = null; }
      if (node && node.querySelector('app-ti')) return node;
    }
    const one = doc.querySelector('.ti app-ti');
    if (one) {
      const box = one.closest('.ti');
      if (box && box.parentElement) return box.parentElement;
    }
    return doc.body || doc.documentElement;
  }

  function findScroller() {
    const doc = docOf();
    const view = viewOf();
    const selectors = ['.tis-container', '.question-container', '.paper-container', '[class*="scroll"]'];
    for (let i = 0; i < selectors.length; i++) {
      let node = null;
      try { node = doc.querySelector(selectors[i]); } catch (err) { node = null; }
      if (node && node.scrollHeight > node.clientHeight + 80) return node;
    }
    let node = doc.querySelector('app-ti') || doc.querySelector('.chapter-container');
    while (node && node !== doc.body && node !== doc.documentElement) {
      try {
        const style = view.getComputedStyle
          ? view.getComputedStyle(node)
          : window.getComputedStyle(node);
        if (/(auto|scroll|overlay)/.test(style.overflowY) && node.scrollHeight > node.clientHeight + 80) return node;
      } catch (err) { /* 忽略节点样式读取失败 */ }
      node = node.parentElement;
    }
    if (doc.documentElement.scrollHeight > view.innerHeight + 80) return view;
    return doc.querySelector('.tis-container') || view;
  }

  function readPaperTitle() {
    const selectors = ['.header-title', '.paper-name', '.header-center .title'];
    for (let i = 0; i < selectors.length; i++) {
      let node = null;
      try { node = document.querySelector(selectors[i]); } catch (err) { node = null; }
      if (!node) continue;
      const title = clean(node.getAttribute('title')) || text(node);
      if (title && !BAD_TITLES[title]) return title;
    }
    const docTitle = clean(document.title);
    return docTitle && !BAD_TITLES[docTitle] ? docTitle : '';
  }

  function paperIdFromUrl(value) {
    let href = String(value || '');
    if (!href) return '';
    try { href = decodeURIComponent(href); } catch (err) { /* 使用原地址 */ }
    const answer = href.match(/\/exercise\/answercard\/([^?&#/\s]+)/);
    if (answer) return answer[1];
    const exercise = href.match(/\/exercise\/(?!answercard\/)([^?&#/\s]+)/);
    return exercise ? exercise[1] : '';
  }

  function getPaperId() {
    const direct = paperIdFromUrl(location.pathname + location.search);
    if (direct) return direct;
    try {
      const anchors = document.querySelectorAll('a[href*="answercard/"]');
      for (let i = 0; i < anchors.length; i++) {
        const match = String(anchors[i].getAttribute('href') || '').match(/answercard\/([^?&#/\s]+)/);
        if (match && !/^(https?|www\.)/i.test(match[1])) return match[1];
      }
    } catch (err) { /* 忽略页面结构变化 */ }
    try {
      const frames = Array.from(document.querySelectorAll('iframe'));
      for (let i = 0; i < frames.length; i++) {
        let childDoc = null;
        try { childDoc = frames[i].contentDocument; } catch (err) { childDoc = null; }
        if (!childDoc || !childDoc.location) continue;
        const id = paperIdFromUrl(childDoc.location.pathname + childDoc.location.search);
        if (id) return id;
      }
    } catch (err) { /* 忽略 iframe 读取失败 */ }
    return '';
  }

  function buildEmptyResult() {
    return {
      items: [],
      questionCount: 0,
      materialCount: 0,
      title: readPaperTitle(),
      isShenlun: false,
    };
  }

  async function extractWholePaper(onProgress) {
    if (typeof onProgress === 'function') onProgress('正在加载全部题目…');
    const rootDoc = pickExerciseDoc();
    if (rootDoc === null) return buildEmptyResult();
    EXTRACT_DOC = rootDoc === document ? null : rootDoc;

    try {
      const doc = docOf();
      const view = viewOf();
      const countTis = () => {
        const root = tiRoot();
        return root ? root.querySelectorAll('app-ti').length : 0;
      };
      if (!countTis()) return buildEmptyResult();

      const scroller = findScroller();
      const isWindow = scroller === view;
      let lastHeight = -1;
      let lastCount = -1;
      let stalled = 0;

      for (let round = 0; round < 20; round++) {
        try {
          if (isWindow) view.scrollTo(0, doc.documentElement.scrollHeight);
          else scroller.scrollTop = scroller.scrollHeight;
          if (!isWindow) view.scrollTo(0, doc.documentElement.scrollHeight);
        } catch (err) { /* 忽略滚动失败 */ }
        await sleep(200);
        const height = isWindow ? doc.documentElement.scrollHeight : scroller.scrollHeight;
        const count = countTis();
        if (height === lastHeight && count === lastCount) {
          stalled++;
        } else {
          stalled = 0;
        }
        lastHeight = height;
        lastCount = count;
        if (count > 0 && typeof onProgress === 'function') onProgress('已加载 ' + count + ' 题…');
        if (stalled >= 3) break;
      }

      try {
        if (isWindow) view.scrollTo(0, 0);
        else scroller.scrollTop = 0;
        if (!isWindow) view.scrollTo(0, 0);
      } catch (err) { /* 忽略滚动失败 */ }

      const root = tiRoot();
      if (!root) return buildEmptyResult();
      const nodes = root.querySelectorAll('.chapter-container, app-materials, .material, .material-content, app-ti');
      const items = [];
      let materialIndex = 0;
      let questionSourceIndex = 0;

      nodes.forEach((el) => {
        const tag = el.tagName.toLowerCase();
        if (el.classList.contains('chapter-container')) {
          materialIndex = 0;
          const name = text(el.querySelector('.chapter-name'));
          const desc = text(el.querySelector('.chapter-desc'));
          const hint = catOf(el) || catOf(el.querySelector('app-ti'));
          if (name) {
            items.push({ kind: 'chapter', name: esc(name), desc: esc(desc), hint: esc(hint) });
          }
          return;
        }

        if (tag === 'app-materials' || el.classList.contains('material') || el.classList.contains('material-content')) {
          if (el.classList.contains('material-content') && el.closest('app-materials')) return;
          if (el.classList.contains('material-content') && el.closest('.material')) return;
          if (el.classList.contains('material') && el.closest('app-materials')) return;
          if (tag === 'app-materials') {
            const inners = el.querySelectorAll('.material');
            if (inners.length > 1) {
              inners.forEach((material) => {
                materialIndex++;
                items.push({
                  kind: 'material',
                  html: cleanClone(material).innerHTML,
                  index: materialIndex,
                });
              });
              return;
            }
          }
          materialIndex++;
          items.push({ kind: 'material', html: cleanClone(el).innerHTML, index: materialIndex });
          return;
        }

        if (tag === 'app-ti') {
          const sourceIndex = questionSourceIndex++;
          const num = normNum(text(el.querySelector('.title-index')));
          const stemHtml = pickStem(el);
          const picked = pickOptions(el);
          const category = catOf(el);
          const stemHolder = document.createElement('div');
          stemHolder.innerHTML = stemHtml;
          const stemImages = stemHolder.querySelectorAll('img').length;
          items.push({
            kind: 'question',
            originalStatus: globalThis.__FoxBiliAssistantModules?.questionSelector?.originalStatus?.(el) || 'unknown',
            num: esc(num),
            stemHtml,
            options: picked.options,
            allImage: picked.allImage,
            anyImg: picked.anyImg,
            maxUnits: picked.maxUnits,
            maxImgW: picked.maxImgW,
            figure: picked.allImage || stemImages > 0,
            judgment: !!picked.judgment,
            multiple: !!picked.multiple,
            cat: esc(category),
            key: el.getAttribute('data-question-key') || num || String(items.length),
            sourceIndex,
          });
        }
      });

      return {
        items,
        questionCount: items.filter((item) => item.kind === 'question').length,
        materialCount: items.filter((item) => item.kind === 'material').length,
        title: readPaperTitle(),
        isShenlun: false,
      };
    } finally {
      EXTRACT_DOC = null;
    }
  }

  function getQuestionRoots() {
    const root = tiRoot();
    if (!root || !root.querySelectorAll) return [];
    return Array.prototype.slice.call(root.querySelectorAll('app-ti'));
  }

  globalThis.__FoxBiliAssistantModules = globalThis.__FoxBiliAssistantModules || {};
  globalThis.__FoxBiliAssistantModules.printExtract = {
    extractWholePaper,
    readPaperTitle,
    getPaperId,
    getQuestionRoots,
  };
})();
