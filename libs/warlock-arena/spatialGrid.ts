// Compile-Once Spatial Lookup Grid, BFS Safe-Zone Flow Field, Seeded Tectonic Fracture Segments,
// and Zero-GC Object Pool helpers.
// Built once at arena load and incrementally refreshed ONLY when `terrainVersion` advances.

import { ArenaTile, CardinalDir } from './types';

export const SAFETY_FLAG_SOLID = 1;
export const SAFETY_FLAG_LAVA = 2;
export const SAFETY_FLAG_CRUMBLING = 4;
export const SAFETY_FLAG_PILLAR = 8;
export const SAFETY_FLAG_STUMP = 16;
export const SAFETY_FLAG_SWITCH = 32;
export const SAFETY_FLAG_SPRING = 64;

export type FractureStatus = 'INTACT' | 'CRUMBLING' | 'FALLEN';

export interface FractureSegment {
  id: number;
  label: string;
  tileIndices: number[]; // Flat y * gridSize + x indices
  centroidX: number;
  centroidY: number;
  status: FractureStatus;
  crumbleTimer: number;
  fallOrder: number; // Deterministic non-linear order (mixes outer bastions, piers, and mid-bridges)
}

// Fast deterministic PRNG (Mulberry32) so matches & replays stay repeatable
export function createSeededRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Pre-baked O(1) typed-array spatial grid + BFS safe-zone recovery flow field
export class BakedSpatialGrid {
  public readonly size: number;
  public readonly cellCount: number;
  public readonly heights: Int8Array;
  public readonly safetyFlags: Uint8Array;
  public readonly safeDistField: Uint16Array;
  public readonly recoveryDx: Int8Array;
  public readonly recoveryDy: Int8Array;
  public readonly dirtyTileMask: Uint8Array;
  public dirtyTileCount = 0;
  public lastBakedVersion = -1;

  private readonly bfsQueue: Int16Array;

  constructor(gridSize: number) {
    this.size = gridSize;
    this.cellCount = gridSize * gridSize;
    this.heights = new Int8Array(this.cellCount);
    this.safetyFlags = new Uint8Array(this.cellCount);
    this.safeDistField = new Uint16Array(this.cellCount);
    this.recoveryDx = new Int8Array(this.cellCount);
    this.recoveryDy = new Int8Array(this.cellCount);
    this.dirtyTileMask = new Uint8Array(this.cellCount);
    this.bfsQueue = new Int16Array(this.cellCount);
  }

  public markDirty(x: number, y: number): void {
    const idx = y * this.size + x;
    if (this.dirtyTileMask[idx] === 0) {
      this.dirtyTileMask[idx] = 1;
      this.dirtyTileCount += 1;
    }
  }

  public clearDirty(): void {
    if (this.dirtyTileCount > 0) {
      this.dirtyTileMask.fill(0);
      this.dirtyTileCount = 0;
    }
  }

  /** Re-bakes typed-array lookup tables and the BFS safe-zone recovery flow field. */
  public bake(tiles: ArenaTile[][], terrainVersion: number): void {
    const n = this.size;
    let qHead = 0;
    let qTail = 0;
    this.safeDistField.fill(65535);
    this.recoveryDx.fill(0);
    this.recoveryDy.fill(0);

    for (let y = 0; y < n; y++) {
      const row = tiles[y];
      for (let x = 0; x < n; x++) {
        const idx = y * n + x;
        const t = row[x];
        this.heights[idx] = t.zHeight;

        let flags = 0;
        if (t.kind === 'LAVA') flags |= SAFETY_FLAG_LAVA;
        else flags |= SAFETY_FLAG_SOLID;
        if (t.kind === 'CRUMBLING') flags |= SAFETY_FLAG_CRUMBLING;
        if (t.hasPillar) flags |= SAFETY_FLAG_PILLAR;
        if (t.prop === 'STUMP') flags |= SAFETY_FLAG_STUMP;
        if (t.kind === 'SWITCH') flags |= SAFETY_FLAG_SWITCH;
        if (t.kind === 'SPRING') flags |= SAFETY_FLAG_SPRING;
        this.safetyFlags[idx] = flags;

        // Seed BFS with intact non-crumbling, non-pillar stone tiles
        if (t.kind !== 'LAVA' && t.kind !== 'CRUMBLING' && !t.hasPillar) {
          this.safeDistField[idx] = 0;
          this.bfsQueue[qTail++] = idx;
        }
      }
    }

    // Multi-source BFS expanding outward from safe tiles across lava/crumbling voids
    const dxArr = [0, 1, 0, -1];
    const dyArr = [-1, 0, 1, 0];

    while (qHead < qTail) {
      const cur = this.bfsQueue[qHead++];
      const cx = cur % n;
      const cy = (cur - cx) / n;
      const nextDist = this.safeDistField[cur] + 1;

      for (let d = 0; d < 4; d++) {
        const nx = cx + dxArr[d];
        const ny = cy + dyArr[d];
        if (nx < 0 || ny < 0 || nx >= n || ny >= n) continue;
        const nIdx = ny * n + nx;
        if (this.safeDistField[nIdx] <= nextDist) continue;
        this.safeDistField[nIdx] = nextDist;
        // Point from (nx, ny) back toward (cx, cy) — instant O(1) escape vector!
        this.recoveryDx[nIdx] = cx - nx;
        this.recoveryDy[nIdx] = cy - ny;
        this.bfsQueue[qTail++] = nIdx;
      }
    }

    this.lastBakedVersion = terrainVersion;
  }

  /** O(1) lookup: returns the best discrete cardinal direction to escape lava/crumbling toward intact stone. */
  public getRecoveryDir(x: number, y: number, fallbackX: number, fallbackY: number): CardinalDir {
    const idx = y * this.size + x;
    const dx = this.recoveryDx[idx];
    const dy = this.recoveryDy[idx];
    if (dx !== 0 || dy !== 0) {
      if (Math.abs(dx) >= Math.abs(dy)) return dx > 0 ? 'E' : 'W';
      return dy > 0 ? 'S' : 'N';
    }
    const fdx = fallbackX - x;
    const fdy = fallbackY - y;
    if (Math.abs(fdx) >= Math.abs(fdy)) return fdx >= 0 ? 'E' : 'W';
    return fdy >= 0 ? 'S' : 'N';
  }

  public isSafeTile(x: number, y: number): boolean {
    if (x < 0 || y < 0 || x >= this.size || y >= this.size) return false;
    const f = this.safetyFlags[y * this.size + x];
    return (f & SAFETY_FLAG_SOLID) !== 0 && (f & SAFETY_FLAG_CRUMBLING) === 0;
  }
}

const COMPASS_NAMES: Array<{ check: (dx: number, dy: number) => boolean; name: string }> = [
  { check: (dx, dy) => dx < -1.5 && dy < -1.5, name: 'NW' },
  { check: (dx, dy) => dx > 1.5 && dy < -1.5, name: 'NE' },
  { check: (dx, dy) => dx < -1.5 && dy > 1.5, name: 'SW' },
  { check: (dx, dy) => dx > 1.5 && dy > 1.5, name: 'SE' },
  { check: (_dx, dy) => dy < -1.5, name: 'North' },
  { check: (_dx, dy) => dy > 1.5, name: 'South' },
  { check: (dx, _dy) => dx < -1.5, name: 'West' },
  { check: (dx, _dy) => dx > 1.5, name: 'East' },
];

const NOUN_LABELS = ['Bastion Slab', 'Flank Pier', 'Ridge Block', 'Outcrop', 'Ledge Sector', 'Bridge Span'];

// Partitions all non-core stone tiles into irregular organic tectonic blocks (non-linear collapse!)
export function buildFractureSegments(
  tiles: ArenaTile[][],
  gridSize: number,
  seed: number
): FractureSegment[] {
  const rng = createSeededRng(seed);
  const center = (gridSize - 1) * 0.5;
  const assigned = new Int16Array(gridSize * gridSize).fill(-1);

  // Protect central 6x6 high citadel core so sudden death always has dramatic solid footing!
  const eligible: number[] = [];
  for (let y = 0; y < gridSize; y++) {
    for (let x = 0; x < gridSize; x++) {
      const tile = tiles[y][x];
      if (tile.kind === 'LAVA') continue;
      const distCore = Math.max(Math.abs(x - center), Math.abs(y - center));
      if (distCore <= 2.6) continue; // Keep central citadel safe!
      eligible.push(y * gridSize + x);
    }
  }

  // Generate ~24 organic tectonic seed centers spread across outer & mid-arena bands
  const seedCount = 24;
  const seeds: Array<{ x: number; y: number; weight: number }> = [];
  for (let i = 0; i < seedCount; i++) {
    const angle = (i / seedCount) * Math.PI * 2 + (rng() - 0.5) * 0.25;
    // Mix outer perimeter blocks AND mid-ring bridge notches for unpredictable non-linear collapse!
    const radius = i % 3 === 0 ? 4.4 + rng() * 1.8 : 6.8 + rng() * 2.8;
    const sx = Math.max(1, Math.min(gridSize - 2, center + Math.cos(angle) * radius));
    const sy = Math.max(1, Math.min(gridSize - 2, center + Math.sin(angle) * radius));
    seeds.push({ x: sx, y: sy, weight: 0.78 + rng() * 0.55 });
  }

  // Assign each eligible tile to its nearest weighted Voronoi tectonic seed (produces jagged chunky slabs!)
  const buckets = new Map<number, number[]>();
  for (let i = 0; i < eligible.length; i++) {
    const idx = eligible[i];
    const x = idx % gridSize;
    const y = (idx - x) / gridSize;
    let bestSeed = 0;
    let bestDist = Infinity;
    for (let s = 0; s < seeds.length; s++) {
      const dx = x - seeds[s].x;
      const dy = y - seeds[s].y;
      const d = (dx * dx + dy * dy) * seeds[s].weight;
      if (d < bestDist) {
        bestDist = d;
        bestSeed = s;
      }
    }
    assigned[idx] = bestSeed;
    let list = buckets.get(bestSeed);
    if (!list) {
      list = [];
      buckets.set(bestSeed, list);
    }
    list.push(idx);
  }

  // Build FractureSegment records and assign a non-linear collapse order
  const rawSegments: Array<FractureSegment & { sortKey: number }> = [];
  let nextId = 1;

  for (const [, tileIndices] of buckets.entries()) {
    if (tileIndices.length < 4) continue;
    let sumX = 0;
    let sumY = 0;
    for (let i = 0; i < tileIndices.length; i++) {
      const idx = tileIndices[i];
      sumX += idx % gridSize;
      sumY += Math.floor(idx / gridSize);
    }
    const cx = sumX / tileIndices.length;
    const cy = sumY / tileIndices.length;
    const dx = cx - center;
    const dy = cy - center;
    const radialDist = Math.hypot(dx, dy);

    const dirName = COMPASS_NAMES.find((c) => c.check(dx, dy))?.name ?? 'Inner';
    const noun = NOUN_LABELS[nextId % NOUN_LABELS.length];

    // Non-linear priority: slightly favor outer slabs, with strong randomized jitter
    // so mid-ring notches & flank piers break away dramatically out of order!
    const sortKey = -radialDist * 0.45 + rng() * 5.2;

    rawSegments.push({
      id: nextId,
      label: `${dirName} ${noun}`,
      tileIndices,
      centroidX: cx,
      centroidY: cy,
      status: 'INTACT',
      crumbleTimer: 0,
      fallOrder: 0,
      sortKey,
    });
    nextId += 1;
  }

  rawSegments.sort((a, b) => a.sortKey - b.sortKey);

  return rawSegments.map((seg, i) => ({
    id: seg.id,
    label: seg.label,
    tileIndices: seg.tileIndices,
    centroidX: seg.centroidX,
    centroidY: seg.centroidY,
    status: seg.status,
    crumbleTimer: seg.crumbleTimer,
    fallOrder: i + 1,
  }));
}

// Reusable Zero-GC Object Pool (pre-allocated slots, zero array splice garbage!)
export class FixedObjectPool<T> {
  public readonly active: T[] = [];
  private readonly free: T[] = [];
  private readonly maxSize: number;
  private readonly factory: () => T;

  constructor(maxSize: number, factory: () => T) {
    this.maxSize = maxSize;
    this.factory = factory;
    for (let i = 0; i < Math.min(32, maxSize); i++) {
      this.free.push(factory());
    }
  }

  public acquire(): T {
    if (this.free.length > 0) {
      const obj = this.free.pop()!;
      this.active.push(obj);
      return obj;
    }
    if (this.active.length < this.maxSize) {
      const obj = this.factory();
      this.active.push(obj);
      return obj;
    }
    // Recycle oldest active slot cleanly when pool hits cap
    const recycled = this.active.shift()!;
    this.active.push(recycled);
    return recycled;
  }

  public releaseAt(index: number): void {
    const lastIdx = this.active.length - 1;
    const item = this.active[index];
    if (index !== lastIdx) {
      this.active[index] = this.active[lastIdx];
    }
    this.active.pop();
    this.free.push(item);
  }

  public clear(): void {
    while (this.active.length > 0) {
      this.free.push(this.active.pop()!);
    }
  }
}
