/*!
 * FoxBili 助手功能模块
 * @author zeemood
 */
(function () {
  'use strict';

  const MM = 96 / 25.4;
  const HANG = 2;
  const DEFAULT_OPTIONS = {
    title: '',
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

  const FONT_CHAINS = {
    simsun: '"SimSun","STSong","Songti SC","Noto Serif CJK SC",serif',
    kai: '"KaiTi","楷体","STKaiti","Kaiti SC","Kaiti TC","AR PL UKai CN","LXGW WenKai","Noto Serif CJK SC",serif',
    sourcehan: '"Source Han Sans SC","Source Han Sans CN","Noto Sans SC","Noto Sans CJK SC",sans-serif',
    yahei: '"Microsoft YaHei","PingFang SC","Hiragino Sans GB","Noto Sans CJK SC",sans-serif',
    fangsong: '"FangSong","STFangsong","FangSong_GB2312",serif',
    fsgb2312: '"FangSong_GB2312","FangSong","STFangsong","SimSun",serif',
    fzssgbk: '"FZShuSong_GBK","FZShuSong-Z01S","FZShuSong-Z01","SimSun",serif',
  };

  // 选楷体时加载联网字体样式；本机有 KaiTi 时字体栈不会命中 LXGW WenKai，因此不会下载字形。
  const REMOTE_FONT_STYLES = {
    kai: 'https://cdn.jsdelivr.net/npm/lxgw-wenkai-webfont@1.7.0/lxgwwenkai-regular.css',
  };

  const JUDGMENT_PAIRS = [
    ['正确', '错误'],
    ['对', '错'],
    ['是', '否'],
    ['√', '×'],
    ['true', 'false'],
  ];

  const FALLBACK_CSS = [
    'html,body{margin:0;padding:0;background:#fff;color:#000}',
    'body{font-family:{{FONT_CHAIN}};font-size:{{FONT_SIZE}}px;line-height:{{LINE_HEIGHT}}}',
    '.fp-sheet,.fp-page{box-sizing:border-box;width:{{PAPER_W}}mm;min-height:{{PAPER_H}}mm}',
    '.fp-cover{height:{{PAPER_H}}mm;page-break-after:always;break-after:page}',
    '.fp-blank{height:{{PAPER_H}}mm;page-break-after:always;break-after:page}',
  ].join('\n');

  let textMeasureContext = null;

  function escapeHtml(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, (ch) => ({
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;',
    })[ch]);
  }

  function clampNumber(value, fallback, min, max) {
    const number = Number(value);
    if (!Number.isFinite(number)) return fallback;
    return Math.min(max, Math.max(min, number));
  }

  function normalizeOptions(raw) {
    const input = raw && typeof raw === 'object' ? raw : {};
    const options = Object.assign({}, DEFAULT_OPTIONS, input);
    delete options.qrcode;
    options.title = String(options.title || '').trim() || '行测试卷';
    options.bufferPage = !(options.bufferPage === false || options.bufferPage === 'false' ||
      options.bufferPage === 0 || options.bufferPage === '0');
    options.paperSize = options.paperSize === 'b5' ? 'b5' : 'a4';
    options.margin = typeof options.margin === 'string' && options.margin.trim()
      ? options.margin.trim() : DEFAULT_OPTIONS.margin;
    options.fontFamily = FONT_CHAINS[options.fontFamily] ? options.fontFamily : 'simsun';
    options.fontSize = clampNumber(options.fontSize, DEFAULT_OPTIONS.fontSize, 10, 24);
    options.lineHeight = clampNumber(options.lineHeight, DEFAULT_OPTIONS.lineHeight, 1.2, 2.4);
    options.qSpacing = clampNumber(options.qSpacing, DEFAULT_OPTIONS.qSpacing, 0, 120);
    options.figScale = clampNumber(options.figScale, DEFAULT_OPTIONS.figScale, 20, 100);
    if (['smart', 'ultra', 'whole'].indexOf(options.pagination) < 0) options.pagination = 'smart';
    if (options.pagination === 'ultra') options.bufferPage = false;
    return options;
  }

  function fontChainOf(key) {
    return FONT_CHAINS[key] || FONT_CHAINS.simsun;
  }

  function parseMargin(value) {
    const found = String(value || '').match(/(\d+(?:\.\d+)?)/g);
    if (!found) return [15, 15, 15, 15];
    const numbers = found.map(parseFloat);
    if (numbers.length === 1) return [numbers[0], numbers[0], numbers[0], numbers[0]];
    if (numbers.length === 2) return [numbers[0], numbers[1], numbers[0], numbers[1]];
    if (numbers.length === 3) return [numbers[0], numbers[1], numbers[2], numbers[1]];
    return [numbers[0], numbers[1], numbers[2], numbers[3]];
  }

  function textOfHtml(value) {
    const box = document.createElement('div');
    box.innerHTML = String(value == null ? '' : value);
    return String(box.textContent || '').replace(/[\s\u00a0\u3000]+/g, ' ').trim();
  }

  function normalizeOptionText(option) {
    const box = document.createElement('div');
    box.innerHTML = String(option && option.html || '');
    box.querySelectorAll('.fp-ol,.input-radio,.input-checkbox').forEach((node) => node.remove());
    return String(box.textContent || '')
      .replace(/[\s\u00a0\u3000。，、,.!?！？:：]/g, '')
      .toLowerCase();
  }

  function isJudgmentOptions(question) {
    const options = Array.isArray(question && question.options) ? question.options : [];
    if (options.length !== 2) return false;
    const texts = options.map(normalizeOptionText);
    if (texts.some((text) => !text)) return false;
    const isPair = JUDGMENT_PAIRS.some(([left, right]) =>
      (texts[0] === left && texts[1] === right) ||
      (texts[0] === right && texts[1] === left));
    if (isPair || question.judgment === true) return true;
    if (question.multiple === true) return false;
    if (options.some((option) => /<(?:img|svg|canvas)\b/i.test(String(option && option.html || '')))) return false;
    const category = textOfHtml(question && question.cat);
    const stem = textOfHtml(question && question.stemHtml);
    return /判断/.test(category) || /是否正确|下列判断|判断正误/.test(stem);
  }

  function blankify(html) {
    if (!html) return html;
    const blank = '<span class="fp-ul"></span>';
    return String(html).split(/(<[^>]*>)/).map((segment, index) => {
      if (index % 2 === 1) return segment;
      return segment.replace(/(?:_{4,}|＿{2,})/g, blank).replace(/(?:&nbsp;|[\u00a0\u3000]){4,}/g, blank);
    }).join('');
  }

  function markMatInline(html) {
    if (!html || html.indexOf('<img') === -1 || typeof document === 'undefined') return html;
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

  function flattenOption(html) {
    if (!html || html.indexOf('<') < 0 || typeof document === 'undefined') return String(html || '');
    const holder = document.createElement('div');
    holder.innerHTML = html;
    if (holder.querySelector('img,table,svg,canvas,ul,ol,dl,pre')) return html;
    const block = /^(P|DIV|SECTION|ARTICLE|APP-FORMAT-HTML|H[1-6]|LI|DD|DT)$/;
    const out = [];
    (function walk(node) {
      Array.prototype.forEach.call(node.childNodes, (child) => {
        if (child.nodeType === 3) { out.push(child.nodeValue); return; }
        if (child.nodeType !== 1) return;
        if (child.tagName === 'BR') { out.push(' '); return; }
        if (block.test(child.tagName)) walk(child);
        else out.push(child.outerHTML);
      });
    })(holder);
    return out.join('').replace(/\s+/g, ' ').trim() || html;
  }

  function textWidthEm(text, fontSize, family) {
    const value = String(text || '');
    if (!value) return 0;
    try {
      if (!textMeasureContext) textMeasureContext = document.createElement('canvas').getContext('2d');
      if (!textMeasureContext) return value.length;
      textMeasureContext.font = fontSize + 'px ' + family;
      return textMeasureContext.measureText(value).width / fontSize;
    } catch (err) {
      return value.length;
    }
  }

  function contentWidth(options) {
    const paperWidth = options.paperSize === 'b5' ? 176 : 210;
    const margins = parseMargin(options.margin);
    return (paperWidth - margins[1] - margins[3]) * MM;
  }

  function optionTextUnits(question) {
    let max = 0;
    const list = Array.isArray(question && question.options) ? question.options : [];
    list.forEach((option) => {
      const holder = document.createElement('div');
      holder.innerHTML = String(option && option.html || '');
      holder.querySelectorAll('.fp-ol,.input-radio').forEach((node) => node.remove());
      const plain = String(holder.textContent || '').replace(/[\s\u00a0\u3000]+/g, '');
      let units = 0;
      for (let i = 0; i < plain.length; i++) units += plain.charCodeAt(i) < 128 ? 0.55 : 1;
      if (units > max) max = units;
    });
    return max;
  }

  function optionLayout(question, options) {
    const usable = contentWidth(options) - options.fontSize * 2;
    const gap = 18;
    const columnWidth = (count) => (usable - gap * (count - 1)) / count;
    const maxUnits = Math.max(Number(question.maxUnits) || 0, optionTextUnits(question));
    const textNeed = maxUnits * options.fontSize +
      (question.allImage ? 0 : options.fontSize * 2.5);
    const hasBigImage = question.hasBigImg || Number(question.maxImgW) > 120;
    const imgNeed = question.allImage && !hasBigImage && question.anyImg
      ? 70
      : Math.min((Number(question.maxImgW) || 0) * options.figScale / 100, 140);
    const need = Math.max(textNeed, imgNeed);
    if (need <= 0) return 'grid-1';
    // 选项文字一多就强制单列；短选项才参与四列/两列排版。
    if (maxUnits > 8) return 'grid-1';
    if (maxUnits <= 5 && need <= columnWidth(4)) return 'grid-4';
    if (maxUnits <= 12 && need <= columnWidth(2)) return 'grid-2';
    return 'grid-1';
  }

  function fillTemplate(template, values) {
    return String(template || '').replace(/\{\{([A-Z0-9_]+)\}\}/g, (match, key) => {
      return Object.prototype.hasOwnProperty.call(values, key) ? String(values[key]) : match;
    });
  }

  function resolvePaperId(meta) {
    if (meta && meta.paperId) return String(meta.paperId);
    try {
      const extractor = globalThis.__FoxBiliAssistantModules && globalThis.__FoxBiliAssistantModules.printExtract;
      return extractor && typeof extractor.getPaperId === 'function' ? extractor.getPaperId() : '';
    } catch (err) {
      return '';
    }
  }

  function qrImageUrl(meta) {
    const paperId = resolvePaperId(meta);
    if (!paperId) return '';
    return 'https://api.qrserver.com/v1/create-qr-code/?size=200x200&margin=0&data=' +
      encodeURIComponent('/exercise/answercard/' + paperId);
  }

  const MODULE_DEFS = [
    { key: 'politics', label: '政治理论', words: ['政治理论', '政治常识', '时政', '政治'] },
    { key: 'common', label: '常识判断', words: ['常识判断', '常识'] },
    { key: 'verbal', label: '言语理解与表达', words: ['言语理解与表达', '言语理解', '言语', '选词填空', '逻辑填空', '片段阅读', '语句表达', '篇章阅读'] },
    { key: 'judgment', label: '判断推理', words: ['判断推理', '图形推理', '定义判断', '类比推理', '逻辑判断'] },
    { key: 'quantity', label: '数量关系', words: ['数量关系', '数量', '数学运算', '数字推理'] },
    { key: 'data', label: '资料分析', words: ['资料分析', '资料'] },
  ];

  function moduleInfoOf(value) {
    const display = textOfHtml(value).trim();
    const raw = display.replace(/[\s\u00a0\u3000]+/g, '');
    if (!raw) return null;
    for (let i = 0; i < MODULE_DEFS.length; i++) {
      const def = MODULE_DEFS[i];
      for (let j = 0; j < def.words.length; j++) {
        if (raw.indexOf(def.words[j]) >= 0) {
          return { key: def.key, label: def.label, known: true };
        }
      }
    }
    return { key: 'name:' + raw.toLowerCase(), label: display, known: false };
  }

  function countModules(items) {
    const modules = new Map();
    let active = null;
    const add = (info) => {
      if (!info) return;
      let entry = modules.get(info.key);
      if (!entry) {
        entry = { key: info.key, label: info.label, count: 0 };
        modules.set(info.key, entry);
      }
      entry.count++;
    };
    (Array.isArray(items) ? items : []).forEach((item) => {
      if (!item) return;
      if (item.kind === 'chapter') {
        const byName = moduleInfoOf(item.name);
        const byHint = moduleInfoOf(item.hint);
        if (byName && byName.known) active = byName;
        else if (byHint && byHint.known) active = byHint;
        else active = byName || byHint;
        return;
      }
      if (item.kind !== 'question') return;
      const category = moduleInfoOf(item.cat);
      if (category && category.known) add(category);
      else if (active) add(active);
      else if (category) add(category);
    });
    return Array.from(modules.values());
  }

  function buildCover(opt, paper, isB5, qrUrl, moduleCounts, totalQuestions) {
    const modules = (Array.isArray(moduleCounts) ? moduleCounts : []).filter((item) => item && item.label);
    const total = Math.max(0, Number(totalQuestions) || 0);
    const countText = (item) => '____ / ' + (Number(item && item.count) || 0) + ' 题';
    const moduleRows = [];
    for (let i = 0; i < modules.length; i += 2) {
      const left = modules[i];
      const right = modules[i + 1];
      if (right) {
        moduleRows.push('<tr><td class="mm" colspan="2">' + escapeHtml(left.label) + '</td>' +
          '<td class="fl" colspan="2">' + countText(left) + '</td>' +
          '<td class="mm" colspan="2">' + escapeHtml(right.label) + '</td>' +
          '<td class="fl" colspan="2">' + countText(right) + '</td></tr>');
      } else {
        moduleRows.push('<tr><td class="mm" colspan="4">' + escapeHtml(left.label) + '</td>' +
          '<td class="fl" colspan="4">' + countText(left) + '</td></tr>');
      }
    }
    const recordTable = opt.coverRec ? `
  <div class="fp-cover-rec">
   <table>
    <colgroup><col style="width:10%"><col style="width:10%"><col style="width:18%"><col style="width:10%"><col style="width:7%"><col style="width:13%"><col style="width:18%"><col style="width:14%"></colgroup>
    <tr class="r-tt"><td colspan="8">行测答题记录表</td></tr>
    <tr><td class="lb" colspan="2">日期：</td><td class="fl" colspan="2">____ / ____</td><td class="lb" colspan="2">整套用时：</td><td class="fl" colspan="2">____ min</td></tr>
    <tr><td class="lb" colspan="4">分数：</td><td class="fl" colspan="4">____ / ${total} 题</td></tr>
    ${moduleRows.join('\n    ')}
   </table>
  </div>` : '';
    const coverQr = opt.qrOnCover && qrUrl
      ? '<div class="fp-qr-cover"><img src="' + escapeHtml(qrUrl) +
        '" alt="答案二维码" onerror="this.parentNode.style.display=\'none\'"><span>扫码对答案</span></div>'
      : '';
    return `<div class="fp-sheet fp-cover${isB5 ? ' b5' : ''}">
<div class="fp-cover-side"><div class="t1">准考证号<i></i></div><div class="t2">姓名<i></i></div></div>
<div class="fp-cover-main">
  <div class="fp-cover-notice">粉笔内部<br>题库试卷</div>
  <div class="fp-cover-tt"><div class="l1">${escapeHtml(opt.title)}</div></div>
  <div class="fp-cover-hr">重要提示</div>
  <div class="fp-cover-tips">
    <p>为维护您的个人权益，确保考试的公平公正，请您协助我们监督考试实施工作。</p>
    <p>本场考试规定：监考老师要向本考场全体考生展示题本密封情况，并邀请两名考生代表验封签字后，方能开启试卷袋。</p>
  </div>
${coverQr}
${recordTable}
  ${opt.signature ? `<div class="fp-cover-sign">${escapeHtml(opt.signature)}</div>` : ''}
</div></div>`;
  }

  function renderQuestion(question, opt) {
    const numWidth = question.num ? textWidthEm(question.num, opt.fontSize, fontChainOf(opt.fontFamily)) : 0;
    const hang = question.num ? Math.max(numWidth + 0.5, 0.8) : 0;
    const hangStyle = hang
      ? ' style="--hang:' + hang.toFixed(3) + 'em;--ohang:' + hang.toFixed(3) + 'em"'
      : '';

    let stem = String(question.stemHtml || '');
    if (question.num) {
      const holder = document.createElement('div');
      holder.innerHTML = stem;
      const firstParagraph = holder.querySelector('p');
      const mark = '<span class="fp-num">' + question.num + '</span>';
      if (firstParagraph) {
        firstParagraph.innerHTML = mark + firstParagraph.innerHTML;
        firstParagraph.classList.add('fp-first');
      } else {
        holder.innerHTML = '<p class="fp-first">' + mark + holder.innerHTML + '</p>';
      }
      stem = holder.innerHTML;
    }

    let html = '<div class="fp-q' + (question.figure ? ' fp-fig' : '') + '"' + hangStyle +
      '><div class="fp-stem">' + stem + '</div>';

    if (!isJudgmentOptions(question) && Array.isArray(question.options) && question.options.length) {
      const hasBigImage = question.hasBigImg || Number(question.maxImgW) > 120;
      html += '<div class="fp-opts ' + optionLayout(question, opt) + '">';
      question.options.forEach((option) => {
        const content = flattenOption(blankify(option.html));
        const imageOption = question.allImage && hasBigImage;
        html += '<div class="fp-opt' + (imageOption ? ' fp-opt-img' : '') + '">' + content + '</div>';
      });
      html += '</div>';
    }

    return html + '</div>';
  }

  function renderBody(items, opt) {
    let html = '<div id="fp-pages"></div><div id="fp-flow">';
    let firstChapter = true;
    let materialIndex = 0;

    items.forEach((item) => {
      if (!item || typeof item !== 'object') return;
      if (item.kind === 'chapter') {
        const forceBreak = item.break === true ? true : (item.break === false ? false : !firstChapter);
        firstChapter = false;
        html += '<div class="fp-chapter' + (forceBreak ? ' break' : '') + '"><h2>' +
          (item.name || '') + '</h2>' + (item.desc ? '<p>' + item.desc + '</p>' : '') + '</div>';
        return;
      }

      if (item.kind === 'material') {
        materialIndex++;
        const index = item.index || materialIndex;
        const hasHeading = /材料\s*[一二三四五六七八九十\d]+/.test(String(item.html || ''));
        const content = markMatInline(blankify(item.html));
        html += '<div class="fp-mat">' + (hasHeading ? '' : '<h3>材料' + index + '</h3>') +
          content + '</div>';
        return;
      }

      if (item.kind === 'question') html += renderQuestion(item, opt);
    });

    return html + '</div>';
  }

  function printRuntime(config) {
    'use strict';
    config = config && typeof config === "object" ? config : {};
    var RATIO = (Number(config.figScale) || 65) / 100;
    if (!(RATIO > 0 && RATIO <= 1)) RATIO = 0.65;
    window.__fpReady = false;

  // ---- 行内公式图的尺寸出口（1.8.19 重写：等比缩放）--------------------------
  // ⚠️ 这份代码与外层 tagTexFracImg 是**同一套逻辑的两份拷贝**，必须同步改。
  //    看似重复，但两段分属不同文档、不同作用域（外层注入粉笔页面，这里跑在生成的试卷页里），
  //    函数不通用 —— 1.8.17 曾试图「只留一份」，结果外层调不到这里的函数，真机直接抛
  //    报错「applyTexSize is not defined」，试卷整个生成不出来。所以只能各存一份。
  //    改判定时**两处都要改**，行尾都标了「同步点」，可用编辑器搜索该词逐个核对。
  //
  // 前面几版（1.8.11~1.8.18）一直用「宽高比阈值」把公式图分成「分数档 / 符号档」，各给一套尺寸。
  // 那个模型是错的，它解释不了真机现象，而且越调越乱：
  //   20/43(3/2) 判成分数、29/43(15/2) 判成符号、37/43(-2/3) 又判成符号，
  //   于是一道题里三个分数三个大小。用户的描述是「分子分母只有一位数且没有负号的就正常」，
  //   完全对上 —— 因为能落进 20/43 这个比例的，恰好只有这一种情况。
  //
  // 粉笔原生是怎么做的？把它的公式图逐张下载来量，答案很干净：
  //   图片 URL 里写死 fontSize=18，所以**图片内部就是用 18px 字号渲染出来的**。
  //   粉笔的 CSS 只做一件事：**按原始像素 1:1 显示，不做任何缩放**。
  //   因为「图片内部字号」与「正文字号」本来就是同一个数，天然一样大 —— 根本不需要缩放逻辑。
  // 实测佐证（真机 22 张图去重后）：
  //   外框高 43 的 18 张（3/2、15/2、-2/3…）内部墨迹高 36~37 —— 两行构成，是分数；
  //   外框高 20~23 的 4 张（30°、△AOD…）内部墨迹高 14 —— 单行构成，是整式/符号。
  //   而正文 18px 汉字的墨迹高也正好约 14：**整式的墨迹与正文同高**，这就是「一样大」的由来。
  //   注意分数外框 43 与整式外框 20 差了两倍多，视觉上却一样大 ——
  //   因为分数那 43px 里装的是**两行**，每行还是 18px 字号。**外框高根本不是判断依据。**
  //
  // 所以正确的做法只有一条：**等比缩放，让「图片内部字号」等于「当前正文字号」**。
  //   缩放比 = 正文字号px / 18 → 显示尺寸 = 原始像素 × 该比值。
  //   用 em 表达后，正文一变大图片自动跟着变，无需监听字号变化。
  //   分数、整式、长公式、多位数分数全部自动正确 —— 不再需要任何「分档」「阈值」「特判」。
  //   粉笔原生 CSS 之所以不用缩放，只是因为它正文字号恰好也是 18。
  // ============================ 对齐规则（1.8.23 修正）============================
  // 需求：**图片的中线与文字的中线落在同一条水平线上**（分数上下各露出一半）。
  //
  // 1.8.22 的公式本身是对的，但它**一次都没跑起来**。真机 DOM 佐证：脚本写下的
  //   vertical-align 全是 -0.17em，正是当时的兜底常量 —— 说明正常路径全部落空。
  //
  // 根因：外层 tagTexFracImg 由 markTexFrac() 在**游离的 div** 上调用，
  //   此时 <img> 还没进文档、没有开始加载（实测游离节点 nw=0，500ms 后才 nw=20），
  //   而 1.8.22 开头那句「读不到 naturalWidth 就 return」直接跳过了整个函数，
  //   尺寸与对齐一个都没写。（真正的判断见外层 tagTexFracImg 的实现。）
  //   ⚠️ 本段代码位于外层模板串内，注释里**不能出现反引号**，否则会提前闭合模板串。
  //
  // 1.8.23 修法：**把「量不到」变成「量得到」**，公式不动。
  //   关键认知：算 va **根本不需要图片像素** ——
  //     va = 文字视觉中线/字号 − 图高(em)/2
  //   推导：设 va = V（em），图高 = H（em），则图中线在基线上方 (V + H/2)·fs。
  //         令其等于文字视觉中线 charMid，解出 V = charMid/fs − H/2。
  //   charMid 由 canvas 画「国」字量得、H 来自真实像素（本函数的入参 w/h），
  //   两者都不依赖「图里墨迹在哪」→ 调早了也算得准。
  //   （旧式 va = charMid/fs − H + inkMidEm 要求读图墨迹中线，两者数学等价，
  //     都是「让图中线落在文字中线上」，新式只是把对图片像素的依赖砍掉了。）
  //
  //   逐图算 va，不写死：3/2（20×43）与 15/2（29×43）比例不同、图高不同
  //   → va 必须不同（18px 下分别约 -0.685em 与 -0.351em），写死一个值必然有一类错位。
  //
  //   文字视觉中线**运行时用 canvas 实画一个「国」字量出来**，不写常数：
  //     实测「文字墨迹中线 / 字号」比值在 0.375~0.425 间浮动（±6%），
  //     写死常数必然在某段字号失准（实测 -0.80em 时 22px 起偏差涨到 +0.8~+1.5px）。
  //     用 canvas 实测则任何字号任何字体都准 —— 实测 16~40px 九个字号，偏差 ≤ 0.02px。
  //
  //   ⚠️ 别再退回「按底留白贴基线」（1.8.20 的做法）：那会把分数压到基线上，
  //      正是用户报的「分数比文字低一大截」。尺寸与对齐这两件事必须分开看。
  var TEX_BASE_PX = 18;      // 公式图 URL 里 fontSize 的固定值，等比缩放的基准 —— 同步点
  var TEX_REF_CHAR = '国';   // 度量参考字：全包围结构，墨迹范围最贴近汉字视觉中心 —— 同步点
  var TEX_CHAR_MID_REF = 0.39;  // canvas 量不到时的兜底「文字视觉中线÷字号」—— 同步点
  var texInkCache = Object.create(null);       // 图片墨迹缓存：同一张图不重复画 canvas
  var texCharMidCache = Object.create(null);   // 文字视觉中线缓存：按 字号+字体 缓存

  // 量出图片的「墨迹包围盒」——给出上下留白、墨迹高、以及**墨迹中线距图顶**。
  // 必须真读像素：粉笔导出的图没有统一的留白约定（实测 3~6px 不等），
  // 靠高度、宽高比、或者经验常数都推不出来。
  function measureTex(img){
    var key = img.src;
    if (key in texInkCache) return texInkCache[key];
    var res = null;
    try{
      var w = img.naturalWidth, h = img.naturalHeight;
      var cv = document.createElement('canvas');
      cv.width = w; cv.height = h;
      var ctx = cv.getContext('2d');
      ctx.drawImage(img, 0, 0, w, h);   // 显式给目标宽高，按自然尺寸 1:1 采样
      var data = ctx.getImageData(0, 0, w, h).data;
      var top = -1, bottom = -1;
      for (var y = 0; y < h; y++){
        var has = false;
        for (var x = 0; x < w; x++){
          if (data[(y * w + x) * 4 + 3] > 24){ has = true; break; }
        }
        if (has){ if (top < 0) top = y; bottom = y; }
      }
      // 全透明图（坏图）不动它，免得算出荒唐的下沉量
      if (bottom >= 0){
        res = {
          padBottom: h - 1 - bottom,
          inkH: bottom - top + 1,
          inkMid: (top + bottom + 1) / 2   // 墨迹中线距**图顶**的距离（原始像素）
        };
      }
    }catch(e){
      // canvas 被跨域污染等情况：读不到就退回兜底值，不影响尺寸缩放
      res = null;
    }
    texInkCache[key] = res;
    return res;
  }

  // 量「文字视觉中线」在基线上方多少 px（当前字号、当前字体下）。
  // 做法：造一张 canvas，把一个「国」字按当前字号画上去，逐像素找出墨迹上下边界，
  //       再减去基线位置 —— 汉字墨迹上下不对称（实测「某」上 16px、下 1px），
  //       所以视觉中线在基线上方约 0.4 个字号高，而不是行盒中心。
  function measureCharMid(fontSize, fontFamily){
    var key = fontSize + '|' + fontFamily;
    if (key in texCharMidCache) return texCharMidCache[key];
    var res = null;
    try{
      var S = Math.ceil(fontSize * 4);          // 画布留足余量：4 倍字号
      var baseY = Math.ceil(fontSize * 2);      // 基线放在画布纵向中间偏下
      var cv = document.createElement('canvas');
      cv.width = S; cv.height = S;
      var ctx = cv.getContext('2d');
      ctx.font = fontSize + 'px ' + fontFamily;
      ctx.fillStyle = '#000';
      ctx.textBaseline = 'alphabetic';
      ctx.fillText(TEX_REF_CHAR, fontSize, baseY);
      var data = ctx.getImageData(0, 0, S, S).data;
      var top = -1, bottom = -1;
      for (var y = 0; y < S; y++){
        var has = false;
        for (var x = 0; x < S; x++){
          if (data[(y * S + x) * 4 + 3] > 24){ has = true; break; }
        }
        if (has){ if (top < 0) top = y; bottom = y; }
      }
      if (bottom >= 0){
        // 基线上方为正：墨迹顶距基线 (baseY-top)，墨迹底在基线下 (bottom-baseY)
        res = ((baseY - top) - (bottom - baseY)) / 2;
      }
    }catch(e){ res = null; }
    texCharMidCache[key] = res;
    return res;
  }

  // 按当前字号与字体，算出应写入的 vertical-align（em 字符串）。
  // 两档精度：
  //   ① 能读到墨迹 → va = charMid/fs − 图高(em) + 墨迹中线距图顶(em)     精确
  //   ② 读不到墨迹 → va = charMid/fs − 图高(em)/2                        近似
  // 之所以要有 ②：**墨迹中线并不在图的正中**。实测五张真机图，墨迹中线距图顶与
  // 「图高/2」的差：3/2、15/2 是 −0.5px，−2/3、30° 是 0，**△AOD 是 −1.5px**
  // —— 直接用图高中点会让 △AOD 低 1.5px。所以能读像素时一定走 ①。
  // 本函数由 scaleFigures 在图片解码后调用，正常都能走 ①。
  function texAlignEm(img, imgHEm, ink){
    var fs = parseFloat(getComputedStyle(img).fontSize);
    if (!(fs > 0)) return null;
    var fam = getComputedStyle(img).fontFamily || 'serif';
    var charMid = measureCharMid(fs, fam);
    if (charMid === null) return null;
    var k = 1 / TEX_BASE_PX;
    var inkMidEm = ink ? (ink.inkMid * k) : (imgHEm / 2);
    var v = (charMid / fs) - imgHEm + inkMidEm;
    if (!isFinite(v)) return null;
    return v.toFixed(4) + 'em';
  }

  // 把一张公式图按「内部字号 = 正文字号」等比摆正。幂等：同一张图反复调用结果完全一样。
  // w / h 传入图片的真实像素；拿不到真实像素时**不要调用**，交给样式表兜底 —— 宁可暂时偏一点，也不能猜错。
  function applyTexSize(img, w, h){
    if (!(w > 0 && h > 0)) return;
    var U = 'important';
    var k = 1 / TEX_BASE_PX;   // 每 1px 原始像素对应 k 个「字号单位」—— 同步点
    var hEm = h * k;           // 图高（em），算 va 要用
    img.style.setProperty('aspect-ratio', 'auto', U);
    img.style.setProperty('max-width', 'none', U);
    img.style.setProperty('max-height', 'none', U);
    img.style.setProperty('object-fit', 'contain', U);
    // 用 em 表达：em 就是当前字号，正文一变大图片自动跟着等比放大
    img.style.setProperty('width', (w * k).toFixed(4) + 'em', U);
    img.style.setProperty('height', hEm.toFixed(4) + 'em', U);
    // ---- 摆正：让图的中线落在文字视觉中线上（读得到墨迹就用墨迹，否则按图高中点）----
    var ink = measureTex(img);
    var v = texAlignEm(img, hEm, ink);
    if (v !== null){
      img.style.setProperty('vertical-align', v, U);
    } else {
      // canvas 不可用等极端情况：用实测参考值兜底。
      // 绝不用「按底留白贴基线」—— 那会把分数压到基线上（1.8.20 的老毛病）。
      img.style.setProperty('vertical-align', (TEX_CHAR_MID_REF - hEm / 2).toFixed(4) + 'em', U);
    }
    // 这个类只为兼容旧样式表而保留，尺寸不再依赖它
    img.classList.remove('fp-tex-frac');
  }

  // 大图按比例缩小，小图不动；必须幂等，否则轮询会把图越缩越小
  function scaleFigures(){
    try{
      var list = document.querySelectorAll('.fp-fig img, .fp-mat img, .fp-stem img, .fp-opt img');
      for (var i = 0; i < list.length; i++){
        var img = list[i];
        // 先把宽高比钉死：CSS 里 height 是 auto，图片还没解码完时高度会算成 0，
        // 分页量出来的高度就偏小，等图片一到位又把内容顶出页面下沿。
        // 钉成内联样式的同时也记到属性上 —— 分页重切时克隆出来的是全新 img，
        // 还没解码、拿不到比例，得靠这个属性把比例补回去。
        // 行内公式图（flag="tex"）由 tagTexFracImg 用 em 锁死高度，这里绝不能再写 height:auto ——
        // scaleFigures 在 waitReady 里轮询执行（图片解码前会反复进来），一旦它把 auto 盖回去，
        // 公式图就退回粉笔原图像素（~43px 固定高、不随字号缩放），分数也随之错位。
        // 这正是 v1.8.13 真机仍「偏大 + 不跟字号 + 不对齐」的根因：识别对了，但尺寸被这里覆盖。
        // 另：图片「解码没完」时 naturalWidth 可能是中间值（见下面 flag="tex" 分支的详细说明），
        // 普通图同样不能拿它算比例 —— 统一用 complete 做闸门。
        var decoded = !!(img.complete && img.naturalWidth > 0 && img.naturalHeight > 0);
        var isTexInline = img.getAttribute('flag') === 'tex';
        if (!isTexInline && decoded && !img.getAttribute('data-fp-ar')){
          img.style.setProperty('aspect-ratio', img.naturalWidth + ' / ' + img.naturalHeight, 'important');
          img.style.setProperty('height', 'auto', 'important');
          img.setAttribute('data-fp-ar', img.naturalWidth + '/' + img.naturalHeight);
        }
        // 行内公式图尺寸已由 tagTexFracImg 全权接管，缩放逻辑一律不碰（否则宽度被改成 px 后不再随字号走）
        if (isTexInline){
          // 关键补救：公式图在「提取阶段」往往还没解码完 —— 粉笔的图是懒加载的，抓 DOM 时
          // naturalWidth/naturalHeight 常还是 0，拿不到真实像素就没法按等比缩放摆正。
          // 这里在图片真正解码后（本函数由 waitReady 轮询调用）用真实像素补算。
          //
          // ⚠️ v1.8.17 修正过的病灶，这里继续守住：**不能相信 naturalWidth/naturalHeight 的第一次读数**。
          //   据真机证据（54 题第 2 个分数）脚本曾把 -2/3 读成 37/43 —— 高度 43 是对的，宽度多出
          //   17px。原因是浏览器把「渐进解码」和「延迟解码（loading=lazy）」的图当成 complete=true，
          //   此时 naturalWidth 先返回一个**中间值**，解码完成后才回落到真实宽度。
          //   旧代码会把中间值**永久固化**：① 写进 data-fp-ar 属性，下次进来发现「属性 == 当前读数」
          //   就判定已处理、直接跳过；② 更隐蔽的是 style.aspectRatio —— aspect-ratio 一旦有值就
          //   **参与固有尺寸计算**，naturalWidth 会被反过来钳到由它推算出的宽度上，自己把自己锁死。
          //   修法：每轮都按**当前**读数重算重设（applyTexSize 幂等，重复调用无副作用），
          //   data-fp-tex-ar 只作信息记录，**不作为「已处理」的依据** —— 读数一旦被纠正，
          //   下一轮样式自动跟上，不会被历史的错误读数绑架。
          if (img.complete && img.naturalWidth > 0 && img.naturalHeight > 0){
            applyTexSize(img, img.naturalWidth, img.naturalHeight);
            img.setAttribute('data-fp-tex-ar', img.naturalWidth + '/' + img.naturalHeight);
          }
          continue;
        }
        if (img.getAttribute('data-fp-scaled')) continue;
        var w = img.getBoundingClientRect().width;
        if (w && w > 150){
          img.style.setProperty('width', Math.round(w * RATIO) + 'px', 'important');
          img.setAttribute('data-fp-scaled', '1');
        }
      }
    }catch(e){}
  }
  // 图片加载失败要能立刻知道：坏图的 naturalWidth 一直是 0，
  // 没有 onerror 兜底的话，一张图就能把整个排版拖到超时
  function watchImages(){
    var imgs = document.images;
    for (var i = 0; i < imgs.length; i++){
      if (imgs[i].getAttribute('data-fp-w')) continue;
      imgs[i].setAttribute('data-fp-w', '1');
      imgs[i].addEventListener('error', function(){ this.setAttribute('data-fp-giveup', '1'); });
    }
  }
  function pending(){
    watchImages();
    var n = 0, imgs = document.images;
    for (var i = 0; i < imgs.length; i++){
      var im = imgs[i];
      if (im.getAttribute('data-fp-giveup')) continue;
      if (!im.complete){ n++; continue; }
      // complete 只说明字节到齐了，SVG 之类还得解码。没解码出来时
      // naturalWidth 是 0、高度也算成 0，这时候切页必然偏乐观。
      if (im.naturalWidth === 0){
        var w = parseInt(im.getAttribute('data-fp-wait') || '0', 10) + 1;
        im.setAttribute('data-fp-wait', w);
        // 等 8 轮（约 2 秒）还解不出来，按坏图处理，不再干等
        if (w > 8) im.setAttribute('data-fp-giveup', '1');
        else n++;
      }
    }
    return n;
  }

  /* ---------------- 真分页 ----------------
     页码不靠 @page 的 margin box —— 那东西只有打印时才画得出来，
     屏幕上完全看不到，也就没法在预览时确认版面。
     这里由脚本按 A4 内容区高度把正文切成一张张 .fp-page，
     页码是实打实写在页面上的文字：屏幕上所见即打印所得。 */
  var BODY_H = Number(config.bodyHeight) || 0;
  // 切页粒度由面板的「换页方式」决定（whole / smart / ultra）
  var MODE = ['smart', 'ultra', 'whole'].indexOf(config.pagination) >= 0 ? config.pagination : 'smart';
  // 页脚 / 封面署名。
  var SIG = String(config.signature || '');

  function mkPage(){
    var p = document.createElement('div');
    p.className = 'fp-page';
    var f = document.createElement('div'); f.className = 'fp-pfooter';
    var sg = document.createElement('span'); sg.className = 'fp-sig';
    var pg = document.createElement('span'); pg.className = 'fp-pg';
    var tg = document.createElement('span'); tg.className = 'fp-tag';
    sg.textContent = SIG;
    tg.textContent = '粉笔题库';
    f.appendChild(sg); f.appendChild(tg); f.appendChild(pg);
    var b = document.createElement('div'); b.className = 'fp-pbody';
    p.appendChild(b); p.appendChild(f);
    // 预挂正文容器引用：此后整条贴页流水线都走 bodyOf(p)，不再认 firstChild
    p.__fpBody = b;
    return p;
  }

  // ★ 1.10.0 前置安全改造（源自 1.8.27 空白卷事故复盘）
  //   取一页的正文容器。绝不使用 page.firstChild —— 它是个会随功能增减
  //   而漂移的指针：只要有人往 mkPage() 里加一个新 flex 项（页眉、水印…），
  //   所有依赖 firstChild 的写法都会静默地删错节点/量错高度，而且不报错。
  //   优先用 mkPage() 预挂的 __fpBody；克隆或其他来源的页面节点则按类名查。
  function bodyOf(pg){
    if (!pg) return null;
    var b = pg.__fpBody;
    // 缓存失效的情形：节点被克隆过（cloneNode 不带自有属性），或 __fpBody 已摘出文档
    if (b && b.parentNode === pg) return b;
    b = pg.querySelector('.fp-pbody');
    if (b) pg.__fpBody = b;
    return b;
  }

  // 这些标签本身不撑高度，只是把内容裹了一层。
  // 必须钻进去再拆 —— 不钻的话整个题干会变成一个巨大的原子：
  // 放不下就整块翻页（页尾空一大片），题干比一页还高时更直接顶出页面。
  var WRAP = /^(DIV|SECTION|ARTICLE|APP-FORMAT-HTML|BLOCKQUOTE|CENTER)$/;

  // 把连续流拆成「原子」——能整段搬走的最小单位
  function collect(flow){
    var out = [], qid = 0, mid = 0, i, j, k;

    function push(node, meta){
      if (!node) return;
      out.push({ node: node, qid: meta.qid || 0, slot: meta.slot,
                 fig: meta.fig, grid: meta.grid, mid: meta.mid, own: meta.own,
                 hang: meta.hang, ohang: meta.ohang });
    }
    // 容器上是否直接挂着文字（不是包在子元素里的那种）。
    // 粉笔的题干/材料大量是「<div>……最恰当的一项是：<span>____</span>。</div>」
    // 这种混排结构：文字直接挂在容器上，行内元素夹在中间。
    function hasDirectText(node){
      var ns = node.childNodes;
      for (var i = 0; i < ns.length; i++){
        var n = ns[i];
        // 纯缩进换行的空白不算内容
        if (n.nodeType === 3 && n.textContent.replace(/[\s\u3000]/g, '').length) return true;
      }
      return false;
    }

    function drill(node, meta, depth){
      if (depth > 6){ push(node, meta); return; }
      var kids = node.children;
      // 只有「纯容器」才往下钻：里面掺了表格/图片这类不能拆的东西就整块收下
      // 1.8.9：含 img 的纯容器（粉笔题干外的 <div _ngcontent> 常把「文字 p + 图片 p」裹在一起）
      // 也要往下钻，让文字段与图片段各自成独立原子 —— 否则图文焊成同一块，
      // 页尾放不下就整题（含能留下的文字）一起翻页（见现象：图文题跟图走）。
      // 仍排除 table/svg/canvas（这些硬块不能拆）；行内 img 的 <p> 自己不是 WRAP，会整段保留，不影响。
      if (kids.length && WRAP.test(node.tagName) && !node.querySelector('table,svg,canvas')){
        // 混排容器（文字与行内元素夹在一起）不能再往下钻 ——
        // 只递归元素子节点的话，挂在容器上的那截文字会被整个丢掉；
        // 拆成「文本块 + 元素块」也不行，会打断行内流，把一句话劈成两行。
        // 整块收下最保真，代价只是这一块不能跨页续排。
        if (hasDirectText(node)){ push(node, meta); return; }
        for (var t = 0; t < kids.length; t++) drill(kids[t], meta, depth + 1);
        return;
      }
      push(node, meta);
    }

    // 材料内容按「段落 / 表格」拆成独立原子：纯文本段落各自成块可续页，
    // 含图/表的节点整体保留，避免整段材料被当成一个巨块顶到下一页、留下大段留白。
    function collectMat(node, meta){
      if (!node || !node.children) return;
      if (node.tagName === 'P' || node.tagName === 'TABLE' || node.tagName === 'IMG'){
        push(node, meta); return;
      }
      // 表格本身不能拆，但表格前后的段落必须独立成原子。
      // 旧逻辑「整块含表格就整体保留」会把「长段落 + 表格」粘成一个上千像素的巨块：
      // 页尾放不下时整块翻页留一大片空白，巨块被硬塞进空白页又顶出页面，
      // 分页器为了救它收紧页高，结果全篇每一页都被压矮、留下十几行空白。
      var kids = node.children;
      // 兜底一：材料正文常常不是 <p>，而是直接包在 div.content / .material-content 里。
      // 这种「只有文本、没有元素子节点」的叶子容器必须整块收下 ——
      // 少了这一步，递归到最内层时一个原子都不产生，整段材料会在分页环节凭空消失。
      // 兜底二：文字与子元素混排的容器（<div>说明文字<p>段落</p></div>）同样整块收下，
      // 否则只递归元素子节点，容器上那截说明文字就没了。
      if (!kids.length || hasDirectText(node)){ push(node, meta); return; }
      for (var c = 0; c < kids.length; c++) collectMat(kids[c], meta);
    }

    for (i = 0; i < flow.children.length; i++){
      var top = flow.children[i];
      if (top.classList.contains('fp-mat')){
        mid++;
        for (j = 0; j < top.children.length; j++){
          var mel = top.children[j];
          if (mel.tagName === 'H3' || (mel.classList && mel.classList.contains('fp-mat-h'))){
            // 材料标题单独成块，但和紧跟的正文同块，避免标题孤悬在页尾留白
            push(mel, { qid: 0, slot: 'mat-head', mid: mid, own: top });
          } else {
            // 材料内容按段落/表格拆成原子，让段落能续页填满页尾，消除大段留白
            collectMat(mel, { qid: 0, slot: 'mat', mid: mid, own: top });
          }
        }
      } else if (top.classList.contains('fp-q')){
        qid++;
        var fig = top.classList.contains('fp-fig');
        // 每题各自的悬挂列宽（--hang/--ohang）是 buildHtml 按题号算好写在内联 style 上的，
        // 但 place() 重建 .fp-q 外壳时不会复制 style，必须把值记到每个原子上，
        // 重建时再写回，否则逐题缩进会在分页环节丢掉、退回兜底值。
        var qh = (top.style.getPropertyValue('--hang') || '').trim();
        var qo = (top.style.getPropertyValue('--ohang') || qh).trim();
        var qMeta = { qid: qid, fig: fig, own: top, hang: qh, ohang: qo };
        for (j = 0; j < top.children.length; j++){
          var e = top.children[j];
          if (e.classList.contains('fp-stem')){
            for (k = 0; k < e.children.length; k++)
              drill(e.children[k], Object.assign({}, qMeta, { slot: 'stem' }), 0);
          } else if (e.classList.contains('fp-opts')){
            var g = (e.className.match(/grid-\d/) || ['grid-4'])[0];
            for (var m = 0; m < e.children.length; m++)
              push(e.children[m], Object.assign({}, qMeta, { slot: 'opt', grid: g }));
          } else if (e.classList.contains('fp-space')){
            push(e, Object.assign({}, qMeta, { slot: 'space' }));
          } else {
            drill(e, Object.assign({}, qMeta, { slot: 'stem' }), 0);
          }
        }
      } else {
        push(top, { qid: 0, slot: 'top', own: null });
      }
    }
    return out;
  }

  // 原子搬进页面，顺手在需要时重建 .fp-q / .fp-stem / .fp-opts / .fp-mat 外壳：
  // 一道题被拆到两页上时，两边各自仍是完整结构，悬挂缩进、列宽、材料框都不会散。
  function place(body, a, st){
    var host = body;
    if (a.slot === 'mat' || a.slot === 'mat-head'){
      if (!st.mat || st.mat.parentNode !== body || st.mid !== a.mid){
        st.mat = document.createElement('div');
        st.mat.className = 'fp-mat';
        st.mat.setAttribute('data-fp-mid', 'm' + a.mid);
        body.appendChild(st.mat);
        st.mid = a.mid;
      }
      host = st.mat;
    } else if (a.qid){
      if (st.qid !== a.qid || !st.q || st.q.parentNode !== body){
        st.q = document.createElement('div');
        st.q.className = 'fp-q' + (a.fig ? ' fp-fig' : '');
        // 记下这壳属于哪道题：装完页后要靠它判断「这壳后面还有没有同一道题的续排」
        // （见 markSplitShells）。用 data 属性而不是另立账本，好处是 unplace
        // 摘掉节点后账本天然跟着变，不会留下幽灵记录。
        st.q.setAttribute('data-fp-qid', 'q' + a.qid);
        // 把该题算好的悬挂列宽写回重建后的外壳，否则 .fp-stem/.fp-num/.fp-opts
        // 收不到自定义变量，逐题缩进会退回 CSS 兜底值
        if (a.hang) st.q.style.setProperty('--hang', a.hang);
        if (a.ohang) st.q.style.setProperty('--ohang', a.ohang);
        body.appendChild(st.q);
        st.qid = a.qid; st.stem = null; st.opts = null;
      }
      host = st.q;
      if (a.slot === 'stem'){
        if (!st.stem || st.stem.parentNode !== st.q){
          st.stem = document.createElement('div');
          st.stem.className = 'fp-stem';
          st.q.appendChild(st.stem);
        }
        host = st.stem;
      } else if (a.slot === 'opt'){
        if (!st.opts || st.opts.className.indexOf(a.grid) < 0 || st.opts.parentNode !== st.q){
          st.opts = document.createElement('div');
          st.opts.className = 'fp-opts ' + a.grid;
          st.q.appendChild(st.opts);
        }
        host = st.opts;
      }
    }
    host.appendChild(a.node);
  }

  // 可沿行边界撕开的纯文本节点（不含表格/图片/公式等不能腰斩的元素）
  // 可沿行边界撕开的纯文本节点（不含表格/图片/公式等不能腰斩的元素）
  function canSplitNode(node){
    if (!node || !/^(P|DIV|SPAN|SECTION|ARTICLE|BLOCKQUOTE|CENTER|APP-FORMAT-HTML)$/i.test(node.tagName)) return false;
    // 极致省纸允许「纯文本长选项」从行边界撕开：只影响单独成行的选项（grid-1 那种），
    // 一行多选项（grid-2/4）因 cut 里按「行」成块、且撕开仅在单原子块触发，仍整行走，不会变 3+1。
    if (node.classList.contains('fp-opt') && MODE !== 'ultra') return false;
    return !node.querySelector('img,table,svg,canvas,iframe,object,embed,math');
  }

  // 把一段长文字从「剩余高度」处按行边界真实切成两段：
  // first 含顶部前 N 行（带题号、保留内联结构），rest 含第 N+1 行起的剩余文本。
  //
  // 这一版之前踩过两次坑，都值得记下来：
  //  1) 最早用「克隆整段 + 负 margin 续接」：rest 是完整克隆，靠负 margin 把上半截
  //     藏起来，一旦没被父容器精确裁掉，前 N 行就原样露出 —— 题目文本重复
  //     （Q4、Q64 复现过）。
  //  2) 为修 1) 改成 textContent 按字符重建：不重复了，但会把题干里的下划线填空
  //     <u><span class="fp-ul"></span></u> 整个抹掉。为了不丢结构，又加了
  //     extraEls>0 守卫「含内联元素就不拆」，结果言语理解这类含下划线的长题干
  //     在页尾一律整段翻页，页尾留下大段空白（用户反馈「还剩五行的留白」）。
  //
  // 现在改用 Range 按行边界定位切点 + cloneContents()：内联结构原样保留，
  // 既不会丢下划线，也不再需要那道一刀切的守卫，含 <u> 的段落照样能续排。
  function splitTextAtom(atom, remain){
    var node = atom.node;
    if (!canSplitNode(node)) return null;
    var cs = window.getComputedStyle(node);
    var lh = parseFloat(cs.lineHeight) || (parseFloat(cs.fontSize) || 16) * 1.6;
    if (!(lh > 0)) return null;
    // ⚠️⚠️ 1.8.25 关键修正（问题4「丢字」的最后一环）⚠️⚠️
    //
    // 旧写法：var h = Math.floor(lines * lh);
    //   行高在真机上实测是 **25.6px**（字号 16 × 行距 1.6），不是整数。
    //   取 floor 之后：
    //     lines=1 → Math.floor(25.6) = 25px，而一行真实要 25.59px —— **少 0.59px**
    //     lines=2 → Math.floor(51.2) = 51px，而两行真实要 51.19px —— **少 0.19px**
    //   first 段随后被设成 max-height:h + overflow:hidden，
    //   于是「25px 的盒子硬塞 25.59px 的内容」——溢出的 0.59px 正是**最后一行字**，
    //   被 overflow:hidden 裁掉。用户看到的就是丢字：
    //     「就没有后面的显山露水」→「就没有后面的显山」（丢「露」）
    //   真机实测证据：28 题壳1 max-height:25px、自然高度 25.59px、scrollHeight 26px、溢出 1px。
    //
    //   ⚠️ 为什么前面几版都在别处白改：
    //     这个 0.59px 太小了，肉眼看「25 和 25.6 差不多」，容易当成舍入噪声。
    //     但它刚好等于「一行文字」的裁切边界 —— 少一点点就切掉一整行字的底部。
    //     真机 6 处撕开里只有 28 题丢字，正是因为只有它落在「1 行」这一档：
    //     2 行档少 0.19px、3 行档少 0.4px 都在安全区（行距空隙能吸收），
    //     唯独 1 行档的 0.59px 越过了字形下沿。
    //
    // 修法：不取整。CSS 的 max-height 完全支持小数，直接给精确的 lines*lh，
    //       让盒子高度和内容高度严格相等，溢出一律归零。
    //       同时留 0.1px 的向上余量：浏览器对行高做亚像素折算时可能多出
    //       零点零几像素，这点余量能吃掉它，而 0.1px 肉眼绝无影响。
    var lines = Math.max(1, Math.floor(remain / lh));
    var h = Math.round((lines * lh + 0.1) * 100) / 100;

    // ⚠️⚠️ 1.8.26 关键约束（问题4「题号消失」的直接原因）⚠️⚠️
    //
    // 首段（.fp-first）里有一个 **float:left 的题号** <span class="fp-num">28.</span>，
    // 它不属于正常流 —— 它自己就占掉一段垂直空间。真机实测（16px 字号的题号）：
    //     num.rect.top    = p.top           （题号从段落顶边开始）
    //     num.rect.bottom = p.top + 25.59   （题号高 = 一个完整行高）
    //     正文第一个字的 rect.top 与题号相同（首行并排）
    //     但一旦本行放不下，正文会**绕到题号下方**，整个下移一行。
    //
    // 于是 h 只有「1 行」（25.7px）时会出现两种坏结果：
    //   · 若正文能被挤到第 2 行 → 第 2 行被 overflow:hidden 裁掉（丢字）
    //   · 若切点退回 0 → 首段只剩题号，正文全归续段
    //     → 用户看到**题号孤零零没有正文**，视觉上就是「题号消失了」
    //
    // 真机证据（用户上传的 1.8.25 DOM + 截图）：
    //     q28 壳1 max-height:25.7px / 文本 39 字
    //     findLineCut 在同一环境给出的正确切点是 38 字（38 字 = 1.00 行，正好装下）
    //     39 字 = 2.00 行（最后一个 rect 底边 46.59px）→ 被裁
    //     截图上第 8 页只剩「任何事业的成功…就没有后面的显」，题号 28. 不见踪影
    //
    // 修法：首段至少要留「题号占的一行」+「至少一行正文」。
    // 题号是否独占首行，取决于本行剩余宽度 —— 这里用一个保守但安全的判据：
    //   首段文本里含 .fp-num 时，把可用高度下限提到 2 行。
    // 代价是页尾可能少撕一行（多留白一行），收益是**绝不丢字、绝不出现无题号孤岛**。
    // 这个交换对用户有利：留白能接受，丢字不能。
    var needLines = lines;
    try {
      if (lines < 2){
        // 看原子是不是「首段且带题号」：带 .fp-num 且是段落第一个元素
        var hasNum = false;
        if (node.nodeType === 1){
          var fn = node.firstElementChild;
          hasNum = !!(fn && fn.classList && fn.classList.contains('fp-num'));
          if (!hasNum) hasNum = !!node.querySelector('.fp-num');
        }
        if (hasNum) needLines = 2;
      }
    } catch (e){}
    if (needLines > lines){
      // 可用高度不够两行 → 这一段不值得撕（撕了首段也放不下题号+正文），
      // 直接让上层走「整段翻页」，别在这里制造一个残缺的首段。
      if (remain < needLines * lh) return null;
      lines = needLines;
      h = Math.round((lines * lh + 0.1) * 100) / 100;
    }

    // 拆得太少或几乎整段都能放下，就不拆了
    // 极致省纸把下限压到约 1 行（14px），让页尾剩 1~2 行空位时也能把长段撕开填缝；
    // 智能平衡保持 24px（约 1.4 行）下限，避免过度碎裂。
    var MINH = (MODE === 'ultra') ? 14 : 24;
    if (h < MINH || h >= atom.h - 16) return null;

    // ============================================================================
    // ⚠️⚠️⚠️ 1.8.26 终极修正（问题4「丢字 / 题号消失」，第 5 次也是最后一次）⚠️⚠️⚠️
    // ============================================================================
    //
    // ★ 血泪史：这个 bug 修了四次都没修对，全因为**在猜宽度**。这次一个字都不猜。
    //
    // ---- 前四次的错误路径（写在这里，防止再走一遍）----
    //   v1 用 #fp-flow.clientWidth（703）＝ 忘了减 .fp-stem 的 padding        → 宽度偏大
    //   v2 补上 padding-left，但从「任意一个 .fp-stem」上读                → 逐题不同，可能偏
    //   v3 改从「本节点的祖先 .fp-stem」上读                              → 看着对，实测仍错
    //   v4 加「装得下」断言兜底                                          → 断言条件写错，没跑
    //
    // ---- 真机实测数据（用用户上传的 1.8.25 完整 DOM + 脚本自己的 CSS）----
    //   真实 .fp-stem 的内容宽有**三种**（按题号宽度分档）：
    //     {637px: 22 处, 645px: 98 处, 653px: 9 处}
    //   而 #fp-flow.clientWidth = 680、.fp-page.clientWidth = 794、.fp-pbody = 673。
    //   → **三个候选宽度都不是真值**，任何「挑一个」的做法都必然有偏差。
    //
    //   同一个「39 字」的文本在不同宽度下的行数（真机实测）：
    //     width=794 不补 padL → 1 行  ← 1.8.25 真机就是这个结果
    //     width=794 + padL=28 → 2 行
    //     width=673 + padL=28 → 2 行
    //
    //   真机 q28 的实测几何（16px / 行高 25.6px）：
    //     first 段（39 字）最后一个字形底边 = 46.59px，而 max-height 只有 25.7px
    //     → overflow:hidden 把第二行整行裁掉 → 「显山露水」变成「显」之后断掉
    //     而 findLineCut 在同一环境给出的正确切点是 38 字（38 字 = 25.59px，正好 1 行）
    //
    // ---- 正确做法：**把节点放进真实页面结构里量**，让浏览器自己算宽度 ----
    //
    //   关键洞察：cut() 里 unplace() 用的是 removeChild，**节点的 parentNode
    //   仍指向原来那个 .fp-stem** —— 而那个壳虽然在文档外，却带着完整的
    //   inline --hang、以及从祖先继承下来的所有样式。把它整条祖先链克隆一份挂进
    //   真实的 .fp-page 结构里，宽度就**自动**等于真实值，不需要任何人为计算。
    //
    //   所以这里做的不是「猜宽度」，而是「**把节点的真实排版环境整体搬过来**」。
    // ============================================================================
    var detached = !node.ownerDocument || !node.ownerDocument.body.contains(node);
    var measHost = null, measStem = null, measBody = null;

    // ① 找节点原来的 .fp-stem 祖先（unplace 后 parentNode 仍指着它）
    var protoStem = null;
    try {
      var own = node.parentNode;
      while (own && own.nodeType === 1 && !(own.classList && own.classList.contains('fp-stem'))){
        own = own.parentNode;
      }
      if (own && own.classList && own.classList.contains('fp-stem')) protoStem = own;
    } catch (e){}
    // 退化：从页面上任意一个真实壳取模板。
    // ⚠️ 这里**只用来取「结构模板」**（.fp-stem 的 padding 等样式口径），
    //    缩进本身由 atom.hang 单独写回，所以即使命中别的题也不会影响宽度 ——
    //    1.8.26 起不再为此告警（1.8.25 那条「缩进可能不符」的警告是误报，已删）。
    if (!protoStem){
      try {
        protoStem = document.querySelector('#fp-pages .fp-stem') || document.querySelector('.fp-stem');
      } catch (e){}
    }

    if (detached || !measHost){
      try {
        // ② 把「真实页面容器」克隆一份当测量位：.fp-page > .fp-pbody
        //    宽度天然等于真实内容区宽，不需要任何数字
        var realPage = document.querySelector('#fp-pages .fp-page') || document.querySelector('.fp-page');
        if (realPage){
          var pageShell = realPage.cloneNode(false);   // .fp-page（带它的 width/padding）
          var pbodyShell = document.createElement('div');
          pbodyShell.className = 'fp-pbody';
          pageShell.appendChild(pbodyShell);
          measHost = pageShell;
          measBody = pbodyShell;
        } else {
          // 连页面壳都没有（极端兜底）：用 flow 宽度
          var flowEl = document.getElementById('fp-flow');
          var flowW = flowEl && flowEl.clientWidth ? flowEl.clientWidth : 703;
          measHost = document.createElement('div');
          measHost.style.cssText = 'width:' + flowW + 'px';
          measBody = measHost;
        }
        // ③ 在测量位里重建「.fp-q > .fp-stem」两层壳：
        //    --hang 从原壳/原子取，其余样式由 CSS 继承 → 宽度与真实一致
        var qShell = document.createElement('div');
        qShell.className = 'fp-q';
        var hangVal = atom.hang || '';
        if (!hangVal && protoStem){
          try { hangVal = protoStem.parentNode.style.getPropertyValue('--hang') || ''; } catch (e){}
        }
        if (hangVal) qShell.style.setProperty('--hang', hangVal);
        if (atom.ohang) qShell.style.setProperty('--ohang', atom.ohang);
        else if (hangVal) qShell.style.setProperty('--ohang', hangVal);
        var stemShell = document.createElement('div');
        stemShell.className = 'fp-stem';
        qShell.appendChild(stemShell);
        measBody.appendChild(qShell);
        measStem = stemShell;
        // 测量位整体移出视口、隐藏，但不改宽度（改了宽度就白测了）
        measHost.style.position = 'absolute';
        measHost.style.left = '-99999px';
        measHost.style.top = '0';
        measHost.style.visibility = 'hidden';
        document.body.appendChild(measHost);
      } catch (e){
        measHost = null; measStem = null;
      }
    }

    // ④ 万一测量位没建成，且节点游离 —— 至少挂回文档，否则 rect 恒为 0
    if (!measHost && detached){
      measHost = document.createElement('div');
      measHost.style.cssText = 'position:absolute;left:-99999px;top:0;visibility:hidden';
      measHost.appendChild(node);
      document.body.appendChild(measHost);
      measStem = measHost;
    }
    // ⑤ 把节点放进测量壳（不是直接放进 measHost —— 那样会丢掉 .fp-stem 的缩进）
    if (measStem && node.parentNode !== measStem) measStem.appendChild(node);

    var cutRes = findLineCut(node, h);
    var parts = null;
    if (cutRes){
      var first = node.cloneNode(false);
      var rest = node.cloneNode(false);
      var r1 = document.createRange();
      r1.setStart(node, 0); r1.setEnd(cutRes.node, cutRes.offset);
      first.appendChild(r1.cloneContents());
      var r2 = document.createRange();
      r2.setStart(cutRes.node, cutRes.offset); r2.setEnd(node, node.childNodes.length);
      rest.appendChild(r2.cloneContents());
      // ⚠️ 1.8.25 产品决定：**续排段不再重复题号**。
      //
      // 1.8.9 起，题干被撕开时会把题号 <span class="fp-num"> 克隆一份插到续排段开头，
      // 目的是让下一页的题干也带「28.」。但真机用下来代价比收益大：
      //   · 同一道题在两页各印一次题号，翻页时看着像「两道题」；
      //   · 1.8.24 为了让克隆题号跟住段首，还专门加了 insertBefore 逻辑，
      //     反而引出「题号跑到第二页、没跟在段首前面」这一组新问题。
      // 用户拍板：续排段就当成正文的自然延续，不印题号 ——
      // 页面右上/页首本来就有页码和题目区间提示，定位不会丢。
      // 所以这里**整段删掉**题号克隆，rest 保持 cloneContents 的原始内容。
      //
      // 注意：first 段里的题号仍然保留（原样 cloneContents 带过来的），
      // 也就是「题号只在本道题首次出现的那一页出现一次」，这正是想要的效果。
      //
      // ---- 字符守恒断言（1.8.24 新增）----
      // 切点若落在内联元素边界处，Range.cloneContents 理论上是守恒的
      // （已用 79 组边界场景实测验证），但**不能只靠理论** ——
      // 旧代码只校验「两段都非空」（fl && rl），一旦真丢了内容是**静默**的，
      // 用户只会看到「显山露 ↓ 水」这种断字，无从排查。
      // 这里改成逐字符守恒校验：首段正文 + 续段正文，必须与原文正文逐字相同；
      // 不成立就 return null —— 宁可不撕（整段翻页留点白），也绝不丢字。
      var flat = function(el){ return el.textContent.replace(/[\s　]/g, ''); };
      // ⚠️ 空壳清理：切点有可能落在题号 <span class="fp-num"> 内部（h 很小的时候），
      // 此时 cloneContents 会在 rest 里留下一个**空**的 .fp-num 外壳 ——
      // 它没有文字，肉眼看不见，但会在续段行首占住一个右外边距（margin-right:.5em），
      // 表现成「续排段第一行莫名缩进一点」。既然决定续段不印题号，这种空壳一并摘掉。
      // 同理清掉任何空的 .fp-num（首段里也可能残留）。
      (function(){
        var shells = rest.querySelectorAll('.fp-num');
        for (var si = 0; si < shells.length; si++){
          if (!shells[si].textContent.replace(/[\s　]/g, '')) shells[si].parentNode.removeChild(shells[si]);
        }
      })();
      // 不再有题号克隆，first 与 rest 首尾相接就等于整段原文，
      // 所以直接三段互等即可（1.8.25 简化：删掉了 numTxt / cutHead 那套去头逻辑）。
      // ⚠️ 注意：上面清掉的空 .fp-num 不含任何字符，不影响 textContent 守恒。
      var origTxt = flat(node);                  // 原文
      var firstTxt = flat(first);                // 首段（含题号）
      var restTxt = flat(rest);                  // 续段（纯正文）
      var ok = (firstTxt + restTxt) === origTxt;
      parts = (ok && firstTxt && restTxt) ? { first: first, rest: rest, h: h } : null;
      if (!ok){
        // 守恒失败：退回整段（不撕），并在控制台留痕便于真机排查
        try {
          console.warn('[试卷排版] 撕开校验未通过，已退回整段。'
            + '首段=' + firstTxt.length + '字 续段=' + restTxt.length
            + '字 原文=' + origTxt.length + '字');
        } catch (e){}
      }

      // ---- 「装得下」断言（1.8.25 新增；1.8.26 改成**无条件执行 + 几何判定 + 自愈**）----
      //
      // 逐字符守恒只保证「字都在 DOM 里」，**保证不了字看得见**。
      // first 段会被设成 max-height:h + overflow:hidden，只要内容比 h 高出**一整行**，
      // 最后一行就会被裁掉 —— 字还在 DOM、守恒校验也通过，但用户看不见，
      // 外观上就是丢字。
      //
      // ⚠️ 真机实测（1.8.25 输出，用户上传的完整 DOM）：
      //     q28 壳1: max-height:25.7px, 文本 39 字
      //              「28.任何事业的成功…就没有后面的显山」
      //     而 findLineCut 在同一环境给出的正确切点是 **38 字**
      //              「28.任何事业的成功…就没有后面的显」
      //     38 字 → rectH=25.59px（1 行，装得下 ✅）
      //     39 字 → 最后一行 rect 的底边 = 46.59px（2 行，装不下 ❌）
      //     差的就是最后的「山」—— 用户在截图上看到「显」之后断掉、题号看着像丢了。
      //
      // ⚠️ 两个必须做对的地方：
      //
      //   ① **不能用 scrollHeight 判**。
      //      first 段里有 float:left 的题号，.fp-stem 又是 display:flow-root
      //      （建立 BFC 包住浮动），scrollHeight 会把浮动盒子算进溢出区，
      //      给出偏大的值，把「其实装得下」的情况误判成装不下。
      //      这里改用 **Range.getClientRects() 的最后一个矩形底边** —— 和
      //      findLineCut 量高度用的是同一套几何，口径天然一致，
      //      也正好是 max-height/overflow 实际裁切的那条线。
      //
      //   ② **断言不能有条件**。
      //      1.8.25 写成 if (parts && measHost)，而 measHost 只在节点游离时才建，
      //      于是只要节点还在文档里，整块断言被静默跳过 —— 这正是它没拦住 bug 的原因。
      //      现在无条件执行，自己保证测量位存在。
      //
      // ⚠️ 容差 1px：h 已是精确的 lines*lh + 0.1，残差只来自亚像素折算（<0.5px）。
      //    1px 放得下这点噪声，又不给「少一整行字」留口子。
      var OVER_TOL = 1;
      var firstRowInfo = null;   // 首段「行数 / 末行字符数」，摘探针前量好，供下面判断是否 justify
      if (parts){
        var probe = parts.first;
        // ⚠️ 关键：断言必须用**和最终放置环境完全一致**的容器（measStem = .fp-stem 壳），
        //    不能用 measHost（它是 .fp-page，宽度比 .fp-stem 内容区大出 --hang 那一截）。
        //    这一条是 1.8.26 实测踩出来的：用 .fp-page 量会把「装不下」误判成「装得下」。
        var probeHome = measStem || measBody || measHost;
        try {
          if (!probeHome){
            // 没有测量壳：现场造一个「.fp-q > .fp-stem」两级结构，缩进与真实一致
            var pg2 = document.querySelector('#fp-pages .fp-page') || document.querySelector('.fp-page');
            var q3 = document.createElement('div');
            q3.className = 'fp-q';
            if (atom.hang){ q3.style.setProperty('--hang', atom.hang); }
            if (atom.ohang){ q3.style.setProperty('--ohang', atom.ohang); }
            var s3 = document.createElement('div');
            s3.className = 'fp-stem';
            q3.appendChild(s3);
            probeHome = document.createElement('div');
            probeHome.style.cssText = 'position:absolute;left:-99999px;top:0;visibility:hidden';
            if (pg2){
              probeHome.style.width = pg2.clientWidth + 'px';
              probeHome.style.boxSizing = 'border-box';
              probeHome.style.paddingLeft = window.getComputedStyle(pg2).paddingLeft;
              probeHome.style.paddingRight = window.getComputedStyle(pg2).paddingRight;
            }
            probeHome.appendChild(q3);
            measStem = s3;
            measHost = probeHome;
            document.body.appendChild(probeHome);
          }
          // 量「第一个段落在真实环境里排出来，最后一个字形的底边」离自身顶边多远。
          // 用 range.getClientRects() —— 与 findLineCut 同源，不受 BFC/浮动影响。
          var measureFirst = function(el){
            if (!el.firstChild) return 0;
            var rng = document.createRange();
            try { rng.setStart(el, 0); rng.setEnd(el, el.childNodes.length); }
            catch (e){ return 0; }
            var rcs = rng.getClientRects();
            if (!rcs || !rcs.length) return 0;
            var top = el.getBoundingClientRect().top, mx = -Infinity;
            for (var qi = 0; qi < rcs.length; qi++){
              // 忽略零宽矩形（float 塌陷、空行盒会给出 0 宽）
              if (rcs[qi].width <= 0) continue;
              var b = rcs[qi].bottom - top;
              if (b > mx) mx = b;
            }
            return mx === -Infinity ? 0 : mx;
          };
          probe.style.maxHeight = 'none';
          probe.style.overflow = 'visible';
          probeHome.appendChild(probe);
          var realH = measureFirst(probe);
          // ---- 自愈：装不下就把切点往前挪，直到装得下 ----
          //
          // 与其「装不下就整段翻页（页尾留白）」，不如把切点往前挪几个字 ——
          // 宁可这一页少放几个字，也绝不让字被裁掉（用户看到的就是丢字）。
          //
          // ⚠️ 不能简单地把 textContent 截断：first 段里有 <u><span class="fp-ul"></span></u>
          //    这样的填空线内联结构，textContent 一赋值就全拍平了，填空题的下划线会消失。
          //    这里改成**在 probe 上从尾部逐字符删**（Range.deleteContents 保留前面的结构），
          //    并且把删掉的字符按原样 append 到 rest 的末尾 —— 结构与守恒都保住。
          //
          //    实现要点：每删一个字前，先记录「被删区间之前」的字符数，
          //    删完后用同一个区间数把 rest 补上（rest 是 cloneContents 来的，结构与 first 同源）。
          if (realH - h > OVER_TOL){
            var trimmed = 0, maxTrim = Math.ceil(lh * 1.2);   // 最多回退约一行
            var delRange = null;
            while (trimmed < maxTrim && realH - h > OVER_TOL && flat(probe).length > 2){
              // 找 probe 里最后一个文本节点，删掉它的最后一个字符
              var lastNode = null, wk = document.createTreeWalker(probe, 4, null, false), wn;
              while ((wn = wk.nextNode())) if (wn.textContent.length) lastNode = wn;
              if (!lastNode) break;
              var L = lastNode.textContent.length;
              if (L <= 0) break;
              // 记录被删的那个字符（用于补回 rest）
              var ch = lastNode.textContent.charAt(L - 1);
              var dr = document.createRange();
              dr.setStart(lastNode, L - 1); dr.setEnd(lastNode, L);
              var piece = dr.cloneContents();     // 被删字符（含可能的包裹元素）
              dr.deleteContents();
              trimmed++;
              // 记下这一片，最后统一拼到 rest 前面（保持原顺序：先删的在最前）
              if (!delRange) delRange = document.createDocumentFragment();
              delRange.insertBefore(piece, delRange.firstChild);
              realH = measureFirst(probe);
            }
            if (realH - h <= OVER_TOL + 0.5 && flat(probe).length > 1){
              // 缩字成功：把删掉的那些字接到 rest 最前面，保证一个字都不丢
              var restNew = rest.cloneNode(false);
              if (delRange) restNew.appendChild(delRange);
              while (rest.firstChild) restNew.appendChild(rest.firstChild);
              // 守恒复核：first(缩字后) + rest(补回头部) 必须逐字等于原文
              if ((flat(probe) + flat(restNew)) === origTxt){
                parts = { first: probe, rest: restNew, h: h };
                try {
                  console.warn('[试卷排版] 撕开段装不下，已自动回退 ' + trimmed
                    + ' 字（可用=' + h + 'px 原需=' + realH.toFixed(1) + 'px）');
                } catch (e){}
              } else {
                parts = null;
              }
            } else {
              // 缩字也救不了（比如第一行就超）：整段翻页，宁留白不丢字
              try {
                console.warn('[试卷排版] 撕开段装不下且缩字无效，已退回整段。'
                  + '可用=' + h + 'px 实际=' + realH.toFixed(1) + 'px（容差 ' + OVER_TOL + 'px）');
              } catch (e){}
              parts = null;
            }
          }
        } catch (e){}
        // ⚠️⚠️ 1.8.26：测量「首段末行有几个字」，必须在**摘探针之前**做 ⚠️⚠️
        //
        // 为什么不能放到后面（下面设 maxHeight/overflow 的地方）去测：
        //   本行之后紧跟着 probe.parentNode.removeChild(probe) 会把首段**摘出文档**，
        //   而游离节点（或被 visibility:hidden 藏起来的节点）用 Range 量出的
        //   getClientRects() 全是空 —— 于是「末行字数」恒为 0、保险条件永不满足、
        //   整个修复**静默失效**。1.8.26 初版就是把测量写在后面，实测
        //   「主脚本写上了 justify = 0 / 84 个场景」，全靠打桩才发现。
        //
        // 此时 probe 还在 measStem（.fp-stem 壳）里、参与真实排版，量的就是真值。
        // maxHeight 还没设——但「切出来的这段内容排成几行」与限不限高无关，提前量不影响结果。
        //
        // 用法见下方：只有「首段 ≥ 2 行」且「末行字符数 ≥ 8」才给首段加
        // text-align-last:justify，把末行也撑满，消掉换页处那个视觉空隙。
        try {
          var wkC = document.createTreeWalker(probe, 4, null, false), tnC;
          var rowTop = -Infinity, cells = [];
          while ((tnC = wkC.nextNode())){
            var TC = tnC.textContent;
            for (var ci = 0; ci < TC.length; ci++){
              var rgC = document.createRange();
              try { rgC.setStart(tnC, ci); rgC.setEnd(tnC, ci + 1); } catch (e){ continue; }
              var rcC = rgC.getClientRects();
              if (!rcC || !rcC.length || rcC[0].width <= 0) continue;
              if (rcC[0].top > rowTop) rowTop = rcC[0].top;
              cells.push(rcC[0].top);
            }
          }
          if (rowTop !== -Infinity && cells.length){
            var probeH = probe.getBoundingClientRect().height;
            var nRowsP = Math.max(1, Math.round(probeH / lh));
            var lastChars = 0;
            for (var cj = 0; cj < cells.length; cj++){
              if (cells[cj] >= rowTop - lh * 0.5) lastChars++;
            }
            firstRowInfo = { nRows: nRowsP, lastChars: lastChars };
          }
        } catch (e){ firstRowInfo = null; }
        // 量完把探针摘掉（parts.first 可能是 probe 本体，也可能已被换掉，两者都清）
        if (probe && probe.parentNode) probe.parentNode.removeChild(probe);
      }
    }
    if (parts){
      parts.first.style.maxHeight = h + 'px';
      // ⚠️⚠️ 1.8.26 修复：题号消失（43 题）⚠️⚠️
      //
      // 症状：某道题被撕开、首段落在页尾时，首段里的题号 <span class="fp-num">43.</span>
      //       在 DOM 里明明存在（textContent 守恒校验也通过），但屏幕/打印上都看不见。
      //
      // 根因（chromium 实测定位）：
      //   .fp-stem  有 padding-left:var(--hang)  → 正文从内容盒 +28px 处开始
      //   .fp-num   有 float:left; margin-left:-1.75em  → 题号被**拉回 padding 区**，
      //             它的 left 落在段落**内容盒左边界之外** 28px 处
      //   这是悬挂缩进的设计意图（题号突出在外，正文各行对齐）。
      //   但首段为了裁掉多余的行被设了 overflow:hidden —— 而 overflow:hidden 是
      //   **无差别**裁切：它把超出内容盒的一切都切掉，包括**故意放在 padding 区的题号**。
      //   实测：P.fp-first 内容盒 left=187.84，题号 left=159.84，相差正好 28px(=hang)，
      //         elementFromPoint 命中父级 .fp-stem 而非题号 → 题号被裁。
      //
      // 为什么 1 行时不发作：lines<2 时有 needLines=2 的保护会直接 return null
      //   （整段翻页，不撕），压根不产生这种裁切首段。
      //   2 行是「保护盲区」——躲过了 lines<2，又足以让 overflow:hidden 生效。
      //
      // 修法：改用 clip-path 显式指定裁切矩形，**左右各外扩一个 hang 宽度**，
      //   让题号露出来，上下边界维持 max-height 的裁切能力。
      //   实测对比（chromium）：
      //     overflow:hidden              题号不可见 ✗  多余行裁掉 ✓
      //     overflow:visible             题号可见   ✓  多余行裁不掉 ✗（丢字，绝对不行）
      //     clip-path:inset(0 -28px ...) 题号可见   ✓  多余行裁掉 ✓  ← 采用
      //   1.25em~2.5em 各档 hang 实测均成立。
      //
      // 为什么不动 padding：.fp-stem 的 padding 参与高度计算，改了会让分页器量到的
      //   页高和实际布局对不上（见 .fp-stem 处的注释），只能从裁切方式上解。
      // ⚠️ --hang 定义在 .fp-q 上，**不是** .fp-stem 上：
      //      <div class="fp-q" style="--hang:1.750em"> > <div class="fp-stem"> > <p class="fp-first">
      //    实测（chromium）：node.parentNode(.fp-stem).style.getPropertyValue('--hang') === ''
      //                     node.parentNode.parentNode(.fp-q) === '1.750em'
      //    走 .fp-stem 会永远取到空串、静默退到兜底值 28px。
      //    28px 恰好等于默认档 1.75em×16，所以默认档看不出问题 —— 但换档就错。
      //    这里改成**逐级向上找**，并且优先用计算值（继承值也能拿到，最稳）。
      var hangPx = 0;
      try {
        var readHang = function(el){
          // computed 值能把「继承自上层的自定义属性」也解析出来，比 inline style 可靠
          try {
            var cv = window.getComputedStyle(el).getPropertyValue('--hang');
            if (cv && cv.trim()) return cv.trim();
          } catch (e){}
          try {
            var iv = el.style && el.style.getPropertyValue('--hang');
            if (iv && iv.trim()) return iv.trim();
          } catch (e){}
          return '';
        };
        var hv = '';
        for (var up = node, hop = 0; up && up.nodeType === 1 && hop < 6 && !hv; up = up.parentNode, hop++){
          hv = readHang(up);
        }
        if (!hv && atom && atom.hang) hv = String(atom.hang);
        if (/^[\d.]+em$/.test(hv)) hangPx = parseFloat(hv) * 16;
        else if (/^[\d.]+px$/.test(hv)) hangPx = parseFloat(hv);
        else if (/^[\d.]+$/.test(hv)) hangPx = parseFloat(hv);
      } catch (e){}
      if (!(hangPx > 0)) hangPx = 28;           // 兜底：默认 HANG=1.75em × 16px
      var pad = Math.ceil(hangPx) + 4;          // 多给 4px 余量，防亚像素误差
      parts.first.style.overflow = 'visible';
      parts.first.style.clipPath = 'inset(0 -' + pad + 'px 0 -' + pad + 'px)';
      try { parts.first.style.webkitClipPath = 'inset(0 -' + pad + 'px 0 -' + pad + 'px)'; } catch (e){}
      parts.first.style.marginBottom = '0';
      parts.first.style.breakInside = 'auto';
      parts.first.style.pageBreakInside = 'auto';
      parts.rest.style.marginTop = '0';
      parts.rest.style.breakInside = 'auto';
      parts.rest.style.pageBreakInside = 'auto';

      // ⚠️⚠️ 1.8.26 修复：换页处多出一个空格（用户报「志愿填报服务」后面多一个空格）⚠️⚠️
      //
      // 症状：43 题被撕开，第 12 页末是「…不啻为一场志愿填报服务」，
      //       第 13 页首是「的“供给侧改革”」，两页拼起来看着像「服务 的」——
      //       中间凭空多出一个空格。而 DOM 里逐字符守恒（两段拼回去严格等于原文），
      //       根本没有空格字符 —— 这个空格是**渲染出来的**。
      //
      // 根因（chromium 实测，切点精确复刻到用户真机的「服务|的」）：
      //   .fp-stem p 上有 text-align:justify + text-align-last:left（见 CSS）。
      //   · 不撕开时：「…不啻为一场志愿填报服务」是段落的**中间行**，
      //     justify 把这一行 40 个字拉伸填满整行 652.31px（每字约 +0.31px 字距），
      //     实测行尾余量 = 0px。
      //   · 撕开后：同一行成了首段的**最后一行**，text-align-last:left 生效，
      //     这一行**不再拉伸**，40 个字回到自然宽 16.02px/字 = 640.8px，
      //     行尾余量 = 737 − 724.70 = **12.30px**（而字宽 16.02px，排不下第 41 字）。
      //   这 12.3px 的空档，视觉上就是「服务」后面那个空格。
      //
      // 实测数据（真机 q43 原文，remains = 2 行余量，切点落在「服务|的」）：
      //             段落高      末行余量   末行字数   末行平均字宽
      //   现状      51.19px     12.30px       40        16.02px
      //   加 justify 51.19px      0px         40        16.32px   ← 采用
      //   → 段落高不变（行数不变，分页边界不受影响）、字宽只被拉伸 0.3px（肉眼不可辨）。
      //
      // ⚠️ 必然性（不是偶然）：这是「撕开段落」这个动作**固有**的后果，
      //   凡被撕开的段落，其页尾那一段的末行都会从「撑满」变成「左对齐留空」。
      //   1.8.26 之前没被发现，是因为它只在「撕开处恰好紧跟下一段首字」时才显眼。
      //
      // 修法：给首段设 text-align-last:justify，让它的末行也撑满，
      //   视觉上与「不撕开」时的那一行完全一致，12.3px 空档归零。
      //
      // ⚠️ 为什么**只给 first、不给 rest**：
      //   rest 的末行是这道题**真正的段落末行**，本来就该按 text-align-last:left
      //   保持自然宽度（和全卷所有段落的末行一致）。给 rest 也加 justify 会
      //   把所有续段的末行都拉满，反而制造出新的不一致。
      //
      // ⚠️ 短末行的保险（防止极端情况下字被拉变形）：
      //   text-align-last:justify 会把末行拉到满宽。末行字数越少，每个字摊到的
      //   额外字距越大。实测 310 个构造场景（逐 1px 推 remain 扫过每一行边界），
      //   末行字数最少也有 39 字、最大拉伸仅 0.72px —— 因为 findLineCut 的二分会
      //   取「装得下的最大 g」，加上标点后移校正（PUNCT 循环），切点天然落在行尾
      //   靠后处，短末行根本不出现。
      //   但这是**经验规律**不是**保证**，所以这里再加一道硬保险：
      //   量出首段末行**实际有几个字**，只有足够多（≥8）才启用。
      //   拿不到行信息就保守**不启用** —— 宁可留那 12.3px，也绝不把字拉变形。
      //
      //   ⚠️ 统计口径必须**逐字符**，不能用 getClientRects() 的矩形个数：
      //   ⚠️ 别用 getClientRects() 的矩形个数当「字数」：
      //     Range 返回的是**文本节点级别**的矩形，首段里的文本往往是「题号一个节点
      //     + 正文一个节点」两三个片段，一条 40 字的行只会给出 1~2 个矩形。
      //     1.8.26 初版就是踩了这个坑（写成 lastRun>=8），永远不满足、修复静默失效。
      //
      //   ⚠️ 更关键：这个测量必须在**摘探针之前**做（见上面 firstRowInfo 的赋值处）。
      //     放到这里（片段已游离出文档）再量，getClientRects() 全是空，
      //     同样恒为 0、同样静默失效。所以这里只**读** firstRowInfo，不重复测量。
      if (firstRowInfo && firstRowInfo.nRows >= 2 && firstRowInfo.lastChars >= 8){
        parts.first.style.textAlignLast = 'justify';
        try { parts.first.style.webkitTextAlignLast = 'justify'; } catch (e){}
      }
    }
    if (measHost) measHost.parentNode.removeChild(measHost);
    return parts;
  }

  // 在 node 内按「行边界」找切点：返回 {node: 文本节点, offset}，使前段渲染高度 ≤ h。
  // 用 Range.getClientRects() 取最后一行的底边量高度，二分定位 ——
  // 切点必然落在行边界上，不会把一行字劈成上下两半，也不依赖任何 DOM 结构假设。
  function findLineCut(node, h){
    var NF = window.NodeFilter || { SHOW_TEXT: 4 };
    var walker = document.createTreeWalker(node, NF.SHOW_TEXT, null, false);
    var tns = [], n, i;
    while ((n = walker.nextNode())) if (n.textContent.length) tns.push(n);
    if (!tns.length) return null;
    var total = 0;
    for (i = 0; i < tns.length; i++) total += tns[i].textContent.length;
    if (total < 2) return null;

    var cs = window.getComputedStyle(node);
    var lh = parseFloat(cs.lineHeight) || ((parseFloat(cs.fontSize) || 16) * 1.6);

    // 高度基准：**第一个字形框的 top**，不是 <p> 的 border-box top。
    //
    // 为什么不能用 <p> 的 top（1.8.25 修正）：
    //   题干第一个元素是题号 <span class="fp-num">28.</span>，字号/行高与正文不同，
    //   实测它的字形框 top 比正文首行低 3px（25.6px 行高时）。
    //   拿 <p> 的 top 当基准，等于给每一行都白加 3px，
    //   二分出来的切点会提前整整一行 —— 页尾又留下该填没填的空白。
    //   改用第一个字形框的 top 作基准：同源于 getClientRects，天然自洽，
    //   题号、行内公式图、行内 <u> 的基线差异都不会污染这个基准。
    //   （保留 <p> top 作为兜底：极端情况下 Range 一个矩形都拿不到时用得上。）
    var base = node.getBoundingClientRect().top + (parseFloat(cs.paddingTop) || 0)
      + (parseFloat(cs.borderTopWidth) || 0);
    try {
      var _r0 = document.createRange();
      _r0.setStart(node, 0);
      _r0.setEnd(tns[0], Math.min(1, tns[0].textContent.length));
      var _c0 = _r0.getClientRects();
      if (_c0 && _c0.length) base = _c0[0].top;
    } catch (e){}

    // 全局字符偏移 -> {node, offset}
    function at(g){
      var rem = g;
      for (var i = 0; i < tns.length; i++){
        if (rem <= tns[i].textContent.length) return { node: tns[i], offset: rem };
        rem -= tns[i].textContent.length;
      }
      var last = tns[tns.length - 1];
      return { node: last, offset: last.textContent.length };
    }
    // 量「前 g 个字符」占的真实高度。
    //
    // ⚠️⚠️ 1.8.25 关键修正（问题4「丢字」的真正根因，读者务必看完）⚠️⚠️
    //
    // 旧写法：return rects[last].bottom - base;
    //   用 Range.getClientRects() 返回的**字形墨迹框**的下沿当高度。
    //   但墨迹框不等于行框 —— 汉字字形只占行高的一部分，上下还留有空隙。
    //   实测（正文 16px / 行高 25.6px，真机 28 题）：
    //     行框底边 = 26.6px，而字形墨迹底边只有 24.0px —— 系统性少算 2.6px。
    //
    //   这 2.6px 的误差直接吃掉了整个字：
    //     · findLineCut 用「少算 2.6px」的口径二分找切点 → 切点偏后；
    //     · 偏后的切点内容真实需要 26.6px，却被判定「24px ≤ h」放行；
    //     · splitTextAtom 给 first 段设 max-height:h + overflow:hidden；
    //     · 于是 26.6px 的内容被塞进 25px 的盒子 —— **溢出的那一行被裁掉**。
    //   用户看到的就是「就没有后面的显山露水」变成「就没有后面的显山」，
    //   丢的正是最后那一个字（真机 max-height:25px / 行高 25.6px，实测溢出 1px）。
    //
    //   为什么上一版「测量层补 padding」没能解决：那是**宽度**口径不一致，
    //   影响的是「一行能排几个字」；而这里是**高度**口径不一致，影响的是
    //   「这几行到底多高」。两个 bug 独立，都得修。宽度那个已修（见 splitTextAtom）。
    //
    // 新写法：用「最后一个字形框的 top」加上**一个完整行高**。
    //   字形框的 top 已经把行框的上半空隙算进去了，再加 lh 就回到行框底边，
    //   这才是 max-height / overflow 实际裁切的边界。
    //
    // ⚠️ 基准 base 不能用 <p> 的 border-box top：
    //   题干第一个元素是题号 <span class="fp-num">28.</span>，它有自己的字号/行高，
    //   实测它的字形框 top 比正文首行**低 3px**（真机 25.6px 行高时的实测值）。
    //   若拿 <p> 的 top 当基准，每行都会白多算约 3px，切点被迫提前一整行 ——
    //   表现就是「撕得太保守、页尾又留下大片空白」（1.8.25 中间版本实测到过）。
    //   这里改成用**第一个字形框的 top** 当基准：同源于 rects，天然自洽，
    //   不受题号/行内元素基线的干扰。
    function heightAt(g){
      if (g <= 0) return 0;
      var p = at(g);
      var r = document.createRange();
      try { r.setStart(node, 0); r.setEnd(p.node, p.offset); }
      catch (e){ return 0; }
      var rects = r.getClientRects();
      if (!rects || !rects.length) return 0;
      return rects[rects.length - 1].top - base + lh;
    }

    var lo = 1, hi = total - 1, best = 0;
    while (lo <= hi){
      var mid = (lo + hi) >> 1;
      if (heightAt(mid) <= h){ best = mid; lo = mid + 1; }
      else hi = mid - 1;
    }
    if (best <= 0 || best >= total) return null;

    // 切点校正：避免把标点符号单独留在下一行开头（如句号自己成行）。
    // 如果切点正好落在一个前置性标点（逗号、句号、分号等）前面，就往后挪，
    // 让标点留在上一行；只要挪完仍在本行高度内就继续挪。
    var PUNCT = /[，。！？、；：）》」』】〕］｝〉》」』】]/;
    while (best < total){
      var tmp = at(best);
      var ch = tmp.node.textContent.charAt(tmp.offset);
      if (!ch || !PUNCT.test(ch)) break;
      if (heightAt(best + 1) > h) break;
      best++;
    }
    return at(best);
  }

  // 按给定的页高把连续流切成一页页。gran 用来临时覆盖换页粒度
  function cut(flow, lim, gran, host){
    var atoms = collect(flow), i;
    if (!atoms.length) return [];

    // 先在 flow 里量一遍。flow 的宽度和页面内容区一模一样，
    // 所以这里量到的位置就是搬进页面后的真实位置。
    // 用「相对顶边的偏移」而不是逐个累加高度：margin 折叠、
    // 题与题之间的间距，浏览器都已经算好了，照抄最省心。
    var base0 = flow.getBoundingClientRect().top;
    for (i = 0; i < atoms.length; i++){
      var r = atoms[i].node.getBoundingClientRect();
      atoms[i].h = r.height;
      atoms[i].top = r.top - base0;
    }
    // 顶层盒子（.fp-q / .fp-mat）的外边距挂在自己首尾的原子上，
    // 不然题目之间的间距会凭空消失，全挤成一团
    for (i = 0; i < atoms.length; i++){
      var o = atoms[i].own;
      if (!o) continue;
      var cs = window.getComputedStyle(o);
      var isFirst = (i === 0) || (atoms[i - 1].own !== o);
      var isLast = (i === atoms.length - 1) || (atoms[i + 1].own !== o);
      if (isFirst) atoms[i].mt = Math.max(atoms[i].mt || 0, parseFloat(cs.marginTop) || 0);
      if (isLast) atoms[i].mb = Math.max(atoms[i].mb || 0, parseFloat(cs.marginBottom) || 0);
    }

    // 同一水平线上的选项是「一行」：跨页时整行走，
    // 免得一行四个被劈成 3+1，看着像排错了版
    var row = 0, lastSlot = '', lastTop = -1;
    for (i = 0; i < atoms.length; i++){
      var a = atoms[i];
      if (a.slot === 'opt'){
        if (lastSlot !== 'opt' || lastTop < 0 || Math.abs(a.top - lastTop) > 2) row++;
        a.row = row; lastTop = a.top;
      } else lastTop = -1;
      lastSlot = a.slot;
    }

    // 比一整页还高的作答区先按格线切片，免得整体挤到下一页、前面空一大块
    var list = [];
    for (i = 0; i < atoms.length; i++){
      var at = atoms[i];
      if (at.slot === 'space' && at.h > lim){
        var grid = parseFloat(at.node.getAttribute('data-grid')) || 30;
        var seg = Math.floor(lim / grid) * grid;
        var rest = at.h, parts = [];
        while (rest > seg){ parts.push(seg); rest -= seg; }
        if (rest > 0) parts.push(rest);
        for (var s = 0; s < parts.length; s++){
          var d = document.createElement('div');
          d.className = 'fp-space' + (s ? ' fp-space-mid' : '');
          d.style.height = parts[s] + 'px';
          d.style.backgroundImage = at.node.style.backgroundImage;
          d.setAttribute('data-grid', grid);
          list.push({ node: d, h: parts[s], qid: at.qid, slot: 'space', fig: at.fig,
                      top: at.top + s * seg });
        }
        if (at.node.parentNode) at.node.parentNode.removeChild(at.node);
      } else list.push(at);
    }

    // 打包成「块」：同一块的原子要么一起进当前页，要么一起翻到下一页。
    // 块划多细由换页方式决定 —— 这也是「换页选项」真正起作用的地方。
    //   whole  整道题一块：题目绝不跨页，页尾可能留白
    //   smart  题干按段落、选项按行成块：既不散架也不大片留白（默认）
    //   ultra  在 smart 基础上填得更满：段落可以从行缝里多撕几行，
    //          「后面还有一大块、本页尾巴这点空间塞不下」时还会回头把上一段让出几行
    var blocks = [], curBlk = null, curKey = null, md = gran || MODE;
    for (i = 0; i < list.length; i++){
      var x = list[i], key;
      // 同一行的选项永远整行走 —— 极致省纸也不例外。
      // 早先 ultra 是每个原子一块，一行四个选项会被劈成 3+1 分到两页上，
      // 看着就像排错了版。省纸不能省到把选项行拆散。
      if (x.slot === 'opt' && md !== 'whole') key = 'r' + x.qid + '_' + x.row;
      else if (md === 'whole') key = x.qid ? ('q' + x.qid) : ('t' + i);
      else if (md === 'ultra') key = 'u' + i;
      else if (x.slot === 'stem') key = 's' + x.qid + '_' + i;
      else if (x.slot === 'mat-head')
        key = (i + 1 < list.length && list[i + 1].slot === 'mat') ? ('x' + (i + 1)) : ('x' + i);
      else key = 'x' + i;
      if (key !== curKey){
        curBlk = { top: x.top, h: x.h, items: [x] };
        blocks.push(curBlk); curKey = key;
      } else {
        curBlk.items.push(x);
        curBlk.h = x.top + x.h - curBlk.top;
      }
    }

    // ---------------- 装页：真放进去、真量一次 ----------------
    // 旧逻辑拿 flow 里量好的 top/h 去估算「这块放进去会到哪儿」，可 place() 搬动
    // 原子时会重建 .fp-q / .fp-stem / .fp-opts / .fp-mat 外壳 —— 外壳自己的
    // padding / gap，以及被外壳打断的外边距折叠，全都不在那个估算里。
    // 估少了内容顶出页面，估多了页尾空一大截。用户反馈的两件事都出在这儿：
    //   · 「还剩五六行留白，选项却整个甩到了下一页」—— 估算把块算高了；
    //   · 「预览里改成极致省纸后出现大段空白」—— 顶出的页逼着 paginate 收紧
    //     页高，一收紧接着全篇每一页都跟着矮下去。
    // 现在改成：放进当前页 → 量一次真实高度 → 放不下就撤回来翻页。
    var pages = [], cur = mkPage(), st = {}, used = 0;
    // 本页已经装进去的块（按序），极致省纸回头让位时用得上；翻页即清空
    var pageBlocks = [];
    host.appendChild(cur);      // 页必须挂在文档里，否则量到的高度恒为 0

    // 本页内容真实高度：取首末子元素的跨度，再补回首元素的外上边距。
    // 不能直接量 .fp-pbody —— 它是 flex:1，内容不满时被拉伸成整页高，
    // 量出来永远等于 BODY_H，真实留白会被完全抹平。
    function pageH(){
      var b = bodyOf(cur), kids = b ? b.children : null;
      if (!kids || !kids.length) return 0;
      var f = kids[0], l = kids[kids.length - 1];
      var mt = (b.firstElementChild === f) ? 0 : (parseFloat(window.getComputedStyle(f).marginTop) || 0);
      return l.getBoundingClientRect().bottom - f.getBoundingClientRect().top + (mt > 0 ? mt : 0);
    }

    function flushPage(){
      pages.push(cur);
      cur = mkPage(); host.appendChild(cur);
      st = {}; used = 0; pageBlocks = [];
    }

    // 把刚放进去的原子撤回来：摘掉节点、清掉空壳、重置外壳缓存。
    // 清空 st 是关键 —— 下一次 place() 会重新建壳，不会留下空 .fp-q 占着位置。
    function unplace(items){
      // 注意 items 里装的是原子对象，真正的节点在 .node 上
      for (var k = items.length - 1; k >= 0; k--){
        var n = items[k] && items[k].node;
        if (n && n.parentNode) n.parentNode.removeChild(n);
      }
      // ★ 1.10.0 修正（原写法 cur.firstChild 是 1.8.27 空白卷的元凶）：
      //   容器显式取 bodyOf(cur) —— firstChild 是个会随功能增减而漂移的指针，
      //   页眉一出现它就指向 .fp-pheader，于是这一行会把页眉当空壳删掉，
      //   页眉一没、.fp-pbody 补位，下一轮连正文容器一起删 → 整页只剩页眉。
      //   查询范围**保持原样**（后代查询）：外壳是嵌套的（.fp-q > .fp-stem /
      //   .fp-opts），换成「只查直接子元素」会漏掉中间层空壳，实测页面里
      //   会残留空 .fp-q，卷面与旧版不一致。这里只修容器取法，不动查询范围。
      //   末尾的 parentNode 兜底是新增的：防「上一步误删后新元素补位」被连带清理。
      var b = bodyOf(cur);
      if (b){
        var sh = b.querySelectorAll('.fp-q,.fp-stem,.fp-opts,.fp-mat');
        for (var k2 = 0; k2 < sh.length; k2++)
          if (!sh[k2].children.length && sh[k2].parentNode) sh[k2].parentNode.removeChild(sh[k2]);
      }
      for (var key in st) delete st[key];
      used = pageH();
    }

    // ★ 1.8.24 修正（问题1：撕开后 C/D 之间的间距明显大于 A/B/C）
    //
    // 现象：一道题的选项 A/B/C 在上一页、D 被拆到下一页时，C 和 D 之间的
    //       空隙比 A/B/C 之间大一截，看起来像凭空多空了一行。
    //
    // 根因：.fp-q 的 margin-bottom 语义是「题目与题目之间」的间距。
    //       同一壳内 A/B/C 之间只有 .fp-opt 自己的 margin（0.4em ≈ 6.4px）；
    //       而 C 与 D 之间跨了壳边界，那里站着的是 .fp-q 的 margin（默认 18px）——
    //       它和壳内最后一个 .fp-opt 的 6.4px 折叠，取大者 18px。
    //       于是接缝处的间距被「题目间距」顶替了，凭空大出一截。
    //
    // 修法：被拆开的那个壳（后面还跟着同一道题的续排）不该吃题目间距 ——
    //       它后面跟的是自己的下半截，不是新题。给它打上 fp-cont，CSS 里清零。
    //
    // 为什么放在装页全部结束之后统一打标：这是**向后看**的判断
    // （得知道后面还有没有同题的续排），装到一半时还没法确定。
    // 为什么用 qid 而不是「同页/跨页」来判断：同一页内也可能被拆成两个壳
    // （块拆成单原子重来时就会），只按页判断会漏。
    function markSplitShells(pages){
      // 先收集每个 qid / mid 最后一次出现的壳
      var lastQ = {}, lastM = {};
      for (var p = 0; p < pages.length; p++){
        var bd = bodyOf(pages[p]);
        if (!bd) continue;
        var qs = bd.querySelectorAll('.fp-q[data-fp-qid]');
        for (var z = 0; z < qs.length; z++)
          lastQ[qs[z].getAttribute('data-fp-qid')] = qs[z];
        var ms = bd.querySelectorAll('.fp-mat[data-fp-mid]');
        for (z = 0; z < ms.length; z++)
          lastM[ms[z].getAttribute('data-fp-mid')] = ms[z];
      }
      // 再扫一遍：凡是「不是该 qid 最后一次出现」的壳，后面都还跟着续排 → 清零下间距
      for (p = 0; p < pages.length; p++){
        var bd2 = bodyOf(pages[p]);
        if (!bd2) continue;
        var qs2 = bd2.querySelectorAll('.fp-q[data-fp-qid]');
        for (var y = 0; y < qs2.length; y++){
          var k = qs2[y].getAttribute('data-fp-qid');
          if (lastQ[k] !== qs2[y]) qs2[y].classList.add('fp-cont');
        }
        var ms2 = bd2.querySelectorAll('.fp-mat[data-fp-mid]');
        for (y = 0; y < ms2.length; y++){
          var km = ms2[y].getAttribute('data-fp-mid');
          if (lastM[km] !== ms2[y]) ms2[y].classList.add('fp-cont');
        }
      }
    }

    // 换个节点、其余元信息照抄：撕开段落时把 first / rest 续回队列用得上
    function reatom(a, node){
      return { node: node, qid: a.qid, slot: a.slot, fig: a.fig, grid: a.grid,
               mid: a.mid, own: a.own, hang: a.hang, ohang: a.ohang };
    }

    function put(items){
      for (var y = 0; y < items.length; y++) place(bodyOf(cur), items[y], st);
      return pageH();
    }

    // 撕开填缝的门槛：剩余空间太窄就不撕了，免得把段落切得七零八落。
    //
    // ⚠️ 1.8.24 实测澄清（重要，别再白改一遍）：
    // 一度以为 smart 档 0.2 门槛太高（≈197px）导致全篇不撕，因为实测每页尾留白
    // 稳定在 123~157px、27/27 页都低于门槛。但给 splitTextAtom 插桩后发现：
    // 它 **被调用 0 次** —— 压根没走到这条分支。
    //
    // 真正的原因在更上面：分页按「块」整块塞（if (h1 <= lim) 就直接收），
    // 页尾留白 130px 是因为**下一个块整体高于 130px**，于是整块翻页；
    // 而这个块自己不高于 lim，放得进下一页，所以永远轮不到「撕开填缝」。
    // 这是**块粒度**问题，不是门槛问题 —— 调门槛一点用都没有（已实测：改完留白分毫未动）。
    //
    // 因此门槛保持原值不动，等块粒度问题解决后再看是否需要调。
    var SPLIT_MIN = (md === 'ultra') ? 0.015 : 0.2;

    for (i = 0; i < blocks.length; i++){
      var b = blocks[i];
      var h0 = used;                       // 放这一块之前，本页已经占掉的高度
      var h1 = put(b.items);

      // 章节标题孤悬在页尾（下面还有内容）才整段挪到下一页，避免标题独占一页、正文被挤走。
      // 阈值取页高 82%：只有真的快到底了才挪，平时就跟普通内容一样顺流排，不留大空白。
      if (b.items[0].slot === 'top' && h0 > lim * 0.82 && h1 > lim * 0.9 && i + 1 < blocks.length){
        unplace(b.items); flushPage();
        used = put(b.items);
        if (used > lim) cur.__hard = true;
        continue;
      }

      if (h1 <= lim){ pageBlocks.push({ items: b.items, h0: h0, h1: h1 }); used = h1; continue; }

      // ---- 本页放不下 ----
      if (h0 > 0){
        unplace(b.items);
        // 单个大段文字：剩余空间还不少时就从行边界撕开填缝，
        // 免得整段翻页在页尾留下大片空白
        if (b.items.length === 1 && md !== 'whole'
            && (lim - h0) > lim * SPLIT_MIN && canSplitNode(b.items[0].node)){
          var parts = splitTextAtom(b.items[0], lim - h0);
          if (parts){
            place(bodyOf(cur), reatom(b.items[0], parts.first), st);
            used = pageH();
            flushPage();
            // 续段塞回队列：下一轮站在空白页上重新量，还放不下就再撕一次
            blocks.splice(i + 1, 0, { items: [ reatom(b.items[0], parts.rest) ] });
            continue;
          }
        }
        // 这一块自己撕不开（图片选项整行 / 表格），而本页尾巴这点缝确实塞不下：
        // 极致省纸再试一招 —— 回头把本页最后那段文字让出几行，给这块腾地方。
        // 「明明还剩五六行，选项却整个跑到下一页去了」多半就是卡在这儿。
        if (md === 'ultra' && pageBlocks.length && !canSplitNode(b.items[0].node)){
          var bH = h1 - h0;                                  // 这块实际要占的高度
          var prev = pageBlocks[pageBlocks.length - 1];
          var prevH = prev.h1 - prev.h0;
          // 上一段让出之后，本页剩下的高度要能整块吃下 b，且上一段还得留得住两行
          var room = lim - bH - prev.h0;
          if (prev.items.length === 1 && canSplitNode(prev.items[0].node)
              && room >= 60 && room < prevH - 20){
            unplace(prev.items);
            var p3 = splitTextAtom(prev.items[0], room);
            if (p3){
              place(bodyOf(cur), reatom(prev.items[0], p3.first), st);
              used = pageH();
              flushPage();
              // 让出来的那几行要排在 b 前面，否则题干和选项的顺序就颠倒了
              blocks.splice(i, 0, { items: [ reatom(prev.items[0], p3.rest) ] });
              continue;
            }
            // 撕不动就原样放回去，当什么都没发生
            place(bodyOf(cur), prev.items[0], st);
            used = pageH();
          }
        }
        flushPage();
        used = put(b.items);
        if (used <= lim){ pageBlocks.push({ items: b.items, h0: 0, h1: used }); continue; }
      } else used = h1;

      // ---- 连空白页都放不下：这一块比整页还高 ----
      // 能撕就撕，能拆就拆；实在拆不动才算「物理必然超出」。
      if (b.items.length === 1 && md !== 'whole' && canSplitNode(b.items[0].node)){
        var p2 = splitTextAtom(b.items[0], lim);
        if (p2){
          unplace(b.items);
          place(bodyOf(cur), reatom(b.items[0], p2.first), st);
          used = pageH();
          flushPage();
          blocks.splice(i + 1, 0, { items: [ reatom(b.items[0], p2.rest) ] });
          continue;
        }
      }
      if (b.items.length > 1){
        // 拆成单原子重来：能各自塞进页的就不再顶出去了
        unplace(b.items);
        blocks.splice(i + 1, 0, { items: b.items.slice(1) });
        blocks[i] = { items: [ b.items[0] ] };
        i--;                               // 退回一格，先单独处理第一个原子
        continue;
      }
      // 单个原子本身就比一页还高且切不开（超长表格 / 大图）：打个标记。
      // 它超出是必然的，收紧页高救不了它，却会把其余每一页一起压矮。
      cur.__hard = true;
      pageBlocks.push({ items: b.items, h0: h0, h1: used });
      used = pageH();
    }
    pages.push(cur);
    // 装页全部结束，此刻才谈得上「往后看」判断哪些壳后面还跟着自己的续排：
    // 给它们打 fp-cont 清零题目间距，消除撕开接缝处凭空多出来的空隙。
    markSplitShells(pages);
    return pages;
  }

  // 1.8.9：兜底清扫 —— 撕开/重排过程中可能漏掉清空的空题壳（.fp-q/.fp-stem/.fp-opts/.fp-mat
  // 没有任何元素子节点）。这类空壳会让续排页看上去像「空题框 / 掉题号」，统一删掉最稳。
  function sweepEmptyShells(pages){
    for (var p = 0; p < pages.length; p++){
      // ★ 1.10.0：显式取正文容器，不认 firstChild（页眉会让 firstChild 漂移）
      var body = bodyOf(pages[p]);
      if (!body) continue;
      var sh = body.querySelectorAll('.fp-q,.fp-stem,.fp-opts,.fp-mat');
      for (var s = 0; s < sh.length; s++){
        if (!sh[s].children.length && sh[s].parentNode) sh[s].parentNode.removeChild(sh[s]);
      }
    }
  }

  // 溢出容忍阈值：见 paginate() 里收紧重切那段的说明。1.8.27 的经验值是 1px
  // 太严（原地打转跑 3 遍），6px 恰好拦住没有任何意义的舍入差、又拦不住真溢出。
  var TOL = 6;

  function paginate(){
    var flow = document.getElementById('fp-flow');
    var host = document.getElementById('fp-pages');
    if (!flow || !host) return;
    if (!flow.children.length){ flow.style.display = 'none'; return; }

    // 连续流先留个底稿：脚本预估的高度和浏览器实际排出来总有那么几像素出入
    // （margin 折叠、亚像素舍入都算），收紧重切时必须从原始流重来。
    var backup = flow.cloneNode(true);
    var pages = [], lim = BODY_H, i, t, gran = null;

    for (var round = 0; round < 5; round++){
      flow.innerHTML = '';
      for (t = 0; t < backup.childNodes.length; t++)
        flow.appendChild(backup.childNodes[t].cloneNode(true));
      // 克隆出来的 img 是全新节点，还没解码，宽高比拿不到 ——
      // 把原节点上记好的比例补回去，不然这一轮量出来的高度又偏小了
      var ci = flow.querySelectorAll('img');
      for (t = 0; t < ci.length; t++){
        var ar = ci[t].getAttribute('data-fp-ar');
        if (ar && !ci[t].style.aspectRatio)
          ci[t].style.setProperty('aspect-ratio', ar.replace('/', ' / '), 'important');
      }
      host.innerHTML = '';
      pages = cut(flow, lim, gran, host);
      if (!pages.length) break;
      for (i = 0; i < pages.length; i++) host.appendChild(pages[i]);
      // 切完真刀真枪量一遍：有页被顶高了就收紧页高重切
      var over = 0;
      for (i = 0; i < pages.length; i++){
        // 打了 __hard 的页：里面的原子本身比一页还高，收紧 lim 救不了它，
        // 却会把其余每一页一起压矮（旧逻辑因此让全篇每页都留十几行空白），跳过
        if (pages[i].__hard) continue;
        // .fp-pbody 在屏幕模式下是 flex:1，内容不满时会被拉伸成整页高，
        // 量它的高度永远等于 BODY_H，真实溢出/留白会被掩盖。
        // 改量首末子元素的实际跨度。
        // ★ 1.10.0：容器走 bodyOf()，不认 firstChild（页眉会让 firstChild 漂移）
        var b = bodyOf(pages[i]);
        if (!b) continue;
        var kids = b.children;
        if (!kids.length) continue;
        var hh = kids[kids.length - 1].getBoundingClientRect().bottom - kids[0].getBoundingClientRect().top;
        if (hh - BODY_H > over) over = hh - BODY_H;
      }
      // ★ 1.10.0：容忍阈值 1px → 6px（源自 1.8.27 分页慢的根因）
      //   那几像素不是真装不下，而是「put() 估算高度」与「最终布局实测」之间的
      //   固有舍入差（亚像素行高、外边距合并取整）。旧逻辑「溢出 4px 就收 4px」，
      //   下一轮几乎必然又量到同样的 4px —— 原地打转，全量重切跑 3 遍（1895ms）。
      //   6px 在 A4 上约 0.16mm，打印和肉眼都无感；而真正装不下的溢出至少是
      //   一个行高量级（本项目行高 25.6px），6px 拦不住它。
      if (over <= TOL) break;
      // 下限 0.95 只是防失控的兜底。同时收紧量给足（over + TOL），
      // 别让下一轮还差一口气 —— 否则就是「收 4px、还差 5.2px、再收」的振荡。
      var next = Math.max(BODY_H * 0.95, lim - Math.max(4, Math.ceil(over + TOL)));
      if (next >= lim) break;            // 已经压到下限，再跑几轮也是白跑
      lim = next;
      // 连着两轮都收不住，说明当前粒度下没有能塞进去的切法：
      // 「整题不拆」在这儿行不通，换最细粒度再试，宁可拆题也别把字顶出页面
      if (round >= 1) gran = 'ultra';
    }

    sweepEmptyShells(pages);

    for (i = 0; i < pages.length; i++){
      // 封面/封底/二维码是独立的 .fp-sheet，不进入 pages 数组。
      // 正文页从第 1 页开始连续编号，每页都显示署名和页码。
      // ★ 1.10.0：页码节点显式查询，不再用 lastChild.lastChild 这种尾链定位 ——
      //   页眉在页首不改变尾链，但尾链本身经不起「往页面里加新 flex 项」的折腾。
      var pgEl = pages[i].querySelector('.fp-pfooter .fp-pg');
      if (pgEl) pgEl.textContent = '第 ' + (i + 1) + ' 页 / 共 ' + pages.length + ' 页';
    }
    flow.innerHTML = '';
    flow.style.display = 'none';
    var tip = document.getElementById('fp-loading');
    if (tip) tip.style.display = 'none';
  }

  // 暴露「重切」钩子：预览里渲染稳定后由主页面自动调一次，等价于手动切换一次换页模式，
  // 用干净的页码状态消除竞态空白，且不动 renderPreview 结构（不跳页、不重建 iframe）
  window.__fpRetighten = paginate;

  // 等字体就位再量高度，否则中文字体一换，量出来的高度全是错的
  function layout(){
    var run = function(){
      try { paginate(); } catch (e) {
        // 分页失败就退回连续流，至少内容还在、还能打印
        var f = document.getElementById('fp-flow');
        if (f) { f.style.visibility = 'visible'; f.style.display = ''; }
        var tp = document.getElementById('fp-loading');
        if (tp) tp.style.display = 'none';
      }
      window.__fpReady = true;
    };
    if (document.fonts && document.fonts.ready){
      // 联网楷体首次加载可能超过 1 秒；留出等待时间，加载失败时仍以衬线字体继续排版。
      var t = setTimeout(run, 6000);
      try { document.fonts.ready.then(function(){ clearTimeout(t); run(); }); }
      catch (e) { run(); }
    } else run();
  }

  // 图片没解码完时宽度为 0，直接缩放会全部失效；过早打印则 PDF 里图形题空白
  function waitReady(){
    var deadline = Date.now() + 15000;
    (function poll(){
      scaleFigures();
      var p = pending();
      if (p === 0 || Date.now() > deadline){
        layout();
        return;
      }
      setTimeout(poll, 250);
    })();
  }
  if (document.readyState === 'complete') waitReady();
  else window.addEventListener('load', waitReady);
  setTimeout(function(){ window.__fpReady = true; }, 18000);
  }
  function buildDocument(items, options, meta) {
    const list = Array.isArray(items) ? items : [];
    const opt = normalizeOptions(options);
    const info = meta && typeof meta === 'object' ? meta : {};
    const papers = {
      a4: { w: 210, h: 297 },
      b5: { w: 176, h: 250 },
    };
    const paper = papers[opt.paperSize] || papers.a4;
    const isB5 = opt.paperSize === 'b5';
    const margins = parseMargin(opt.margin);
    const contentWidthPx = (paper.w - margins[1] - margins[3]) * MM;
    const contentHeightPx = (paper.h - margins[0] - margins[2]) * MM;
    const footerHeight = 22;
    const bodyHeight = contentHeightPx - footerHeight;
    const cssValues = {
      PAPER_W: paper.w,
      PAPER_H: paper.h,
      MARGIN: opt.margin,
      FONT_CHAIN: fontChainOf(opt.fontFamily),
      FONT_SIZE: opt.fontSize,
      LINE_HEIGHT: opt.lineHeight,
      Q_SPACING: opt.qSpacing,
      CONTENT_W: contentWidthPx.toFixed(2),
      CONTENT_H: contentHeightPx.toFixed(2),
      BODY_H: bodyHeight.toFixed(2),
      FOOTER_H: footerHeight,
      FONT_SIZE_PLUS_2: opt.fontSize + 2,
      FONT_SIZE_MINUS_1: Math.max(9, opt.fontSize - 1),
      HANG: HANG,
    };
    const cssTemplate = info.documentCss || FALLBACK_CSS;
    const documentCss = fillTemplate(cssTemplate, cssValues);
    const remoteFontCss = REMOTE_FONT_STYLES[opt.fontFamily]
      ? '@import url("' + REMOTE_FONT_STYLES[opt.fontFamily] + '");\n'
      : '';
    const qrUrl = qrImageUrl(info);
    const runtimeConfig = {
      bodyHeight: Number(bodyHeight.toFixed(2)),
      pagination: opt.pagination,
      figScale: opt.figScale,
      signature: opt.title || '',
    };
    const runtimeSource = ('(' + printRuntime.toString() + ')(' + JSON.stringify(runtimeConfig) + ');')
      .replace(/<\/script/gi, '<\\/script');

    let body = '';
    if (opt.cover) {
      const totalQuestions = list.filter((item) => item && item.kind === 'question').length;
      body += buildCover(opt, paper, isB5, qrUrl, countModules(list), totalQuestions);
      if (opt.bufferPage) body += '<div class="fp-blank">&nbsp;</div>';
    }
    body += renderBody(list, opt);

    return '<!DOCTYPE html>\n<html lang="zh-CN"><head><meta charset="utf-8">' +
      '<meta name="viewport" content="width=device-width,initial-scale=1">' +
      '<title>' + escapeHtml(opt.title || '行测试卷') + '</title>' +
      '<style>' + remoteFontCss + documentCss + '</style></head>' +
      '<body class="pag-' + opt.pagination + '">' +
      '<div id="fp-loading">正在排版…</div>' + body +
      '<div id="fp-ready-marker" hidden></div><script>' + runtimeSource + '</script></body></html>';
  }

  globalThis.__FoxBiliAssistantModules = globalThis.__FoxBiliAssistantModules || {};
  globalThis.__FoxBiliAssistantModules.printRender = {
    buildDocument,
    isJudgmentOptions,
    countModules,
    buildCover,
  };
})();
