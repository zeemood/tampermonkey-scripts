/*!
 * 六面体纯逻辑核心：展开图穷举、折叠面求解、贴合边配对。
 * 不依赖 DOM / Three.js / Canvas，可在浏览器与 Node 中复用。
 */

/* ============================================================
   1. 展开图穷举（与原 cube.js 保持同一顺序与命名）
   ============================================================ */
/*
 * 以经典脚本形式加载（file:// 直接打开也能运行），同时兼容 Node require：
 * 浏览器：全局 FoxBiliCubeCore；Node：module.exports。
 */
(function (root) {
  'use strict';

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

/* ---------------- 向量（普通对象，避免依赖 Three.js） ---------------- */
const V = {
  add: (a, b) => ({ x: a.x + b.x, y: a.y + b.y, z: a.z + b.z }),
  sub: (a, b) => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z }),
  scale: (a, k) => ({ x: a.x * k, y: a.y * k, z: a.z * k }),
  rot(v, axis, angle) {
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
};

const DIRS = [
  { dc: 1, dr: 0, dir: 'right' },
  { dc: -1, dr: 0, dir: 'left' },
  { dc: 0, dr: -1, dir: 'up' },
  { dc: 0, dr: 1, dir: 'down' }
];

/**
 * 把展开图折叠成正方体，返回每个面在折叠状态下的中心 P 与局部坐标轴 R/U/N。
 * 以 cells[0] 为根；只遍历与根连通的格子。
 * @param {Array<[number, number]>} cells
 * @returns {Array<{col:number,row:number,P:object,R:object,U:object,N:object}>}
 */
function foldFaces(cells) {
  const keyOf = (c, r) => c + ',' + r;
  const map = new Map();
  cells.forEach(([c, r]) => {
    map.set(keyOf(c, r), { col: c, row: r, children: [], parent: null, dir: null });
  });
  const root = map.get(keyOf(cells[0][0], cells[0][1]));
  const visited = new Set([keyOf(root.col, root.row)]);
  const queue = [root];
  while (queue.length) {
    const node = queue.shift();
    for (const d of DIRS) {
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
    faces.push({ col: node.col, row: node.row, P, R, U, N });
    for (const child of node.children) {
      let axis, angle, axisOffset, childOffset;
      if (child.dir === 'right') {
        axis = U; angle = Math.PI / 2;
        axisOffset = V.scale(R, 0.5); childOffset = R;
      } else if (child.dir === 'left') {
        axis = U; angle = -Math.PI / 2;
        axisOffset = V.scale(R, -0.5); childOffset = V.scale(R, -1);
      } else if (child.dir === 'up') {
        axis = R; angle = -Math.PI / 2;
        axisOffset = V.scale(U, 0.5); childOffset = U;
      } else {
        axis = R; angle = Math.PI / 2;
        axisOffset = V.scale(U, -0.5); childOffset = V.scale(U, -1);
      }
      const A = V.add(P, axisOffset);
      const Pc0 = V.add(P, childOffset);
      const d0 = V.sub(Pc0, A);
      const d1 = V.rot(d0, axis, angle);
      const Pc = V.add(A, d1);
      traverse(child, Pc, V.rot(R, axis, angle), V.rot(U, axis, angle), V.rot(N, axis, angle));
    }
  }

  traverse(root, { x: 0, y: 0, z: 0 }, R0, U0, N0);
  return faces;
}

function isCubeNet(cells) {
  const faces = foldFaces(cells);
  if (faces.length !== 6) return false;
  const C = { x: 0, y: 0, z: 0 };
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
      const key = norm.map((p) => p.join(',')).join('|');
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
      const midKey = newCells.length + '|' + norm.map((p) => p.join(',')).join('|');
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
    return a.map((p) => p.join(',')).join('|').localeCompare(b.map((p) => p.join(',')).join('|'));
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
   2. 展开状态下成对贴合边
   ============================================================ */

/** 贴合边 7 对配色（同号同色）。 */
const GLUE_COLORS = ['#e53935', '#1e88e5', '#43a047', '#fb8c00', '#8e24aa', '#00897b', '#d81b60'];

const SIDE_ORDER = ['right', 'left', 'up', 'down'];
const SIDE_DELTA = { right: [1, 0], left: [-1, 0], up: [0, -1], down: [0, 1] };

/**
 * 找出展开图中折叠后会贴合的外边，并两两配对。
 * 相邻格子之间的公共边是折痕，不是贴合边，全部跳过。
 * @param {Array<[number, number]>} cells
 * @returns {{valid:boolean, edges:Array, pairs:Array<{id:number,edges:Array}>}}
 *   edges 每项 {col,row,side,pair}；pairs 按行优先首次出现顺序编号 1–7。
 */
function pairGlueEdges(cells) {
  const faces = foldFaces(cells);
  const faceByKey = new Map(faces.map((f) => [f.col + ',' + f.row, f]));
  const occupied = new Set(cells.map(([c, r]) => c + ',' + r));
  const sorted = [...cells].sort((a, b) => a[1] - b[1] || a[0] - b[0]);
  const edges = [];
  const pairs = [];
  const pairByKey = new Map();

  for (const [col, row] of sorted) {
    const face = faceByKey.get(col + ',' + row);
    if (!face) continue;
    for (const side of SIDE_ORDER) {
      const [dc, dr] = SIDE_DELTA[side];
      // 相邻格子共享的是折痕，不是贴合边
      if (occupied.has((col + dc) + ',' + (row + dr))) continue;
      const { P, R, U } = face;
      let mid, dir;
      if (side === 'right') { mid = borderMid(P, R, 0.5); dir = U; }
      else if (side === 'left') { mid = borderMid(P, R, -0.5); dir = U; }
      else if (side === 'up') { mid = borderMid(P, U, 0.5); dir = R; }
      else { mid = borderMid(P, U, -0.5); dir = R; }
      const key = edgeKey(mid, dir);
      let pair = pairByKey.get(key);
      if (!pair) {
        pair = { id: pairs.length + 1, edges: [] };
        pairByKey.set(key, pair);
        pairs.push(pair);
      }
      const edge = { col, row, side, pair: pair.id };
      pair.edges.push(edge);
      edges.push(edge);
    }
  }

  const valid = edges.length === 14 && pairs.length === 7 && pairs.every((p) => p.edges.length === 2);
  return { valid, edges, pairs };
}

function borderMid(P, axis, sign) {
  return { x: P.x + axis.x * sign, y: P.y + axis.y * sign, z: P.z + axis.z * sign };
}

function edgeKey(mid, dir) {
  // 面心/边中点均为 0.5 的整数倍，放大 2 倍后取整避免浮点误差
  const m = [mid.x, mid.y, mid.z].map((v) => Math.round(v * 2)).join(',');
  let d = [dir.x, dir.y, dir.z].map((v) => Math.round(v));
  const first = d.find((v) => v !== 0) || 1;
  if (first < 0) d = d.map((v) => -v);
  return m + '|' + d.join(',');
}

/* ============================================================
   3. 展开图识别（只依赖 ImageData 像素，无 DOM 依赖）
   ============================================================ */

const INK_LUMA = 100;
// 相对最长边的“最小连续暗线段长度”候选；由大到小尝试，
// 既能把面内圆点/短斜线排除，又能兼容不同像素尺寸的截图。
const MIN_RUN_FRACTIONS = [0.42, 0.34, 0.27, 0.215, 0.17, 0.135, 0.108, 0.086, 0.069, 0.055, 0.044];
const COVERAGE_MIN = 0.6;
const NET_KEY_TO_INDEX = new Map(NET_TYPES.map((t, i) => [t.cells.map((p) => p.join(',')).join('|'), i]));

function cellsKey(cells) {
  return cells.map((p) => p.join(',')).join('|');
}

function rotateCellsOnce(cells) {
  const { maxR } = bbox(cells);
  return normalizeCells(cells.map(([c, r]) => [maxR - r, c]));
}

/**
 * 顺时针旋转展开图 90° 的若干个步数（网格坐标顺时针旋转 90° 一次）。
 * @param {Array<[number, number]>} cells
 * @param {number} [times=1]
 * @returns {Array<[number, number]>} 归一化后的新格子数组
 */
function rotateCellsCW(cells, times = 1) {
  let pts = normalizeCells(cells);
  const n = ((Math.round(times) % 4) + 4) % 4;
  for (let i = 0; i < n; i++) pts = rotateCellsOnce(pts);
  return pts;
}

function clusterLineCandidates(score, n, gapMax = 2) {
  const clusters = [];
  let start = -1, end = -1, weight = 0, weightedSum = 0;
  const flush = () => {
    if (start < 0) return;
    clusters.push({
      pos: weightedSum / weight,
      start,
      end,
      thickness: end - start + 1,
      half: Math.max(1, Math.ceil((end - start + 1) / 2)),
      score: weight
    });
    start = -1; end = -1; weight = 0; weightedSum = 0;
  };
  for (let i = 0; i < n; i++) {
    if (score[i] > 0) {
      if (start >= 0 && i - end - 1 > gapMax) flush();
      if (start < 0) start = i;
      end = i;
      weight += score[i];
      weightedSum += i * score[i];
    }
  }
  flush();
  return clusters;
}

function gapsUniform(gaps) {
  let min = Infinity, max = -Infinity;
  for (const g of gaps) { if (g < min) min = g; if (g > max) max = g; }
  return min > 0 && max / min <= 1.35;
}

function meanOf(arr) {
  let s = 0;
  for (const v of arr) s += v;
  return arr.length ? s / arr.length : 0;
}

/**
 * 从候选线里挑出若干条“间距大致相等”的组合，作为可能的格线。
 * 面内的装饰线（例如灰色条纹的黑色分界线）也会进入候选；它们可能和
 * 真实边框一样长，不能只靠长度阈值排除。因此这里枚举 3–7 条候选线的
 * 等距子集，再交给覆盖率检查与展开图匹配去筛选。
 * 对候选特别多的噪声图限制搜索量，避免识别卡顿。
 */
function collectUniformLineSubsets(lines, minCount = 3, maxCount = 7, maxSubsets = 150) {
  const result = [];
  const picked = [];
  let nodes = 0;
  const maxNodes = 20000;
  const visit = (from) => {
    if (nodes >= maxNodes) return;
    nodes++;
    if (picked.length >= minCount) {
      result.push(picked.slice());
      if (result.length >= maxSubsets) return;
    }
    if (picked.length >= maxCount) return;
    for (let i = from; i < lines.length; i++) {
      picked.push(i);
      if (picked.length >= 3) {
        const gaps = [];
        for (let j = 1; j < picked.length; j++) gaps.push(lines[picked[j]].pos - lines[picked[j - 1]].pos);
        if (!gapsUniform(gaps)) { picked.pop(); continue; }
      }
      visit(i + 1);
      picked.pop();
      if (nodes >= maxNodes || result.length >= maxSubsets) return;
    }
  };
  visit(0);
  return result;
}

/**
 * 在给定最小线长下尝试检测格线并完成展开图匹配。
 * 不匹配返回 null，由调用方换一个阈值重试。
 */
function detectAtMinRun(ink, W, H, minRun) {
  const rowScore = new Int32Array(H);
  const colScore = new Int32Array(W);

  for (let y = 0; y < H; y++) {
    const base = y * W;
    let run = 0;
    for (let x = 0; x <= W; x++) {
      if (x < W && ink[base + x]) { run++; continue; }
      if (run >= minRun) rowScore[y] += run;
      run = 0;
    }
  }
  for (let x = 0; x < W; x++) {
    let run = 0;
    for (let y = 0; y <= H; y++) {
      if (y < H && ink[y * W + x]) { run++; continue; }
      if (run >= minRun) colScore[x] += run;
      run = 0;
    }
  }

  const hCandidates = clusterLineCandidates(rowScore, H);
  const vCandidates = clusterLineCandidates(colScore, W);
  if (hCandidates.length < 3 || vCandidates.length < 3) return null;
  const hSets = collectUniformLineSubsets(hCandidates);
  const vSets = collectUniformLineSubsets(vCandidates);
  if (!hSets.length || !vSets.length) return null;

  // 沿一段线段检查暗像素覆盖率；两端各留 15% 避开角点。
  const coverHorizontal = (xa, xb, line) => {
    const len = xb - xa;
    const xStart = Math.ceil(xa + len * 0.15), xEnd = Math.floor(xb - len * 0.15);
    const yStart = Math.max(0, Math.floor(line.pos - line.half));
    const yEnd = Math.min(H - 1, Math.ceil(line.pos + line.half));
    if (xEnd < xStart) return 0;
    let hit = 0, total = 0;
    for (let x = xStart; x <= xEnd; x++) {
      total++;
      for (let y = yStart; y <= yEnd; y++) {
        if (ink[y * W + x]) { hit++; break; }
      }
    }
    return total ? hit / total : 0;
  };
  const coverVertical = (ya, yb, line) => {
    const len = yb - ya;
    const yStart = Math.ceil(ya + len * 0.15), yEnd = Math.floor(yb - len * 0.15);
    const xStart = Math.max(0, Math.floor(line.pos - line.half));
    const xEnd = Math.min(W - 1, Math.ceil(line.pos + line.half));
    if (yEnd < yStart) return 0;
    let hit = 0, total = 0;
    for (let y = yStart; y <= yEnd; y++) {
      total++;
      for (let x = xStart; x <= xEnd; x++) {
        if (ink[y * W + x]) { hit++; break; }
      }
    }
    return total ? hit / total : 0;
  };

  const tryGrid = (hSet, vSet) => {
    const hLines = hSet.map((i) => hCandidates[i]);
    const vLines = vSet.map((i) => vCandidates[i]);

    const rowGaps = [], colGaps = [];
    for (let i = 1; i < hLines.length; i++) rowGaps.push(hLines[i].pos - hLines[i - 1].pos);
    for (let i = 1; i < vLines.length; i++) colGaps.push(vLines[i].pos - vLines[i - 1].pos);
    if (!gapsUniform(rowGaps) || !gapsUniform(colGaps)) return null;
    const cellH = meanOf(rowGaps), cellW = meanOf(colGaps);
    if (cellH < 4 || cellW < 4) return null;
    const aspect = cellW / cellH;
    if (aspect < 0.55 || aspect > 1.8) return null;
    if (Math.max(...hLines.map((l) => l.thickness)) > cellH * 0.4) return null;
    if (Math.max(...vLines.map((l) => l.thickness)) > cellW * 0.4) return null;

    const rows = hLines.length - 1, cols = vLines.length - 1;
    if (rows * cols < 6) return null;

    const raw = [];
    let sideSum = 0, sideCount = 0, minSide = 1;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const xL = vLines[c].pos, xR = vLines[c + 1].pos;
        const yT = hLines[r].pos, yB = hLines[r + 1].pos;
        const top = coverHorizontal(xL, xR, hLines[r]);
        const bottom = coverHorizontal(xL, xR, hLines[r + 1]);
        const left = coverVertical(yT, yB, vLines[c]);
        const right = coverVertical(yT, yB, vLines[c + 1]);
        if (top >= COVERAGE_MIN && bottom >= COVERAGE_MIN && left >= COVERAGE_MIN && right >= COVERAGE_MIN) {
          raw.push([c, r]);
          sideSum += top + bottom + left + right;
          sideCount += 4;
          minSide = Math.min(minSide, top, bottom, left, right);
        }
      }
    }
    if (raw.length !== 6) return null;

    const norm = normalizeCells(raw);
    let typeIndex = -1, rotationSteps = 0;
    for (let k = 0; k < 4; k++) {
      const rotated = rotateCellsCW(norm, k);
      const idx = NET_KEY_TO_INDEX.get(cellsKey(rotated));
      if (idx !== undefined) { typeIndex = idx; rotationSteps = k; break; }
    }
    if (typeIndex < 0) return null;

    const rect = {
        x: vLines[0].pos,
        y: hLines[0].pos,
        w: vLines[vLines.length - 1].pos - vLines[0].pos,
        h: hLines[hLines.length - 1].pos - hLines[0].pos
    };
    return {
      result: {
        ok: true,
        typeIndex,
        rotationSteps,
        rect,
        cells: norm,
        cols,
        rows
      },
      // 真格线应是完整格子的边框：四条边都被墨线完整覆盖的程度越高越可信。
      // 面内的装饰线也可能拼出“像展开图”的假格点（覆盖率略低），用该分数择优。
      quality: sideCount ? sideSum / sideCount : 0,
      minSide,
      area: rect.w * rect.h
    };
  };

  let best = null;
  for (const hSet of hSets) {
    for (const vSet of vSets) {
      const candidate = tryGrid(hSet, vSet);
      if (!candidate) continue;
      const better = !best
        || candidate.quality > best.quality + 1e-9
        || (Math.abs(candidate.quality - best.quality) <= 1e-9 && (
          candidate.minSide > best.minSide + 1e-9
          || (Math.abs(candidate.minSide - best.minSide) <= 1e-9 && candidate.area > best.area)
        ));
      if (better) best = candidate;
    }
  }
  return best ? best.result : null;
}

/**
 * 从像素图识别白底、有规整边框的六面体展开图。
 * @param {{data: Uint8ClampedArray|Uint8Array, width?: number, height?: number}} imageData
 * @param {number} [width]
 * @param {number} [height]
 * @returns {{ok: boolean, reason?: string, typeIndex?: number, rotationSteps?: number,
 *   rect?: {x:number,y:number,w:number,h:number}, cells?: Array<[number,number]>, cols?: number, rows?: number}}
 */
function detectNetFromImageData(imageData, width, height) {
  const data = imageData && imageData.data;
  const W = Math.floor(width || (imageData && imageData.width) || 0);
  const H = Math.floor(height || (imageData && imageData.height) || 0);
  if (!data || W <= 0 || H <= 0 || data.length < W * H * 4) return { ok: false, reason: 'no-image-data' };

  // 亮度（按 alpha 混合到白底）→ ink 位图。灰底、圆点、斜线都不算格线候选。
  const ink = new Uint8Array(W * H);
  let inkCount = 0;
  for (let i = 0, p = 0; i < W * H; i++, p += 4) {
    const a = data[p + 3] / 255;
    const luma = (0.299 * data[p] + 0.587 * data[p + 1] + 0.114 * data[p + 2]) * a + 255 * (1 - a);
    if (luma < INK_LUMA) { ink[i] = 1; inkCount++; }
  }
  if (inkCount < 30) return { ok: false, reason: 'too-few-ink-pixels' };

  const maxDim = Math.max(W, H);
  const tried = new Set();
  for (const f of MIN_RUN_FRACTIONS) {
    const minRun = Math.max(6, Math.round(maxDim * f));
    if (tried.has(minRun)) continue;
    tried.add(minRun);
    const r = detectAtMinRun(ink, W, H, minRun);
    if (r) return r;
  }
  return { ok: false, reason: 'no-net-detected' };
}

/**
 * 由检测结果计算把原图摆到对齐网格上的变换参数。
 * 返回的 scale/x/y/rotation 可直接赋给 imgScale/imgX/imgY/imgRot（及 Target）。
 * @param {{rect:{x:number,y:number,w:number,h:number}, rotationSteps?: number}} det
 * @param {{imageW:number, imageH:number, analysisW:number, analysisH:number,
 *   layout:{originX:number, originY:number, totalW:number, totalH:number},
 *   canvasW:number, canvasH:number}} ctx
 */
function computeAlignmentFromDetection(det, ctx) {
  const { imageW, imageH, analysisW, analysisH, layout, canvasW, canvasH } = ctx;
  const sx = imageW / analysisW, sy = imageH / analysisH;
  const r = det.rect;
  // 检测框（分析画布坐标）→ 原图像素坐标
  const x0 = r.x * sx, x1 = (r.x + r.w) * sx;
  const y0 = r.y * sy, y1 = (r.y + r.h) * sy;
  // 相对图片中心
  const rx0 = x0 - imageW / 2, rx1 = x1 - imageW / 2;
  const ry0 = y0 - imageH / 2, ry1 = y1 - imageH / 2;
  const k = ((Math.round(det.rotationSteps || 0) % 4) + 4) % 4;
  // canvas 的 rotate(θ) 在 y 向下的屏幕坐标里是顺时针：
  // k=1: (x,y)→(-y,x)；k=2: (-x,-y)；k=3: (y,-x)。旋转后轴对齐，直接取包围盒。
  let a0, a1, b0, b1;
  if (k === 0) { a0 = rx0; a1 = rx1; b0 = ry0; b1 = ry1; }
  else if (k === 1) { a0 = -ry1; a1 = -ry0; b0 = rx0; b1 = rx1; }
  else if (k === 2) { a0 = -rx1; a1 = -rx0; b0 = -ry1; b1 = -ry0; }
  else { a0 = ry0; a1 = ry1; b0 = -rx1; b1 = -rx0; }
  const rw = a1 - a0, rh = b1 - b0;
  const scale = Math.min(layout.totalW / rw, layout.totalH / rh);
  const rcx = (a0 + a1) / 2, rcy = (b0 + b1) / 2;
  const tcx = layout.originX + layout.totalW / 2;
  const tcy = layout.originY + layout.totalH / 2;
  let rotation = k * Math.PI / 2;
  if (rotation > Math.PI) rotation -= Math.PI * 2;
  return {
    scale,
    x: tcx - canvasW / 2 - scale * rcx,
    y: tcy - canvasH / 2 - scale * rcy,
    rotation
  };
}

/* ============================================================
   4. 多盒格点占位
   ============================================================ */

function sameId(a, b) {
  return a !== null && a !== undefined && a === b;
}

/**
 * 指定格点是否被占用（可忽略某个盒子自身）。
 */
function isOccupied(boxes, gx, gy, gz, ignoreId = null) {
  for (const b of boxes) {
    if (sameId(b.id, ignoreId)) continue;
    if (b.gx === gx && b.gy === gy && b.gz === gz) return true;
  }
  return false;
}

/**
 * 在列 (gx, gz) 落位时，被拖/被放下的盒子应处的层：当前该列最高占用层 + 1（空列为 0）。
 */
function findDropY(boxes, gx, gz, ignoreId = null) {
  let top = -1;
  for (const b of boxes) {
    if (sameId(b.id, ignoreId)) continue;
    if (b.gx === gx && b.gz === gz) top = Math.max(top, b.gy);
  }
  return top + 1;
}

/**
 * 新盒子/副本的默认地面落位：从 (0,0) 沿 +X 方向找第一个 y=0、z=0 的空格。
 */
function findGroundSlot(boxes) {
  const used = new Set();
  for (const b of boxes) {
    if (b.gy === 0 && b.gz === 0) used.add(b.gx);
  }
  let gx = 0;
  while (used.has(gx)) gx++;
  return { gx, gy: 0, gz: 0 };
}

/**
 * 目标格点是否可放：gy 必须是 ≥0 的整数，且没有被别的盒子占用。
 */
function canPlace(boxes, pos, ignoreId = null) {
  if (!pos) return false;
  if (![pos.gx, pos.gy, pos.gz].every(Number.isFinite)) return false;
  if (pos.gy < 0 || pos.gy !== Math.floor(pos.gy)) return false;
  return !isOccupied(boxes, pos.gx, pos.gy, pos.gz, ignoreId);
}

/**
 * 第 4 版单层陈列：所有六面体都在同一水平面（y=0），按接近正方形的网格
 * 自动居中排开。最后一行不足时也居中。返回 [{x,z}]，单位与 spacing 相同。
 */
function computeCubeLayout(count, spacing = 1.55) {
  const n = Math.max(0, Math.floor(Number(count) || 0));
  const step = Number.isFinite(spacing) && spacing > 0 ? spacing : 1.55;
  if (!n) return [];
  const cols = Math.ceil(Math.sqrt(n));
  const rows = Math.ceil(n / cols);
  const layout = [];
  for (let i = 0; i < n; i++) {
    const row = Math.floor(i / cols);
    const col = i % cols;
    const rowCount = Math.min(cols, n - row * cols);
    layout.push({
      x: (col - (rowCount - 1) / 2) * step,
      z: (row - (rows - 1) / 2) * step
    });
  }
  return layout;
}

const api = {
  bbox,
  normalizeCells,
  getRowCounts,
  foldFaces,
  isCubeNet,
  generateAllCubeNets,
  RAW_NETS,
  NET_TYPES,
  GLUE_COLORS,
  pairGlueEdges,
  rotateCellsCW,
  detectNetFromImageData,
  computeAlignmentFromDetection,
  isOccupied,
  findDropY,
  findGroundSlot,
  canPlace,
  computeCubeLayout
};

if (typeof module === 'object' && module.exports) module.exports = api;
root.FoxBiliCubeCore = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
