/*!
 * FoxBili 助手六面体模块
 * @author zeemood
 */
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

const DEG = Math.PI / 180;
const S = 1;

/* ============================================================
   1. 穷举全部正方体展开图
   ============================================================ */
function bbox(cells) {
  let minC = Infinity, maxC = -Infinity, minR = Infinity, maxR = -Infinity;
  for (const [c, r] of cells) {
    if (c < minC) minC = c;
    if (c > maxC) maxC = c;
    if (r < minR) minR = r;
    if (r > maxR) maxR = r;
  }
  return { minC, maxC, minR, maxR };
}

function normalizeCells(cells) {
  const { minC, minR } = bbox(cells);
  return cells
    .map(([c, r]) => [c - minC, r - minR])
    .sort((a, b) => a[1] - b[1] || a[0] - b[0]);
}

function getRowCounts(cells) {
  const { minR, maxR } = bbox(cells);
  const rows = [];
  for (let r = minR; r <= maxR; r++) {
    let cnt = 0;
    for (const [c, rr] of cells) if (rr === r) cnt++;
    rows.push(cnt);
  }
  return rows;
}

function vecRot(v, axis, angle) {
  const c = Math.cos(angle), s = Math.sin(angle);
  const dot = v.x * axis.x + v.y * axis.y + v.z * axis.z;
  const cross = {
    x: axis.y * v.z - axis.z * v.y,
    y: axis.z * v.x - axis.x * v.z,
    z: axis.x * v.y - axis.y * v.x
  };
  return {
    x: v.x * c + cross.x * s + axis.x * dot * (1 - c),
    y: v.y * c + cross.y * s + axis.y * dot * (1 - c),
    z: v.z * c + cross.z * s + axis.z * dot * (1 - c)
  };
}

function isCubeNet(cells) {
  const keyOf = (c, r) => c + ',' + r;
  const map = new Map();
  cells.forEach(([c, r]) => {
    map.set(keyOf(c, r), { col: c, row: r, children: [], parent: null, dir: null });
  });

  const root = map.get(keyOf(cells[0][0], cells[0][1]));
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

  const faces = [];
  const R0 = { x: 1, y: 0, z: 0 };
  const U0 = { x: 0, y: 1, z: 0 };
  const N0 = { x: 0, y: 0, z: 1 };

  function traverse(node, P, R, U, N) {
    faces.push({ P, N });

    for (const child of node.children) {
      let axis, angle, axisOffset, childOffset;

      if (child.dir === 'right') {
        axis = U;
        angle = Math.PI / 2;
        axisOffset = { x: R.x * 0.5, y: R.y * 0.5, z: R.z * 0.5 };
        childOffset = R;
      } else if (child.dir === 'left') {
        axis = U;
        angle = -Math.PI / 2;
        axisOffset = { x: -R.x * 0.5, y: -R.y * 0.5, z: -R.z * 0.5 };
        childOffset = { x: -R.x, y: -R.y, z: -R.z };
      } else if (child.dir === 'up') {
        axis = R;
        angle = -Math.PI / 2;
        axisOffset = { x: U.x * 0.5, y: U.y * 0.5, z: U.z * 0.5 };
        childOffset = U;
      } else {
        axis = R;
        angle = Math.PI / 2;
        axisOffset = { x: -U.x * 0.5, y: -U.y * 0.5, z: -U.z * 0.5 };
        childOffset = { x: -U.x, y: -U.y, z: -U.z };
      }

      const A = { x: P.x + axisOffset.x, y: P.y + axisOffset.y, z: P.z + axisOffset.z };
      const Pc0 = { x: P.x + childOffset.x, y: P.y + childOffset.y, z: P.z + childOffset.z };
      const d0 = { x: Pc0.x - A.x, y: Pc0.y - A.y, z: Pc0.z - A.z };
      const d1 = vecRot(d0, axis, angle);
      const Pc = { x: A.x + d1.x, y: A.y + d1.y, z: A.z + d1.z };

      const Rc = vecRot(R, axis, angle);
      const Uc = vecRot(U, axis, angle);
      const Nc = vecRot(N, axis, angle);

      traverse(child, Pc, Rc, Uc, Nc);
    }
  }

  traverse(root, { x: 0, y: 0, z: 0 }, R0, U0, N0);

  if (faces.length !== 6) return false;

  let C = { x: 0, y: 0, z: 0 };
  for (const f of faces) { C.x += f.P.x; C.y += f.P.y; C.z += f.P.z; }
  C.x /= 6; C.y /= 6; C.z /= 6;

  const eps = 1e-5;
  for (const f of faces) {
    const dx = f.P.x - C.x, dy = f.P.y - C.y, dz = f.P.z - C.z;
    const len = Math.sqrt(dx * dx + dy * dy + dz * dz);
    if (Math.abs(len - 0.5) > eps) return false;
    const dot = (dx * f.N.x + dy * f.N.y + dz * f.N.z) / len;
    if (Math.abs(dot - 1) > eps) return false;
  }
  return true;
}

function generateAllCubeNets() {
  const dirs = [[1, 0], [-1, 0], [0, -1], [0, 1]];
  const seenMid = new Set();
  const seenFinal = new Set();
  const results = [];

  function dfs(cells, set) {
    if (cells.length === 6) {
      const norm = normalizeCells(cells);
      const key = norm.map(p => p.join(',')).join('|');
      if (seenFinal.has(key)) return;
      seenFinal.add(key);
      if (isCubeNet(cells)) results.push(norm);
      return;
    }

    const cand = new Set();
    for (const [c, r] of cells) {
      for (const [dc, dr] of dirs) {
        const nc = c + dc, nr = r + dr;
        const k = nc + ',' + nr;
        if (!set.has(k)) cand.add(k);
      }
    }

    for (const k of cand) {
      const [nc, nr] = k.split(',').map(Number);
      const newCells = [...cells, [nc, nr]];
      const newSet = new Set(set);
      newSet.add(k);

      const norm = normalizeCells(newCells);
      const midKey = newCells.length + '|' + norm.map(p => p.join(',')).join('|');
      if (seenMid.has(midKey)) continue;
      seenMid.add(midKey);
      dfs(newCells, newSet);
    }
  }

  dfs([[0, 0]], new Set(['0,0']));

  results.sort((a, b) => {
    const ra = getRowCounts(a);
    const rb = getRowCounts(b);
    if (ra.length !== rb.length) return ra.length - rb.length;
    const sa = ra.join('-'), sb = rb.join('-');
    if (sa !== sb) return sa.localeCompare(sb, undefined, { numeric: true });

    const ba = bbox(a), bb = bbox(b);
    const wa = ba.maxC - ba.minC + 1, wb = bb.maxC - bb.minC + 1;
    if (wa !== wb) return wa - wb;
    const ha = ba.maxR - ba.minR + 1, hb = bb.maxR - bb.minR + 1;
    if (ha !== hb) return ha - hb;

    return a.map(p => p.join(',')).join('|').localeCompare(b.map(p => p.join(',')).join('|'));
  });

  return results;
}

const RAW_NETS = generateAllCubeNets();
const NET_TYPES = RAW_NETS.map((cells, i) => {
  const rows = getRowCounts(cells);
  const profile = rows.join('-');
  return {
    idx: i + 1,
    cells,
    rows,
    profile,
    label: profile,
    name: '类型 ' + (i + 1) + ' (' + profile + ')'
  };
});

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
const btnClipboard = document.getElementById('btn-clipboard');
const pasteHelper  = document.getElementById('paste-helper');
const pasteArea    = document.getElementById('paste-area');
const btnSample    = document.getElementById('btn-sample');
const btnAutofit   = document.getElementById('btn-autofit');
const btnGenerate  = document.getElementById('btn-generate');
const btnResetAlign= document.getElementById('btn-reset-align');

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
      selectedType = type;
      typeGrid.querySelectorAll('.type-item').forEach(el => el.classList.remove('active'));
      div.classList.add('active');
      lastCellSize = 0;
      drawAlign();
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
function computeGridLayout(cells, cw, ch) {
  const { minC, maxC, minR, maxR } = bbox(cells);
  const gridW = maxC - minC + 1;
  const gridH = maxR - minR + 1;
  const pad = 44;
  const cellSize = Math.min((cw - pad * 2) / gridW, (ch - pad * 2) / gridH);
  const totalW = gridW * cellSize;
  const totalH = gridH * cellSize;
  const originX = (cw - totalW) / 2 - minC * cellSize;
  const originY = (ch - totalH) / 2 - minR * cellSize;
  return { cellSize, originX, originY, totalW, totalH, gridW, gridH, minC, minR };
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
    const layout = computeGridLayout(selectedType.cells, canvasW, canvasH);
    lastCellSize = layout.cellSize;

    for (const [c, r] of selectedType.cells) {
      const x = layout.originX + c * layout.cellSize;
      const y = layout.originY + r * layout.cellSize;
      const size = layout.cellSize;

      ctx.fillStyle = 'rgba(0, 200, 255, 0.07)';
      ctx.fillRect(x, y, size, size);

      ctx.strokeStyle = 'rgba(255,255,255,0.95)';
      ctx.lineWidth = 4;
      ctx.strokeRect(x, y, size, size);

      ctx.strokeStyle = '#00b8d9';
      ctx.lineWidth = 2;
      ctx.strokeRect(x, y, size, size);
    }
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
let dragStartX = 0, dragStartY = 0, dragImgX = 0, dragImgY = 0;
let pinchStartDist = 0;
let pinchStartScale = 1;

function pointerDist() {
  const arr = [...pointers.values()];
  if (arr.length < 2) return 0;
  return Math.hypot(arr[0].x - arr[1].x, arr[0].y - arr[1].y);
}

canvas.addEventListener('pointerdown', (e) => {
  if (!img || mode !== 'align') return;
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  canvas.setPointerCapture(e.pointerId);

  if (pointers.size === 1) {
    dragging = true;
    dragStartX = e.clientX;
    dragStartY = e.clientY;
    dragImgX = imgX;
    dragImgY = imgY;
  } else if (pointers.size === 2) {
    dragging = false;
    pinchStartDist = pointerDist();
    pinchStartScale = imgScale;
  }
});

canvas.addEventListener('pointermove', (e) => {
  if (!pointers.has(e.pointerId)) return;
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

  if (pointers.size === 2) {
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

  if (pointers.size === 1 && dragging) {
    imgX = dragImgX + (e.clientX - dragStartX);
    imgY = dragImgY + (e.clientY - dragStartY);
    drawAlign();
  }
});

function endPointer(e) {
  pointers.delete(e.pointerId);
  try { canvas.releasePointerCapture(e.pointerId); } catch (_) {}

  if (pointers.size < 2) pinchStartDist = 0;
  dragging = false;
}

canvas.addEventListener('pointerup', endPointer);
canvas.addEventListener('pointercancel', endPointer);
canvas.addEventListener('pointerleave', (e) => {
  if (e.pointerType === 'mouse' && e.buttons === 0) endPointer(e);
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
  const layout = computeGridLayout(selectedType.cells, canvasW, canvasH);
  const fit = Math.min(layout.totalW / img.width, layout.totalH / img.height);
  imgScale = Math.max(SCALE_MIN, Math.min(SCALE_MAX, fit));
  imgX = 0;
  imgY = 0;
  imgRot = 0;
  imgRotTarget = 0;
  syncAlignSliders();
  drawAlign();
}

function loadImageFromBlob(blob) {
  if (!blob) return;
  const url = URL.createObjectURL(blob);
  const image = new Image();
  image.onload = () => {
    img = image;
    resetImageTransform();
    URL.revokeObjectURL(url);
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

function extractImageFromClipboardData(cd) {
  if (!cd) return null;
  const items = cd.items || [];
  for (const item of items) {
    if (item.type && item.type.startsWith('image/')) {
      const file = item.getAsFile();
      if (file) return file;
    }
  }
  if (cd.files) {
    for (const f of cd.files) {
      if (f.type && f.type.startsWith('image/')) return f;
    }
  }
  return null;
}

window.addEventListener('paste', (e) => {
  if (e.target === pasteArea) return;
  const file = extractImageFromClipboardData(e.clipboardData);
  if (file) {
    e.preventDefault();
    loadImageFromFile(file);
    pasteHelper.classList.remove('show');
  }
});

pasteArea.addEventListener('paste', (e) => {
  const file = extractImageFromClipboardData(e.clipboardData);
  if (file) {
    e.preventDefault();
    loadImageFromFile(file);
    pasteHelper.classList.remove('show');
  }
});

btnClipboard.addEventListener('click', async () => {
  try {
    if (navigator.clipboard && navigator.clipboard.read) {
      const items = await navigator.clipboard.read();
      for (const item of items) {
        const imageType = item.types.find(t => t.startsWith('image/'));
        if (imageType) {
          const blob = await item.getType(imageType);
          loadImageFromBlob(blob);
          pasteHelper.classList.remove('show');
          return;
        }
      }
    }
    pasteHelper.classList.add('show');
    pasteArea.focus();
  } catch (err) {
    pasteHelper.classList.add('show');
    pasteArea.focus();
  }
});

btnAutofit.addEventListener('click', () => {
  if (!img) { alert('请先上传图片、读取剪贴板或使用示例图'); return; }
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
let rotator, foldRoot;
let faceGroups = [];
let foldNodes = [];
let foldProgress = 0;
let foldTarget = 0;
let lastTime = performance.now();
let threeLastW = 0, threeLastH = 0;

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
}

function buildScene(rootNode, nodes, textures) {
  while (rotator.children.length) {
    const c = rotator.children[0];
    rotator.remove(c);
    disposeObject(c);
  }
  faceGroups = [];
  foldNodes = nodes;

  foldRoot = new THREE.Group();
  rotator.add(foldRoot);

  function buildNode(node) {
    const grp = new THREE.Group();
    const tex = textures.get(node.col + ',' + node.row);
    const mesh = createFaceMesh(tex);
    grp.add(mesh);

    faceGroups.push(grp);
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
  foldRoot.add(rootGrp);

  setFold(0);
  foldProgress = 0;
  foldTarget = 0;
  syncFoldUI();
}

function setFold(p) {
  foldProgress = p;
  const angle = p * Math.PI * 0.5;

  for (const node of foldNodes) {
    if (!node.pivot) continue;
    switch (node.dir) {
      case 'right': node.pivot.rotation.y = angle; break;
      case 'left': node.pivot.rotation.y = -angle; break;
      case 'up': node.pivot.rotation.x = -angle; break;
      case 'down': node.pivot.rotation.x = angle; break;
    }
  }
}

function syncFoldUI() {
  const v = Math.round(foldProgress * 100);
  foldSlider.value = v;
  foldVal.textContent = v + '%';
}

function updateCentering() {
  if (!foldRoot || faceGroups.length === 0) return;

  foldRoot.position.set(0, 0, 0);
  scene.updateMatrixWorld(true);

  const avg = new THREE.Vector3();
  const wp = new THREE.Vector3();

  for (const g of faceGroups) {
    g.getWorldPosition(wp);
    rotator.worldToLocal(wp);
    avg.add(wp);
  }
  avg.divideScalar(faceGroups.length);

  foldRoot.position.copy(avg.negate());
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

function enterThreeMode() {
  mode = 'three';
  alignView.style.display = 'none';
  threeView.style.display = 'block';
  alignControls.style.display = 'none';
  threeControls.style.display = 'block';

  threeLastW = 0;
  threeLastH = 0;
  onThreeResize();

  viewRollSteps = 0;
  viewAxesReady = false;
  targetQuat.copy(CANONICAL_VIEW_QUAT);
  rotator.quaternion.copy(CANONICAL_VIEW_QUAT);

  controls.reset();
  camera.position.copy(CANONICAL_CAMERA_POS);
  controls.target.set(0, 0, 0);
  controls.update();
  updateViewAxesUI(0);

  foldProgress = 0;
  foldTarget = 0;
  setFold(0);
  syncFoldUI();

  if (isMobile()) closeDrawers();
}

function exitThreeMode() {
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
    alert('请先选择展开图类型，并上传图片/读取剪贴板（或使用示例图）');
    return;
  }

  const layout = computeGridLayout(selectedType.cells, canvasW, canvasH);
  if (layout.cellSize <= 0) return;

  const textures = new Map();
  for (const [c, r] of selectedType.cells) {
    const x = layout.originX + c * layout.cellSize;
    const y = layout.originY + r * layout.cellSize;
    const tex = makeTextureFromImage(img, { x, y, size: layout.cellSize });
    textures.set(c + ',' + r, tex);
  }

  const { root, nodes } = buildFoldTree(selectedType.cells);

  initThree();
  buildScene(root, nodes, textures);
  enterThreeMode();
}

/* ============================================================
   14. 3D 交互
   ============================================================ */
const CANONICAL_VIEW_QUAT = new THREE.Quaternion().setFromEuler(new THREE.Euler(35 * DEG, -45 * DEG, 0, 'XYZ'));
const CANONICAL_CAMERA_POS = new THREE.Vector3(0, 0, 7.6);
const WORLD_Z = new THREE.Vector3(0, 0, 1);
const IDENTITY_QUAT = new THREE.Quaternion();
let viewRollSteps = 0;
let viewAxesReady = false;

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
  // Zoom changes the camera distance; the three-face orientation only depends on
  // looking along -Z with an upright camera. Keep the zoom controls available.
  return Math.abs(camera.position.x) < 0.002 && Math.abs(camera.position.y) < 0.002
    && camera.position.z > 0.01
    && camera.quaternion.angleTo(IDENTITY_QUAT) < 0.002;
}

function updateViewAxesUI(visibleCount = 0) {
  if (!viewAxisHud || !axisStateEl) return;
  if (axisTriad) axisTriad.setAttribute('transform', `rotate(${-viewRollSteps * 90})`);
  const folded = Math.abs(foldProgress - 1) < 0.002 && Math.abs(foldTarget - 1) < 0.002;
  const settled = rotator && targetQuat && rotator.quaternion.angleTo(targetQuat) < 0.0008;
  const canonical = isCanonicalThreeView();
  const ready = mode === 'three' && folded && settled && canonical && visibleCount === 3;

  viewAxesReady = ready;
  dynamicRotButtons.forEach(button => { if (button) button.disabled = !ready; });
  viewAxisHud.classList.toggle('is-disabled', !ready);

  let caption = '等待折叠完成';
  let state = '仅三面视角可用';
  let tone = '';
  if (!folded) {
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
    state = `仅三面视角可用`;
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
  controls.reset();
  camera.position.copy(CANONICAL_CAMERA_POS);
  controls.target.set(0, 0, 0);
  controls.update();
  if (mode === 'three') markAxesBusy('正在回到正三面视角…');
}

/* 右转绕当前 Y 轴；上下翻转绕当前 Z 轴；↻/↺ 绕视线法线。 */
btnRotRight.addEventListener('click', () => rotateCubeWithViewAxis('y',  90));
btnRotLeft.addEventListener('click',  () => rotateCubeWithViewAxis('y', -90));
btnRotUp.addEventListener('click',    () => rotateCubeWithViewAxis('z',  90));
btnRotDown.addEventListener('click',  () => rotateCubeWithViewAxis('z', -90));
btnRotCWZ.addEventListener('click',   () => rotatePicture(-90));
btnRotCCWZ.addEventListener('click',  () => rotatePicture( 90));
btnRotCorrect.addEventListener('click', () => returnToThreeFaceView());

foldSlider.addEventListener('input', () => {
  const v = +foldSlider.value / 100;
  foldProgress = v;
  foldTarget = v;
  setFold(v);
  foldVal.textContent = Math.round(v * 100) + '%';
});

btnUnfold.addEventListener('click', () => { foldTarget = 0; });
btnFold.addEventListener('click', () => { foldTarget = 1; });

btnBackAlign.addEventListener('click', () => exitThreeMode());

btnReselect.addEventListener('click', () => {
  exitThreeMode();
  img = null;
  fileInput.value = '';
  imgX = 0; imgY = 0; imgRot = 0; imgRotTarget = 0; imgScale = 1;
  pasteHelper.classList.remove('show');
  syncAlignSliders();
  drawAlign();
});

btnGenerate.addEventListener('click', generate3D);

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

  const diffFold = foldTarget - foldProgress;
  if (Math.abs(diffFold) > 0.0008) {
    const np = foldProgress + diffFold * Math.min(1, dt * 7.5);
    setFold(np);
    syncFoldUI();
  } else if (foldProgress !== foldTarget) {
    setFold(foldTarget);
    syncFoldUI();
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
  updateViewAxesUI((isCanonicalThreeView() && Math.abs(foldProgress - 1) < 0.002
    && Math.abs(foldTarget - 1) < 0.002
    && rotator.quaternion.angleTo(targetQuat) < 0.0008) ? foldedFaceCount() : 0);
  renderer.render(scene, camera);
}

/* ============================================================
   16. 初始化
   ============================================================ */
renderProfileChips();
renderTypeGrid();
syncResponsive();
updateHandles();
syncAlignSliders();

requestAnimationFrame(() => {
  updateAlignCanvasSize();
  drawAlign();
});

requestAnimationFrame(tick);

window.addEventListener('resize', () => {
  syncResponsive();
  updateAlignCanvasSize();
  if (mode === 'three') {
    threeLastW = 0;
    threeLastH = 0;
    onThreeResize();
  }
});
