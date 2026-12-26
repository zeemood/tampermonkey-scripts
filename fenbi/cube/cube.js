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
    computeCubeLayout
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

const draftBannerEl    = document.getElementById('draft-banner');
const btnBackScene     = document.getElementById('btn-back-scene');
const alignEmptyText   = document.getElementById('align-empty-text');

const btnRotUp      = document.getElementById('btn-rot-up');
const btnRotDown    = document.getElementById('btn-rot-down');
const btnRotLeft    = document.getElementById('btn-rot-left');
const btnRotRight   = document.getElementById('btn-rot-right');

const chkXray        = document.getElementById('chk-xray');
const xrayOpacitySlider = document.getElementById('xray-opacity');
const xrayOpacityVal = document.getElementById('xray-opacity-val');
const boxCountEl     = document.getElementById('box-count');
const boxInfoEl      = document.getElementById('box-info');
const btnAddCube     = document.getElementById('btn-add-cube');
const btnRealignSelected = document.getElementById('btn-realign-selected');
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
let draftBoxId = null;   // null = 新草稿（第 boxes.length + 1 个）；数字 = 重新对齐已有盒
let edgeMarksVisible = true;
const GRID_ANCHOR_HIT = 22;
const GRID_ANCHOR_MARGIN = 16;
let recognizeToken = 0;

const SCALE_MIN = 0.01;
const SCALE_MAX = 100;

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
  if (mode !== 'align') return;
  const rect = alignView.getBoundingClientRect();
  const cw = Math.max(100, rect.width);
  const ch = Math.max(100, rect.height);
  if (Math.abs(cw - canvasW) < 1 && Math.abs(ch - canvasH) < 1) return;

  const oldCell = lastCellSize;
  canvasW = cw;
  canvasH = ch;
  clampGridOffset();

  if (selectedType && oldCell) {
    const layout = computeGridLayout(selectedType.cells, canvasW, canvasH);
    if (layout.cellSize > 0) {
      const ratio = layout.cellSize / oldCell;
      gridOffX *= ratio;
      gridOffY *= ratio;
      clampGridOffset();
      if (img) {
        imgScale = Math.max(SCALE_MIN, Math.min(SCALE_MAX, imgScale * ratio));
        imgX *= ratio;
        imgY *= ratio;
        syncAlignSliders();
      }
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

edgeMarkToggle.addEventListener('change', () => {
  edgeMarksVisible = !!edgeMarkToggle.checked;
  applyEdgeMarksAll();
  drawAlign();
});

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
  // 在 3D 场景中直接选图时，先进入“待添加第 n 个”的新草稿，已有六面体保持不动。
  if (mode === 'three') beginNewDraft();
  const url = URL.createObjectURL(blob);
  const image = new Image();
  image.onload = () => {
    onNewImageReady(image);
    URL.revokeObjectURL(url);
  };
  image.onerror = () => {
    URL.revokeObjectURL(url);
    setRecognizeStatus('fail', '图片加载失败，请重新选择。');
  };
  image.src = url;
}

function onNewImageReady(image) {
  img = image;
  // 同一新草稿里换图也回到画面中心；重新对齐已有盒时保留用户调好的网格位置。
  if (draftBoxId === null) {
    gridOffX = 0;
    gridOffY = 0;
  }
  resetImageTransform();
  recognizeAndAlign();
  updateDraftChrome();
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
  if (mode === 'three') beginNewDraft();
  const type = selectedType;
  const image = await generateSampleImage(type.cells);
  if (mode !== 'align') return;
  img = image;
  selectedType = type;
  if (draftBoxId === null) {
    gridOffX = 0;
    gridOffY = 0;
  }
  hideRecognizeStatus();
  autoFitToGrid();
  updateDraftChrome();
});

/* ============================================================
   9b. 草稿工作台（新草稿 / 重新对齐所选 / 取消）
   ============================================================ */
function updateDraftChrome() {
  const editing = draftBoxId === null ? null : (boxes.find(b => b.id === draftBoxId) || null);
  if (editing) {
    draftBannerEl.textContent = `重新对齐 #${editing.id}：调整后点“保存对齐并更新所选”。`;
    btnGenerate.textContent = '保存对齐并更新所选';
    alignEmptyText.textContent = '正在重新对齐所选六面体，请稍候…';
  } else {
    draftBannerEl.textContent = `待添加第 ${boxes.length + 1} 个六面体：选择展开图后自动识别，也可在下方列表手动选择类型。`;
    btnGenerate.textContent = '生成并加入场景';
    alignEmptyText.textContent = '请选择或上传图片，也可使用示例图';
  }
  btnGenerate.disabled = !img || !selectedType;
  btnBackScene.disabled = editing ? false : boxes.length === 0;
}

function resetDraftGlobals() {
  img = null;
  imgX = 0;
  imgY = 0;
  imgRot = 0;
  imgRotTarget = 0;
  imgScale = 1;
  gridOffX = 0;
  gridOffY = 0;
  lastCellSize = 0;
}

function beginNewDraft() {
  hideRecognizeStatus();
  if (mode !== 'align') showAlignView();
  draftBoxId = null;
  resetDraftGlobals();
  fileInput.value = '';
  clampGridOffset();
  syncAlignSliders();
  drawAlign();
  updateDraftChrome();
}

function captureDraftAlignment() {
  // 截图/贴图用最终朝向，避免在旋转动画途中生成立即出现偏移。
  imgRot = imgRotTarget;
  clampGridOffset();
  const layout = computeGridLayout(selectedType.cells, canvasW, canvasH);
  return {
    image: img,
    type: selectedType,
    state: {
      imgX,
      imgY,
      imgScale,
      imgRot: normDeg(imgRot) * DEG,
      gridOffX,
      gridOffY,
      cellSize: layout.cellSize
    }
  };
}

function applyAlignState(type, state) {
  selectedType = type;
  const layout = computeGridLayout(selectedType.cells, canvasW, canvasH);
  const oldCell = state.cellSize > 0 ? state.cellSize : layout.cellSize;
  const ratio = layout.cellSize / oldCell;
  img = state.image;
  imgX = state.imgX * ratio;
  imgY = state.imgY * ratio;
  imgScale = Math.max(SCALE_MIN, Math.min(SCALE_MAX, state.imgScale * ratio));
  imgRot = state.imgRot;
  imgRotTarget = state.imgRot;
  gridOffX = state.gridOffX * ratio;
  gridOffY = state.gridOffY * ratio;
  lastCellSize = layout.cellSize;
  clampGridOffset();
  syncAlignSliders();
  drawAlign();
  updateDraftChrome();
}

function editActiveBox() {
  if (mode !== 'three') return;
  const box = getActiveBox();
  if (!box || !box.align) return;
  hideRecognizeStatus();
  showAlignView();
  draftBoxId = box.id;
  selectedType = box.align.type;
  clearTypeFiltersForRecognition();
  setActiveChip('');
  renderTypeGrid();
  // state 里只存几何参数，原图单独存在 align.image；恢复草稿时两者一起传回。
  applyAlignState(selectedType, Object.assign({ image: box.align.image }, box.align.state));
}

function cancelDraft() {
  if (mode !== 'align') return;
  hideRecognizeStatus();
  draftBoxId = null;
  resetDraftGlobals();
  fileInput.value = '';
  if (boxes.length > 0) {
    enterThreeMode(false);
    return;
  }
  syncAlignSliders();
  drawAlign();
  updateDraftChrome();
}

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
let boxes = [];
let activeBoxId = null;
let nextBoxId = 1;
let lastTime = performance.now();
let threeLastW = 0, threeLastH = 0;
const MAX_BOXES = 24;
let xrayOn = false;
let xrayOpacity = 0.45;

// 初始三面机位：从右上前方看向原点，+Y 为屏幕上方。
const CANONICAL_VIEW_DIR = new THREE.Vector3(0.62, 0.52, 1.0).normalize();
const CANONICAL_CAMERA_DISTANCE = 7.6;

const raycaster = new THREE.Raycaster();
const pointerNdc = new THREE.Vector2();
const _centerWp = new THREE.Vector3();
const _flipAxis = new THREE.Vector3();
const _flipQuat = new THREE.Quaternion();
let blankPointer = null;

/* ---------- 共享的 3D 贴合边标记资源 ---------- */
let glueBandGeo = null, glueBadgeGeo = null;
const glueBandMaterialCache = new Map();
const glueBadgeMaterialCache = new Map();

function getGlueBandGeometry() {
  if (!glueBandGeo) {
    glueBandGeo = new THREE.PlaneGeometry(S * 0.76, S * 0.045);
    glueBandGeo.userData.shared = true;
  }
  return glueBandGeo;
}

function getGlueBadgeGeometry() {
  if (!glueBadgeGeo) {
    glueBadgeGeo = new THREE.PlaneGeometry(S * 0.2, S * 0.2);
    glueBadgeGeo.userData.shared = true;
  }
  return glueBadgeGeo;
}

function getGlueBandMaterial(pair) {
  let m = glueBandMaterialCache.get(pair);
  if (!m) {
    const color = GLUE_COLORS[(pair - 1) % GLUE_COLORS.length];
    m = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.95,
      side: THREE.DoubleSide,
      depthWrite: false,
      toneMapped: false
    });
    m.userData.shared = true;
    glueBandMaterialCache.set(pair, m);
  }
  return m;
}

function getGlueBadgeMaterial(pair) {
  let m = glueBadgeMaterialCache.get(pair);
  if (m) return m;
  const color = GLUE_COLORS[(pair - 1) % GLUE_COLORS.length];
  const cv = document.createElement('canvas');
  cv.width = cv.height = 128;
  const c = cv.getContext('2d');
  c.clearRect(0, 0, 128, 128);
  c.beginPath();
  c.arc(64, 64, 51, 0, Math.PI * 2);
  c.fillStyle = 'rgba(255,255,255,0.97)';
  c.fill();
  c.lineWidth = 10;
  c.strokeStyle = color;
  c.stroke();
  c.fillStyle = color;
  c.font = '800 72px -apple-system, "Segoe UI", sans-serif';
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.fillText(String(pair), 64, 69);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  tex.userData.shared = true;
  m = new THREE.MeshBasicMaterial({
    map: tex,
    transparent: true,
    side: THREE.DoubleSide,
    depthWrite: false,
    toneMapped: false
  });
  m.userData.shared = true;
  glueBadgeMaterialCache.set(pair, m);
  return m;
}

/* 在一张贴图面的局部坐标（-S/2..S/2）里，为该面外露的贴合边加上彩带与数字牌。 */
function createGlueMarkersForCell(col, row, edges) {
  const group = new THREE.Group();
  group.name = 'glue-markers';
  for (const edge of edges) {
    const pair = edge.pair;
    const band = new THREE.Mesh(getGlueBandGeometry(), getGlueBandMaterial(pair));
    const badge = new THREE.Mesh(getGlueBadgeGeometry(), getGlueBadgeMaterial(pair));
    band.renderOrder = 4;
    badge.renderOrder = 5;
    if (edge.side === 'right') {
      band.position.set(S / 2 - S * 0.055, 0, 0);
      band.rotation.z = Math.PI / 2;
      badge.position.set(S / 2 - S * 0.14, 0, 0);
    } else if (edge.side === 'left') {
      band.position.set(-S / 2 + S * 0.055, 0, 0);
      band.rotation.z = Math.PI / 2;
      badge.position.set(-S / 2 + S * 0.14, 0, 0);
    } else if (edge.side === 'up') {
      band.position.set(0, S / 2 - S * 0.055, 0);
      badge.position.set(0, S / 2 - S * 0.14, 0);
    } else {
      band.position.set(0, -S / 2 + S * 0.055, 0);
      badge.position.set(0, -S / 2 + S * 0.14, 0);
    }
    band.position.z = 0.006;
    badge.position.z = 0.007;
    group.add(band);
    group.add(badge);
  }
  return group;
}

/* ---------- 面网格 / 销毁 ---------- */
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
  // 只把纸面本身当作点选目标，避免点到彩色数字牌时选不中盒子。
  grp.userData.hitMeshes = [front, back];
  grp.add(front);
  grp.add(back);
  grp.add(edges);
  return grp;
}

/* 标记几何/材质/数字纹理是所有盒子共享的，不能随单个盒子销毁。 */
function disposeObject(obj) {
  obj.traverse(o => {
    if (o.geometry && !o.geometry.userData.shared) o.geometry.dispose();
    if (o.material) {
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      for (const m of mats) {
        if (m.userData && m.userData.shared) continue;
        m.dispose();
      }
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
  camera.position.copy(CANONICAL_VIEW_DIR).multiplyScalar(CANONICAL_CAMERA_DISTANCE);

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

  camera.lookAt(0, 0, 0);
  controls.update();
}

/* ---------- 透明显示 / 贴合边标记显隐 ---------- */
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

function applyEdgeMarksToBox(box) {
  for (const g of box.markerGroups) g.visible = edgeMarksVisible;
}

function applyEdgeMarksAll() {
  for (const box of boxes) applyEdgeMarksToBox(box);
}

/* ---------- 六面体的创建 / 重建 / 选中 / 同平面布局 ---------- */
function createBox({ cells, textures, align, foldProgress = 0, foldTarget = foldProgress }) {
  const id = nextBoxId++;
  const box = {
    id,
    cells: cells.map(([c, r]) => [c, r]),
    textures,
    align,
    group: new THREE.Group(),
    foldRoot: new THREE.Group(),
    targetQuat: new THREE.Quaternion(),
    faceGroups: [],
    markerGroups: [],
    foldNodes: [],
    hitMeshes: [],
    materials: [],
    edgeMaterials: [],
    foldProgress: 0,
    foldTarget: 0
  };

  box.group.userData.boxId = id;
  box.group.add(box.foldRoot);
  scene.add(box.group);

  const { root, nodes } = buildFoldTree(box.cells);
  buildBoxContent(box, root, nodes, textures);
  setFold(box, Math.max(0, Math.min(1, foldProgress)));
  box.foldTarget = Math.max(0, Math.min(1, foldTarget));
  applyXrayToBox(box, true);
  applyEdgeMarksToBox(box);
  boxes.push(box);
  return box;
}

function buildBoxContent(box, rootNode, nodes, textures) {
  box.faceGroups = [];
  box.markerGroups = [];
  box.materials = [];
  box.edgeMaterials = [];
  box.hitMeshes = [];
  box.foldNodes = nodes;

  const glue = pairGlueEdges(box.cells);
  const edgesByCell = new Map();
  if (glue && glue.valid) {
    for (const edge of glue.edges) {
      const key = edge.col + ',' + edge.row;
      if (!edgesByCell.has(key)) edgesByCell.set(key, []);
      edgesByCell.get(key).push(edge);
    }
  }

  function buildNode(node) {
    const grp = new THREE.Group();
    const tex = textures.get(node.col + ',' + node.row);
    const mesh = createFaceMesh(tex);
    grp.add(mesh);
    box.hitMeshes.push(...mesh.userData.hitMeshes);

    box.faceGroups.push(grp);
    box.materials.push(...mesh.userData.faceMaterials);
    box.edgeMaterials.push(mesh.userData.edgeMaterial);
    node.group = grp;
    node.pivot = null;

    const edgeList = edgesByCell.get(node.col + ',' + node.row);
    if (edgeList && edgeList.length) {
      const frontMarkers = createGlueMarkersForCell(node.col, node.row, edgeList);
      grp.add(frontMarkers);
      const backMarkers = frontMarkers.clone(true);
      backMarkers.rotation.y = Math.PI;
      grp.add(backMarkers);
      box.markerGroups.push(frontMarkers, backMarkers);
    }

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

function rebuildBox(box, cells, textures) {
  const p = box.foldProgress;
  for (const child of [...box.foldRoot.children]) {
    box.foldRoot.remove(child);
    disposeObject(child);
  }
  for (const tex of box.textures.values()) tex.dispose();

  box.cells = cells.map(([c, r]) => [c, r]);
  box.textures = textures;
  const { root, nodes } = buildFoldTree(box.cells);
  buildBoxContent(box, root, nodes, textures);
  setFold(box, p);
  applyXrayToBox(box, true);
  applyEdgeMarksToBox(box);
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

  btnRotUp.disabled = !has;
  btnRotDown.disabled = !has;
  btnRotLeft.disabled = !has;
  btnRotRight.disabled = !has;
  btnRealignSelected.disabled = !has;
  btnBoxDelete.disabled = !has;
  btnAddCube.disabled = boxes.length >= MAX_BOXES;
  btnFitAll.disabled = boxes.length === 0;

  if (has) {
    const t = box.align && box.align.type;
    boxInfoEl.textContent = `已选 #${box.id}` + (t ? ` · 类型 #${t.idx}（${t.profile}）` : '');
  } else if (boxes.length > 0) {
    boxInfoEl.textContent = `共 ${boxes.length} 个六面体。点选一个即可单独翻转或控制折叠。`;
  } else {
    boxInfoEl.textContent = '还没有六面体。点“添加展开图”开始制作。';
  }
}

function selectBox(id) {
  const box = id === null || id === undefined ? null : (boxes.find(b => b.id === id) || null);
  bindActiveBox(box);
  updateSelectionHighlight();
  syncFoldUI();
  updateBoxUI();
}

function layoutBoxes() {
  // 场景间距要容纳未折叠的展开图（最大 5×5 格），否则多张网面会互相遮挡；核心默认间距 1.55 不变。
  const layout = computeCubeLayout(boxes.length, S * 5.4);
  for (let i = 0; i < boxes.length; i++) {
    boxes[i].group.position.set(layout[i].x, 0, layout[i].z);
  }
}

function deleteActiveBox() {
  const box = getActiveBox();
  if (!box) return;
  const idx = boxes.indexOf(box);
  scene.remove(box.group);
  disposeObject(box.group);
  for (const tex of box.textures.values()) tex.dispose();
  boxes.splice(idx, 1);
  layoutBoxes();

  if (boxes.length === 0) {
    selectBox(null);
    return;
  }
  selectBox(boxes[Math.min(idx, boxes.length - 1)].id);
  fitAllBoxes();
}

function fitAllBoxes() {
  if (!boxes.length || !camera || !controls) return;
  updateCentering();
  scene.updateMatrixWorld(true);
  const bounds = new THREE.Box3();
  for (const box of boxes) bounds.expandByObject(box.group);
  if (bounds.isEmpty()) return;

  const sphere = bounds.getBoundingSphere(new THREE.Sphere());
  const vFov = camera.fov * DEG;

  // 桌面端右侧控制栏浮在画布上方；把它遮住的右侧宽度从“可见画布”里扣掉，
  // 否则排开后的末个六面体会被面板挡住。移动端侧栏默认是抽屉，不参与计算。
  const viewW = Math.max(1, threeView.clientWidth);
  const viewH = Math.max(1, threeView.clientHeight);
  const panelOpen = sidebarRight && !sidebarRight.classList.contains('collapsed') && !isMobile();
  let safeW = viewW;
  if (panelOpen) {
    const stageRect = threeView.getBoundingClientRect();
    const panelRect = sidebarRight.getBoundingClientRect();
    const covered = Math.max(0, stageRect.right - panelRect.left);
    if (covered > 0 && covered < viewW * 0.6) safeW = Math.max(viewW * 0.4, viewW - covered - 12);
  }
  const safeAspect = Math.max(0.01, safeW / viewH);
  const hFov = 2 * Math.atan(Math.tan(vFov / 2) * safeAspect);
  const distV = sphere.radius / Math.sin(vFov / 2);
  const distH = sphere.radius / Math.sin(hFov / 2);
  const distance = Math.max(distV, distH) * 1.08;

  const dir = camera.position.clone().sub(controls.target);
  if (dir.lengthSq() < 1e-8) dir.copy(CANONICAL_VIEW_DIR);
  dir.normalize();

  controls.target.copy(sphere.center);
  camera.position.copy(sphere.center).addScaledVector(dir, distance);
  controls.maxDistance = Math.max(22, distance * 1.35);
  camera.far = Math.max(120, distance + sphere.radius + 20);
  camera.updateProjectionMatrix();

  // 把画面主体平移到“左栏与右栏之间可见区域”的水平中心。
  const shiftPx = (viewW - safeW) / 2;
  camera.lookAt(controls.target);
  camera.updateMatrixWorld(true);
  if (shiftPx > 0.5) {
    const right = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0);
    const shiftWorld = (2 * shiftPx / viewW) * distance * Math.tan(vFov / 2) * camera.aspect;
    controls.target.addScaledVector(right, shiftWorld);
    camera.position.addScaledVector(right, shiftWorld);
    camera.lookAt(controls.target);
  }
  controls.update();
}

/* 每个盒子各自以六个面的当前平均位置为中心；盒子的独立翻转与折叠都不会把它带离自己的格子。 */
function updateCentering() {
  if (!scene || boxes.length === 0) return;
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
   13. 模式切换 / 提交草稿
   ============================================================ */
function resetOrbitToCanonicalView() {
  if (!controls || !camera) return;
  // 先关闭阻尼并 update，清掉拖拽残留的 sphericalDelta；摆好机位后再恢复阻尼。
  const damping = controls.enableDamping;
  controls.enableDamping = false;
  controls.update();
  camera.position.copy(CANONICAL_VIEW_DIR).multiplyScalar(CANONICAL_CAMERA_DISTANCE);
  controls.target.set(0, 0, 0);
  controls.maxDistance = 22;
  camera.far = 120;
  camera.updateProjectionMatrix();
  camera.up.set(0, 1, 0);
  camera.lookAt(controls.target);
  controls.update();
  controls.enableDamping = damping;
}

function enterThreeMode(resetCamera = false) {
  mode = 'three';
  blankPointer = null;
  alignView.style.display = 'none';
  threeView.style.display = 'block';
  alignControls.style.display = 'none';
  threeControls.style.display = 'block';

  threeLastW = 0;
  threeLastH = 0;
  onThreeResize();

  if (resetCamera) resetOrbitToCanonicalView();
  if (controls) controls.enabled = true;
  syncFoldUI();
  updateBoxUI();
  updateSelectionHighlight();

  if (isMobile()) closeDrawers();
}

function showAlignView() {
  mode = 'align';
  blankPointer = null;
  alignView.style.display = 'block';
  threeView.style.display = 'none';
  alignControls.style.display = 'block';
  threeControls.style.display = 'none';
  updateAlignCanvasSize();
  drawAlign();
  if (isMobile()) closeDrawers();
}

function buildCurrentTextures(type) {
  clampGridOffset();
  const layout = computeGridLayout(type.cells, canvasW, canvasH);
  const textures = new Map();
  for (const [c, r] of type.cells) {
    const x = layout.originX + c * layout.cellSize;
    const y = layout.originY + r * layout.cellSize;
    const tex = makeTextureFromImage(img, { x, y, size: layout.cellSize });
    textures.set(c + ',' + r, tex);
  }
  return textures;
}

function generate3D() {
  if (!img || !selectedType) {
    alert('请先上传图片或使用示例图，并选择展开图类型');
    return;
  }
  const editingBox = draftBoxId === null ? null : (boxes.find(b => b.id === draftBoxId) || null);
  if (!editingBox && boxes.length >= MAX_BOXES) {
    alert('最多只能放置 ' + MAX_BOXES + ' 个六面体');
    return;
  }

  clampGridOffset();
  imgRot = imgRotTarget;
  const type = selectedType;
  const layout = computeGridLayout(type.cells, canvasW, canvasH);
  if (layout.cellSize <= 0) return;

  const textures = buildCurrentTextures(type);
  const align = captureDraftAlignment();
  draftBoxId = null;

  if (editingBox) {
    rebuildBox(editingBox, type.cells, textures);
    editingBox.align = align;
    selectBox(editingBox.id);
    enterThreeMode(false);
    updateCentering();
    updateDraftChrome();
    return;
  }

  initThree();
  const wasEmpty = boxes.length === 0;
  const box = createBox({ cells: type.cells, textures, align });
  layoutBoxes();
  selectBox(box.id);
  enterThreeMode(wasEmpty);
  fitAllBoxes();
  updateDraftChrome();
}

/* ============================================================
   14. 3D 交互：点选六面体、单独翻转
   ============================================================ */
function updatePointerRay(clientX, clientY) {
  const dom = renderer.domElement;
  const rect = dom.getBoundingClientRect();
  pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
  pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
  camera.updateMatrixWorld();
  raycaster.setFromCamera(pointerNdc, camera);
}

function pickBoxAt(clientX, clientY) {
  if (!renderer || !camera) return null;
  updatePointerRay(clientX, clientY);
  const targets = [];
  for (const b of boxes) targets.push(...b.hitMeshes);
  if (!targets.length) return null;
  const hits = raycaster.intersectObjects(targets, false);
  for (const hit of hits) {
    let o = hit.object;
    while (o && o.userData.boxId === undefined) o = o.parent;
    if (o) return boxes.find(b => b.id === o.userData.boxId) || null;
  }
  return null;
}

function onThreePointerDown(e) {
  if (mode !== 'three' || !camera) return;
  if (e.pointerType === 'mouse' && e.button !== 0) return;
  const box = pickBoxAt(e.clientX, e.clientY);
  if (!box) {
    blankPointer = { pointerId: e.pointerId, x: e.clientX, y: e.clientY };
    return;
  }
  // 命中六面体：只负责选中，不让 OrbitControls 在同一按下的拖动里旋转镜头。
  e.stopPropagation();
  selectBox(box.id);
}

function onThreePointerUp(e) {
  if (mode !== 'three' || !blankPointer) return;
  if (e.pointerId !== blankPointer.pointerId) return;
  const moved = Math.hypot(e.clientX - blankPointer.x, e.clientY - blankPointer.y);
  const isUp = e.type === 'pointerup';
  blankPointer = null;
  if (isUp && moved <= 5) selectBox(null);
}

threeView.addEventListener('pointerdown', onThreePointerDown, true);
window.addEventListener('pointerup', onThreePointerUp);
window.addEventListener('pointercancel', onThreePointerUp);

function getScreenAxis(kind) {
  if (kind === 'right') _flipAxis.set(1, 0, 0).applyQuaternion(camera.quaternion);
  else _flipAxis.set(0, 1, 0).applyQuaternion(camera.quaternion);
  return _flipAxis.normalize();
}

/**
 * 以当前屏幕方向翻转所选六面体：
 * - 上/下：绕屏幕向右轴，上翻 -90°、下翻 +90°（正面朝屏幕上方/下方滚过去）
 * - 右/左：绕屏幕向上轴，右翻 +90°、左翻 -90°
 * 四元数左乘，镜头与其它盒子的姿态完全不变。
 */
function flipActiveBox(direction) {
  const box = getActiveBox();
  if (!box || !camera) return;
  let angle = 0;
  if (direction === 'right') {
    _flipQuat.setFromAxisAngle(getScreenAxis('up'), Math.PI / 2);
    angle = 1;
  } else if (direction === 'left') {
    _flipQuat.setFromAxisAngle(getScreenAxis('up'), -Math.PI / 2);
    angle = 1;
  } else if (direction === 'up') {
    _flipQuat.setFromAxisAngle(getScreenAxis('right'), -Math.PI / 2);
    angle = 1;
  } else if (direction === 'down') {
    _flipQuat.setFromAxisAngle(getScreenAxis('right'), Math.PI / 2);
    angle = 1;
  }
  if (!angle) return;
  box.targetQuat.premultiply(_flipQuat).normalize();
}

/* ============================================================
   15. 3D 控制区事件
   ============================================================ */
btnRotUp.addEventListener('click', () => flipActiveBox('up'));
btnRotDown.addEventListener('click', () => flipActiveBox('down'));
btnRotLeft.addEventListener('click', () => flipActiveBox('left'));
btnRotRight.addEventListener('click', () => flipActiveBox('right'));

btnAddCube.addEventListener('click', beginNewDraft);
btnRealignSelected.addEventListener('click', editActiveBox);
btnBackScene.addEventListener('click', cancelDraft);
btnBoxDelete.addEventListener('click', deleteActiveBox);
btnFitAll.addEventListener('click', fitAllBoxes);
btnGenerate.addEventListener('click', generate3D);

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
   16. 渲染 / 平滑动画循环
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

  // 每个盒子的折叠与翻转各自独立地平滑靠近自己的目标值。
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

    const angleToTarget = box.group.quaternion.angleTo(box.targetQuat);
    if (angleToTarget > 0.0005) {
      const k = 1 - Math.exp(-dt * 7.5);
      box.group.quaternion.slerp(box.targetQuat, k);
      if (box.group.quaternion.angleTo(box.targetQuat) < 0.0005) {
        box.group.quaternion.copy(box.targetQuat);
      }
    } else if (!box.group.quaternion.equals(box.targetQuat)) {
      box.group.quaternion.copy(box.targetQuat);
    }
  }

  updateCentering();
  controls.update();
  renderer.render(scene, camera);
}

/* ============================================================
   17. 类型面板折叠、视口高度、初始化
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

edgeMarksVisible = !!edgeMarkToggle.checked;
xrayOpacity = Math.max(0, Math.min(1, (+xrayOpacitySlider.value || 45) / 100));
xrayOpacitySlider.disabled = !xrayOn;

renderProfileChips();
renderTypeGrid();
syncResponsive();
updateHandles();
syncAlignSliders();
syncFoldUI();
updateBoxUI();
updateDraftChrome();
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
