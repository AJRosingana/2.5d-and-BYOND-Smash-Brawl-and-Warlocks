// Zero-GC Per-Component Compute Efficiency Profiler & Intelligent Deferral Tracker
// Measures exact wall-clock cost of simulation, AI, terrain cache builds, entity rendering,
// and React HUD reconciliations, plus tracks effective tempo vs requested tempoScale.

export type ComputeStageId =
  | 'sim.step'
  | 'sim.ai'
  | 'sim.spatialBake'
  | 'render.terrainCache'
  | 'render.dynamic'
  | 'ui.hudSync'
  | 'frame.total';

export interface StageMetricSnapshot {
  id: ComputeStageId;
  label: string;
  avgMs: number;
  peakMs: number;
  lastMs: number;
  callsPerSec: number;
}

export interface ComputeProfileSnapshot {
  fps: number;
  frameAvgMs: number;
  framePeakMs: number;
  targetTempo: number;
  effectiveTempo: number;
  simTicksPerSec: number;
  terrainCacheHitRatePct: number;
  terrainCacheRebuilds: number;
  dirtyRectRebuilds: number;
  lastDirtyTileRatio: string;
  deferredHudFrames: number;
  deferredAiTicks: number;
  stages: StageMetricSnapshot[];
  bottleneckLabel: string;
}

interface InternalStage {
  id: ComputeStageId;
  label: string;
  emaMs: number;
  peakMs: number;
  lastMs: number;
  callsInWindow: number;
  callsPerSec: number;
}

const STAGE_LABELS: Record<ComputeStageId, string> = {
  'sim.step': 'Physics & Collisions',
  'sim.ai': 'Gambit AI Decisions',
  'sim.spatialBake': 'Spatial Flow-Field Bake',
  'render.terrainCache': 'Terrain Cache / Dirty Rect',
  'render.dynamic': 'Dynamic Scene Render',
  'ui.hudSync': 'React HUD Sync',
  'frame.total': 'Total Frame Time',
};

export class ComputeProfiler {
  private readonly stages: Record<ComputeStageId, InternalStage>;
  private readonly stageOrder: ComputeStageId[] = [
    'sim.step',
    'sim.ai',
    'sim.spatialBake',
    'render.terrainCache',
    'render.dynamic',
    'ui.hudSync',
    'frame.total',
  ];

  private windowStartMs = performance.now();
  private framesInWindow = 0;
  private simTicksInWindow = 0;
  private fps = 60;
  private simTicksPerSec = 60;
  private targetTempo = 1.0;

  private terrainCacheHits = 0;
  private terrainCacheRebuilds = 0;
  private dirtyRectRebuilds = 0;
  private lastDirtyTileRatio = '0/484';
  private deferredHudFrames = 0;
  private deferredAiTicks = 0;
  private consoleLogEnabled = false;
  private lastConsoleLogMs = 0;

  constructor() {
    this.stages = {
      'sim.step': this.makeStage('sim.step'),
      'sim.ai': this.makeStage('sim.ai'),
      'sim.spatialBake': this.makeStage('sim.spatialBake'),
      'render.terrainCache': this.makeStage('render.terrainCache'),
      'render.dynamic': this.makeStage('render.dynamic'),
      'ui.hudSync': this.makeStage('ui.hudSync'),
      'frame.total': this.makeStage('frame.total'),
    };
  }

  private makeStage(id: ComputeStageId): InternalStage {
    return {
      id,
      label: STAGE_LABELS[id],
      emaMs: 0,
      peakMs: 0,
      lastMs: 0,
      callsInWindow: 0,
      callsPerSec: 0,
    };
  }

  public setConsoleLogging(enabled: boolean): void {
    this.consoleLogEnabled = enabled;
  }

  public isConsoleLogging(): boolean {
    return this.consoleLogEnabled;
  }

  public recordStage(id: ComputeStageId, durationMs: number): void {
    const s = this.stages[id];
    s.lastMs = durationMs;
    s.emaMs = s.emaMs === 0 ? durationMs : s.emaMs * 0.88 + durationMs * 0.12;
    if (durationMs > s.peakMs) {
      s.peakMs = durationMs;
    } else {
      // Gently decay peak over time so transient spikes don't stay stuck forever
      s.peakMs = Math.max(durationMs, s.peakMs * 0.996);
    }
    s.callsInWindow += 1;
  }

  public recordTerrainCache(hit: boolean): void {
    if (hit) {
      this.terrainCacheHits += 1;
    } else {
      this.terrainCacheRebuilds += 1;
    }
  }

  public recordDirtyRectRebuild(tilesRedrawn: number, totalTiles: number): void {
    this.dirtyRectRebuilds += 1;
    this.lastDirtyTileRatio = `${tilesRedrawn}/${totalTiles}`;
  }

  public recordDeferredHud(): void {
    this.deferredHudFrames += 1;
  }

  public recordDeferredAi(): void {
    this.deferredAiTicks += 1;
  }

  public recordFrame(simTicksThisFrame: number, targetTempo: number, nowMs: number): void {
    this.framesInWindow += 1;
    this.simTicksInWindow += simTicksThisFrame;
    this.targetTempo = targetTempo;

    const elapsedMs = nowMs - this.windowStartMs;
    if (elapsedMs >= 500) {
      const sec = elapsedMs * 0.001;
      this.fps = Math.round(this.framesInWindow / sec);
      this.simTicksPerSec = this.simTicksInWindow / sec;
      for (const id of this.stageOrder) {
        const s = this.stages[id];
        s.callsPerSec = Math.round(s.callsInWindow / sec);
        s.callsInWindow = 0;
      }
      this.framesInWindow = 0;
      this.simTicksInWindow = 0;
      this.windowStartMs = nowMs;

      if (this.consoleLogEnabled && nowMs - this.lastConsoleLogMs >= 2000) {
        this.lastConsoleLogMs = nowMs;
        const snap = this.getSnapshot();
        console.info(
          `[WarlockArena Compute] ${snap.fps} FPS | Frame ${snap.frameAvgMs.toFixed(2)}ms (peak ${snap.framePeakMs.toFixed(2)}ms) | Tempo ${snap.effectiveTempo.toFixed(2)}x/${snap.targetTempo.toFixed(2)}x | Cache ${snap.terrainCacheHitRatePct.toFixed(1)}% | Deferred HUD:${snap.deferredHudFrames} AI:${snap.deferredAiTicks} | Bottleneck: ${snap.bottleneckLabel}`
        );
      }
    }
  }

  public resetPeaks(): void {
    for (const id of this.stageOrder) {
      this.stages[id].peakMs = this.stages[id].emaMs;
    }
    this.terrainCacheHits = 0;
    this.terrainCacheRebuilds = 0;
    this.dirtyRectRebuilds = 0;
    this.lastDirtyTileRatio = '0/484';
    this.deferredHudFrames = 0;
    this.deferredAiTicks = 0;
  }

  public getSnapshot(): ComputeProfileSnapshot {
    const stages = this.stageOrder.map((id) => {
      const s = this.stages[id];
      return {
        id: s.id,
        label: s.label,
        avgMs: s.emaMs,
        peakMs: s.peakMs,
        lastMs: s.lastMs,
        callsPerSec: s.callsPerSec,
      };
    });

    // Identify highest non-total compute stage
    let topStage = stages[0];
    for (const st of stages) {
      if (st.id === 'frame.total') continue;
      if (st.avgMs > topStage.avgMs) topStage = st;
    }

    const totalLookups = this.terrainCacheHits + this.terrainCacheRebuilds + this.dirtyRectRebuilds;
    const hitRate = totalLookups > 0 ? (this.terrainCacheHits / totalLookups) * 100 : 100;
    const effectiveTempo = this.simTicksPerSec / 60;

    return {
      fps: this.fps,
      frameAvgMs: this.stages['frame.total'].emaMs,
      framePeakMs: this.stages['frame.total'].peakMs,
      targetTempo: this.targetTempo,
      effectiveTempo,
      simTicksPerSec: this.simTicksPerSec,
      terrainCacheHitRatePct: hitRate,
      terrainCacheRebuilds: this.terrainCacheRebuilds,
      dirtyRectRebuilds: this.dirtyRectRebuilds,
      lastDirtyTileRatio: this.lastDirtyTileRatio,
      deferredHudFrames: this.deferredHudFrames,
      deferredAiTicks: this.deferredAiTicks,
      stages,
      bottleneckLabel:
        topStage.avgMs < 0.25 ? 'Idle / Optimal' : `${topStage.label} (${topStage.avgMs.toFixed(2)}ms)`,
    };
  }
}

export const warlockProfiler = new ComputeProfiler();
