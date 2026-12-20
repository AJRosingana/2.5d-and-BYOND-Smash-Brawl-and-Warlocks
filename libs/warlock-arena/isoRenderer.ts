import { warlockProfiler } from './perfProfiler';
import {
  ArenaTile,
  DIR_E,
  DIR_N,
  DIR_S,
  DIR_W,
  Fighter,
  FloatingPlatform,
  RailTrain,
  ThwompHazard,
  WarlockArenaState,
} from './types';

// Baseline vertical scale factors normalized around 30° classic 2:1 dimetric pitch
const BASE_ELEV_FACTOR = 0.68;
const BASE_AIR_FACTOR = 0.80;

interface Vec2 {
  x: number;
  y: number;
}

interface IsoProjection {
  gridSize: number;
  center: number;
  cos: number;
  sin: number;
  pitchDeg: number;
  sinPitch: number;
  cosPitch: number;
  elevPx: number;
  airPx: number;
  tileW: number;
  tileH: number;
  originX: number;
  originY: number;
  // Basis vectors for 1 world tile step in +X (u) and +Y (v)
  ux: number;
  uy: number;
  vx: number;
  vy: number;
}

function makeProjection(
  gridSize: number,
  angleDeg: number,
  pitchDeg: number,
  tileW: number,
  tileH: number,
  originX: number,
  originY: number
): IsoProjection {
  const rad = (angleDeg * Math.PI) / 180;
  const clampedPitch = Math.max(15, Math.min(82, pitchDeg));
  const pitchRad = (clampedPitch * Math.PI) / 180;
  const sinPitch = Math.sin(pitchRad);
  const cosPitch = Math.cos(pitchRad);
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const hw = tileW * 0.5;
  const hh = tileH * 0.5;
  const elevPx = Math.max(4, Math.min(34, Math.round(tileW * BASE_ELEV_FACTOR * cosPitch)));
  const airPx = Math.max(6, Math.min(40, Math.round(tileW * BASE_AIR_FACTOR * cosPitch)));
  return {
    gridSize,
    center: (gridSize - 1) * 0.5,
    cos,
    sin,
    pitchDeg: clampedPitch,
    sinPitch,
    cosPitch,
    elevPx,
    airPx,
    tileW,
    tileH,
    originX,
    originY,
    ux: (cos - sin) * hw,
    uy: (cos + sin) * hh,
    vx: (-sin - cos) * hw,
    vy: (-sin + cos) * hh,
  };
}

function projectPoint(
  x: number,
  y: number,
  zTerrain: number,
  airZ: number,
  p: IsoProjection
): { sx: number; sy: number; depth: number } {
  const dx = x - p.center;
  const dy = y - p.center;
  const rx = dx * p.cos - dy * p.sin;
  const ry = dx * p.sin + dy * p.cos;
  const sx = p.originX + (rx - ry) * (p.tileW * 0.5);
  const sy =
    p.originY +
    (rx + ry) * (p.tileH * 0.5) -
    zTerrain * p.elevPx -
    airZ * p.airPx;
  return { sx, sy, depth: rx + ry };
}

function getTileQuad(
  cx: number,
  cy: number,
  p: IsoProjection,
  scale = 1
): { nw: Vec2; ne: Vec2; se: Vec2; sw: Vec2 } {
  const huX = p.ux * 0.5 * scale;
  const huY = p.uy * 0.5 * scale;
  const hvX = p.vx * 0.5 * scale;
  const hvY = p.vy * 0.5 * scale;
  return {
    nw: { x: cx - huX - hvX, y: cy - huY - hvY },
    ne: { x: cx + huX - hvX, y: cy + huY - hvY },
    se: { x: cx + huX + hvX, y: cy + huY + hvY },
    sw: { x: cx - huX + hvX, y: cy - huY + hvY },
  };
}

function traceQuad(
  ctx: CanvasRenderingContext2D,
  q: { nw: Vec2; ne: Vec2; se: Vec2; sw: Vec2 }
): void {
  ctx.beginPath();
  ctx.moveTo(q.nw.x, q.nw.y);
  ctx.lineTo(q.ne.x, q.ne.y);
  ctx.lineTo(q.se.x, q.se.y);
  ctx.lineTo(q.sw.x, q.sw.y);
  ctx.closePath();
}

// Arbitrary-angle 3D extruded tile block with automatic front-facing cliff detection & masonry strata!
function drawArbitraryIsoBlock(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  p: IsoProjection,
  scale: number,
  depthPx: number,
  topFill: string,
  leftFill: string,
  rightFill: string,
  strokeStyle: string,
  strataSteps = 0
): void {
  const q = getTileQuad(cx, cy, p, scale);
  const edges: Array<[Vec2, Vec2]> = [
    [q.nw, q.ne],
    [q.ne, q.se],
    [q.se, q.sw],
    [q.sw, q.nw],
  ];

  // Draw only camera-facing (front) vertical cliff faces
  for (let i = 0; i < 4; i++) {
    const [a, b] = edges[i];
    const midY = (a.y + b.y) * 0.5;
    if (midY <= cy + 0.05) continue; // Back-facing edge
    const midX = (a.x + b.x) * 0.5;

    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.lineTo(b.x, b.y + depthPx);
    ctx.lineTo(a.x, a.y + depthPx);
    ctx.closePath();
    ctx.fillStyle = midX < cx ? leftFill : rightFill;
    ctx.fill();

    if (strataSteps > 0) {
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.17)';
      ctx.lineWidth = 0.8;
      for (let s = 1; s <= strataSteps; s++) {
        const dy = s * p.elevPx;
        if (dy >= depthPx - 2) break;
        ctx.beginPath();
        ctx.moveTo(a.x, a.y + dy);
        ctx.lineTo(b.x, b.y + dy);
        ctx.stroke();
      }
    }
  }

  // Top surface
  traceQuad(ctx, q);
  ctx.fillStyle = topFill;
  ctx.fill();
  ctx.strokeStyle = strokeStyle;
  ctx.lineWidth = 0.95;
  ctx.stroke();
}

// Highlight exposed cliff-drop rims + ambient occlusion shadows next to taller cliffs at any angle!
function drawHeightReliefShading(
  ctx: CanvasRenderingContext2D,
  state: WarlockArenaState,
  tile: ArenaTile,
  cx: number,
  cy: number,
  p: IsoProjection
): void {
  const q = getTileQuad(cx, cy, p, 1);
  const getNeighborZ = (nx: number, ny: number): number => {
    if (nx < 0 || ny < 0 || nx >= state.gridSize || ny >= state.gridSize) return -2;
    return state.tiles[ny][nx].zHeight;
  };

  const neighbors: Array<{ a: Vec2; b: Vec2; nz: number }> = [
    { a: q.nw, b: q.ne, nz: getNeighborZ(tile.x, tile.y - 1) }, // N
    { a: q.ne, b: q.se, nz: getNeighborZ(tile.x + 1, tile.y) }, // E
    { a: q.se, b: q.sw, nz: getNeighborZ(tile.x, tile.y + 1) }, // S
    { a: q.sw, b: q.nw, nz: getNeighborZ(tile.x - 1, tile.y) }, // W
  ];

  // Dark AO shadow tucked along taller adjacent cliffs
  ctx.strokeStyle = 'rgba(2, 6, 23, 0.52)';
  ctx.lineWidth = 3.0;
  ctx.beginPath();
  let hasShadow = false;
  for (let i = 0; i < 4; i++) {
    if (neighbors[i].nz > tile.zHeight) {
      hasShadow = true;
      ctx.moveTo(neighbors[i].a.x, neighbors[i].a.y);
      ctx.lineTo(neighbors[i].b.x, neighbors[i].b.y);
    }
  }
  if (hasShadow) ctx.stroke();

  // Bright catch-light bevel on exposed cliff drop rims
  ctx.strokeStyle =
    tile.zHeight >= 3
      ? 'rgba(186, 230, 253, 0.65)'
      : tile.zHeight >= 2
      ? 'rgba(148, 197, 238, 0.48)'
      : 'rgba(148, 163, 184, 0.34)';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  let hasDrop = false;
  for (let i = 0; i < 4; i++) {
    if (tile.zHeight > neighbors[i].nz) {
      hasDrop = true;
      ctx.moveTo(neighbors[i].a.x, neighbors[i].a.y);
      ctx.lineTo(neighbors[i].b.x, neighbors[i].b.y);
    }
  }
  if (hasDrop) ctx.stroke();
}

// Thin one-directional stone edge parapets projected directly onto tile quad edges
function drawDirectionalParapets(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  p: IsoProjection,
  wallMask: number
): void {
  if (wallMask === 0) return;
  const q = getTileQuad(cx, cy, p, 1);
  const wallH = Math.max(4, Math.round(12 * (p.cosPitch / 0.866)));

  const drawWallEdge = (a: Vec2, b: Vec2, fill: string) => {
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.lineTo(b.x, b.y - wallH);
    ctx.lineTo(a.x, a.y - wallH);
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.strokeStyle = 'rgba(248, 250, 252, 0.28)';
    ctx.lineWidth = 1;
    ctx.stroke();
  };

  if (wallMask & DIR_N) drawWallEdge(q.nw, q.ne, '#334155');
  if (wallMask & DIR_W) drawWallEdge(q.sw, q.nw, '#475569');
  if (wallMask & DIR_E) drawWallEdge(q.ne, q.se, '#1e293b');
  if (wallMask & DIR_S) drawWallEdge(q.se, q.sw, '#273449');
}

// Thin one-directional hoppable wooden fences projected cleanly onto tile quad edges
function drawDirectionalFences(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  p: IsoProjection,
  fenceMask: number,
  shakeOffset: number
): void {
  if (fenceMask === 0) return;
  const q = getTileQuad(cx, cy, p, 1);
  const fenceH = Math.max(3.5, 8.5 * (p.cosPitch / 0.866));

  const drawFenceEdge = (a: Vec2, b: Vec2) => {
    const x1 = a.x + shakeOffset;
    const y1 = a.y;
    const x2 = b.x + shakeOffset;
    const y2 = b.y;
    ctx.strokeStyle = '#92400e';
    ctx.lineWidth = 2.1;
    for (const t of [0.12, 0.5, 0.88]) {
      const px = x1 + (x2 - x1) * t;
      const py = y1 + (y2 - y1) * t;
      ctx.beginPath();
      ctx.moveTo(px, py);
      ctx.lineTo(px, py - fenceH);
      ctx.stroke();
    }
    ctx.strokeStyle = '#d97706';
    ctx.lineWidth = 1.6;
    for (const hFrac of [0.42, 0.84]) {
      const dy = -fenceH * hFrac;
      ctx.beginPath();
      ctx.moveTo(x1, y1 + dy);
      ctx.lineTo(x2, y2 + dy);
      ctx.stroke();
    }
  };

  if (fenceMask & DIR_N) drawFenceEdge(q.nw, q.ne);
  if (fenceMask & DIR_W) drawFenceEdge(q.sw, q.nw);
  if (fenceMask & DIR_E) drawFenceEdge(q.ne, q.se);
  if (fenceMask & DIR_S) drawFenceEdge(q.se, q.sw);
}

// Hoppable carved Tree Stump prop
function drawTreeStump(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  tw: number,
  th: number,
  shakeOffset: number
): void {
  const sx = cx + shakeOffset;
  const rx = Math.max(6.5, tw * 0.23);
  const ry = Math.max(3.6, th * 0.23);
  const stumpH = 9;

  ctx.save();
  ctx.fillStyle = 'rgba(2, 6, 23, 0.45)';
  ctx.beginPath();
  ctx.ellipse(sx + 1, cy + 2, rx * 1.18, ry * 1.18, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#78350f';
  ctx.beginPath();
  ctx.moveTo(sx - rx, cy - stumpH);
  ctx.lineTo(sx - rx * 1.14, cy);
  ctx.ellipse(sx, cy, rx * 1.14, ry * 1.14, 0, Math.PI, 0, true);
  ctx.lineTo(sx + rx, cy - stumpH);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#451a03';
  ctx.lineWidth = 1;
  ctx.stroke();

  ctx.fillStyle = '#d97706';
  ctx.beginPath();
  ctx.ellipse(sx, cy - stumpH, rx, ry, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#92400e';
  ctx.lineWidth = 1;
  ctx.stroke();

  ctx.strokeStyle = '#fef3c7';
  ctx.globalAlpha = 0.6;
  ctx.lineWidth = 0.9;
  ctx.beginPath();
  ctx.ellipse(sx, cy - stumpH, rx * 0.52, ry * 0.52, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}

// Cached 4x4 Bayer Screen-Door Dither Patterns per platform color (zero per-frame allocations!)
const ditherPatternCache = new Map<string, CanvasPattern | null>();

function getScreenDoorDitherPattern(
  ctx: CanvasRenderingContext2D,
  fillRgba: string,
  dotRgba: string
): CanvasPattern | null {
  const key = `${fillRgba}|${dotRgba}`;
  if (ditherPatternCache.has(key)) {
    return ditherPatternCache.get(key) ?? null;
  }

  const patCanvas = document.createElement('canvas');
  patCanvas.width = 4;
  patCanvas.height = 4;
  const pctx = patCanvas.getContext('2d');
  if (!pctx) return null;

  // Crisp 4x4 ordered Bayer screen-door pattern: 50% pixels 100% transparent so player underneath stays razor sharp!
  // Pattern layout (1 = tinted dither pixel, 2 = bright highlight dot, 0 = fully transparent)
  const matrix = [
    [2, 0, 1, 0],
    [0, 0, 0, 0],
    [1, 0, 2, 0],
    [0, 0, 0, 0],
  ];
  for (let y = 0; y < 4; y++) {
    for (let x = 0; x < 4; x++) {
      const v = matrix[y][x];
      if (v === 1) {
        pctx.fillStyle = fillRgba;
        pctx.fillRect(x, y, 1, 1);
      } else if (v === 2) {
        pctx.fillStyle = dotRgba;
        pctx.fillRect(x, y, 1, 1);
      }
    }
  }

  const pattern = ctx.createPattern(patCanvas, 'repeat');
  ditherPatternCache.set(key, pattern);
  return pattern;
}

// Offscreen Static Terrain Cache with True Clipped Dirty-Rect Partial Rebaking!
// When angle/preset changes: performs a full sorted bake.
// When a tectonic fracture segment crumbles or collapses: computes the tight screen bounding rect
// of ONLY the dirty tiles, clips the offscreen canvas, and re-rasterizes ONLY intersecting tiles
// in exact depth order — zero seams at ANY arbitrary angle 0..360°!
interface TerrainLayerCache {
  canvas: HTMLCanvasElement;
  geometryKey: string;
  terrainVersion: number;
  sortedTiles: Array<{ tile: ArenaTile; depth: number }>;
  originX: number;
  originY: number;
  cssW: number;
  cssH: number;
  dpr: number;
}

let terrainCache: TerrainLayerCache | null = null;

function drawCachedTile(
  ctx: CanvasRenderingContext2D,
  state: WarlockArenaState,
  tile: ArenaTile,
  p: IsoProjection,
  tileW: number,
  tileH: number
): void {
  const isLava = tile.kind === 'LAVA';
  const zDraw = isLava ? -0.45 : tile.zHeight;
  const { sx, sy } = projectPoint(tile.x, tile.y, zDraw, 0, p);

  if (isLava) {
    const q = getTileQuad(sx, sy, p, 1);
    traceQuad(ctx, q);
    ctx.fillStyle = 'rgba(194, 65, 12, 0.52)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(251, 146, 60, 0.16)';
    ctx.lineWidth = 0.9;
    ctx.stroke();

    if (tile.ringTier === -1) {
      traceQuad(ctx, getTileQuad(sx, sy - 1, p, 0.42));
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.26)';
      ctx.lineWidth = 1.4;
      ctx.stroke();
    }
    return;
  }

  const blockDepth = Math.max(6, Math.round(14 * (p.cosPitch / 0.866)) + tile.zHeight * p.elevPx);

  let topFill = '#121a28';
  let leftFill = '#0b111d';
  let rightFill = '#070b14';
  let stroke = 'rgba(148, 163, 184, 0.16)';

  if (tile.zHeight === 1) {
    topFill = '#1d2d44';
    leftFill = '#132033';
    rightFill = '#0c1524';
    stroke = 'rgba(148, 163, 184, 0.22)';
  } else if (tile.zHeight === 2) {
    topFill = '#2d4566';
    leftFill = '#1b2e47';
    rightFill = '#122033';
    stroke = 'rgba(186, 230, 253, 0.25)';
  } else if (tile.zHeight >= 3) {
    topFill = '#3f5f87';
    leftFill = '#263f60';
    rightFill = '#182b45';
    stroke = 'rgba(186, 230, 253, 0.38)';
  }

  if (tile.kind === 'CRUMBLING') {
    topFill = '#6b2711';
    stroke = '#fb923c';
  } else if (tile.kind === 'SWITCH') {
    topFill = '#0c4a6e';
    stroke = '#38bdf8';
  } else if (tile.kind === 'SPRING') {
    topFill = '#134e4a';
    stroke = '#2dd4bf';
  }

  drawArbitraryIsoBlock(
    ctx,
    sx,
    sy,
    p,
    1,
    blockDepth,
    topFill,
    leftFill,
    rightFill,
    stroke,
    tile.zHeight
  );

  drawHeightReliefShading(ctx, state, tile, sx, sy, p);

  if (tile.zHeight >= 3 && tile.kind === 'STONE') {
    traceQuad(ctx, getTileQuad(sx, sy, p, 0.52));
    ctx.strokeStyle = 'rgba(186, 230, 253, 0.24)';
    ctx.lineWidth = 1;
    ctx.stroke();
  }

  if (tile.kind === 'SWITCH') {
    traceQuad(ctx, getTileQuad(sx, sy, p, 0.46));
    ctx.strokeStyle = '#7dd3fc';
    ctx.lineWidth = 1.4;
    ctx.stroke();
  } else if (tile.kind === 'SPRING') {
    ctx.strokeStyle = '#5eead4';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.ellipse(sx, sy, tileW * 0.22, tileH * 0.22, 0, 0, Math.PI * 2);
    ctx.stroke();
  } else if (tile.kind === 'CRUMBLING') {
    ctx.strokeStyle = '#fdba74';
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.moveTo(sx - tileW * 0.18, sy - 2);
    ctx.lineTo(sx, sy + 2);
    ctx.lineTo(sx + tileW * 0.16, sy - 3);
    ctx.stroke();
  }

  if (tile.prop === 'STUMP') {
    drawTreeStump(ctx, sx, sy, tileW, tileH, 0);
  }
  if (tile.fenceMask !== 0) {
    drawDirectionalFences(ctx, sx, sy, p, tile.fenceMask, 0);
  }
  if (tile.wallMask !== 0) {
    drawDirectionalParapets(ctx, sx, sy, p, tile.wallMask);
  }
}

function drawPlatformShadowsInCache(
  ctx: CanvasRenderingContext2D,
  state: WarlockArenaState,
  p: IsoProjection
): void {
  for (let i = 0; i < state.floatingPlatforms.length; i++) {
    const plat = state.floatingPlatforms[i];
    for (let y = plat.minY; y <= plat.maxY; y++) {
      for (let x = plat.minX; x <= plat.maxX; x++) {
        const tile = state.tiles[y][x];
        const zDraw = tile.kind === 'LAVA' ? -0.45 : tile.zHeight;
        const { sx, sy } = projectPoint(x, y, zDraw, 0, p);
        traceQuad(ctx, getTileQuad(sx, sy, p, 0.96));
        ctx.fillStyle = 'rgba(2, 6, 23, 0.5)';
        ctx.fill();
        ctx.strokeStyle = 'rgba(56, 189, 248, 0.24)';
        ctx.lineWidth = 0.85;
        ctx.stroke();
      }
    }
  }
}

function ensureTerrainCache(
  state: WarlockArenaState,
  tileW: number,
  tileH: number,
  dpr: number
): TerrainLayerCache {
  const angleKey = Math.round(state.cameraAngleDeg * 10);
  const pitchKey = Math.round(state.cameraPitchDeg * 10);
  const geometryKey = `${state.presetId}|${state.gridSize}|${angleKey}|${pitchKey}|${tileW}|${tileH}|${dpr.toFixed(2)}`;

  // Fast path: 100% cache hit!
  if (
    terrainCache &&
    terrainCache.geometryKey === geometryKey &&
    terrainCache.terrainVersion === state.terrainVersion &&
    !state.terrainFullRebuildNeeded
  ) {
    warlockProfiler.recordTerrainCache(true);
    return terrainCache;
  }

  const t0 = performance.now();
  const canPartialDirtyRebuild =
    terrainCache !== null &&
    terrainCache.geometryKey === geometryKey &&
    !state.terrainFullRebuildNeeded &&
    state.spatialGrid.dirtyTileCount > 0 &&
    state.spatialGrid.dirtyTileCount < 140;

  // Partial Clipped Dirty-Rect Rebuild Path (only re-bakes mutated fracture segments!)
  if (canPartialDirtyRebuild && terrainCache) {
    const cache = terrainCache;
    const ctx = cache.canvas.getContext('2d');
    const p = makeProjection(
      state.gridSize,
      state.cameraAngleDeg,
      state.cameraPitchDeg,
      tileW,
      tileH,
      cache.originX,
      cache.originY
    );

    if (ctx) {
      let minX = Infinity;
      let maxX = -Infinity;
      let minY = Infinity;
      let maxY = -Infinity;
      const mask = state.spatialGrid.dirtyTileMask;
      const n = state.gridSize;
      const padX = tileW * 1.1;
      const padTop = p.elevPx * 3.8 + 26;
      const padBot = p.elevPx * 3.8 + 26;

      for (let idx = 0; idx < mask.length; idx++) {
        if (mask[idx] === 0) continue;
        const tx = idx % n;
        const ty = (idx - tx) / n;
        const pt = projectPoint(tx, ty, 0, 0, p);
        if (pt.sx - padX < minX) minX = pt.sx - padX;
        if (pt.sx + padX > maxX) maxX = pt.sx + padX;
        if (pt.sy - padTop < minY) minY = pt.sy - padTop;
        if (pt.sy + padBot > maxY) maxY = pt.sy + padBot;
      }

      const rx = Math.max(0, Math.floor(minX));
      const ry = Math.max(0, Math.floor(minY));
      const rw = Math.min(cache.cssW - rx, Math.ceil(maxX - rx));
      const rh = Math.min(cache.cssH - ry, Math.ceil(maxY - ry));

      ctx.save();
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.beginPath();
      ctx.rect(rx, ry, rw, rh);
      ctx.clip();
      ctx.clearRect(rx, ry, rw, rh);

      let redrawn = 0;
      const sorted = cache.sortedTiles;
      for (let i = 0; i < sorted.length; i++) {
        const tile = sorted[i].tile;
        const pt = projectPoint(tile.x, tile.y, 0, 0, p);
        if (
          pt.sx + padX < rx ||
          pt.sx - padX > rx + rw ||
          pt.sy + padBot < ry ||
          pt.sy - padTop > ry + rh
        ) {
          continue;
        }
        drawCachedTile(ctx, state, tile, p, tileW, tileH);
        redrawn += 1;
      }

      drawPlatformShadowsInCache(ctx, state, p);
      ctx.restore();

      warlockProfiler.recordDirtyRectRebuild(redrawn, n * n);
    }

    cache.terrainVersion = state.terrainVersion;
    state.spatialGrid.clearDirty();
    warlockProfiler.recordStage('render.terrainCache', performance.now() - t0);
    return cache;
  }

  // Full Cache Build Path (initial load, map switch, or camera rotation angle change)
  warlockProfiler.recordTerrainCache(false);

  const diagSpan = Math.ceil(state.gridSize * 1.44);
  const cssW = Math.ceil(diagSpan * tileW + 160);
  const cssH = Math.ceil(diagSpan * tileH + 260);
  const originX = Math.round(cssW * 0.5);
  const originY = Math.round(cssH * 0.5 + 42);

  const canvas = terrainCache?.canvas ?? document.createElement('canvas');
  const pxW = Math.ceil(cssW * dpr);
  const pxH = Math.ceil(cssH * dpr);
  if (canvas.width !== pxW || canvas.height !== pxH) {
    canvas.width = pxW;
    canvas.height = pxH;
  }

  const p = makeProjection(
    state.gridSize,
    state.cameraAngleDeg,
    state.cameraPitchDeg,
    tileW,
    tileH,
    originX,
    originY
  );
  const sortedTiles: Array<{ tile: ArenaTile; depth: number }> = [];
  for (let y = 0; y < state.gridSize; y++) {
    const row = state.tiles[y];
    for (let x = 0; x < state.gridSize; x++) {
      const dx = x - p.center;
      const dy = y - p.center;
      const depth = dx * p.cos - dy * p.sin + (dx * p.sin + dy * p.cos);
      sortedTiles.push({ tile: row[x], depth });
    }
  }
  sortedTiles.sort((a, b) => a.depth - b.depth);

  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, cssW, cssH);

    for (let i = 0; i < sortedTiles.length; i++) {
      drawCachedTile(ctx, state, sortedTiles[i].tile, p, tileW, tileH);
    }
    drawPlatformShadowsInCache(ctx, state, p);
  }

  state.spatialGrid.clearDirty();
  state.terrainFullRebuildNeeded = false;
  terrainCache = {
    canvas,
    geometryKey,
    terrainVersion: state.terrainVersion,
    sortedTiles,
    originX,
    originY,
    cssW,
    cssH,
    dpr,
  };
  warlockProfiler.recordStage('render.terrainCache', performance.now() - t0);
  return terrainCache;
}

// Screen-space occlusion check: is ANY local viewer player (or focal AI) visually occluded by this floating platform?
function isPlayerOccludedByPlatform(
  state: WarlockArenaState,
  plat: FloatingPlatform,
  p: IsoProjection
): boolean {
  // Compute projected screen bounding box of the floating platform slab
  let minSX = Infinity;
  let maxSX = -Infinity;
  let minSY = Infinity;
  let maxSY = -Infinity;
  const slabPx = Math.max(6, Math.round((plat.zTop - plat.zBottom) * p.elevPx));

  const corners = [
    { x: plat.minX - 0.5, y: plat.minY - 0.5 },
    { x: plat.maxX + 0.5, y: plat.minY - 0.5 },
    { x: plat.minX - 0.5, y: plat.maxY + 0.5 },
    { x: plat.maxX + 0.5, y: plat.maxY + 0.5 },
  ];
  for (let i = 0; i < corners.length; i++) {
    const pt = projectPoint(corners[i].x, corners[i].y, plat.zTop, 0, p);
    if (pt.sx < minSX) minSX = pt.sx;
    if (pt.sx > maxSX) maxSX = pt.sx;
    if (pt.sy < minSY) minSY = pt.sy;
    if (pt.sy + slabPx > maxSY) maxSY = pt.sy + slabPx;
  }

  for (let i = 0; i < state.fighters.length; i++) {
    const f = state.fighters[i];
    if (!f.alive) continue;
    // Prioritize local human players (P1/P2), or focal fighter 0 in AI Royale
    const isClientViewerFighter =
      f.controlType === 'P1' ||
      f.controlType === 'P2' ||
      (state.mode === 'AI_ROYALE' && i === 0);
    if (!isClientViewerFighter) continue;

    // If fighter is standing ON TOP of (or higher than) this floating platform, they are NOT occluded!
    if (f.standingPlatformId === plat.id || f.zGround + f.airZ >= plat.zTop - 0.15) {
      continue;
    }

    // Direct under-deck occupancy
    if (f.underPlatformId === plat.id) return true;

    // Screen-space silhouette overlap check (covers walking behind the hovering slab as well as directly under it!)
    const pos = projectPoint(
      f.renderX + f.renderSubX,
      f.renderY + f.renderSubY,
      Math.max(-0.4, f.zGround),
      f.airZ,
      p
    );
    const bodyCenterY = pos.sy - 14;
    if (
      pos.sx >= minSX - 14 &&
      pos.sx <= maxSX + 14 &&
      bodyCenterY >= minSY - 18 &&
      bodyCenterY <= maxSY + 18
    ) {
      return true;
    }
  }
  return false;
}

// Solid Floating Platform Pass (ONLY drawn when NOT occluded — becomes invisible when occluding player!)
function drawSolidFloatingPlatform(
  ctx: CanvasRenderingContext2D,
  state: WarlockArenaState,
  plat: FloatingPlatform,
  p: IsoProjection,
  nowSec: number
): void {
  const pulse = plat.pulseTimer > 0 ? Math.min(1, plat.pulseTimer * 3.2) : 0;
  const hoverBob = Math.sin(nowSec * 2.4 + plat.minX * 0.7) * 1.4;
  const slabThicknessPx = Math.max(6, Math.round((plat.zTop - plat.zBottom) * p.elevPx));

  const cells: Array<{ x: number; y: number; depth: number }> = [];
  for (let y = plat.minY; y <= plat.maxY; y++) {
    for (let x = plat.minX; x <= plat.maxX; x++) {
      const dx = x - p.center;
      const dy = y - p.center;
      cells.push({
        x,
        y,
        depth: dx * p.cos - dy * p.sin + (dx * p.sin + dy * p.cos),
      });
    }
  }
  cells.sort((a, b) => a.depth - b.depth);

  ctx.save();
  for (let i = 0; i < cells.length; i++) {
    const cell = cells[i];
    const { sx, sy } = projectPoint(cell.x, cell.y, plat.zTop, 0, p);
    const drawY = sy + hoverBob;

    // Under-slab energy glow
    ctx.fillStyle = pulse > 0 ? plat.accentColor : plat.color;
    ctx.globalAlpha = 0.3;
    traceQuad(ctx, getTileQuad(sx, drawY + slabThicknessPx + 2, p, 0.84));
    ctx.fill();

    ctx.globalAlpha = 0.96;
    drawArbitraryIsoBlock(
      ctx,
      sx,
      drawY,
      p,
      0.98,
      slabThicknessPx,
      pulse > 0 ? '#334155' : '#1e3a5f',
      '#0f2540',
      '#0b1b30',
      pulse > 0 ? '#f8fafc' : plat.accentColor
    );

    ctx.strokeStyle = plat.accentColor;
    ctx.globalAlpha = 0.55;
    ctx.lineWidth = 1;
    traceQuad(ctx, getTileQuad(sx, drawY, p, 0.44));
    ctx.stroke();
  }

  // Corner tether beams down to floor shadow
  const corners = [
    { x: plat.minX, y: plat.minY },
    { x: plat.maxX, y: plat.minY },
    { x: plat.minX, y: plat.maxY },
    { x: plat.maxX, y: plat.maxY },
  ];
  ctx.strokeStyle = plat.accentColor;
  ctx.globalAlpha = 0.2;
  ctx.setLineDash([2, 4]);
  ctx.lineWidth = 1;
  for (let i = 0; i < corners.length; i++) {
    const c = corners[i];
    const floorZ = Math.max(0, state.tiles[c.y][c.x].zHeight);
    const topPos = projectPoint(c.x, c.y, plat.zBottom, 0, p);
    const botPos = projectPoint(c.x, c.y, floorZ, 0, p);
    ctx.beginPath();
    ctx.moveTo(topPos.sx, topPos.sy + hoverBob + 4);
    ctx.lineTo(botPos.sx, botPos.sy);
    ctx.stroke();
  }
  ctx.setLineDash([]);
  ctx.restore();
}

// Second Screen-Door Bayer Dither Ghost Layer for Occluded Floating Platforms!
// Rendered at the EXACT same coordinates AFTER the player underneath so the solid slab vanishes
// and the player remains 100% crisp & readable through the dithered transparency mesh!
function drawDitherGhostFloatingPlatform(
  ctx: CanvasRenderingContext2D,
  plat: FloatingPlatform,
  p: IsoProjection,
  nowSec: number
): void {
  const hoverBob = Math.sin(nowSec * 2.4 + plat.minX * 0.7) * 1.4;
  const slabThicknessPx = Math.max(6, Math.round((plat.zTop - plat.zBottom) * p.elevPx));
  const pattern = getScreenDoorDitherPattern(
    ctx,
    'rgba(56, 189, 248, 0.48)',
    'rgba(186, 230, 253, 0.85)'
  );

  // Outer perimeter corners of the entire floating platform deck
  const pNW = projectPoint(plat.minX - 0.5, plat.minY - 0.5, plat.zTop, 0, p);
  const pNE = projectPoint(plat.maxX + 0.5, plat.minY - 0.5, plat.zTop, 0, p);
  const pSE = projectPoint(plat.maxX + 0.5, plat.maxY + 0.5, plat.zTop, 0, p);
  const pSW = projectPoint(plat.minX - 0.5, plat.maxY + 0.5, plat.zTop, 0, p);
  const q = {
    nw: { x: pNW.sx, y: pNW.sy + hoverBob },
    ne: { x: pNE.sx, y: pNE.sy + hoverBob },
    se: { x: pSE.sx, y: pSE.sy + hoverBob },
    sw: { x: pSW.sx, y: pSW.sy + hoverBob },
  };
  const centerY = (q.nw.y + q.ne.y + q.se.y + q.sw.y) * 0.25;

  ctx.save();

  // 1. Dithered screen-door fill on the exact top deck footprint (50% transparent pixel holes!)
  traceQuad(ctx, q);
  ctx.fillStyle = pattern ?? 'rgba(56, 189, 248, 0.16)';
  ctx.fill();

  // 2. Dithered ghost side-rim thickness on front-facing edges
  const edges: Array<[Vec2, Vec2]> = [
    [q.nw, q.ne],
    [q.ne, q.se],
    [q.se, q.sw],
    [q.sw, q.nw],
  ];
  ctx.strokeStyle = plat.accentColor;
  ctx.globalAlpha = 0.65;
  ctx.setLineDash([3, 3]);
  ctx.lineWidth = 1.25;

  for (let i = 0; i < 4; i++) {
    const [a, b] = edges[i];
    if ((a.y + b.y) * 0.5 > centerY + 0.1) {
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(a.x, a.y + slabThicknessPx);
      ctx.lineTo(b.x, b.y + slabThicknessPx);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
    }
  }

  // 3. Crisp dashed holographic top perimeter outline at exact location
  ctx.globalAlpha = 0.85;
  ctx.lineWidth = 1.5;
  traceQuad(ctx, q);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.restore();
}

function isPillarOccludingFighter(
  state: WarlockArenaState,
  pillarX: number,
  pillarY: number,
  p: IsoProjection
): boolean {
  const pillarPt = projectPoint(pillarX, pillarY, 0, 0, p);
  for (let i = 0; i < state.fighters.length; i++) {
    const f = state.fighters[i];
    if (!f.alive) continue;
    const fPt = projectPoint(f.renderX, f.renderY, 0, 0, p);
    if (
      pillarPt.depth > fPt.depth &&
      Math.abs(pillarPt.sx - fPt.sx) < p.tileW * 0.9 &&
      Math.abs(pillarPt.sy - fPt.sy) < p.tileH * 2.2
    ) {
      return true;
    }
  }
  return false;
}

function drawPillar(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  p: IsoProjection,
  translucent: boolean
): void {
  ctx.save();
  ctx.globalAlpha = translucent ? 0.25 : 0.96;
  const hPx = Math.max(12, Math.round(p.elevPx * 1.9));
  drawArbitraryIsoBlock(
    ctx,
    cx,
    cy - hPx,
    p,
    0.56,
    hPx,
    '#475569',
    '#1e293b',
    '#0f172a',
    translucent ? 'rgba(56, 189, 248, 0.5)' : 'rgba(148, 163, 184, 0.35)',
    1
  );
  ctx.strokeStyle = translucent ? 'rgba(56, 189, 248, 0.7)' : 'rgba(6, 182, 212, 0.55)';
  ctx.lineWidth = 1.2;
  traceQuad(ctx, getTileQuad(cx, cy - hPx, p, 0.32));
  ctx.stroke();
  ctx.restore();
}

function drawRailTrain(
  ctx: CanvasRenderingContext2D,
  state: WarlockArenaState,
  tr: RailTrain,
  p: IsoProjection
): void {
  const loop = state.railLoop;
  const nextIdx = (tr.loopIndex + tr.direction + loop.length) % loop.length;
  const cur = loop[tr.loopIndex];
  const nxt = loop[nextIdx];
  const interpX = cur.x + (nxt.x - cur.x) * tr.stepProgress * 0.88;
  const interpY = cur.y + (nxt.y - cur.y) * tr.stepProgress * 0.88;

  const { sx, sy } = projectPoint(interpX, interpY, tr.zHeight, 0, p);

  ctx.save();
  ctx.fillStyle =
    tr.color === '#38bdf8' ? 'rgba(56, 189, 248, 0.22)' : 'rgba(245, 158, 11, 0.22)';
  traceQuad(ctx, getTileQuad(sx, sy + 10, p, 0.86));
  ctx.fill();

  drawArbitraryIsoBlock(
    ctx,
    sx,
    sy - 2,
    p,
    0.82,
    10,
    '#1e293b',
    '#0f172a',
    '#172033',
    tr.color
  );

  ctx.strokeStyle = tr.color;
  ctx.lineWidth = 1.6;
  traceQuad(ctx, getTileQuad(sx, sy - 2, p, 0.45));
  ctx.stroke();
  ctx.restore();
}

// Floating Stone Thwomp Guardian: ground warning shadow + carved monolith + Bayer dither occlusion!
function isPlayerOccludedByThwomp(
  state: WarlockArenaState,
  th: ThwompHazard,
  p: IsoProjection
): boolean {
  if (th.phase === 'GROUNDED') return false;
  const thPt = projectPoint(th.x, th.y, th.zCurrent, 0, p);
  for (let i = 0; i < state.fighters.length; i++) {
    const f = state.fighters[i];
    if (!f.alive) continue;
    const isViewer =
      f.controlType === 'P1' ||
      f.controlType === 'P2' ||
      (state.mode === 'AI_ROYALE' && i === 0);
    if (!isViewer) continue;
    if (f.zGround + f.airZ >= th.zCurrent + th.height * 0.5) continue;
    if (f.x === th.x && f.y === th.y) return true;
    const fPt = projectPoint(f.renderX + f.renderSubX, f.renderY + f.renderSubY, f.zGround, f.airZ, p);
    if (Math.abs(fPt.sx - thPt.sx) < p.tileW * 0.65 && Math.abs(fPt.sy - 14 - thPt.sy) < 34) {
      return true;
    }
  }
  return false;
}

function drawThwompShadow(
  ctx: CanvasRenderingContext2D,
  th: ThwompHazard,
  p: IsoProjection,
  nowSec: number
): void {
  const { sx, sy } = projectPoint(th.x, th.y, th.zGround, 0, p);
  const alt = Math.max(0, th.zCurrent - th.zGround);
  const shadowScale = Math.max(0.45, 1.0 - alt * 0.16);
  const isTelegraph = th.phase === 'TELEGRAPH' || th.phase === 'SLAMMING';

  ctx.save();
  if (isTelegraph) {
    const pulse = 0.55 + 0.45 * Math.sin(nowSec * 24);
    traceQuad(ctx, getTileQuad(sx, sy, p, 0.98));
    ctx.fillStyle = `rgba(244, 63, 94, ${0.22 + pulse * 0.25})`;
    ctx.fill();
    ctx.strokeStyle = '#fb7185';
    ctx.lineWidth = 1.8;
    ctx.stroke();
  } else {
    traceQuad(ctx, getTileQuad(sx, sy, p, 0.85 * shadowScale));
    ctx.fillStyle = 'rgba(2, 6, 23, 0.6)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(248, 113, 113, 0.35)';
    ctx.lineWidth = 1;
    ctx.stroke();
  }
  ctx.restore();
}

function drawThwompBody(
  ctx: CanvasRenderingContext2D,
  th: ThwompHazard,
  p: IsoProjection,
  nowSec: number,
  asDitherGhost: boolean
): void {
  const jitterX = th.phase === 'TELEGRAPH' ? Math.sin(nowSec * 65) * 3.0 : 0;
  const hoverBob = th.phase === 'HOVERING' ? Math.sin(nowSec * 3.2 + th.homeX) * 2.0 : 0;
  const bodyH = Math.max(12, Math.round(th.height * p.elevPx + 10 * (p.cosPitch / 0.866)));
  const { sx, sy } = projectPoint(th.x, th.y, th.zCurrent, 0, p);
  const drawX = sx + jitterX;
  const topY = sy - bodyH + hoverBob;

  ctx.save();

  if (asDitherGhost) {
    const pattern = getScreenDoorDitherPattern(
      ctx,
      'rgba(248, 113, 113, 0.46)',
      'rgba(254, 202, 202, 0.82)'
    );
    const qTop = getTileQuad(drawX, topY, p, 0.86);
    traceQuad(ctx, qTop);
    ctx.fillStyle = pattern ?? 'rgba(248, 113, 113, 0.16)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(251, 113, 133, 0.82)';
    ctx.setLineDash([3, 3]);
    ctx.lineWidth = 1.4;
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();
    return;
  }

  const isAlert = th.phase === 'TELEGRAPH' || th.phase === 'SLAMMING';
  const topCol = th.slamFlashTimer > 0 ? '#e2e8f0' : isAlert ? '#475569' : '#3b4a61';
  const leftCol = th.slamFlashTimer > 0 ? '#cbd5e1' : '#263244';
  const rightCol = th.slamFlashTimer > 0 ? '#94a3b8' : '#182130';
  const strokeCol = isAlert ? '#fb7185' : 'rgba(203, 213, 225, 0.48)';

  drawArbitraryIsoBlock(ctx, drawX, topY, p, 0.86, bodyH, topCol, leftCol, rightCol, strokeCol);

  // Carved glowing brow & angry eyes on the front face of the Thwomp monolith
  const faceY = topY + bodyH * 0.62;
  const eyeColor = isAlert ? '#fb7185' : th.phase === 'GROUNDED' ? '#fef08a' : '#fbbf24';
  ctx.fillStyle = '#090d16';
  ctx.fillRect(drawX - 8, faceY - 5, 16, 8);
  ctx.fillStyle = eyeColor;
  ctx.fillRect(drawX - 6, faceY - 3, 4.5, 3.5);
  ctx.fillRect(drawX + 1.5, faceY - 3, 4.5, 3.5);
  // Stern brow angle
  ctx.strokeStyle = '#020617';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(drawX - 7, faceY - 5);
  ctx.lineTo(drawX, faceY - 2);
  ctx.lineTo(drawX + 7, faceY - 5);
  ctx.stroke();

  ctx.restore();
}

function drawSharedTileHighlights(
  ctx: CanvasRenderingContext2D,
  state: WarlockArenaState,
  p: IsoProjection
): void {
  const buckets = new Map<string, Fighter[]>();
  for (let i = 0; i < state.fighters.length; i++) {
    const f = state.fighters[i];
    if (!f.alive) continue;
    const key = `${f.x},${f.y},${Math.round(f.zGround * 10)}`;
    const list = buckets.get(key);
    if (list) list.push(f);
    else buckets.set(key, [f]);
  }

  for (const group of buckets.values()) {
    if (group.length < 2) continue;
    const first = group[0];
    const { sx, sy } = projectPoint(first.x, first.y, Math.max(-0.4, first.zGround), 0, p);
    const q = getTileQuad(sx, sy, p, 0.94);

    ctx.save();
    traceQuad(ctx, q);
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.68)';
    ctx.lineWidth = 1.4;
    ctx.stroke();

    // Seam dividing the shared tile cleanly along the exact split axis in rotated world space!
    ctx.strokeStyle = 'rgba(226, 232, 240, 0.78)';
    ctx.setLineDash([3, 2]);
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    const isEW = first.subSlot === 'E' || first.subSlot === 'W';
    if (isEW) {
      // Split across E/W -> draw seam running N to S
      ctx.moveTo((q.nw.x + q.ne.x) * 0.5, (q.nw.y + q.ne.y) * 0.5);
      ctx.lineTo((q.sw.x + q.se.x) * 0.5, (q.sw.y + q.se.y) * 0.5);
    } else {
      // Split across N/S -> draw seam running W to E
      ctx.moveTo((q.nw.x + q.sw.x) * 0.5, (q.nw.y + q.sw.y) * 0.5);
      ctx.lineTo((q.ne.x + q.se.x) * 0.5, (q.ne.y + q.se.y) * 0.5);
    }
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();
  }
}

// Constant-size Warlock fighter rendering (players stay exact same visual size on 4x mat board!)
function drawFighter(
  ctx: CanvasRenderingContext2D,
  f: Fighter,
  p: IsoProjection,
  nowSec: number
): void {
  const groundZ = Math.max(-0.4, f.zGround);
  const effX = f.renderX + f.renderSubX;
  const effY = f.renderY + f.renderSubY;

  const groundPos = projectPoint(effX, effY, groundZ, 0, p);
  const bodyPos = projectPoint(effX, effY, groundZ, f.airZ, p);

  ctx.save();

  const shadowScale = Math.max(0.35, 1 - f.airZ * 0.24);
  ctx.fillStyle = 'rgba(2, 6, 23, 0.65)';
  ctx.beginPath();
  ctx.ellipse(
    groundPos.sx,
    groundPos.sy + 2,
    14 * shadowScale,
    7 * shadowScale,
    0,
    0,
    Math.PI * 2
  );
  ctx.fill();

  if (f.airZ > 0.15) {
    ctx.strokeStyle = 'rgba(226, 232, 240, 0.34)';
    ctx.setLineDash([2, 3]);
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(groundPos.sx, groundPos.sy);
    ctx.lineTo(bodyPos.sx, bodyPos.sy);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  if (f.invulnTimer > 0 && Math.floor(nowSec * 14) % 2 === 0) {
    ctx.globalAlpha = 0.55;
  }

  const bob = f.airZ <= 0.05 ? Math.sin(nowSec * 5.2 + f.teamId) * 1.5 : 0;
  const bx = bodyPos.sx;
  const by = bodyPos.sy - 14 + bob;

  if (f.controlType === 'P1' || f.controlType === 'P2') {
    ctx.strokeStyle = f.color;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(groundPos.sx, groundPos.sy + 2, 16, 8.5, 0, 0, Math.PI * 2);
    ctx.stroke();
  }

  const fillMain = f.hitFlashTimer > 0 ? '#ffffff' : f.color;
  ctx.fillStyle = fillMain;
  ctx.beginPath();
  ctx.moveTo(bx, by - 16);
  ctx.lineTo(bx + 12, by + 6);
  ctx.lineTo(bx + 8, by + 13);
  ctx.lineTo(bx - 8, by + 13);
  ctx.lineTo(bx - 12, by + 6);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#020617';
  ctx.lineWidth = 1.6;
  ctx.stroke();

  ctx.fillStyle = '#0b0f17';
  ctx.beginPath();
  ctx.arc(bx, by - 5, 5.2, 0, Math.PI * 2);
  ctx.fill();

  const faceOffset = {
    N: { x: 2, y: -2 },
    E: { x: 3, y: 1 },
    S: { x: -2, y: 2 },
    W: { x: -3, y: -1 },
  }[f.facing];
  ctx.fillStyle = f.accentColor;
  ctx.beginPath();
  ctx.arc(bx + faceOffset.x - 1.4, by - 5 + faceOffset.y, 1.4, 0, Math.PI * 2);
  ctx.arc(bx + faceOffset.x + 1.8, by - 5 + faceOffset.y, 1.4, 0, Math.PI * 2);
  ctx.fill();

  const tagY = by - 25;
  ctx.font = '600 10px "IBM Plex Mono", monospace';
  ctx.textAlign = 'center';
  const pctColor =
    f.damagePct >= 140 ? '#fb7185' : f.damagePct >= 70 ? '#fbbf24' : '#e2e8f0';
  const label = `${f.controlType === 'AI' ? f.name.split(' ')[0] : f.controlType} ${Math.round(
    f.damagePct
  )}%`;

  const w = ctx.measureText(label).width + 8;
  ctx.fillStyle = 'rgba(7, 9, 14, 0.82)';
  ctx.fillRect(bx - w / 2, tagY - 10, w, 13);
  ctx.fillStyle = pctColor;
  ctx.fillText(label, bx, tagY);

  for (let s = 0; s < f.maxStocks; s++) {
    ctx.fillStyle = s < f.stocks ? f.color : 'rgba(100, 116, 139, 0.35)';
    ctx.fillRect(bx - (f.maxStocks * 5) / 2 + s * 5.5, tagY + 4, 4, 3);
  }

  ctx.restore();
}

export function renderWarlockArena(
  ctx: CanvasRenderingContext2D,
  state: WarlockArenaState,
  cssW: number,
  cssH: number,
  nowMs: number,
  dpr = 1
): void {
  const tDynStart = performance.now();
  const nowSec = nowMs * 0.001;

  // Flat obsidian void clear (fast GPU fillRect, avoids expensive per-frame createRadialGradient)
  ctx.fillStyle = '#07090E';
  ctx.fillRect(0, 0, cssW, cssH);

  const shakeX =
    state.shakeIntensity > 0.2 ? (Math.random() - 0.5) * state.shakeIntensity * 2 : 0;
  const shakeY =
    state.shakeIntensity > 0.2 ? (Math.random() - 0.5) * state.shakeIntensity * 2 : 0;

  let tileW: number;
  let tileH: number;
  let originX: number;
  let originY: number;

  const pitchRad = (Math.max(15, Math.min(82, state.cameraPitchDeg)) * Math.PI) / 180;
  const sinPitch = Math.sin(pitchRad);
  const cosPitch = Math.cos(pitchRad);

  if (state.cameraMode === 'follow') {
    tileW = 56;
    tileH = Math.max(12, Math.round(tileW * sinPitch));
    const focus = state.fighters[0]?.alive
      ? state.fighters[0]
      : state.fighters.find((f) => f.alive) ?? state.fighters[0];
    const tmpP = makeProjection(
      state.gridSize,
      state.cameraAngleDeg,
      state.cameraPitchDeg,
      tileW,
      tileH,
      0,
      0
    );
    const fPt = projectPoint(
      focus ? focus.renderX + focus.renderSubX : tmpP.center,
      focus ? focus.renderY + focus.renderSubY : tmpP.center,
      focus ? Math.max(0, focus.zGround) : 1,
      0,
      tmpP
    );
    originX = Math.round(cssW * 0.5 - fPt.sx + shakeX);
    originY = Math.round(cssH * 0.54 - fPt.sy + shakeY);
  } else {
    // Fit the full 22x22 rotated mat board cleanly at ANY yaw (0..360°) & pitch (15..82°)!
    const rad = (state.cameraAngleDeg * Math.PI) / 180;
    const spanFactor = Math.max(1.0, Math.abs(Math.cos(rad)) + Math.abs(Math.sin(rad)));
    const effectiveGrid = state.gridSize * (0.76 + spanFactor * 0.24);
    const maxTileWByWidth = (cssW * 0.92) / effectiveGrid;
    const heightDenom = effectiveGrid * Math.max(0.26, sinPitch) + 4.4 * BASE_ELEV_FACTOR * cosPitch;
    const maxTileWByHeight = (cssH * 0.86) / heightDenom;
    tileW = Math.max(
      18,
      Math.min(44, Math.floor(Math.min(maxTileWByWidth, maxTileWByHeight)))
    );
    tileH = Math.max(8, Math.round(tileW * sinPitch));
    originX = Math.round(cssW * 0.5 + shakeX);
    originY = Math.round(cssH * (0.52 + 0.04 * cosPitch) + shakeY);
  }

  const p = makeProjection(
    state.gridSize,
    state.cameraAngleDeg,
    state.cameraPitchDeg,
    tileW,
    tileH,
    originX,
    originY
  );

  // Pass 1: Blit pre-rendered 484-tile sculpted terrain in ONE SINGLE drawImage (< 0.3ms!)
  const cache = ensureTerrainCache(state, tileW, tileH, dpr);
  const drawX = originX - cache.originX;
  const drawY = originY - cache.originY;
  ctx.drawImage(cache.canvas, drawX, drawY, cache.cssW, cache.cssH);

  // Pass 1B: Lightweight sparse dynamic overlays (only actively shaking props or crumbling warning tiles!)
  for (let y = 0; y < state.gridSize; y++) {
    const row = state.tiles[y];
    for (let x = 0; x < state.gridSize; x++) {
      const tile = row[x];
      if (tile.kind === 'CRUMBLING') {
        const warnPulse = 0.5 + 0.5 * Math.sin(nowSec * 14);
        if (warnPulse > 0.5) {
          const { sx, sy } = projectPoint(x, y, tile.zHeight, 0, p);
          traceQuad(ctx, getTileQuad(sx, sy, p, 0.96));
          ctx.fillStyle = 'rgba(234, 88, 12, 0.35)';
          ctx.fill();
        }
      }
      if (tile.propShakeTimer > 0) {
        const shakeOffset = Math.sin(nowSec * 55) * 2.8 * (tile.propShakeTimer / 0.28);
        const { sx, sy } = projectPoint(x, y, tile.zHeight, 0, p);
        if (tile.prop === 'STUMP') drawTreeStump(ctx, sx, sy, tileW, tileH, shakeOffset);
        if (tile.fenceMask !== 0) drawDirectionalFences(ctx, sx, sy, p, tile.fenceMask, shakeOffset);
      }
    }
  }

  // Pass 2: DD-08 Moving Rail Platforms & Thwomp Danger Shadows
  for (let i = 0; i < state.trains.length; i++) {
    drawRailTrain(ctx, state, state.trains[i], p);
  }
  for (let i = 0; i < state.thwomps.length; i++) {
    drawThwompShadow(ctx, state.thwomps[i], p, nowSec);
  }

  // Pass 2B: Shared-Tile Split Highlight Seam
  drawSharedTileHighlights(ctx, state, p);

  // Pass 3: Impact Shockwave Rings
  for (let i = 0; i < state.impactRings.length; i++) {
    const ring = state.impactRings[i];
    const pos = projectPoint(ring.x, ring.y, Math.max(0, ring.z), 0, p);
    const alpha = Math.max(0, ring.life / ring.maxLife);
    ctx.save();
    ctx.strokeStyle = ring.color;
    ctx.globalAlpha = alpha * 0.85;
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.ellipse(
      pos.sx,
      pos.sy,
      ring.radius * tileW * 0.45,
      ring.radius * tileH * 0.45,
      0,
      0,
      Math.PI * 2
    );
    ctx.stroke();
    ctx.restore();
  }

  // Determine which floating platforms & Thwomps currently occlude a viewer fighter
  const occludedPlatformIds = new Set<string>();
  for (let i = 0; i < state.floatingPlatforms.length; i++) {
    const plat = state.floatingPlatforms[i];
    if (isPlayerOccludedByPlatform(state, plat, p)) {
      occludedPlatformIds.add(plat.id);
    }
  }
  const occludedThwompIds = new Set<string>();
  for (let i = 0; i < state.thwomps.length; i++) {
    const th = state.thwomps[i];
    if (isPlayerOccludedByThwomp(state, th, p)) {
      occludedThwompIds.add(th.id);
    }
  }

  // Pass 4A: Ground-layer Fighters & Pillars sorted by exact arbitrary-angle depth
  type DrawItem =
    | { kind: 'fighter'; depth: number; fighter: Fighter }
    | { kind: 'pillar'; depth: number; tile: ArenaTile };

  const lowerItems: DrawItem[] = [];
  const upperFighters: Array<{ depth: number; fighter: Fighter }> = [];

  for (let i = 0; i < state.fighters.length; i++) {
    const f = state.fighters[i];
    if (!f.alive) continue;
    const effX = f.renderX + f.renderSubX;
    const effY = f.renderY + f.renderSubY;
    const dx = effX - p.center;
    const dy = effY - p.center;
    const depth = dx * p.cos - dy * p.sin + (dx * p.sin + dy * p.cos) + 0.05;

    const isAboveFloatingDeck =
      f.standingPlatformId !== null ||
      state.floatingPlatforms.some(
        (pl) =>
          f.x >= pl.minX &&
          f.x <= pl.maxX &&
          f.y >= pl.minY &&
          f.y <= pl.maxY &&
          f.zGround + f.airZ >= pl.zBottom
      );

    if (isAboveFloatingDeck) {
      upperFighters.push({ depth, fighter: f });
    } else {
      lowerItems.push({ kind: 'fighter', depth, fighter: f });
    }
  }

  for (let y = 0; y < state.gridSize; y++) {
    const row = state.tiles[y];
    for (let x = 0; x < state.gridSize; x++) {
      const tile = row[x];
      if (!tile.hasPillar) continue;
      const dx = x - p.center;
      const dy = y - p.center;
      const depth = dx * p.cos - dy * p.sin + (dx * p.sin + dy * p.cos) + 0.15;
      lowerItems.push({ kind: 'pillar', depth, tile });
    }
  }
  lowerItems.sort((a, b) => a.depth - b.depth);

  for (let i = 0; i < lowerItems.length; i++) {
    const item = lowerItems[i];
    if (item.kind === 'fighter') {
      drawFighter(ctx, item.fighter, p, nowSec);
    } else {
      const { sx, sy } = projectPoint(item.tile.x, item.tile.y, item.tile.zHeight, 0, p);
      const translucent = isPillarOccludingFighter(state, item.tile.x, item.tile.y, p);
      drawPillar(ctx, sx, sy, p, translucent);
    }
  }

  // Pass 4B: Non-occluded Solid Floating Platforms & Solid Thwomps
  const sortedPlatforms = [...state.floatingPlatforms].sort((a, b) => a.zTop - b.zTop);
  for (let i = 0; i < sortedPlatforms.length; i++) {
    const plat = sortedPlatforms[i];
    if (!occludedPlatformIds.has(plat.id)) {
      drawSolidFloatingPlatform(ctx, state, plat, p, nowSec);
    }
  }
  for (let i = 0; i < state.thwomps.length; i++) {
    const th = state.thwomps[i];
    if (!occludedThwompIds.has(th.id)) {
      drawThwompBody(ctx, th, p, nowSec, false);
    }
  }

  // Pass 4C: Second Screen-Door Bayer Dither Ghost Layer for Occluded Floating Platforms & Thwomps
  for (let i = 0; i < sortedPlatforms.length; i++) {
    const plat = sortedPlatforms[i];
    if (occludedPlatformIds.has(plat.id)) {
      drawDitherGhostFloatingPlatform(ctx, plat, p, nowSec);
    }
  }
  for (let i = 0; i < state.thwomps.length; i++) {
    const th = state.thwomps[i];
    if (occludedThwompIds.has(th.id)) {
      drawThwompBody(ctx, th, p, nowSec, true);
    }
  }

  // Pass 4D: Fighters standing ON TOP of (or jumping above) Floating Platforms
  upperFighters.sort((a, b) => a.depth - b.depth);
  for (let i = 0; i < upperFighters.length; i++) {
    drawFighter(ctx, upperFighters[i].fighter, p, nowSec);
  }

  // Pass 5: Projectiles (Fireballs & Scourge Hook Tethers)
  for (let i = 0; i < state.projectiles.length; i++) {
    const proj = state.projectiles[i];
    const pos = projectPoint(proj.x, proj.y, 0, proj.z, p);

    if (proj.kind === 'HOOK') {
      const owner = state.fighters.find((f) => f.id === proj.ownerId);
      if (owner && owner.alive) {
        const ownerPos = projectPoint(
          owner.renderX + owner.renderSubX,
          owner.renderY + owner.renderSubY,
          Math.max(0, owner.zGround),
          owner.airZ + 0.45,
          p
        );
        ctx.strokeStyle = '#34d399';
        ctx.lineWidth = 2.2;
        ctx.setLineDash([5, 4]);
        ctx.beginPath();
        ctx.moveTo(ownerPos.sx, ownerPos.sy - 8);
        ctx.lineTo(pos.sx, pos.sy - 8);
        ctx.stroke();
        ctx.setLineDash([]);
      }
    }

    ctx.save();
    ctx.fillStyle = proj.color;
    ctx.beginPath();
    ctx.arc(pos.sx, pos.sy - 8, proj.kind === 'FIREBALL' ? 7.5 : 5.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fff7ed';
    ctx.beginPath();
    ctx.arc(pos.sx, pos.sy - 8, 3.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Pass 6: Particles
  for (let i = 0; i < state.particles.length; i++) {
    const pt = state.particles[i];
    const pos = projectPoint(pt.x, pt.y, 0, Math.max(-0.5, pt.z), p);
    const alpha = Math.max(0, pt.life / pt.maxLife);
    ctx.fillStyle = pt.color;
    ctx.globalAlpha = alpha;
    ctx.fillRect(pos.sx - pt.size * 0.5, pos.sy - pt.size * 0.5, pt.size, pt.size);
  }
  ctx.globalAlpha = 1;

  // Pass 7: Floating Combat & Interaction Callouts
  ctx.font = '700 11px "Chakra Petch", sans-serif';
  ctx.textAlign = 'center';
  for (let i = 0; i < state.callouts.length; i++) {
    const c = state.callouts[i];
    const pos = projectPoint(c.x, c.y, 0, c.z, p);
    const alpha = Math.min(1, (c.life / c.maxLife) * 1.4);
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.fillStyle = '#020617';
    ctx.fillText(c.text, pos.sx + 1, pos.sy + 1);
    ctx.fillStyle = c.color;
    ctx.fillText(c.text, pos.sx, pos.sy);
    ctx.restore();
  }

  // Optional 4x4 Bayer optical scanline pass
  if (state.bayerDither) {
    ctx.fillStyle = 'rgba(2, 6, 23, 0.14)';
    for (let y = 0; y < cssH; y += 4) {
      ctx.fillRect(0, y, cssW, 1);
    }
  }

  warlockProfiler.recordStage('render.dynamic', performance.now() - tDynStart);
}
