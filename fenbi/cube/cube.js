/*!
 * FoxBili 助手六面体模块
 * @author zeemood
 */
/*
 * 采用经典脚本 + 动态 import：file:// 直接打开时，外部 ES Module 会被 CORS 拦截，
 * 但经典脚本可以执行，并可通过 importmap 动态加载 CDN 上的 Three.js。
 */
(async () => {
  'use strict';

  const core = typeof window !== 'undefined' ? window.FoxBiliCubeCore : null;
  if (!core) throw new Error('六面体核心模块未加载，请刷新页面重试');

  const {
    bbox,
    NET_TYPES,
    GLUE_COLORS,
    pairGlueEdges,
    detectNetFromImageData,
    computeAlignmentFromDetection,
    findGroundSlot,
    findDropY,
    isOccupied
  } = core;

  const THREE = await import('three');
  const { OrbitControls } = await import('three/addons/controls/OrbitControls.js');

  const DEG = Math.PI / 180;
  const S = 1;
/* ============================================================
   2. DOM 引用
   ============================================================ */
const stage        = document.getElementById('stage');
const alignView    = document.getElementById('align-view');
const threeView    = document.getElementById('three-view');
const canvas       = document.getElementById('align-canvas');
const alignEmpty   = document.getElementById('align-empty');
const ctx          = canvas.getContext('2d');

const sidebarLeft  = document.getElementById('sidebar-left');
const sidebarRight = document.getElementById('sidebar-right');
const backdrop     = document.getElementById('backdrop');
const handleLeft   = document.getElementById('drawer-left-btn');
const handleRight  = document.getElementById('drawer-right-btn');

const typeGrid     = document.getElementById('type-grid');
const typeCount    = document.getElementById('type-count');
const rowSelects   = [1,2,3,4].map(i => document.getElementById('row-' + i));
const profileChipsEl = document.getElementById('profile-chips');

const fileInput    = document.getElementById('file-input');
const btnUpload    = document.getElementById('btn-upload');
const btnSample    = document.getElementById('btn-sample');
const btnAutofit   = document.getElementById('btn-autofit');
const btnGenerate  = document.getElementById('btn-generate');
const btnResetAlign= document.getElementById('btn-reset-align');
const btnGridCenter= document.getElementById('btn-grid-center');
const recognizeStatusEl = document.getElementById('recognize-status');
const edgeMarkToggle = document.getElementById('edge-mark-toggle');
const typePanel      = document.getElementById('type-panel');
const btnToggleTypes = document.getElementById('btn-toggle-types');

const alignControls = document.getElementById('align-controls');
const threeControls = document.getElementById('three-controls');

const imgRotSlider   = document.getElementById('img-rot');
const imgRotVal      = document.getElementById('img-rot-val');
const imgScaleSlider = document.getElementById('img-scale');
const imgScaleVal    = document.getElementById('img-scale-val');
const btnZoomIn      = document.getElementById('btn-zoom-in');
const btnZoomOut     = document.getElementById('btn-zoom-out');

const btnImgCCW      = document.getElementById('btn-img-ccw');
const btnImgCW       = document.getElementById('btn-img-cw');
const btnImg180      = document.getElementById('btn-img-180');

const foldSlider = document.getElementById('fold-slider');
const foldVal    = document.getElementById('fold-val');
const btnUnfold  = document.getElementById('btn-unfold');
const btnFold    = document.getElementById('btn-fold');

const viewAxisHud  = document.getElementById('view-axis-hud');
const axisTriad    = document.getElementById('axis-triad');
const hudCaption   = document.getElementById('hud-caption');
const axisStateEl  = document.getElementById('axis-state');
const btnBackAlign = document.getElementById('btn-back-align');
const btnReselect  = document.getElementById('btn-reselect');

const btnRotUp      = document.getElementById('btn-rot-up');
const btnRotDown    = document.getElementById('btn-rot-down');
const btnRotLeft    = document.getElementById('btn-rot-left');
const btnRotRight   = document.getElementById('btn-rot-right');
const btnRotCCWZ    = document.getElementById('btn-rot-ccw-z');
const btnRotCWZ     = document.getElementById('btn-rot-cw-z');
const btnRotCorrect = document.getElementById('btn-rot-correct');
const dynamicRotButtons = [
  btnRotUp, btnRotDown, btnRotLeft, btnRotRight, btnRotCCWZ, btnRotCWZ,
];

const chkXray        = document.getElementById('chk-xray');
const xrayOpacitySlider = document.getElementById('xray-opacity');
const xrayOpacityVal = document.getElementById('xray-opacity-val');
const boxCountEl     = document.getElementById('box-count');
const boxInfoEl      = document.getElementById('box-info');
const btnBoxUp       = document.getElementById('btn-box-up');
const btnBoxDown     = document.getElementById('btn-box-down');
const btnBoxRotCCW   = document.getElementById('btn-box-rot-ccw');
const btnBoxRotCW    = document.getElementById('btn-box-rot-cw');
const btnBoxCopy     = document.getElementById('btn-box-copy');
const btnBoxDelete   = document.getElementById('btn-box-delete');
const btnFitAll      = document.getElementById('btn-fit-all');

/* ============================================================
   3. 全局状态
   ============================================================ */
let mode = 'align';
let selectedType = NET_TYPES[0];

let img = null;
let imgX = 0, imgY = 0;
let imgRot = 0, imgRotTarget = 0;
let imgScale = 1;
let canvasW = 600, canvasH = 600;
let lastCellSize = 0;
let gridOffX = 0, gridOffY = 0;
const GRID_ANCHOR_HIT = 22;
const GRID_ANCHOR_MARGIN = 16;
let recognizeToken = 0;

const SCALE_MIN = 0.01;
const SCALE_MAX = 100;

let targetQuat = new THREE.Quaternion();

/* ============================================================
   4. 角度工具
   ============================================================ */
function normDeg(rad) {
  let d = (rad / DEG) % 360;
  if (d > 180) d -= 360;
  if (d < -180) d += 360;
  return d;
}

/* ============================================================
   5. 响应式侧栏
   ============================================================ */
const isMobile = () => window.matchMedia('(max-width: 900px)').matches;

function updateHandles() {
  if (isMobile()) {
    handleLeft.style.display = 'flex';
    handleRight.style.display = 'flex';
  } else {
    handleLeft.style.display = sidebarLeft.classList.contains('collapsed') ? 'flex' : 'none';
    handleRight.style.display = sidebarRight.classList.contains('collapsed') ? 'flex' : 'none';
  }
}

function closeDrawers() {
  sidebarLeft.classList.remove('open');
  sidebarRight.classList.remove('open');
  backdrop.classList.remove('show');
  updateHandles();
}

function openSidebar(side) {
  const el = side === 'left' ? sidebarLeft : sidebarRight;

  if (isMobile()) {
    closeDrawers();
    el.classList.add('open');
    backdrop.classList.add('show');
    if (side === 'left') handleLeft.style.display = 'none';
    else handleRight.style.display = 'none';
  } else {
    el.classList.remove('collapsed');
    updateHandles();
    if (side === 'left') {
      setTimeout(() => {
        updateAlignCanvasSize();
        if (mode === 'three') onThreeResize();
      }, 280);
    }
  }
}

function closeSidebar(side) {
  const el = side === 'left' ? sidebarLeft : sidebarRight;

  if (isMobile()) {
    el.classList.remove('open');
    backdrop.classList.remove('show');
    updateHandles();
  } else {
    el.classList.add('collapsed');
    updateHandles();
    if (side === 'left') {
      setTimeout(() => {
        updateAlignCanvasSize();
        if (mode === 'three') onThreeResize();
      }, 280);
    }
  }
}

handleLeft.addEventListener('click', () => openSidebar('left'));
handleRight.addEventListener('click', () => openSidebar('right'));
backdrop.addEventListener('click', closeDrawers);

document.querySelectorAll('.collapse-btn').forEach(btn => {
  btn.addEventListener('click', () => closeSidebar(btn.dataset.close));
});

function syncResponsive() {
  if (isMobile()) {
    sidebarLeft.classList.remove('collapsed');
    sidebarRight.classList.remove('collapsed');
    closeDrawers();
    updateHandles();
  } else {
    closeDrawers();
    updateHandles();
  }
}

/* ============================================================
   6. 类型选择器
   ============================================================ */
function createTypeSVG(cells) {
  const { minC, maxC, minR, maxR } = bbox(cells);
  const gridW = maxC - minC + 1;
  const gridH = maxR - minR + 1;

  const cell = Math.min(22, 68 / Math.max(gridW, gridH));
  const W = gridW * cell;
  const H = gridH * cell;

  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  svg.setAttribute('width', W);
  svg.setAttribute('height', H);

  for (const [c, r] of cells) {
    const rect = document.createElementNS(ns, 'rect');
    rect.setAttribute('x', (c - minC) * cell + 1.2);
    rect.setAttribute('y', (r - minR) * cell + 1.2);
    rect.setAttribute('width', cell - 2.4);
    rect.setAttribute('height', cell - 2.4);
    rect.setAttribute('rx', '2');
    rect.setAttribute('fill', 'rgba(58,123,213,0.07)');
    rect.setAttribute('stroke', 'currentColor');
    rect.setAttribute('stroke-width', 1.7);
    svg.appendChild(rect);
  }
  return svg;
}

function getFilteredTypes() {
  const filters = rowSelects.map(sel => sel.value === '' ? null : Number(sel.value));

  return NET_TYPES.filter(type => {
    for (let i = 0; i < 4; i++) {
      if (filters[i] !== null) {
        const actual = type.rows[i] ?? 0;
        if (actual !== filters[i]) return false;
      }
    }
    return true;
  });
}

function renderTypeGrid() {
  const filtered = getFilteredTypes();
  typeGrid.innerHTML = '';

  typeCount.textContent = `${filtered.length} / ${NET_TYPES.length} 种`;

  if (filtered.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'empty-filter';
    empty.textContent = '没有符合当前行数条件的展开图，请调整筛选器';
    typeGrid.appendChild(empty);
    return;
  }

  if (!filtered.includes(selectedType)) {
    selectedType = filtered[0];
  }

  filtered.forEach(type => {
    const div = document.createElement('div');
    div.className = 'type-item' + (type === selectedType ? ' active' : '');
    div.title = `${type.name}（行分布：${type.profile}）`;

    const idxSpan = document.createElement('span');
    idxSpan.className = 'type-idx';
    idxSpan.textContent = '#' + type.idx;
    div.appendChild(idxSpan);

    div.appendChild(createTypeSVG(type.cells));

    const label = document.createElement('div');
    label.className = 'type-label';
    label.textContent = type.profile;
    div.appendChild(label);

    div.addEventListener('click', () => {
      const changed = selectedType !== type;
      selectedType = type;
      typeGrid.querySelectorAll('.type-item').forEach(el => el.classList.remove('active'));
      div.classList.add('active');
      lastCellSize = 0;
      drawAlign();
      if (img && changed) {
        setRecognizeStatus('', `已手动选择：类型 #${type.idx}（行分布 ${type.profile}）`);
      }
    });

    typeGrid.appendChild(div);
  });
}

function renderProfileChips() {
  const profiles = [...new Set(NET_TYPES.map(t => t.profile))];
  profiles.sort((a, b) => {
    const la = a.split('-').length, lb = b.split('-').length;
    if (la !== lb) return la - lb;
    return a.localeCompare(b, undefined, { numeric: true });
  });

  profileChipsEl.innerHTML = '';

  const allChip = document.createElement('button');
  allChip.className = 'chip active';
  allChip.dataset.profile = '';
  allChip.textContent = '全部';
  profileChipsEl.appendChild(allChip);

  allChip.addEventListener('click', () => {
    rowSelects.forEach(s => s.value = '');
    setActiveChip('');
    renderTypeGrid();
    lastCellSize = 0;
    drawAlign();
  });

  profiles.forEach(profile => {
    const chip = document.createElement('button');
    chip.className = 'chip';
    chip.dataset.profile = profile;
    chip.textContent = profile;
    chip.title = `行分布 ${profile}`;
    profileChipsEl.appendChild(chip);

    chip.addEventListener('click', () => {
      const parts = profile.split('-').map(Number);
      rowSelects.forEach((s, i) => {
        s.value = parts[i] !== undefined ? String(parts[i]) : '0';
      });
      setActiveChip(profile);
      renderTypeGrid();
      lastCellSize = 0;
      drawAlign();
    });
  });
}

function setActiveChip(profile) {
  profileChipsEl.querySelectorAll('.chip').forEach(c => {
    c.classList.toggle('active', c.dataset.profile === profile);
  });
}

function syncChipFromRows() {
  const vals = rowSelects.map(s => s.value);
  if (vals.some(v => v === '')) {
    profileChipsEl.querySelectorAll('.chip').forEach(c => c.classList.remove('active'));
    return;
  }

  let matched = null;
  profileChipsEl.querySelectorAll('.chip').forEach(chip => {
    const p = chip.dataset.profile;
    if (!p) return;
    const parts = p.split('-');
    let ok = true;
    for (let i = 0; i < 4; i++) {
      const expected = parts[i] !== undefined ? parts[i] : '0';
      if (vals[i] !== expected) { ok = false; break; }
    }
    if (ok) matched = p;
  });

  if (matched) setActiveChip(matched);
  else profileChipsEl.querySelectorAll('.chip').forEach(c => c.classList.remove('active'));
}

rowSelects.forEach(sel => {
  sel.addEventListener('change', () => {
    syncChipFromRows();
    renderTypeGrid();
    lastCellSize = 0;
    drawAlign();
  });
});

/* ============================================================
   7. 对齐画布
   ============================================================ */
function clampGridOffset() {
  const maxX = Math.max(0, canvasW / 2 - GRID_ANCHOR_MARGIN);
  const maxY = Math.max(0, canvasH / 2 - GRID_ANCHOR_MARGIN);
  gridOffX = Math.max(-maxX, Math.min(maxX, gridOffX));
  gridOffY = Math.max(-maxY, Math.min(maxY, gridOffY));
}

function gridCenterPoint() {
  return { x: canvasW / 2 + gridOffX, y: canvasH / 2 + gridOffY };
}

function computeGridLayout(cells, cw, ch) {
  const { minC, maxC, minR, maxR } = bbox(cells);
  const gridW = maxC - minC + 1;
  const gridH = maxR - minR + 1;
  const pad = 44;
  const cellSize = Math.min((cw - pad * 2) / gridW, (ch - pad * 2) / gridH);
  const totalW = gridW * cellSize;
  const totalH = gridH * cellSize;
  const originX = (cw - totalW) / 2 + gridOffX - minC * cellSize;
  const originY = (ch - totalH) / 2 + gridOffY - minR * cellSize;
  return { cellSize, originX, originY, totalW, totalH, gridW, gridH, minC, minR };
}

const glueCache = new Map();
function getGluePairs(type) {
  if (!type) return null;
  if (!glueCache.has(type.idx)) glueCache.set(type.idx, pairGlueEdges(type.cells));
  return glueCache.get(type.idx);
}

function glueGeometry(layout, edge) {
  const size = layout.cellSize;
  const x = layout.originX + edge.col * size;
  const y = layout.originY + edge.row * size;
  const inset = Math.max(2.5, Math.min(6, size * 0.055));
  if (edge.side === 'right') return { x1: x + size - inset, y1: y + inset, x2: x + size - inset, y2: y + size - inset, mx: x + size, my: y + size / 2 };
  if (edge.side === 'left') return { x1: x + inset, y1: y + inset, x2: x + inset, y2: y + size - inset, mx: x, my: y + size / 2 };
  if (edge.side === 'up') return { x1: x + inset, y1: y + inset, x2: x + size - inset, y2: y + inset, mx: x + size / 2, my: y };
  return { x1: x + inset, y1: y + size - inset, x2: x + size - inset, y2: y + size - inset, mx: x + size / 2, my: y + size };
}

function drawGlueLines(layout, glue) {
  if (!glue || !glue.valid) return;
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineWidth = Math.max(2.5, Math.min(5, layout.cellSize * 0.075));
  for (const pair of glue.pairs) {
    ctx.strokeStyle = GLUE_COLORS[(pair.id - 1) % GLUE_COLORS.length];
    for (const edge of pair.edges) {
      const g = glueGeometry(layout, edge);
      ctx.beginPath();
      ctx.moveTo(g.x1, g.y1);
      ctx.lineTo(g.x2, g.y2);
      ctx.stroke();
    }
  }
  ctx.restore();
}

function drawGlueBadges(layout, glue) {
  if (!glue || !glue.valid) return;
  const radius = Math.max(8, Math.min(11, layout.cellSize * 0.145));
  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `700 ${Math.round(radius * 1.18)}px -apple-system, "Segoe UI", sans-serif`;
  for (const pair of glue.pairs) {
    const color = GLUE_COLORS[(pair.id - 1) % GLUE_COLORS.length];
    for (const edge of pair.edges) {
      const g = glueGeometry(layout, edge);
      ctx.beginPath();
      ctx.arc(g.mx, g.my, radius, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255,255,255,0.96)';
      ctx.fill();
      ctx.strokeStyle = color;
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.fillStyle = color;
      ctx.fillText(String(pair.id), g.mx, g.my + 0.5);
    }
  }
  ctx.restore();
}

function drawGridAnchor(cx, cy) {
  ctx.save();
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.arc(cx, cy, 10.5, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(255,255,255,0.95)';
  ctx.fill();
  ctx.strokeStyle = '#2f6bc0';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(cx - 5.2, cy); ctx.lineTo(cx + 5.2, cy);
  ctx.moveTo(cx, cy - 5.2); ctx.lineTo(cx, cy + 5.2);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(cx, cy, 1.9, 0, Math.PI * 2);
  ctx.fillStyle = '#2f6bc0';
  ctx.fill();
  ctx.restore();
}

function drawAlign() {
  if (mode !== 'align') return;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const targetW = Math.round(canvasW * dpr);
  const targetH = Math.round(canvasH * dpr);
  if (canvas.width !== targetW || canvas.height !== targetH) {
    canvas.width = targetW;
    canvas.height = targetH;
  }

  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, canvasW, canvasH);

  ctx.fillStyle = '#f5f8fc';
  ctx.fillRect(0, 0, canvasW, canvasH);

  if (img) {
    ctx.save();
    ctx.translate(canvasW / 2 + imgX, canvasH / 2 + imgY);
    ctx.rotate(imgRot);
    ctx.scale(imgScale, imgScale);
    ctx.drawImage(img, -img.width / 2, -img.height / 2);
    ctx.restore();
  }

  if (selectedType) {
    clampGridOffset();
    const layout = computeGridLayout(selectedType.cells, canvasW, canvasH);
    const size = layout.cellSize;
    lastCellSize = size;
    const glue = edgeMarkToggle.checked ? getGluePairs(selectedType) : null;

    ctx.fillStyle = 'rgba(0, 200, 255, 0.07)';
    for (const [c, r] of selectedType.cells) {
      ctx.fillRect(layout.originX + c * size, layout.originY + r * size, size, size);
    }

    drawGlueLines(layout, glue);

    for (const [c, r] of selectedType.cells) {
      const x = layout.originX + c * size;
      const y = layout.originY + r * size;
      ctx.strokeStyle = 'rgba(255,255,255,0.95)';
      ctx.lineWidth = 4;
      ctx.strokeRect(x, y, size, size);
      ctx.strokeStyle = '#00b8d9';
      ctx.lineWidth = 2;
      ctx.strokeRect(x, y, size, size);
    }

    drawGlueBadges(layout, glue);

    const center = gridCenterPoint();
    drawGridAnchor(center.x, center.y);
  }

  if (img) alignEmpty.classList.add('hidden');
  else alignEmpty.classList.remove('hidden');
}

function updateAlignCanvasSize() {
  const rect = alignView.getBoundingClientRect();
  const cw = Math.max(100, rect.width);
  const ch = Math.max(100, rect.height);
  if (Math.abs(cw - canvasW) < 1 && Math.abs(ch - canvasH) < 1) return;

  const oldCell = lastCellSize;
  canvasW = cw;
  canvasH = ch;
  clampGridOffset();

  if (selectedType && img && oldCell) {
    const layout = computeGridLayout(selectedType.cells, canvasW, canvasH);
    if (layout.cellSize > 0) {
      const ratio = layout.cellSize / oldCell;
      imgScale = Math.max(SCALE_MIN, Math.min(SCALE_MAX, imgScale * ratio));
      imgX *= ratio;
      imgY *= ratio;
      syncAlignSliders();
    }
  }
  drawAlign();
}

const stageRO = new ResizeObserver(() => {
  updateAlignCanvasSize();
  if (mode === 'three') onThreeResize();
});
stageRO.observe(stage);

/* ============================================================
   8. 对齐交互
   ============================================================ */
function syncAlignSliders() {
  const deg = Math.round(normDeg(imgRot));
  imgRotSlider.value = deg;
  imgRotVal.textContent = deg + '°';

  const sc = Math.max(SCALE_MIN, Math.min(SCALE_MAX, imgScale));
  imgScaleSlider.value = sc.toFixed(2);
  imgScaleVal.textContent = (sc >= 10 ? sc.toFixed(1) : sc.toFixed(2)) + '×';
}

function rotateImageBy(degDelta) {
  if (!img) return;
  imgRotTarget += degDelta * DEG;
}

btnImgCCW.addEventListener('click', () => rotateImageBy(-90));
btnImgCW.addEventListener('click', () => rotateImageBy(90));
btnImg180.addEventListener('click', () => rotateImageBy(180));

const pointers = new Map();
let dragging = false;
let draggingGrid = false;
let dragStartX = 0, dragStartY = 0, dragImgX = 0, dragImgY = 0;
let dragGridOffX = 0, dragGridOffY = 0;
let pinchStartDist = 0;
let pinchStartScale = 1;

function pointerDist() {
  const arr = [...pointers.values()];
  if (arr.length < 2) return 0;
  return Math.hypot(arr[0].x - arr[1].x, arr[0].y - arr[1].y);
}

function eventCanvasPoint(e) {
  const rect = canvas.getBoundingClientRect();
  return {
    x: (e.clientX - rect.left) * (rect.width ? canvasW / rect.width : 1),
    y: (e.clientY - rect.top) * (rect.height ? canvasH / rect.height : 1)
  };
}

function isOnGridAnchor(p) {
  if (!selectedType) return false;
  const c = gridCenterPoint();
  return Math.hypot(p.x - c.x, p.y - c.y) <= GRID_ANCHOR_HIT;
}

canvas.addEventListener('pointerdown', (e) => {
  if (mode !== 'align') return;
  if (pointers.size > 0 && !img) return;
  const p = eventCanvasPoint(e);
  const onAnchor = isOnGridAnchor(p);
  if (!img && !onAnchor) return;

  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  try { canvas.setPointerCapture(e.pointerId); } catch (_) {}

  if (pointers.size === 1) {
    dragStartX = e.clientX;
    dragStartY = e.clientY;
    if (onAnchor) {
      draggingGrid = true;
      dragging = false;
      dragGridOffX = gridOffX;
      dragGridOffY = gridOffY;
    } else {
      draggingGrid = false;
      dragging = true;
      dragImgX = imgX;
      dragImgY = imgY;
    }
  } else if (pointers.size === 2) {
    dragging = false;
    draggingGrid = false;
    pinchStartDist = pointerDist();
    pinchStartScale = imgScale;
  }
});

canvas.addEventListener('pointermove', (e) => {
  if (!pointers.has(e.pointerId)) return;
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

  if (pointers.size === 2 && img) {
    const dist = pointerDist();
    if (pinchStartDist > 0 && dist > 0) {
      const factor = dist / pinchStartDist;
      const newScale = Math.max(SCALE_MIN, Math.min(SCALE_MAX, pinchStartScale * factor));
      const oldScale = imgScale;
      if (Math.abs(newScale - oldScale) > 0.0001) {
        const arr = [...pointers.values()];
        const rect = canvas.getBoundingClientRect();
        const mx = (arr[0].x + arr[1].x) / 2 - rect.left;
        const my = (arr[0].y + arr[1].y) / 2 - rect.top;
        const ratio = newScale / oldScale;

        imgScale = newScale;
        imgX += (mx - (canvasW / 2 + imgX)) * (1 - ratio);
        imgY += (my - (canvasH / 2 + imgY)) * (1 - ratio);

        syncAlignSliders();
        drawAlign();
      }
    }
    return;
  }

  if (pointers.size === 1) {
    if (draggingGrid) {
      gridOffX = dragGridOffX + (e.clientX - dragStartX);
      gridOffY = dragGridOffY + (e.clientY - dragStartY);
      clampGridOffset();
      drawAlign();
    } else if (dragging && img) {
      imgX = dragImgX + (e.clientX - dragStartX);
      imgY = dragImgY + (e.clientY - dragStartY);
      drawAlign();
    }
  }
});

function endPointer(e) {
  pointers.delete(e.pointerId);
  try { canvas.releasePointerCapture(e.pointerId); } catch (_) {}

  if (pointers.size < 2) pinchStartDist = 0;
  dragging = false;
  draggingGrid = false;
}

canvas.addEventListener('pointerup', endPointer);
canvas.addEventListener('pointercancel', endPointer);
canvas.addEventListener('pointerleave', (e) => {
  if (e.pointerType === 'mouse' && e.buttons === 0) endPointer(e);
});

canvas.addEventListener('pointermove', (e) => {
  if (mode !== 'align' || pointers.size > 0 || e.pointerType !== 'mouse') return;
  const onAnchor = isOnGridAnchor(eventCanvasPoint(e));
  canvas.style.cursor = onAnchor ? 'move' : (img ? 'grab' : 'default');
});

btnGridCenter.addEventListener('click', () => {
  gridOffX = 0;
  gridOffY = 0;
  drawAlign();
});

edgeMarkToggle.addEventListener('change', drawAlign);

canvas.addEventListener('wheel', (e) => {
  if (!img || mode !== 'align') return;
  e.preventDefault();
  const rect = canvas.getBoundingClientRect();
  const mx = e.clientX - rect.left;
  const my = e.clientY - rect.top;
  const factor = e.deltaY < 0 ? 1.16 : 1 / 1.16;

  const oldScale = imgScale;
  imgScale = Math.max(SCALE_MIN, Math.min(SCALE_MAX, imgScale * factor));
  const ratio = imgScale / oldScale;

  imgX += (mx - (canvasW / 2 + imgX)) * (1 - ratio);
  imgY += (my - (canvasH / 2 + imgY)) * (1 - ratio);

  syncAlignSliders();
  drawAlign();
}, { passive: false });

imgRotSlider.addEventListener('input', () => {
  imgRot = (+imgRotSlider.value) * DEG;
  imgRotTarget = imgRot;
  imgRotVal.textContent = imgRotSlider.value + '°';
  drawAlign();
});

imgScaleSlider.addEventListener('input', () => {
  imgScale = Math.max(SCALE_MIN, Math.min(SCALE_MAX, +imgScaleSlider.value));
  imgScaleVal.textContent = (imgScale >= 10 ? imgScale.toFixed(1) : imgScale.toFixed(2)) + '×';
  drawAlign();
});

btnZoomIn.addEventListener('click', () => {
  const old = imgScale;
  imgScale = Math.min(SCALE_MAX, imgScale * 1.5);
  const ratio = imgScale / old;
  imgX += (canvasW / 2 - (canvasW / 2 + imgX)) * (1 - ratio);
  imgY += (canvasH / 2 - (canvasH / 2 + imgY)) * (1 - ratio);
  syncAlignSliders();
  drawAlign();
});

btnZoomOut.addEventListener('click', () => {
  const old = imgScale;
  imgScale = Math.max(SCALE_MIN, imgScale / 1.5);
  const ratio = imgScale / old;
  imgX += (canvasW / 2 - (canvasW / 2 + imgX)) * (1 - ratio);
  imgY += (canvasH / 2 - (canvasH / 2 + imgY)) * (1 - ratio);
  syncAlignSliders();
  drawAlign();
});

/* ============================================================
   9. 图片加载
   ============================================================ */
function resetImageTransform() {
  if (!img) return;
  const fit = Math.min(canvasW * 0.78 / img.width, canvasH * 0.78 / img.height);
  imgScale = Math.max(SCALE_MIN, Math.min(SCALE_MAX, fit));
  imgX = 0;
  imgY = 0;
  imgRot = 0;
  imgRotTarget = 0;
  syncAlignSliders();
  drawAlign();
}

function autoFitToGrid() {
  if (!img || !selectedType) return;
  clampGridOffset();
  const layout = computeGridLayout(selectedType.cells, canvasW, canvasH);
  const fit = Math.min(layout.totalW / img.width, layout.totalH / img.height);
  imgScale = Math.max(SCALE_MIN, Math.min(SCALE_MAX, fit));
  imgX = gridOffX;
  imgY = gridOffY;
  imgRot = 0;
  imgRotTarget = 0;
  syncAlignSliders();
  drawAlign();
}

function setRecognizeStatus(kind, text) {
  if (!recognizeStatusEl) return;
  recognizeStatusEl.hidden = false;
  recognizeStatusEl.className = 'recognize-status' + (kind ? ' is-' + kind : '');
  recognizeStatusEl.textContent = text;
}

function hideRecognizeStatus() {
  recognizeToken++;
  if (!recognizeStatusEl) return;
  recognizeStatusEl.hidden = true;
  recognizeStatusEl.className = 'recognize-status';
  recognizeStatusEl.textContent = '';
}

function clearTypeFiltersForRecognition() {
  rowSelects.forEach(sel => { sel.value = ''; });
  setActiveChip('');
}

function recognizeAndAlign() {
  if (!img || !selectedType) { hideRecognizeStatus(); return; }
  const image = img;
  const token = ++recognizeToken;
  setRecognizeStatus('busy', '正在识别展开图类型…');

  // 让状态文字先绘制出来，再做像素分析
  setTimeout(() => {
    if (token !== recognizeToken || img !== image) return;
    try {
      const maxSide = 800;
      const ratio = Math.min(1, maxSide / Math.max(image.width, image.height));
      const aw = Math.max(1, Math.round(image.width * ratio));
      const ah = Math.max(1, Math.round(image.height * ratio));
      const cv = document.createElement('canvas');
      cv.width = aw;
      cv.height = ah;
      const c = cv.getContext('2d', { willReadFrequently: true });
      if (!c) throw new Error('无法创建分析画布');
      c.fillStyle = '#ffffff';
      c.fillRect(0, 0, aw, ah);
      c.drawImage(image, 0, 0, aw, ah);
      const pixels = c.getImageData(0, 0, aw, ah);
      const det = detectNetFromImageData(pixels, aw, ah);
      if (token !== recognizeToken || img !== image) return;

      if (!det || !det.ok || !NET_TYPES[det.typeIndex]) {
        setRecognizeStatus('fail', '未识别到展开图，请从下方列表手动选择类型。');
        return;
      }

      const type = NET_TYPES[det.typeIndex];
      selectedType = type;
      clearTypeFiltersForRecognition();
      renderTypeGrid();
      lastCellSize = 0;

      const layout = computeGridLayout(selectedType.cells, canvasW, canvasH);
      const al = computeAlignmentFromDetection(det, {
        imageW: image.width,
        imageH: image.height,
        analysisW: aw,
        analysisH: ah,
        layout,
        canvasW,
        canvasH
      });
      imgScale = Math.max(SCALE_MIN, Math.min(SCALE_MAX, al.scale));
      imgX = al.x;
      imgY = al.y;
      imgRot = al.rotation;
      imgRotTarget = al.rotation;
      syncAlignSliders();
      drawAlign();
      if (token === recognizeToken) {
        setRecognizeStatus('ok', `已识别：类型 #${type.idx}（行分布 ${type.profile}），已自动对齐。`);
      }
    } catch (err) {
      console.error('[cube] 展开图识别失败', err);
      if (token === recognizeToken) {
        setRecognizeStatus('fail', '识别出错，请从下方列表手动选择类型。');
      }
    }
  }, 30);
}

function loadImageFromBlob(blob) {
  if (!blob) return;
  const url = URL.createObjectURL(blob);
  const image = new Image();
  image.onload = () => {
    img = image;
    resetImageTransform();
    URL.revokeObjectURL(url);
    recognizeAndAlign();
  };
  image.onerror = () => {
    URL.revokeObjectURL(url);
    setRecognizeStatus('fail', '图片加载失败，请重新选择。');
  };
  image.src = url;
}

function loadImageFromFile(file) {
  if (!file || !file.type.startsWith('image/')) return;
  loadImageFromBlob(file);
}

btnUpload.addEventListener('click', () => fileInput.click());
fileInput.addEventListener('change', (e) => {
  const file = e.target.files[0];
  if (!file) return;
  loadImageFromFile(file);
  fileInput.value = '';
});

alignView.addEventListener('dragover', (e) => {
  e.preventDefault();
  e.dataTransfer.dropEffect = 'copy';
});
alignView.addEventListener('drop', (e) => {
  e.preventDefault();
  const file = e.dataTransfer.files[0];
  loadImageFromFile(file);
});

btnAutofit.addEventListener('click', () => {
  if (!img) { alert('请先上传图片或使用示例图'); return; }
  autoFitToGrid();
});

btnResetAlign.addEventListener('click', () => {
  if (!img) return;
  resetImageTransform();
});

/* ---------- 示例图 ---------- */
function drawSamplePattern(c, x, y, size, type) {
  c.save();
  c.beginPath();
  c.rect(x, y, size, size);
  c.clip();

  if (type === 'gray') {
    c.fillStyle = '#9a9a9a';
    c.fillRect(x, y, size, size);
  } else if (type === 'band') {
    c.fillStyle = '#9a9a9a';
    c.fillRect(x, y + size * 0.22, size, size * 0.56);
  } else if (type === 'dot') {
    c.fillStyle = '#1b1b1b';
    c.beginPath();
    c.arc(x + size / 2, y + size / 2, size * 0.12, 0, Math.PI * 2);
    c.fill();
  } else if (type === 'diag1') {
    c.strokeStyle = '#1b1b1b';
    c.lineWidth = size * 0.055;
    c.beginPath();
    c.moveTo(x, y);
    c.lineTo(x + size, y + size);
    c.stroke();
  } else if (type === 'diag2') {
    c.strokeStyle = '#1b1b1b';
    c.lineWidth = size * 0.055;
    c.beginPath();
    c.moveTo(x + size, y);
    c.lineTo(x, y + size);
    c.stroke();
  }
  c.restore();
}

function generateSampleImage(cells) {
  return new Promise((resolve) => {
    const { minC, maxC, minR, maxR } = bbox(cells);
    const cell = 128;
    const W = (maxC - minC + 1) * cell;
    const H = (maxR - minR + 1) * cell;

    const cv = document.createElement('canvas');
    cv.width = W;
    cv.height = H;
    const c = cv.getContext('2d');

    c.fillStyle = '#ffffff';
    c.fillRect(0, 0, W, H);

    const patterns = ['white', 'gray', 'band', 'dot', 'diag1', 'diag2'];
    const sorted = [...cells].sort((a, b) => a[1] - b[1] || a[0] - b[0]);

    sorted.forEach(([col, row], i) => {
      const x = (col - minC) * cell;
      const y = (row - minR) * cell;

      c.fillStyle = '#ffffff';
      c.fillRect(x, y, cell, cell);
      drawSamplePattern(c, x, y, cell, patterns[i % patterns.length]);

      c.strokeStyle = '#1b1b1b';
      c.lineWidth = Math.max(3, cell * 0.05);
      c.strokeRect(x + 1.5, y + 1.5, cell - 3, cell - 3);
    });

    const im = new Image();
    im.onload = () => resolve(im);
    im.src = cv.toDataURL('image/png');
  });
}

btnSample.addEventListener('click', async () => {
  if (!selectedType) return;
  const image = await generateSampleImage(selectedType.cells);
  img = image;
  hideRecognizeStatus();
  autoFitToGrid();
});

/* ============================================================
   10. 纹理裁剪
   ============================================================ */
function makeTextureFromImage(image, cellRect) {
  const TEX = 512;
  const cv = document.createElement('canvas');
  cv.width = cv.height = TEX;
  const c = cv.getContext('2d');

  c.fillStyle = '#ffffff';
  c.fillRect(0, 0, TEX, TEX);

  if (image) {
    const { x, y, size } = cellRect;
    const k = TEX / size;

    c.save();
    c.scale(k, k);
    c.translate(canvasW / 2 + imgX - x, canvasH / 2 + imgY - y);
    c.rotate(imgRot);
    c.scale(imgScale, imgScale);
    c.drawImage(image, -image.width / 2, -image.height / 2);
    c.restore();
  }

  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}

/* ============================================================
   11. 折叠树构建
   ============================================================ */
function buildFoldTree(cells) {
  const keyOf = (c, r) => c + ',' + r;
  const map = new Map();
  cells.forEach(([c, r]) => {
    map.set(keyOf(c, r), {
      col: c, row: r,
      children: [],
      parent: null,
      dir: null,
      pivot: null,
      group: null
    });
  });

  const { minC, maxC, minR, maxR } = bbox(cells);
  const cc = (minC + maxC) / 2;
  const cr = (minR + maxR) / 2;
  let root = null;
  let best = Infinity;
  for (const node of map.values()) {
    const d = Math.abs(node.col - cc) + Math.abs(node.row - cr);
    if (d < best) { best = d; root = node; }
  }

  const dirs = [
    { dc: 1, dr: 0, dir: 'right' },
    { dc: -1, dr: 0, dir: 'left' },
    { dc: 0, dr: -1, dir: 'up' },
    { dc: 0, dr: 1, dir: 'down' }
  ];
  const visited = new Set([keyOf(root.col, root.row)]);
  const queue = [root];

  while (queue.length) {
    const node = queue.shift();
    for (const d of dirs) {
      const nk = keyOf(node.col + d.dc, node.row + d.dr);
      if (!map.has(nk) || visited.has(nk)) continue;
      visited.add(nk);
      const child = map.get(nk);
      child.parent = node;
      child.dir = d.dir;
      node.children.push(child);
      queue.push(child);
    }
  }

  return { root, nodes: [...map.values()] };
}

/* ============================================================
   12. Three.js 场景
   ============================================================ */
let threeInitialized = false;
let scene, camera, renderer, controls;
let rotator, dragGhost;
let boxes = [];
let activeBoxId = null;
let nextBoxId = 1;
let faceGroups = [];   // 当前选中盒子的面组引用（供三轴可见性判断）
let foldNodes = [];    // 当前选中盒子的折叠节点引用
let lastTime = performance.now();
let threeLastW = 0, threeLastH = 0;
const MAX_BOXES = 24;
let xrayOn = false;
let xrayOpacity = 0.45;

const CANONICAL_VIEW_QUAT = new THREE.Quaternion().setFromEuler(new THREE.Euler(35 * DEG, -45 * DEG, 0, 'XYZ'));
const CANONICAL_CAMERA_POS = new THREE.Vector3(0, 0, 7.6);
const WORLD_Z = new THREE.Vector3(0, 0, 1);
const IDENTITY_QUAT = new THREE.Quaternion();
let viewRollSteps = 0;
let viewAxesReady = false;

const raycaster = new THREE.Raycaster();
const pointerNdc = new THREE.Vector2();
const _centerWp = new THREE.Vector3();
const _rayOrigin = new THREE.Vector3();
const _rayDir = new THREE.Vector3();
const _rotatorInv = new THREE.Matrix4();
const _hitPoint = new THREE.Vector3();
let dragState = null;
let blankPointer = null;

function createFaceMesh(texture) {
  const grp = new THREE.Group();
  const geo = new THREE.PlaneGeometry(S, S);

  const front = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({
    map: texture,
    roughness: 0.92,
    metalness: 0.0,
    side: THREE.FrontSide
  }));

  const back = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({
    color: 0xcfcfcf,
    roughness: 1.0,
    metalness: 0.0,
    side: THREE.BackSide
  }));

  const edges = new THREE.LineSegments(
    new THREE.EdgesGeometry(geo),
    new THREE.LineBasicMaterial({ color: 0x1b1b1b, transparent: true, opacity: 0.55 })
  );

  grp.userData.faceMaterials = [front.material, back.material];
  grp.userData.edgeMaterial = edges.material;
  grp.add(front);
  grp.add(back);
  grp.add(edges);
  return grp;
}

function disposeObject(obj) {
  obj.traverse(o => {
    if (o.geometry) o.geometry.dispose();
    if (o.material) {
      if (Array.isArray(o.material)) o.material.forEach(m => m.dispose());
      else o.material.dispose();
    }
  });
}

function initThree() {
  if (threeInitialized) return;
  threeInitialized = true;

  scene = new THREE.Scene();
  scene.background = new THREE.Color(0xeef1f5);
  scene.fog = new THREE.Fog(0xeef1f5, 16, 34);

  camera = new THREE.PerspectiveCamera(42, 1, 0.1, 120);
  camera.position.set(0, 0, 7.6);

  renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  threeView.appendChild(renderer.domElement);

  controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.rotateSpeed = 0.9;
  controls.zoomSpeed = 0.9;
  controls.enablePan = false;
  controls.minDistance = 2.2;
  controls.maxDistance = 22;
  controls.target.set(0, 0, 0);
  controls.autoRotateSpeed = 2.0;

  scene.add(new THREE.AmbientLight(0xffffff, 0.9));

  const key = new THREE.DirectionalLight(0xffffff, 2.0);
  key.position.set(5, 9, 7);
  scene.add(key);

  const fill = new THREE.DirectionalLight(0xdfe9ff, 0.9);
  fill.position.set(-7, -2, 5);
  scene.add(fill);

  const rim = new THREE.DirectionalLight(0xffffff, 0.7);
  rim.position.set(-4, 6, -9);
  scene.add(rim);

  rotator = new THREE.Group();
  scene.add(rotator);
  targetQuat.identity();
  rotator.quaternion.identity();

  // 拖动盒子时的落点幽灵框（位于 rotator 的格点坐标系内）
  dragGhost = new THREE.LineSegments(
    new THREE.EdgesGeometry(new THREE.BoxGeometry(S * 0.96, S * 0.96, S * 0.96)),
    new THREE.LineBasicMaterial({ color: 0x2f6bc0, transparent: true, opacity: 0.9, depthTest: false })
  );
  dragGhost.visible = false;
  dragGhost.renderOrder = 5;
  rotator.add(dragGhost);
}

/* ---------- 多六面体：创建、绑定、选中 ---------- */
function applyXrayToBox(box, needsUpdate = false) {
  for (const m of box.materials) {
    m.transparent = xrayOn;
    m.opacity = xrayOn ? xrayOpacity : 1;
    m.depthWrite = !xrayOn;
    if (needsUpdate) m.needsUpdate = true;
  }
}

function applyXrayAll(needsUpdate = false) {
  for (const box of boxes) applyXrayToBox(box, needsUpdate);
}

function createBox({ cells, textures, gx, gy, gz, yawSteps = 0, foldProgress = 0, foldTarget = foldProgress }) {
  const id = nextBoxId++;
  const box = {
    id,
    cells: cells.map(([c, r]) => [c, r]),
    textures,
    group: new THREE.Group(),
    foldRoot: new THREE.Group(),
    faceGroups: [],
    foldNodes: [],
    materials: [],
    edgeMaterials: [],
    gx, gy, gz,
    yawSteps,
    foldProgress: 0,
    foldTarget: 0
  };

  box.group.userData.boxId = id;
  box.group.position.set(gx * S, gy * S, gz * S);
  box.group.rotation.y = yawSteps * Math.PI / 2;
  box.group.add(box.foldRoot);
  rotator.add(box.group);

  const { root, nodes } = buildFoldTree(box.cells);
  buildBoxContent(box, root, nodes, textures);
  setFold(box, Math.max(0, Math.min(1, foldProgress)));
  box.foldTarget = Math.max(0, Math.min(1, foldTarget));
  applyXrayToBox(box, true);
  boxes.push(box);
  return box;
}

function buildBoxContent(box, rootNode, nodes, textures) {
  box.faceGroups = [];
  box.materials = [];
  box.edgeMaterials = [];
  box.foldNodes = nodes;

  function buildNode(node) {
    const grp = new THREE.Group();
    const tex = textures.get(node.col + ',' + node.row);
    const mesh = createFaceMesh(tex);
    grp.add(mesh);

    box.faceGroups.push(grp);
    box.materials.push(...mesh.userData.faceMaterials);
    box.edgeMaterials.push(mesh.userData.edgeMaterial);
    node.group = grp;
    node.pivot = null;

    for (const child of node.children) {
      const pivot = new THREE.Group();
      const childGrp = buildNode(child);

      switch (child.dir) {
        case 'right':
          pivot.position.set(S / 2, 0, 0);
          childGrp.position.set(S / 2, 0, 0);
          break;
        case 'left':
          pivot.position.set(-S / 2, 0, 0);
          childGrp.position.set(-S / 2, 0, 0);
          break;
        case 'up':
          pivot.position.set(0, S / 2, 0);
          childGrp.position.set(0, S / 2, 0);
          break;
        case 'down':
          pivot.position.set(0, -S / 2, 0);
          childGrp.position.set(0, -S / 2, 0);
          break;
      }

      pivot.add(childGrp);
      grp.add(pivot);
      child.pivot = pivot;
    }

    return grp;
  }

  const rootGrp = buildNode(rootNode);
  box.foldRoot.add(rootGrp);
  setFold(box, 0);
}

function setFold(box, p) {
  if (!box) return;
  box.foldProgress = p;
  const angle = p * Math.PI * 0.5;
  for (const node of box.foldNodes) {
    if (!node.pivot) continue;
    switch (node.dir) {
      case 'right': node.pivot.rotation.y = angle; break;
      case 'left': node.pivot.rotation.y = -angle; break;
      case 'up': node.pivot.rotation.x = -angle; break;
      case 'down': node.pivot.rotation.x = angle; break;
    }
  }
}

function getActiveBox() {
  if (activeBoxId === null || activeBoxId === undefined) return null;
  return boxes.find(b => b.id === activeBoxId) || null;
}

function bindActiveBox(box) {
  activeBoxId = box ? box.id : null;
  faceGroups = box ? box.faceGroups : [];
  foldNodes = box ? box.foldNodes : [];
}

function syncFoldUI() {
  const box = getActiveBox();
  const has = !!box;
  foldSlider.disabled = !has;
  btnUnfold.disabled = !has;
  btnFold.disabled = !has;
  if (box) {
    const v = Math.round(box.foldProgress * 100);
    foldSlider.value = v;
    foldVal.textContent = v + '%';
  }
}

function updateSelectionHighlight() {
  for (const box of boxes) {
    const selected = box.id === activeBoxId;
    for (const m of box.edgeMaterials) {
      m.color.setHex(selected ? 0x1f5fd0 : 0x1b1b1b);
      m.opacity = selected ? 0.95 : 0.55;
    }
  }
}

function updateBoxUI() {
  if (!boxCountEl) return;
  boxCountEl.textContent = boxes.length + ' / ' + MAX_BOXES;
  const box = getActiveBox();
  const has = !!box;

  btnBoxRotCCW.disabled = !has;
  btnBoxRotCW.disabled = !has;
  btnBoxCopy.disabled = !has || boxes.length >= MAX_BOXES;
  btnBoxDelete.disabled = !has;
  btnBoxUp.disabled = !has || isOccupied(boxes, box.gx, box.gy + 1, box.gz, box.id);
  btnBoxDown.disabled = !has || box.gy <= 0 || isOccupied(boxes, box.gx, box.gy - 1, box.gz, box.id);
  btnFitAll.disabled = boxes.length === 0;

  if (has) {
    const yawDeg = (((box.yawSteps % 4) + 4) % 4) * 90;
    boxInfoEl.textContent = `已选 #${box.id} · 格点 (${box.gx}, ${box.gy}, ${box.gz}) · 朝向 ${yawDeg}°。可拖到其他列自动堆叠。`;
  } else if (boxes.length > 0) {
    boxInfoEl.textContent = '点选盒子后可拖动、堆叠、旋转或复制；拖动空白处旋转视角。';
  } else {
    boxInfoEl.textContent = '还没有六面体。回到制作台点“生成 3D 纸盒”即可添加。';
  }
}

function selectBox(id) {
  const box = id === null || id === undefined ? null : (boxes.find(b => b.id === id) || null);
  bindActiveBox(box);
  updateSelectionHighlight();
  syncFoldUI();
  updateBoxUI();
}

function placeBox(box, gx, gy, gz) {
  box.gx = gx;
  box.gy = gy;
  box.gz = gz;
  box.group.position.set(gx * S, gy * S, gz * S);
  updateBoxUI();
}

function rotateBoxYaw(box, deltaSteps) {
  box.yawSteps = (((box.yawSteps + deltaSteps) % 4) + 4) % 4;
  box.group.rotation.y = box.yawSteps * Math.PI / 2;
  updateBoxUI();
}

function copyActiveBox() {
  const src = getActiveBox();
  if (!src) return;
  if (boxes.length >= MAX_BOXES) {
    alert('最多只能放置 ' + MAX_BOXES + ' 个六面体');
    return;
  }

  // 每张贴图都独立重建，避免复制品和原件共享会被 dispose 的纹理对象
  const textures = new Map();
  for (const [key, tex] of src.textures) {
    const nt = new THREE.CanvasTexture(tex.image);
    nt.colorSpace = THREE.SRGBColorSpace;
    nt.anisotropy = 8;
    nt.needsUpdate = true;
    textures.set(key, nt);
  }

  const slot = findGroundSlot(boxes);
  const copy = createBox({
    cells: src.cells,
    textures,
    gx: slot.gx,
    gy: slot.gy,
    gz: slot.gz,
    yawSteps: src.yawSteps,
    foldProgress: src.foldProgress,
    foldTarget: src.foldTarget
  });
  selectBox(copy.id);
}

function deleteActiveBox() {
  const box = getActiveBox();
  if (!box) return;
  if (dragState) finishThreeDrag(false);

  const idx = boxes.indexOf(box);
  rotator.remove(box.group);
  disposeObject(box.group);
  for (const tex of box.textures.values()) tex.dispose();
  boxes.splice(idx, 1);

  if (boxes.length === 0) {
    selectBox(null);
  } else {
    const next = boxes[Math.min(idx, boxes.length - 1)];
    selectBox(next.id);
  }
}

function fitAllBoxes() {
  if (!boxes.length || !camera || !controls) return;
  scene.updateMatrixWorld(true);
  const bounds = new THREE.Box3();
  for (const box of boxes) bounds.expandByObject(box.group);
  if (bounds.isEmpty()) return;

  const sphere = bounds.getBoundingSphere(new THREE.Sphere());
  const vFov = camera.fov * DEG;
  const hFov = 2 * Math.atan(Math.tan(vFov / 2) * Math.max(0.01, camera.aspect));
  const distV = sphere.radius / Math.sin(vFov / 2);
  const distH = sphere.radius / Math.sin(hFov / 2);
  const distance = Math.max(distV, distH) * 1.08;

  const dir = camera.position.clone().sub(controls.target);
  if (dir.lengthSq() < 1e-8) dir.set(0, 0, 1);
  dir.normalize();

  controls.target.copy(sphere.center);
  camera.position.copy(sphere.center).addScaledVector(dir, distance);
  controls.maxDistance = Math.max(22, distance * 1.35);
  camera.far = Math.max(120, distance + sphere.radius + 20);
  camera.updateProjectionMatrix();
  controls.update();
  if (mode === 'three') updateViewAxesUI(0);
}

function updateCentering() {
  if (!rotator || boxes.length === 0) return;
  for (const box of boxes) box.foldRoot.position.set(0, 0, 0);
  scene.updateMatrixWorld(true);

  for (const box of boxes) {
    const n = box.faceGroups.length;
    if (!n) continue;
    const avg = new THREE.Vector3();
    for (const g of box.faceGroups) {
      g.getWorldPosition(_centerWp);
      box.group.worldToLocal(_centerWp);
      avg.add(_centerWp);
    }
    avg.divideScalar(n);
    box.foldRoot.position.copy(avg.negate());
  }
}

function onThreeResize() {
  if (!renderer || mode !== 'three') return;
  const rect = threeView.getBoundingClientRect();
  const w = Math.max(1, Math.round(rect.width));
  const h = Math.max(1, Math.round(rect.height));
  if (w === threeLastW && h === threeLastH) return;
  threeLastW = w;
  threeLastH = h;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}

/* ============================================================
   13. 模式切换
   ============================================================ */
function setTargetEuler(xRad, yRad, zRad) {
  const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(xRad, yRad, zRad, 'XYZ'));
  targetQuat.copy(q);
}

/**
 * 回到正三面机位。
 * 先关闭阻尼并 update 一次：OrbitControls 会在非阻尼分支里把残留的
 * sphericalDelta 清零，避免拖拽后的惯性在 reset 之后继续把相机转偏；
 * 然后再 reset / 摆回标准机位，最后恢复阻尼。
 */
function resetOrbitToCanonicalView() {
  if (!controls || !camera) return;
  const damping = controls.enableDamping;
  controls.enableDamping = false;
  controls.update();
  controls.reset();
  camera.position.copy(CANONICAL_CAMERA_POS);
  controls.target.set(0, 0, 0);
  controls.update();
  controls.enableDamping = damping;
}

function enterThreeMode(resetCamera = true) {
  mode = 'three';
  alignView.style.display = 'none';
  threeView.style.display = 'block';
  alignControls.style.display = 'none';
  threeControls.style.display = 'block';

  threeLastW = 0;
  threeLastH = 0;
  onThreeResize();

  if (resetCamera) {
    viewRollSteps = 0;
    viewAxesReady = false;
    targetQuat.copy(CANONICAL_VIEW_QUAT);
    rotator.quaternion.copy(CANONICAL_VIEW_QUAT);

    resetOrbitToCanonicalView();
    controls.maxDistance = 22;
    camera.far = 120;
    camera.updateProjectionMatrix();
    updateViewAxesUI(0);
  }

  if (controls) controls.enabled = true;
  syncFoldUI();
  updateBoxUI();

  if (isMobile()) closeDrawers();
}

function exitThreeMode() {
  if (dragState) finishThreeDrag(false);
  blankPointer = null;
  if (controls) controls.enabled = true;

  mode = 'align';
  alignView.style.display = 'block';
  threeView.style.display = 'none';
  alignControls.style.display = 'block';
  threeControls.style.display = 'none';

  updateAlignCanvasSize();
  drawAlign();

  if (isMobile()) closeDrawers();
}

function generate3D() {
  if (!img || !selectedType) {
    alert('请先上传图片或使用示例图，并选择展开图类型');
    return;
  }
  if (boxes.length >= MAX_BOXES) {
    alert('最多只能放置 ' + MAX_BOXES + ' 个六面体');
    return;
  }

  clampGridOffset();
  const layout = computeGridLayout(selectedType.cells, canvasW, canvasH);
  if (layout.cellSize <= 0) return;

  const textures = new Map();
  for (const [c, r] of selectedType.cells) {
    const x = layout.originX + c * layout.cellSize;
    const y = layout.originY + r * layout.cellSize;
    const tex = makeTextureFromImage(img, { x, y, size: layout.cellSize });
    textures.set(c + ',' + r, tex);
  }

  const wasEmpty = boxes.length === 0;
  initThree();
  const slot = findGroundSlot(boxes);
  const box = createBox({
    cells: selectedType.cells,
    textures,
    gx: slot.gx,
    gy: slot.gy,
    gz: slot.gz
  });
  selectBox(box.id);
  enterThreeMode(wasEmpty);
}

/* ============================================================
   14. 3D 交互
   ============================================================ */
const _faceCenter = new THREE.Vector3();
const _faceQuat = new THREE.Quaternion();
const _faceNormal = new THREE.Vector3();
const _toCamera = new THREE.Vector3();

function foldedFaceCount() {
  if (!rotator || !camera || faceGroups.length === 0) return 0;
  scene.updateMatrixWorld(true);
  camera.updateMatrixWorld();
  let count = 0;
  for (const group of faceGroups) {
    group.getWorldPosition(_faceCenter);
    group.getWorldQuaternion(_faceQuat);
    _faceNormal.set(0, 0, 1).applyQuaternion(_faceQuat);
    _toCamera.copy(camera.position).sub(_faceCenter);
    if (_faceNormal.dot(_toCamera) > 1e-4) count++;
  }
  return count;
}

function isCanonicalThreeView() {
  if (!camera) return false;
  camera.updateMatrixWorld();
  // 只判断相机姿态（沿 -Z 正视、上方向为 +Y），不判断位置：
  // 缩放 / “适应全部” 会改变相机与目标点的距离或中心，但三面视角的朝向不变。
  return camera.quaternion.angleTo(IDENTITY_QUAT) < 0.002;
}

function updateViewAxesUI(visibleCount = 0) {
  if (!viewAxisHud || !axisStateEl) return;
  if (axisTriad) axisTriad.setAttribute('transform', `rotate(${-viewRollSteps * 90})`);
  const box = getActiveBox();
  const folded = !!box && Math.abs(box.foldProgress - 1) < 0.002 && Math.abs(box.foldTarget - 1) < 0.002;
  const settled = rotator && targetQuat && rotator.quaternion.angleTo(targetQuat) < 0.0008;
  const canonical = isCanonicalThreeView();
  const ready = mode === 'three' && folded && settled && canonical && visibleCount === 3;

  viewAxesReady = ready;
  dynamicRotButtons.forEach(button => { if (button) button.disabled = !ready; });
  viewAxisHud.classList.toggle('is-disabled', !ready);

  let caption = '等待折叠完成';
  let state = '仅三面视角可用';
  let tone = '';
  if (!box) {
    caption = '请先生成并点选一个六面体';
    state = '未选中盒子';
    tone = 'is-paused';
  } else if (!folded) {
    caption = '折叠完成后启用';
    state = '等待折叠';
  } else if (!settled) {
    caption = '旋转中 · 重算三轴…';
    state = '旋转中';
    tone = 'is-busy';
  } else if (!canonical) {
    caption = '拖拽后已暂停 · 回到三面视角可用';
    state = '自由观察中';
    tone = 'is-paused';
  } else if (visibleCount === 3) {
    caption = '三轴已就绪 · 跟随当前三面视角';
    state = '三面视角 · 可用';
    tone = 'is-ready';
  } else {
    caption = `当前可见 ${visibleCount} 面`;
    state = '仅三面视角可用';
    tone = 'is-paused';
  }
  hudCaption.textContent = caption;
  axisStateEl.textContent = state;
  axisStateEl.className = 'axis-state ' + tone;
}

/* Canonical view basis, rolled by the on-screen ↻/↺ controls. */
function currentViewAxis(name) {
  const v = name === 'x' ? new THREE.Vector3(1, 0, 0)
    : name === 'y' ? new THREE.Vector3(0, 1, 0)
      : new THREE.Vector3(0, 0, 1);
  v.applyQuaternion(CANONICAL_VIEW_QUAT);
  if (viewRollSteps) v.applyAxisAngle(WORLD_Z, viewRollSteps * 90 * DEG);
  return v.normalize();
}

function markAxesBusy(label) {
  viewAxesReady = false;
  dynamicRotButtons.forEach(button => { if (button) button.disabled = true; });
  viewAxisHud.classList.add('is-disabled');
  hudCaption.textContent = label;
  axisStateEl.textContent = '旋转中';
  axisStateEl.className = 'axis-state is-busy';
}

function rotateCubeWithViewAxis(axisName, degrees) {
  if (!viewAxesReady || mode !== 'three' || !rotator || !targetQuat) return;
  const axis = currentViewAxis(axisName);
  const delta = new THREE.Quaternion().setFromAxisAngle(axis, degrees * DEG);
  targetQuat.premultiply(delta).normalize();
  markAxesBusy('旋转中 · 重建三轴…');
}

function rotatePicture(degrees) {
  if (!viewAxesReady || mode !== 'three' || !rotator || !targetQuat) return;
  const delta = new THREE.Quaternion().setFromAxisAngle(WORLD_Z, degrees * DEG);
  targetQuat.premultiply(delta).normalize();
  viewRollSteps = (viewRollSteps + Math.round(degrees / 90) + 4) % 4;
  markAxesBusy('画面旋转中 · 三轴同步转动…');
}

function returnToThreeFaceView() {
  if (!rotator || !targetQuat || !controls || !camera) return;
  viewRollSteps = 0;
  targetQuat.copy(CANONICAL_VIEW_QUAT);
  resetOrbitToCanonicalView();
  if (mode === 'three') markAxesBusy('正在回到正三面视角…');
}

/* ---------- 指针：选中、拖动吸附、点空白取消选中 ---------- */
function updatePointerRay(clientX, clientY) {
  if (!renderer || !camera) return false;
  const rect = renderer.domElement.getBoundingClientRect();
  if (rect.width < 1 || rect.height < 1) return false;
  pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
  pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
  scene.updateMatrixWorld(true);
  camera.updateMatrixWorld(true);
  raycaster.setFromCamera(pointerNdc, camera);
  return true;
}

function pickBoxAt(clientX, clientY) {
  if (!updatePointerRay(clientX, clientY)) return null;
  const hits = raycaster.intersectObjects(boxes.map(b => b.group), true);
  for (const hit of hits) {
    if (!hit.object.isMesh) continue;
    let obj = hit.object;
    while (obj && obj.userData.boxId === undefined) obj = obj.parent;
    if (!obj) continue;
    const found = boxes.find(b => b.id === obj.userData.boxId);
    if (found) return found;
  }
  return null;
}

function pointerToLattice(planeY) {
  _rotatorInv.copy(rotator.matrixWorld).invert();
  _rayOrigin.copy(raycaster.ray.origin).applyMatrix4(_rotatorInv);
  _rayDir.copy(raycaster.ray.direction).transformDirection(_rotatorInv).normalize();
  if (Math.abs(_rayDir.y) < 1e-6) return null;
  const t = (planeY - _rayOrigin.y) / _rayDir.y;
  if (t <= 0) return null;
  _hitPoint.copy(_rayOrigin).addScaledVector(_rayDir, t);
  return { gx: Math.round(_hitPoint.x / S), gz: Math.round(_hitPoint.z / S) };
}

function onThreePointerDown(e) {
  if (mode !== 'three' || !threeInitialized || !renderer) return;
  if (e.target !== renderer.domElement) return;
  if (e.pointerType === 'mouse' && e.button !== 0) return;

  if (dragState) {
    // 拖动进行中忽略额外指针
    e.preventDefault();
    e.stopPropagation();
    return;
  }

  const hitBox = pickBoxAt(e.clientX, e.clientY);
  if (hitBox) {
    e.preventDefault();
    e.stopPropagation(); // 不要让 OrbitControls 接手这次拖动
    blankPointer = null;
    controls.enabled = false;
    selectBox(hitBox.id);
    dragState = {
      pointerId: e.pointerId,
      boxId: hitBox.id,
      startX: e.clientX,
      startY: e.clientY,
      started: false,
      planeY: (hitBox.gy - 0.5) * S,
      original: { gx: hitBox.gx, gy: hitBox.gy, gz: hitBox.gz },
      lastTarget: null
    };
    try { renderer.domElement.setPointerCapture(e.pointerId); } catch (_) {}
  } else {
    blankPointer = { pointerId: e.pointerId, x: e.clientX, y: e.clientY };
  }
}

function onThreePointerMove(e) {
  if (!dragState || e.pointerId !== dragState.pointerId) return;
  const dx = e.clientX - dragState.startX;
  const dy = e.clientY - dragState.startY;
  if (!dragState.started) {
    if (Math.hypot(dx, dy) <= 4) return;
    dragState.started = true;
  }

  const box = boxes.find(b => b.id === dragState.boxId);
  if (!box) { finishThreeDrag(false); return; }
  if (!updatePointerRay(e.clientX, e.clientY)) return;
  const target = pointerToLattice(dragState.planeY);
  if (!target) return;

  if (dragState.lastTarget
      && dragState.lastTarget.gx === target.gx
      && dragState.lastTarget.gz === target.gz) return;

  let gy = findDropY(boxes, target.gx, target.gz, box.id);
  if (!Number.isFinite(gy) || gy < 0) gy = 0;
  dragState.lastTarget = { gx: target.gx, gy, gz: target.gz };

  box.gx = target.gx;
  box.gy = gy;
  box.gz = target.gz;
  box.group.position.set(box.gx * S, box.gy * S, box.gz * S);
  if (dragGhost) {
    dragGhost.position.set(box.gx * S, box.gy * S, box.gz * S);
    dragGhost.visible = true;
  }
  updateBoxUI();
}

function finishThreeDrag(commit) {
  if (!dragState) return;
  const ds = dragState;
  dragState = null;
  const box = boxes.find(b => b.id === ds.boxId);
  if (renderer && renderer.domElement) {
    try { renderer.domElement.releasePointerCapture(ds.pointerId); } catch (_) {}
  }
  if (dragGhost) dragGhost.visible = false;

  if (box) {
    if (!commit && ds.started) {
      box.gx = ds.original.gx;
      box.gy = ds.original.gy;
      box.gz = ds.original.gz;
      box.group.position.set(box.gx * S, box.gy * S, box.gz * S);
    }
    if (ds.started) updateBoxUI();
  }
  if (controls) controls.enabled = true;
}

function onThreePointerUp(e) {
  if (dragState && e.pointerId === dragState.pointerId) {
    finishThreeDrag(e.type === 'pointerup');
    return;
  }
  if (blankPointer && e.pointerId === blankPointer.pointerId) {
    const bp = blankPointer;
    blankPointer = null;
    if (e.type === 'pointerup' && mode === 'three'
        && Math.hypot(e.clientX - bp.x, e.clientY - bp.y) <= 4) {
      selectBox(null);
    }
  }
}

window.addEventListener('pointerdown', onThreePointerDown, true);
window.addEventListener('pointermove', onThreePointerMove);
window.addEventListener('pointerup', onThreePointerUp);
window.addEventListener('pointercancel', onThreePointerUp);

/* ---------- 3D 控制区事件 ---------- */
/* 右转绕当前 Y 轴；上下翻转绕当前 Z 轴；↻/↺ 绕视线法线。 */
btnRotRight.addEventListener('click', () => rotateCubeWithViewAxis('y',  90));
btnRotLeft.addEventListener('click',  () => rotateCubeWithViewAxis('y', -90));
btnRotUp.addEventListener('click',    () => rotateCubeWithViewAxis('z',  90));
btnRotDown.addEventListener('click',  () => rotateCubeWithViewAxis('z', -90));
btnRotCWZ.addEventListener('click',   () => rotatePicture(-90));
btnRotCCWZ.addEventListener('click',  () => rotatePicture( 90));
btnRotCorrect.addEventListener('click', () => returnToThreeFaceView());

foldSlider.addEventListener('input', () => {
  const box = getActiveBox();
  if (!box) return;
  const v = Math.max(0, Math.min(1, +foldSlider.value / 100));
  box.foldProgress = v;
  box.foldTarget = v;
  setFold(box, v);
  foldVal.textContent = Math.round(v * 100) + '%';
});

btnUnfold.addEventListener('click', () => {
  const box = getActiveBox();
  if (box) box.foldTarget = 0;
});
btnFold.addEventListener('click', () => {
  const box = getActiveBox();
  if (box) box.foldTarget = 1;
});

btnBackAlign.addEventListener('click', () => exitThreeMode());

btnReselect.addEventListener('click', () => {
  exitThreeMode();
  img = null;
  fileInput.value = '';
  imgX = 0; imgY = 0; imgRot = 0; imgRotTarget = 0; imgScale = 1;
  hideRecognizeStatus();
  syncAlignSliders();
  drawAlign();
});

btnGenerate.addEventListener('click', generate3D);

/* ---------- 多六面体快捷操作 ---------- */
btnBoxUp.addEventListener('click', () => {
  const box = getActiveBox();
  if (!box) return;
  if (isOccupied(boxes, box.gx, box.gy + 1, box.gz, box.id)) return;
  placeBox(box, box.gx, box.gy + 1, box.gz);
});

btnBoxDown.addEventListener('click', () => {
  const box = getActiveBox();
  if (!box) return;
  const ty = box.gy - 1;
  if (ty < 0 || isOccupied(boxes, box.gx, ty, box.gz, box.id)) return;
  placeBox(box, box.gx, ty, box.gz);
});

btnBoxRotCCW.addEventListener('click', () => {
  const box = getActiveBox();
  if (box) rotateBoxYaw(box, 1);
});
btnBoxRotCW.addEventListener('click', () => {
  const box = getActiveBox();
  if (box) rotateBoxYaw(box, -1);
});
btnBoxCopy.addEventListener('click', copyActiveBox);
btnBoxDelete.addEventListener('click', deleteActiveBox);
btnFitAll.addEventListener('click', fitAllBoxes);

/* ---------- 透明开关 ---------- */
chkXray.addEventListener('change', () => {
  xrayOn = !!chkXray.checked;
  xrayOpacitySlider.disabled = !xrayOn;
  applyXrayAll(true);
});

xrayOpacitySlider.addEventListener('input', () => {
  const v = Math.max(0, Math.min(100, +xrayOpacitySlider.value));
  xrayOpacity = v / 100;
  xrayOpacityVal.textContent = v + '%';
  if (xrayOn) applyXrayAll(false);
});

/* ============================================================
   15. 渲染 / 平滑动画循环
   ============================================================ */
function tick(now) {
  requestAnimationFrame(tick);

  const dt = Math.min(Math.max((now - lastTime) / 1000, 0), 0.05);
  lastTime = now;

  if (mode === 'align') {
    const diff = imgRotTarget - imgRot;
    if (Math.abs(diff) > 0.0005) {
      const k = 1 - Math.exp(-dt * 8);
      imgRot += diff * k;
      if (Math.abs(imgRotTarget - imgRot) < 0.0005) imgRot = imgRotTarget;
      syncAlignSliders();
      drawAlign();
    }
    return;
  }

  if (mode !== 'three' || !renderer) return;

  // 每个盒子的折叠各自独立向目标值平滑靠近
  const activeBox = getActiveBox();
  for (const box of boxes) {
    const diffFold = box.foldTarget - box.foldProgress;
    if (Math.abs(diffFold) > 0.0008) {
      const np = box.foldProgress + diffFold * Math.min(1, dt * 7.5);
      setFold(box, np);
      if (box === activeBox) syncFoldUI();
    } else if (box.foldProgress !== box.foldTarget) {
      setFold(box, box.foldTarget);
      if (box === activeBox) syncFoldUI();
    }
  }

  if (rotator && targetQuat) {
    const angleToTarget = rotator.quaternion.angleTo(targetQuat);
    if (angleToTarget > 0.0005) {
      const k = 1 - Math.exp(-dt * 7.5);
      rotator.quaternion.slerp(targetQuat, k);
      if (rotator.quaternion.angleTo(targetQuat) < 0.0005) {
        rotator.quaternion.copy(targetQuat);
      }
    }
  }

  updateCentering();
  controls.update();

  const activeNow = getActiveBox();
  const foldedNow = activeNow
    && Math.abs(activeNow.foldProgress - 1) < 0.002
    && Math.abs(activeNow.foldTarget - 1) < 0.002;
  updateViewAxesUI((isCanonicalThreeView() && foldedNow
    && rotator.quaternion.angleTo(targetQuat) < 0.0008) ? foldedFaceCount() : 0);
  renderer.render(scene, camera);
}

/* ============================================================
   16. 类型面板折叠、视口高度、初始化
   ============================================================ */
const TYPE_PANEL_KEY = 'fenbi.cube.typePanelCollapsed';

function applyTypePanelCollapsed(collapsed, persist = true) {
  if (!typePanel || !btnToggleTypes) return;
  typePanel.classList.toggle('collapsed', collapsed);
  btnToggleTypes.setAttribute('aria-expanded', String(!collapsed));
  btnToggleTypes.textContent = collapsed ? '展开' : '收起';
  btnToggleTypes.title = collapsed ? '展开展开图类型' : '收起展开图类型';
  if (persist) {
    try { localStorage.setItem(TYPE_PANEL_KEY, collapsed ? '1' : '0'); } catch (_) {}
  }
}

function readTypePanelCollapsed() {
  try { return localStorage.getItem(TYPE_PANEL_KEY) === '1'; } catch (_) { return false; }
}

btnToggleTypes.addEventListener('click', () => {
  applyTypePanelCollapsed(!typePanel.classList.contains('collapsed'));
});

let appHeightRaf = 0;
function applyAppHeight() {
  const vv = window.visualViewport;
  const h = Math.round((vv && vv.height) || window.innerHeight
    || document.documentElement.clientHeight || 0);
  if (h > 0) document.documentElement.style.setProperty('--app-height', h + 'px');
}

function scheduleAppHeight() {
  if (appHeightRaf) return;
  appHeightRaf = requestAnimationFrame(() => {
    appHeightRaf = 0;
    applyAppHeight();
  });
}

applyTypePanelCollapsed(readTypePanelCollapsed(), false);

xrayOpacity = Math.max(0, Math.min(1, (+xrayOpacitySlider.value || 45) / 100));
xrayOpacitySlider.disabled = !xrayOn;

renderProfileChips();
renderTypeGrid();
syncResponsive();
updateHandles();
syncAlignSliders();
syncFoldUI();
updateBoxUI();
applyAppHeight();
scheduleAppHeight();

window.addEventListener('resize', () => {
  syncResponsive();
  updateAlignCanvasSize();
  if (mode === 'three') {
    threeLastW = 0;
    threeLastH = 0;
    onThreeResize();
  }
  scheduleAppHeight();
});
window.addEventListener('orientationchange', scheduleAppHeight);
if (window.visualViewport) {
  window.visualViewport.addEventListener('resize', scheduleAppHeight);
  window.visualViewport.addEventListener('scroll', scheduleAppHeight);
}

requestAnimationFrame(() => {
  updateAlignCanvasSize();
  drawAlign();
});

requestAnimationFrame(tick);
})().catch((err) => {
  console.error('[FoxBili 六面体] 初始化失败：', err);
});
