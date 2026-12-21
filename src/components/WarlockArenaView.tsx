import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Pause,
  Play,
  RotateCcw,
  RotateCw,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  ARENA_PRESETS,
  ArenaCareerStats,
  ArenaPresetId,
  CAMERA_RIG_PRESETS,
  castSpell,
  CombatLogEntry,
  computeCameraOptics,
  ComputeProfileSnapshot,
  createWarlockArenaState,
  Fighter,
  GamePhase,
  loadCareerStats,
  MatchMode,
  NKRO_BITS,
  renderWarlockArena,
  saveCareerStats,
  SpellSlot,
  stepWarlockArena,
  triggerJump,
  warlockAudio,
  WarlockArenaState,
  warlockProfiler,
  ZeroGCNKROInput,
} from '../../libs/warlock-arena';

interface HudSnapshot {
  phase: GamePhase;
  roundTime: number;
  shrinkStage: number;
  maxShrinkStages: number;
  nextShrinkIn: number;
  trainDirection: 1 | -1;
  trainBoosted: boolean;
  fighters: Array<{
    id: string;
    name: string;
    controlType: Fighter['controlType'];
    color: string;
    damagePct: number;
    hp: number;
    stocks: number;
    maxStocks: number;
    alive: boolean;
    kos: number;
    stomps: number;
    springCombo: number;
    ridingTrain: boolean;
  }>;
  p1Spells: SpellSlot[];
  combatLog: CombatLogEntry[];
  winnerId: string | null;
  winnerName: string | null;
  bestDomino: number;
  bestStomp: number;
}

function buildHudSnapshot(state: WarlockArenaState): HudSnapshot {
  const p1 = state.fighters[0];
  return {
    phase: state.phase,
    roundTime: state.roundTime,
    shrinkStage: state.shrinkStage,
    maxShrinkStages: state.maxShrinkStages,
    nextShrinkIn: state.nextShrinkIn,
    trainDirection: state.trainDirection,
    trainBoosted: state.trainSpeedBoostTimer > 0,
    fighters: state.fighters.map((f) => ({
      id: f.id,
      name: f.name,
      controlType: f.controlType,
      color: f.color,
      damagePct: f.damagePct,
      hp: f.hp,
      stocks: f.stocks,
      maxStocks: f.maxStocks,
      alive: f.alive,
      kos: f.kos,
      stomps: f.stomps,
      springCombo: f.springCombo,
      ridingTrain: f.ridingTrainId !== null,
    })),
    p1Spells: p1 ? p1.spells.map((s) => ({ ...s })) : [],
    combatLog: state.combatLog.map((e) => ({ ...e })),
    winnerId: state.winnerId,
    winnerName: state.winnerName,
    bestDomino: state.bestDominoThisMatch,
    bestStomp: state.bestStompThisMatch,
  };
}

function formatTimer(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

const FIXED_SIM_DT = 1 / 60;
const MAX_CATCHUP_STEPS = 4;
const FRAME_HUD_BUDGET_MS = 9.5;

function normalizeAngle(deg: number): number {
  return ((deg % 360) + 360) % 360;
}

export const WarlockArenaView: React.FC = () => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const nkroRef = useRef<ZeroGCNKROInput>(new ZeroGCNKROInput());
  const pointersRef = useRef<
    Map<number, { startX: number; startY: number; curX: number; curY: number }>
  >(new Map());
  const prevPinchCenterRef = useRef<{ x: number; y: number } | null>(null);
  const stateRef = useRef<WarlockArenaState>(
    createWarlockArenaState('1P_VS_AI', 'citadel_ring', false)
  );
  const matchRecordedRef = useRef<boolean>(false);
  const profilerOpenRef = useRef<boolean>(false);

  const [mode, setMode] = useState<MatchMode>('1P_VS_AI');
  const [presetId, setPresetId] = useState<ArenaPresetId>('citadel_ring');
  const [cameraAngleDeg, setCameraAngleDeg] = useState<number>(22.5);
  const [cameraPitchDeg, setCameraPitchDeg] = useState<number>(30);
  const [cameraGuideOpen, setCameraGuideOpen] = useState<boolean>(false);
  const [cameraMode, setCameraMode] = useState<'full' | 'follow'>('full');
  const [tempoScale, setTempoScale] = useState<number>(1.0);
  const [autocastEnabled, setAutocastEnabled] = useState(true);
  const [lavaShrinkEnabled, setLavaShrinkEnabled] = useState(true);
  const [bayerDither, setBayerDither] = useState(false);
  const [soundEnabled, setSoundEnabled] = useState(() => warlockAudio.isEnabled());
  const [profilerOpen, setProfilerOpen] = useState<boolean>(false);
  const [consoleLogEnabled, setConsoleLogEnabled] = useState<boolean>(false);
  const [profile, setProfile] = useState<ComputeProfileSnapshot>(() =>
    warlockProfiler.getSnapshot()
  );
  const [career, setCareer] = useState<ArenaCareerStats>(() => loadCareerStats());
  const [hud, setHud] = useState<HudSnapshot>(() => buildHudSnapshot(stateRef.current));

  // Sync toggles directly into mutable simulation state
  useEffect(() => {
    stateRef.current.cameraAngleDeg = cameraAngleDeg;
  }, [cameraAngleDeg]);

  useEffect(() => {
    stateRef.current.cameraPitchDeg = cameraPitchDeg;
  }, [cameraPitchDeg]);

  useEffect(() => {
    stateRef.current.cameraMode = cameraMode;
  }, [cameraMode]);

  useEffect(() => {
    stateRef.current.tempoScale = tempoScale;
  }, [tempoScale]);

  useEffect(() => {
    stateRef.current.autocastEnabled = autocastEnabled;
  }, [autocastEnabled]);

  useEffect(() => {
    stateRef.current.lavaShrinkEnabled = lavaShrinkEnabled;
  }, [lavaShrinkEnabled]);

  useEffect(() => {
    stateRef.current.bayerDither = bayerDither;
  }, [bayerDither]);

  useEffect(() => {
    profilerOpenRef.current = profilerOpen;
    if (profilerOpen) {
      setProfile(warlockProfiler.getSnapshot());
    }
  }, [profilerOpen]);

  useEffect(() => {
    warlockProfiler.setConsoleLogging(consoleLogEnabled);
  }, [consoleLogEnabled]);

  const rebuildArena = useCallback(
    (nextMode: MatchMode, nextPreset: ArenaPresetId, autoStart: boolean) => {
      const fresh = createWarlockArenaState(nextMode, nextPreset, autoStart);
      fresh.cameraAngleDeg = cameraAngleDeg;
      fresh.cameraPitchDeg = cameraPitchDeg;
      fresh.cameraMode = cameraMode;
      fresh.tempoScale = tempoScale;
      fresh.autocastEnabled = autocastEnabled;
      fresh.lavaShrinkEnabled = lavaShrinkEnabled;
      fresh.bayerDither = bayerDither;
      stateRef.current = fresh;
      matchRecordedRef.current = false;
      nkroRef.current.clearAll();
      setHud(buildHudSnapshot(fresh));
    },
    [
      autocastEnabled,
      bayerDither,
      cameraAngleDeg,
      cameraMode,
      cameraPitchDeg,
      lavaShrinkEnabled,
      tempoScale,
    ]
  );

  const handleStartMatch = () => {
    rebuildArena(mode, presetId, true);
  };

  const handleTogglePause = () => {
    const s = stateRef.current;
    if (s.phase === 'PLAYING') {
      s.phase = 'PAUSED';
    } else if (s.phase === 'PAUSED') {
      s.phase = 'PLAYING';
    }
    setHud(buildHudSnapshot(s));
  };

  const handleStepAngle = useCallback((deltaDeg: number) => {
    setCameraAngleDeg((prev) => normalizeAngle(Math.round((prev + deltaDeg) * 2) / 2));
  }, []);

  const handleStepPitch = useCallback((deltaDeg: number) => {
    setCameraPitchDeg((prev) =>
      Math.max(15, Math.min(82, Math.round((prev + deltaDeg) * 2) / 2))
    );
  }, []);

  const activeOptics = computeCameraOptics(cameraAngleDeg, cameraPitchDeg);

  const handleToggleSound = () => {
    const next = !soundEnabled;
    setSoundEnabled(next);
    warlockAudio.setEnabled(next);
  };

  const handleCastP1Spell = (spellIndex: number) => {
    const s = stateRef.current;
    if (s.phase !== 'PLAYING') return;
    const p1 = s.fighters[0];
    if (p1 && p1.alive) {
      castSpell(s, p1, spellIndex, false);
    }
  };

  const handleP1JumpClick = () => {
    const s = stateRef.current;
    if (s.phase !== 'PLAYING') return;
    const p1 = s.fighters[0];
    if (p1 && p1.alive) {
      triggerJump(s, p1);
    }
  };

  const clearTouchMoveBits = useCallback(() => {
    const nkro = nkroRef.current;
    nkro.setBit(NKRO_BITS.P1_UP, false);
    nkro.setBit(NKRO_BITS.P1_DOWN, false);
    nkro.setBit(NKRO_BITS.P1_LEFT, false);
    nkro.setBit(NKRO_BITS.P1_RIGHT, false);
  }, []);

  const handleCanvasPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    pointersRef.current.set(e.pointerId, {
      startX: e.clientX,
      startY: e.clientY,
      curX: e.clientX,
      curY: e.clientY,
    });
    if (pointersRef.current.size === 2) {
      const pts = Array.from(pointersRef.current.values());
      prevPinchCenterRef.current = {
        x: (pts[0].curX + pts[1].curX) / 2,
        y: (pts[0].curY + pts[1].curY) / 2,
      };
      clearTouchMoveBits();
    }
  };

  const handleCanvasPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const ptr = pointersRef.current.get(e.pointerId);
    if (!ptr) return;
    ptr.curX = e.clientX;
    ptr.curY = e.clientY;

    const activeCount = pointersRef.current.size;
    if (activeCount === 1) {
      // Single-pointer virtual joystick driving P1 NKRO movement bits
      if (stateRef.current.phase !== 'PLAYING') return;
      const dx = ptr.curX - ptr.startX;
      const dy = ptr.curY - ptr.startY;
      const deadzone = 16;
      const nkro = nkroRef.current;
      nkro.setBit(NKRO_BITS.P1_LEFT, dx < -deadzone);
      nkro.setBit(NKRO_BITS.P1_RIGHT, dx > deadzone);
      nkro.setBit(NKRO_BITS.P1_UP, dy < -deadzone);
      nkro.setBit(NKRO_BITS.P1_DOWN, dy > deadzone);
    } else if (activeCount >= 2) {
      // Two-pointer drag: smoothly orbit camera yaw (X) and pitch (Y)
      const pts = Array.from(pointersRef.current.values());
      const cx = (pts[0].curX + pts[1].curX) / 2;
      const cy = (pts[0].curY + pts[1].curY) / 2;
      const prev = prevPinchCenterRef.current;
      if (prev) {
        const dx = cx - prev.x;
        const dy = cy - prev.y;
        setCameraAngleDeg((deg) => normalizeAngle(deg + dx * 0.45));
        setCameraPitchDeg((deg) => Math.max(15, Math.min(75, deg - dy * 0.35)));
      }
      prevPinchCenterRef.current = { x: cx, y: cy };
    }
  };

  const handleCanvasPointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    pointersRef.current.delete(e.pointerId);
    if (pointersRef.current.size < 2) {
      prevPinchCenterRef.current = null;
    }
    if (pointersRef.current.size === 0) {
      clearTouchMoveBits();
    }
  };

  // Zero-GC 128-bit NKRO Keyboard Listener (suppressing OS repeat & scroll traps)
  useEffect(() => {
    const mapCodeToBit = (code: string, currentMode: MatchMode): number | null => {
      if (currentMode === '2P_LOCAL') {
        switch (code) {
          case 'KeyW': return NKRO_BITS.P1_UP;
          case 'KeyS': return NKRO_BITS.P1_DOWN;
          case 'KeyA': return NKRO_BITS.P1_LEFT;
          case 'KeyD': return NKRO_BITS.P1_RIGHT;
          case 'Space': return NKRO_BITS.P1_JUMP;
          case 'KeyF': case 'Digit1': return NKRO_BITS.P1_SPELL_0;
          case 'KeyG': case 'Digit2': return NKRO_BITS.P1_SPELL_1;
          case 'KeyH': case 'Digit3': return NKRO_BITS.P1_SPELL_2;
          case 'KeyR': case 'Digit4': return NKRO_BITS.P1_SPELL_3;

          case 'ArrowUp': case 'Numpad8': return NKRO_BITS.P2_UP;
          case 'ArrowDown': case 'Numpad2': return NKRO_BITS.P2_DOWN;
          case 'ArrowLeft': case 'Numpad4': return NKRO_BITS.P2_LEFT;
          case 'ArrowRight': case 'Numpad6': return NKRO_BITS.P2_RIGHT;
          case 'ShiftRight': case 'Enter': case 'Numpad5': return NKRO_BITS.P2_JUMP;
          case 'KeyJ': case 'Numpad1': return NKRO_BITS.P2_SPELL_0;
          case 'KeyK': case 'Numpad3': return NKRO_BITS.P2_SPELL_1;
          case 'KeyL': case 'Numpad7': return NKRO_BITS.P2_SPELL_2;
          case 'KeyU': case 'Numpad0': return NKRO_BITS.P2_SPELL_3;
          default: return null;
        }
      } else {
        // 1P vs AI: accept both WASD & Arrow keys + J/K/L/U or 1/2/3/4
        switch (code) {
          case 'KeyW': case 'ArrowUp': case 'Numpad8': return NKRO_BITS.P1_UP;
          case 'KeyS': case 'ArrowDown': case 'Numpad2': return NKRO_BITS.P1_DOWN;
          case 'KeyA': case 'ArrowLeft': case 'Numpad4': return NKRO_BITS.P1_LEFT;
          case 'KeyD': case 'ArrowRight': case 'Numpad6': return NKRO_BITS.P1_RIGHT;
          case 'Space': case 'Numpad5': return NKRO_BITS.P1_JUMP;
          case 'KeyJ': case 'Digit1': case 'KeyF': case 'Numpad1': return NKRO_BITS.P1_SPELL_0;
          case 'KeyK': case 'Digit2': case 'KeyG': case 'Numpad3': return NKRO_BITS.P1_SPELL_1;
          case 'KeyL': case 'Digit3': case 'KeyH': case 'Numpad7': return NKRO_BITS.P1_SPELL_2;
          case 'KeyU': case 'Digit4': case 'KeyR': case 'Numpad0': return NKRO_BITS.P1_SPELL_3;
          default: return null;
        }
      }
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.code === 'KeyQ') {
        e.preventDefault();
        if (!e.repeat) handleStepAngle(-15);
        return;
      }
      if (e.code === 'KeyE') {
        e.preventDefault();
        if (!e.repeat) handleStepAngle(15);
        return;
      }
      if (e.code === 'BracketLeft') {
        e.preventDefault();
        if (!e.repeat) handleStepPitch(-5);
        return;
      }
      if (e.code === 'BracketRight') {
        e.preventDefault();
        if (!e.repeat) handleStepPitch(5);
        return;
      }
      if (e.code === 'Escape' && !e.repeat) {
        const s = stateRef.current;
        if (s.phase === 'PLAYING' || s.phase === 'PAUSED') {
          s.phase = s.phase === 'PLAYING' ? 'PAUSED' : 'PLAYING';
          setHud(buildHudSnapshot(s));
        }
        return;
      }

      const bit = mapCodeToBit(e.code, stateRef.current.mode);
      if (bit !== null) {
        e.preventDefault();
        if (!e.repeat) {
          nkroRef.current.setBit(bit, true);
        }
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      const bit = mapCodeToBit(e.code, stateRef.current.mode);
      if (bit !== null) {
        nkroRef.current.setBit(bit, false);
      }
    };

    const onBlur = () => nkroRef.current.clearAll();

    window.addEventListener('keydown', onKeyDown, { passive: false });
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, [handleStepAngle]);

  // Main Fixed-Timestep Accumulator + Offscreen-Cached Render Loop with Intelligent Call-Stack Deferral
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) return;

    let rafId = 0;
    let prevTime = performance.now();
    let simAccumulator = 0;
    let lastHudSync = 0;
    let lastProfileSync = 0;
    let currentDpr = Math.min(window.devicePixelRatio || 1, 1.5);
    let cssW = 800;
    let cssH = 540;

    const handleResize = () => {
      const parent = canvas.parentElement;
      if (!parent) return;
      const rect = parent.getBoundingClientRect();
      currentDpr = Math.min(window.devicePixelRatio || 1, 1.5);
      cssW = Math.max(320, Math.floor(rect.width));
      cssH = Math.max(260, Math.floor(rect.height));
      const w = Math.floor(cssW * currentDpr);
      const h = Math.floor(cssH * currentDpr);
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
      ctx.setTransform(currentDpr, 0, 0, currentDpr, 0, 0);
    };

    handleResize();
    const ro = new ResizeObserver(handleResize);
    if (canvas.parentElement) ro.observe(canvas.parentElement);

    const frame = (now: number) => {
      const frameT0 = performance.now();
      const dtRaw = Math.min(0.1, Math.max(0, (now - prevTime) * 0.001));
      prevTime = now;

      const s = stateRef.current;
      let simSteps = 0;

      if (s.phase === 'PLAYING') {
        // Exact fixed-timestep tempo accumulator: 0.75x = 45 ticks/s, 1.0x = 60 ticks/s, 1.25x = 75 ticks/s
        simAccumulator += dtRaw * s.tempoScale;
        while (simAccumulator >= FIXED_SIM_DT && simSteps < MAX_CATCHUP_STEPS) {
          // Defer AI on catch-up steps (simSteps >= 1) so call stacks never snowball!
          stepWarlockArena(s, nkroRef.current, FIXED_SIM_DT, simSteps >= 1);
          simAccumulator -= FIXED_SIM_DT;
          simSteps += 1;
        }
        // Prevent spiral-of-death backlog if tab was backgrounded
        if (simAccumulator > FIXED_SIM_DT * 3) {
          simAccumulator = 0;
        }
      } else {
        simAccumulator = 0;
      }

      // Persist local career record once per completed match
      if (s.phase === 'ROUND_OVER' && !matchRecordedRef.current) {
        matchRecordedRef.current = true;
        const ringOutsThisMatch = s.fighters.reduce((acc, f) => acc + f.ringOuts, 0);
        setCareer((prev) => {
          const next: ArenaCareerStats = {
            matchesPlayed: prev.matchesPlayed + 1,
            p1Wins: prev.p1Wins + (s.winnerId === 'p1' && s.mode !== 'AI_ROYALE' ? 1 : 0),
            totalRingOuts: prev.totalRingOuts + ringOutsThisMatch,
            bestDominoChain: Math.max(prev.bestDominoChain, s.bestDominoThisMatch),
            bestStompCombo: Math.max(prev.bestStompCombo, s.bestStompThisMatch),
          };
          saveCareerStats(next);
          return next;
        });
        setHud(buildHudSnapshot(s));
        lastHudSync = now;
      }

      // Render using offscreen static terrain cache (< 0.3ms) + dynamic entities + Bayer dither occlusion
      renderWarlockArena(ctx, s, cssW, cssH, now, currentDpr);

      // Intelligent Budgeted Call-Stack Deferral for React HUD Sync:
      // If simulation + canvas already consumed > 9.5ms this frame, defer React reconciliation
      // until the next lighter frame (up to 220ms max staleness cap).
      const elapsedWorkMs = performance.now() - frameT0;
      const hudDue = now - lastHudSync >= 110;
      const hudForced = now - lastHudSync >= 220;
      if (hudDue) {
        if (elapsedWorkMs <= FRAME_HUD_BUDGET_MS || hudForced) {
          const hudT0 = performance.now();
          lastHudSync = now;
          setHud(buildHudSnapshot(s));
          warlockProfiler.recordStage('ui.hudSync', performance.now() - hudT0);
        } else {
          warlockProfiler.recordDeferredHud();
        }
      }

      const totalFrameMs = performance.now() - frameT0;
      warlockProfiler.recordStage('frame.total', totalFrameMs);
      warlockProfiler.recordFrame(simSteps, s.tempoScale, now);

      if (profilerOpenRef.current && now - lastProfileSync >= 500) {
        lastProfileSync = now;
        setProfile(warlockProfiler.getSnapshot());
      }

      rafId = requestAnimationFrame(frame);
    };

    rafId = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
    };
  }, []);

  return (
    <div className="flex flex-col lg:flex-row h-[calc(100vh-57px)] w-full overflow-hidden bg-[#07090E]">
      {/* Left Tactical Control Rail */}
      <aside className="w-full lg:w-[336px] shrink-0 border-b lg:border-b-0 lg:border-r border-slate-800 bg-[#0B0F17] overflow-y-auto">
        <div className="p-4 space-y-5">
          {/* Section 1: Match Setup & Arena Selection */}
          <section className="space-y-3">
            <div className="flex items-baseline justify-between">
              <h2 className="text-xs font-semibold tracking-wide text-slate-200">
                Match Configuration
              </h2>
              <span className="text-[11px] font-mono tabular-nums text-slate-400">
                3 Stocks · Ring-Out
              </span>
            </div>

            <div className="grid grid-cols-3 gap-1 p-1 rounded border border-slate-800 bg-[#07090E]">
              {(
                [
                  { id: '1P_VS_AI', label: '1P vs AI' },
                  { id: '2P_LOCAL', label: '2P Local' },
                  { id: 'AI_ROYALE', label: 'AI Royale' },
                ] as const
              ).map((item) => {
                const active = mode === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setMode(item.id);
                      rebuildArena(item.id, presetId, stateRef.current.phase === 'PLAYING');
                    }}
                    className={`px-2 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap cursor-pointer ${
                      active
                        ? 'bg-[#162032] text-cyan-200'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {item.label}
                  </button>
                );
              })}
            </div>

            <div className="space-y-1.5">
              {ARENA_PRESETS.map((preset) => {
                const selected = preset.id === presetId;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => {
                      setPresetId(preset.id);
                      rebuildArena(mode, preset.id, stateRef.current.phase === 'PLAYING');
                    }}
                    className={`w-full text-left px-3 py-2 rounded border transition-colors cursor-pointer ${
                      selected
                        ? 'border-cyan-500/70 bg-cyan-950/35 text-slate-100'
                        : 'border-slate-800 bg-[#0E131D] text-slate-300 hover:border-slate-700'
                    }`}
                  >
                    <div className="text-xs font-medium truncate">{preset.name}</div>
                    <div className="text-[11px] text-slate-400 truncate mt-0.5">
                      {preset.subtitle}
                    </div>
                  </button>
                );
              })}
            </div>

            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={handleStartMatch}
                className="px-3 py-2 text-xs font-semibold rounded bg-cyan-500 text-slate-950 hover:bg-cyan-400 transition-colors whitespace-nowrap cursor-pointer"
              >
                {hud.phase === 'TITLE' ? 'Start Match' : 'Restart Match'}
              </button>
              <button
                type="button"
                onClick={handleTogglePause}
                disabled={hud.phase === 'TITLE' || hud.phase === 'ROUND_OVER'}
                className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium rounded border border-slate-700 bg-[#111827] text-slate-200 hover:border-slate-500 transition-colors whitespace-nowrap cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
              >
                {hud.phase === 'PAUSED' ? (
                  <Play className="w-3.5 h-3.5" />
                ) : (
                  <Pause className="w-3.5 h-3.5" />
                )}
                <span>{hud.phase === 'PAUSED' ? 'Resume' : 'Pause'}</span>
              </button>
            </div>
          </section>

          <hr className="border-slate-800/90" />

          {/* Section 2: Arena Rules & Full Orthographic Camera Rig (Yaw + Incidence) */}
          <section className="space-y-2.5">
            <div className="flex items-baseline justify-between gap-2">
              <h2 className="text-xs font-semibold tracking-wide text-slate-200">
                Camera Rig &amp; Rules
              </h2>
              <button
                type="button"
                onClick={() => setCameraGuideOpen((v) => !v)}
                className="text-[11px] font-mono text-cyan-300 hover:text-cyan-200 underline underline-offset-2 whitespace-nowrap cursor-pointer"
              >
                {cameraGuideOpen ? 'Hide Matrix' : 'Compare 12'}
              </button>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-x-2 text-[11px] font-mono tabular-nums text-slate-400">
              <span>
                Yaw {cameraAngleDeg.toFixed(1).replace(/\.0$/, '')}° · Pitch{' '}
                {cameraPitchDeg.toFixed(1).replace(/\.0$/, '')}°
              </span>
              <span className="text-cyan-300">
                {activeOptics.aspectLabel} · Stag {activeOptics.staggerPct}%
              </span>
            </div>

            {/* 12 Favorable Orthographic Camera Presets (Yaw + Incidence Angle) */}
            <div className="grid grid-cols-3 gap-1 p-1 rounded border border-slate-800 bg-[#07090E]">
              {CAMERA_RIG_PRESETS.map((preset) => {
                const active =
                  Math.abs(cameraAngleDeg - preset.yawDeg) < 0.5 &&
                  Math.abs(cameraPitchDeg - preset.pitchDeg) < 0.5;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    title={`${preset.family}: Yaw ${preset.yawDeg}° / Pitch ${preset.pitchDeg}° — ${preset.note}`}
                    onClick={() => {
                      setCameraAngleDeg(preset.yawDeg);
                      setCameraPitchDeg(preset.pitchDeg);
                    }}
                    className={`px-1 py-1 text-[10px] font-mono rounded transition-colors truncate whitespace-nowrap cursor-pointer ${
                      active
                        ? 'bg-[#162032] text-cyan-200'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>

            <div className="space-y-1">
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => handleStepAngle(-15)}
                  className="inline-flex items-center justify-center gap-1 px-2 py-1 text-[11px] font-medium rounded border border-slate-700 bg-[#111827] text-slate-200 hover:border-cyan-500/70 transition-colors whitespace-nowrap cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>Yaw −15°</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleStepAngle(15)}
                  className="inline-flex items-center justify-center gap-1 px-2 py-1 text-[11px] font-medium rounded border border-slate-700 bg-[#111827] text-slate-200 hover:border-cyan-500/70 transition-colors whitespace-nowrap cursor-pointer"
                >
                  <RotateCw className="w-3 h-3" />
                  <span>Yaw +15°</span>
                </button>
              </div>
              <input
                type="range"
                min={0}
                max={355}
                step={0.5}
                aria-label="Camera yaw azimuth angle in degrees"
                value={cameraAngleDeg}
                onChange={(e) => setCameraAngleDeg(parseFloat(e.target.value))}
                className="w-full accent-cyan-400 cursor-pointer"
              />
            </div>

            <div className="space-y-1">
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => handleStepPitch(-5)}
                  className="px-2 py-1 text-[11px] font-medium rounded border border-slate-700 bg-[#111827] text-slate-200 hover:border-cyan-500/70 transition-colors whitespace-nowrap cursor-pointer"
                >
                  Pitch −5° ([)
                </button>
                <button
                  type="button"
                  onClick={() => handleStepPitch(5)}
                  className="px-2 py-1 text-[11px] font-medium rounded border border-slate-700 bg-[#111827] text-slate-200 hover:border-cyan-500/70 transition-colors whitespace-nowrap cursor-pointer"
                >
                  Pitch +5° (])
                </button>
              </div>
              <input
                type="range"
                min={15}
                max={82}
                step={0.5}
                aria-label="Camera angle of incidence pitch in degrees"
                value={cameraPitchDeg}
                onChange={(e) => setCameraPitchDeg(parseFloat(e.target.value))}
                className="w-full accent-cyan-400 cursor-pointer"
              />
              <div className="flex items-center justify-between text-[10px] font-mono tabular-nums text-slate-500">
                <span>sin {activeOptics.sinPitch.toFixed(2)} · cos {activeOptics.cosPitch.toFixed(2)}</span>
                <span>cot {activeOptics.cotPitch.toFixed(2)} ({activeOptics.occlusionTier})</span>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() => setAutocastEnabled((v) => !v)}
                className={`px-2.5 py-2 text-xs font-medium rounded border transition-colors whitespace-nowrap cursor-pointer ${
                  autocastEnabled
                    ? 'border-amber-500/70 bg-amber-950/40 text-amber-200'
                    : 'border-slate-800 bg-[#0E131D] text-slate-400 hover:border-slate-600'
                }`}
              >
                {autocastEnabled ? 'Autocast 2→3: On' : 'Autocast 2→3: Off'}
              </button>
              <button
                type="button"
                onClick={() => setLavaShrinkEnabled((v) => !v)}
                className={`px-2.5 py-2 text-xs font-medium rounded border transition-colors whitespace-nowrap cursor-pointer ${
                  lavaShrinkEnabled
                    ? 'border-orange-500/70 bg-orange-950/40 text-orange-200'
                    : 'border-slate-800 bg-[#0E131D] text-slate-400 hover:border-slate-600'
                }`}
              >
                {lavaShrinkEnabled ? 'Fracture Collapse: On' : 'Fracture Collapse: Off'}
              </button>
            </div>

            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() => setCameraMode('full')}
                className={`px-2.5 py-1.5 text-xs font-medium rounded border transition-colors whitespace-nowrap cursor-pointer ${
                  cameraMode === 'full'
                    ? 'border-cyan-500/70 bg-cyan-950/40 text-cyan-200'
                    : 'border-slate-800 bg-[#0E131D] text-slate-400 hover:border-slate-600'
                }`}
              >
                Full 22×22
              </button>
              <button
                type="button"
                onClick={() => setCameraMode('follow')}
                className={`px-2.5 py-1.5 text-xs font-medium rounded border transition-colors whitespace-nowrap cursor-pointer ${
                  cameraMode === 'follow'
                    ? 'border-cyan-500/70 bg-cyan-950/40 text-cyan-200'
                    : 'border-slate-800 bg-[#0E131D] text-slate-400 hover:border-slate-600'
                }`}
              >
                Follow Zoom
              </button>
            </div>

            <div className="space-y-1">
              <div className="flex items-baseline justify-between text-[11px]">
                <span className="text-slate-400">Match Tempo</span>
                <span className="font-mono tabular-nums text-slate-300">
                  {tempoScale.toFixed(2)}×
                </span>
              </div>
              <div className="grid grid-cols-3 gap-1 p-1 rounded border border-slate-800 bg-[#07090E]">
                {[
                  { value: 0.75, label: '0.75×' },
                  { value: 1.0, label: '1.0× Demo' },
                  { value: 1.25, label: '1.25×' },
                ].map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setTempoScale(opt.value)}
                    className={`px-2 py-1 text-[11px] font-mono rounded transition-colors whitespace-nowrap cursor-pointer ${
                      tempoScale === opt.value
                        ? 'bg-[#162032] text-cyan-200'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() => setBayerDither((v) => !v)}
                className={`px-2.5 py-1.5 text-xs font-medium rounded border transition-colors whitespace-nowrap cursor-pointer ${
                  bayerDither
                    ? 'border-cyan-500/70 bg-cyan-950/40 text-cyan-200'
                    : 'border-slate-800 bg-[#0E131D] text-slate-400 hover:border-slate-600'
                }`}
              >
                {bayerDither ? 'Bayer Scan: On' : 'Bayer Scan: Off'}
              </button>
              <button
                type="button"
                onClick={handleToggleSound}
                className={`inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded border transition-colors whitespace-nowrap cursor-pointer ${
                  soundEnabled
                    ? 'border-cyan-500/70 bg-cyan-950/40 text-cyan-200'
                    : 'border-slate-800 bg-[#0E131D] text-slate-400 hover:border-slate-600'
                }`}
              >
                {soundEnabled ? (
                  <Volume2 className="w-3.5 h-3.5" />
                ) : (
                  <VolumeX className="w-3.5 h-3.5" />
                )}
                <span>{soundEnabled ? 'Sound On' : 'Muted'}</span>
              </button>
            </div>
          </section>

          <hr className="border-slate-800/90" />

          {/* Section 3: Keybindings Reference */}
          <section className="space-y-2 text-xs">
            <h2 className="font-semibold tracking-wide text-slate-200">
              NKRO Controls
            </h2>
            <div className="space-y-1 text-[11px] text-slate-400">
              <div className="flex justify-between gap-2">
                <span>Move (Compass-Warped)</span>
                <span className="font-mono text-slate-200">
                  {mode === '2P_LOCAL' ? 'WASD / Arrows' : 'WASD or Arrows'}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span>Jump / Air Recovery</span>
                <span className="font-mono text-slate-200">
                  {mode === '2P_LOCAL' ? 'Space / R-Shift' : 'Space'}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span>Spells (Fire / Repulse / Hook / Blink)</span>
                <span className="font-mono text-slate-200">
                  {mode === '2P_LOCAL' ? 'F G H R / J K L U' : 'J K L U (or 1–4)'}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span>Camera Yaw / Pitch</span>
                <span className="font-mono text-slate-200">Q E / [ ]</span>
              </div>
              <p className="pt-1 text-[11px] text-slate-500 leading-snug">
                Step onto an occupied tile to split it; press toward your rival&apos;s side to bump them out. Jump to hop fences &amp; stumps or land atop floating decks.
              </p>
            </div>
          </section>

          <hr className="border-slate-800/90" />

          {/* Section 4: Smart-Stacked Combat Feed (DD-00) */}
          <section className="space-y-2">
            <div className="flex items-baseline justify-between">
              <h2 className="text-xs font-semibold tracking-wide text-slate-200">
                Combat Feed
              </h2>
              <span className="text-[11px] font-mono tabular-nums text-slate-500">
                Smart Stacked
              </span>
            </div>

            {hud.combatLog.length === 0 ? (
              <p className="text-xs text-slate-500">
                Knock rivals into parapets, domino-chain impacts, or blast them off the lava edge.
              </p>
            ) : (
              <div className="space-y-1.5">
                {hud.combatLog.slice(0, 6).map((entry) => (
                  <div
                    key={`${entry.category}_${entry.key}`}
                    className="px-2.5 py-1.5 rounded border border-slate-800/80 bg-[#07090E] text-[11px]"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium text-slate-200 truncate">
                        {entry.label}
                        {entry.count > 1 ? ` ×${entry.count}` : ''}
                      </span>
                      <span className="font-mono tabular-nums text-slate-500 shrink-0">
                        {entry.lastTimestamp}
                      </span>
                    </div>
                    <div className="text-slate-400 truncate mt-0.5">{entry.detail}</div>
                  </div>
                ))}
              </div>
            )}
          </section>

          <hr className="border-slate-800/90" />

          {/* Section 5: Local Career Record */}
          <section className="space-y-1.5">
            <h2 className="text-xs font-semibold tracking-wide text-slate-200">
              Career Record
            </h2>
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-400 font-mono tabular-nums">
              <span>Wins {career.p1Wins}/{career.matchesPlayed}</span>
              <span aria-hidden="true">·</span>
              <span>Ring-Outs {career.totalRingOuts}</span>
              <span aria-hidden="true">·</span>
              <span>Domino ×{career.bestDominoChain}</span>
              <span aria-hidden="true">·</span>
              <span>Stomp ×{career.bestStompCombo}</span>
            </div>
          </section>

          <hr className="border-slate-800/90" />

          {/* Section 6: Component Compute Efficiency Profiler (Toggleable) */}
          <section className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => setProfilerOpen((v) => !v)}
                className="text-xs font-semibold tracking-wide text-slate-200 hover:text-cyan-300 transition-colors cursor-pointer"
              >
                {profilerOpen ? 'Hide Compute Efficiency' : 'Inspect Compute Efficiency'}
              </button>
              <button
                type="button"
                onClick={() => setConsoleLogEnabled((v) => !v)}
                className={`px-2 py-0.5 text-[10px] font-mono rounded border transition-colors whitespace-nowrap cursor-pointer ${
                  consoleLogEnabled
                    ? 'border-cyan-500/70 bg-cyan-950/40 text-cyan-200'
                    : 'border-slate-800 bg-[#07090E] text-slate-400 hover:border-slate-600'
                }`}
              >
                {consoleLogEnabled ? 'Console Log: On' : 'Console Log: Off'}
              </button>
            </div>

            {profilerOpen && (
              <div className="space-y-2 rounded border border-slate-800 bg-[#07090E] p-2.5 text-[11px] font-mono tabular-nums">
                <div className="flex items-center justify-between text-slate-300">
                  <span>{profile.fps} FPS</span>
                  <span>
                    Tempo {profile.effectiveTempo.toFixed(2)}× / {profile.targetTempo.toFixed(2)}×
                  </span>
                </div>
                <div className="flex items-center justify-between text-slate-400">
                  <span>Cache Hit {profile.terrainCacheHitRatePct.toFixed(1)}%</span>
                  <span>Rebuilds {profile.terrainCacheRebuilds}</span>
                </div>
                <div className="flex items-center justify-between text-slate-400">
                  <span>Dirty Rects {profile.dirtyRectRebuilds}</span>
                  <span>Last {profile.lastDirtyTileRatio}</span>
                </div>
                <div className="flex items-center justify-between text-slate-400">
                  <span>Deferred HUD {profile.deferredHudFrames}</span>
                  <span>Deferred AI {profile.deferredAiTicks}</span>
                </div>
                <div className="border-t border-slate-800 pt-1.5 space-y-1">
                  {profile.stages.map((st) => (
                    <div
                      key={st.id}
                      className="flex items-center justify-between gap-2 text-[10px]"
                    >
                      <span className="text-slate-400 truncate">{st.label}</span>
                      <span className="text-slate-200 shrink-0">
                        {st.avgMs.toFixed(2)}ms · pk {st.peakMs.toFixed(1)}
                      </span>
                    </div>
                  ))}
                </div>
                <div className="flex items-center justify-between border-t border-slate-800 pt-1.5 text-[10px] text-cyan-300">
                  <span className="truncate">Peak: {profile.bottleneckLabel}</span>
                  <button
                    type="button"
                    onClick={() => {
                      warlockProfiler.resetPeaks();
                      setProfile(warlockProfiler.getSnapshot());
                    }}
                    className="text-slate-400 hover:text-slate-200 underline shrink-0 cursor-pointer"
                  >
                    Reset
                  </button>
                </div>
              </div>
            )}
          </section>
        </div>
      </aside>

      {/* Main Arena Stage + Bottom Spell Deck */}
      <div className="flex-1 flex flex-col min-w-0 min-h-0">
        {/* Top Unobtrusive Fighter % & Ring Status Bar */}
        <div className="shrink-0 border-b border-slate-800 bg-[#0B0F17] px-4 py-2.5 flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5">
            {hud.fighters.map((f) => {
              const pctClass =
                f.damagePct >= 140
                  ? 'text-rose-400'
                  : f.damagePct >= 70
                  ? 'text-amber-300'
                  : 'text-slate-100';
              return (
                <div
                  key={f.id}
                  className={`flex items-center gap-2 text-xs ${
                    f.stocks === 0 ? 'opacity-40 line-through' : ''
                  }`}
                >
                  <span
                    className="w-2.5 h-2.5 rounded-xs shrink-0"
                    style={{ backgroundColor: f.color }}
                  />
                  <span className="font-medium text-slate-200 whitespace-nowrap">
                    {f.name}
                  </span>
                  <span className={`font-mono font-semibold tabular-nums ${pctClass}`}>
                    {Math.round(f.damagePct)}%
                  </span>
                  <span className="font-mono tabular-nums text-slate-400 text-[11px]">
                    {f.stocks}★
                  </span>
                </div>
              );
            })}
          </div>

          <div className="flex items-center gap-3 text-xs font-mono tabular-nums text-slate-400">
            <span>{formatTimer(hud.roundTime)}</span>
            <span aria-hidden="true">·</span>
            <span
              className={
                hud.shrinkStage >= hud.maxShrinkStages - 1 ? 'text-orange-300' : 'text-slate-300'
              }
            >
              {lavaShrinkEnabled
                ? hud.shrinkStage < hud.maxShrinkStages
                  ? `Fracture ${hud.shrinkStage + 1}/${hud.maxShrinkStages} in ${Math.ceil(hud.nextShrinkIn)}s`
                  : 'Core Holding'
                : 'Static Arena'}
            </span>
            <span aria-hidden="true">·</span>
            <span className={hud.trainBoosted ? 'text-cyan-300' : 'text-slate-400'}>
              Rails {hud.trainDirection > 0 ? 'CW' : 'CCW'}
              {hud.trainBoosted ? ' Boost' : ''}
            </span>
          </div>
        </div>

        {/* Interactive 2.5D Isometric Arena Viewport */}
        <div className="relative flex-1 min-h-[340px] w-full overflow-hidden">
          <canvas
            ref={canvasRef}
            onPointerDown={handleCanvasPointerDown}
            onPointerMove={handleCanvasPointerMove}
            onPointerUp={handleCanvasPointerUp}
            onPointerCancel={handleCanvasPointerUp}
            className="block w-full h-full touch-none select-none cursor-grab active:cursor-grabbing"
          />

          {/* Title / Setup Overlay */}
          {hud.phase === 'TITLE' && (
            <div className="absolute inset-0 z-20 flex items-center justify-center bg-[#07090E]/75 backdrop-blur-xs p-4">
              <div className="w-full max-w-lg rounded border border-slate-700/90 bg-[#0B0F17] p-6 space-y-5">
                <div className="space-y-1.5">
                  <h1 className="font-display text-2xl font-bold tracking-tight text-slate-50 text-balance">
                    Warlock Platform Arena
                  </h1>
                  <p className="text-sm text-slate-400 leading-relaxed">
                    Expanded 22×22 terraced 2.5D arena with multi-layer floating decks, non-linear tectonic fracture collapses, stone Thwomp guardians with dithered occlusion, shared-tile bumping, and hoppable fences &amp; stumps.
                  </p>
                </div>

                <div className="grid grid-cols-2 gap-3 text-xs text-slate-300 border-t border-b border-slate-800 py-3.5">
                  <div>
                    <div className="font-semibold text-slate-100">Tiles, Props &amp; Decks</div>
                    <div className="text-slate-400 mt-1">
                      WASD / Arrows to move &amp; split occupied tiles · Push toward rival&apos;s half to bump out · Space to hop fences/stumps &amp; mount floating decks
                    </div>
                  </div>
                  <div>
                    <div className="font-semibold text-slate-100">Warlock 2→3 Spell Deck</div>
                    <div className="text-slate-400 mt-1">
                      J Fireball · K Repulse (reflects orbs!) · L Scourge Hook · U Phase Blink recovery
                    </div>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-4">
                  <div className="text-xs text-slate-400">
                    {ARENA_PRESETS.find((p) => p.id === presetId)?.name} ·{' '}
                    {mode === '1P_VS_AI'
                      ? '1P vs 3 Gambit AI'
                      : mode === '2P_LOCAL'
                      ? '2P Local + 2 AI'
                      : '4-Warlock AI Royale'}
                  </div>
                  <button
                    type="button"
                    onClick={handleStartMatch}
                    className="px-5 py-2.5 text-sm font-semibold rounded bg-cyan-500 text-slate-950 hover:bg-cyan-400 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    Start Match
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Pause Overlay */}
          {hud.phase === 'PAUSED' && (
            <div className="absolute inset-0 z-20 flex items-center justify-center bg-[#07090E]/70 backdrop-blur-xs p-4">
              <div className="w-full max-w-xs rounded border border-slate-700 bg-[#0B0F17] p-5 text-center space-y-4">
                <h2 className="font-display text-lg font-bold text-slate-50">
                  Match Paused
                </h2>
                <div className="flex flex-col gap-2">
                  <button
                    type="button"
                    onClick={handleTogglePause}
                    className="w-full px-4 py-2 text-xs font-semibold rounded bg-cyan-500 text-slate-950 hover:bg-cyan-400 transition-colors cursor-pointer"
                  >
                    Resume
                  </button>
                  <button
                    type="button"
                    onClick={handleStartMatch}
                    className="w-full px-4 py-2 text-xs font-medium rounded border border-slate-700 bg-[#111827] text-slate-200 hover:border-slate-500 transition-colors cursor-pointer"
                  >
                    Restart Match
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Round Over / Victory Summary Modal */}
          {hud.phase === 'ROUND_OVER' && (
            <div className="absolute inset-0 z-20 flex items-center justify-center bg-[#07090E]/75 backdrop-blur-xs p-4">
              <div className="w-full max-w-md rounded border border-slate-700 bg-[#0B0F17] p-6 space-y-5">
                <div className="space-y-1">
                  <div className="text-xs font-mono text-cyan-300">
                    Match Complete · {formatTimer(hud.roundTime)}
                  </div>
                  <h2 className="font-display text-2xl font-bold text-slate-50">
                    {hud.winnerName} Wins
                  </h2>
                </div>

                <div className="space-y-1.5 border-t border-b border-slate-800 py-3">
                  {hud.fighters.map((f) => (
                    <div
                      key={f.id}
                      className="flex items-center justify-between text-xs font-mono tabular-nums"
                    >
                      <span className="flex items-center gap-2 font-sans text-slate-200">
                        <span
                          className="w-2.5 h-2.5 rounded-xs"
                          style={{ backgroundColor: f.color }}
                        />
                        {f.name}
                      </span>
                      <span className="text-slate-400">
                        {f.stocks}★ · {f.kos} KO · {f.stomps} Stomp
                      </span>
                    </div>
                  ))}
                </div>

                <div className="flex items-center justify-between text-xs text-slate-400 font-mono tabular-nums">
                  <span>Best Domino ×{hud.bestDomino}</span>
                  <span>Best Stomp ×{hud.bestStomp}</span>
                </div>

                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={handleStartMatch}
                    className="px-5 py-2.5 text-sm font-semibold rounded bg-cyan-500 text-slate-950 hover:bg-cyan-400 transition-colors whitespace-nowrap cursor-pointer"
                  >
                    Play Again
                  </button>
                </div>
              </div>
            </div>
          )}
          {/* Live Non-Blocking Camera Incidence Matrix Drawer */}
          {cameraGuideOpen && (
            <div className="absolute right-3 bottom-3 z-30 w-[min(94vw,600px)] max-h-[68%] flex flex-col rounded border border-slate-700/90 bg-[#0B0F17]/95 backdrop-blur-xs shadow-2xl">
              <div className="flex items-center justify-between px-3.5 py-2 border-b border-slate-800 shrink-0">
                <div className="text-xs font-semibold text-slate-100">
                  Favorable Orthographic Camera Matrix (Yaw × Incidence)
                </div>
                <button
                  type="button"
                  onClick={() => setCameraGuideOpen(false)}
                  className="text-[11px] font-mono text-slate-400 hover:text-slate-100 cursor-pointer"
                >
                  Close
                </button>
              </div>
              <div className="overflow-y-auto p-2">
                <table className="w-full text-left border-collapse text-[11px] font-mono tabular-nums">
                  <thead>
                    <tr className="text-slate-500 border-b border-slate-800/90">
                      <th className="py-1.5 px-2 font-medium">Rig</th>
                      <th className="py-1.5 px-1.5 font-medium">Yaw</th>
                      <th className="py-1.5 px-1.5 font-medium">Pitch</th>
                      <th className="py-1.5 px-1.5 font-medium">Ratio</th>
                      <th className="py-1.5 px-1.5 font-medium">Cot θ</th>
                      <th className="py-1.5 px-1.5 font-medium">Stag</th>
                      <th className="py-1.5 px-2 font-medium font-sans">Trade-off</th>
                    </tr>
                  </thead>
                  <tbody>
                    {CAMERA_RIG_PRESETS.map((preset) => {
                      const opt = computeCameraOptics(preset.yawDeg, preset.pitchDeg);
                      const active =
                        Math.abs(cameraAngleDeg - preset.yawDeg) < 0.5 &&
                        Math.abs(cameraPitchDeg - preset.pitchDeg) < 0.5;
                      return (
                        <tr
                          key={preset.id}
                          onClick={() => {
                            setCameraAngleDeg(preset.yawDeg);
                            setCameraPitchDeg(preset.pitchDeg);
                          }}
                          className={`border-b border-slate-800/60 cursor-pointer transition-colors ${
                            active
                              ? 'bg-cyan-950/50 text-cyan-200'
                              : 'text-slate-300 hover:bg-slate-800/50'
                          }`}
                        >
                          <td className="py-1.5 px-2 font-sans font-medium whitespace-nowrap">
                            {preset.label}
                          </td>
                          <td className="py-1.5 px-1.5">{preset.yawDeg}°</td>
                          <td className="py-1.5 px-1.5">{preset.pitchDeg}°</td>
                          <td className="py-1.5 px-1.5">{opt.aspectLabel}</td>
                          <td className="py-1.5 px-1.5">{opt.cotPitch.toFixed(2)}</td>
                          <td className="py-1.5 px-1.5">{opt.staggerPct}%</td>
                          <td className="py-1.5 px-2 font-sans text-slate-400">
                            {opt.occlusionTier} occ · {preset.family}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>

        {/* Bottom Universal 2->3 Autocast Spell Deck Bar (DD-05) */}
        <div className="shrink-0 border-t border-slate-800 bg-[#0B0F17] px-4 py-3">
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 items-stretch">
            {hud.p1Spells.map((spell, idx) => {
              const armed = spell.charge >= 2.0;
              const isAutoTarget =
                autocastEnabled && (spell.id === 'fireball' || spell.id === 'repulse');
              return (
                <button
                  key={spell.id}
                  type="button"
                  onClick={() => handleCastP1Spell(idx)}
                  disabled={hud.phase !== 'PLAYING' || !armed}
                  className={`text-left px-3 py-2 rounded border transition-colors cursor-pointer disabled:cursor-not-allowed ${
                    armed
                      ? 'border-amber-400/80 bg-amber-950/25 hover:bg-amber-950/45 text-slate-100'
                      : 'border-slate-800 bg-[#07090E] text-slate-400 opacity-75'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-semibold truncate">{spell.name}</span>
                    <span className="font-mono text-[11px] text-slate-400 shrink-0">
                      {spell.keyHint}
                    </span>
                  </div>

                  {/* 3-Pip DD-05 Autocast Meter (2/3 Armed -> 3/3 Autocast retaining 2) */}
                  <div className="grid grid-cols-3 gap-1 mt-2">
                    {[0, 1, 2].map((pip) => {
                      const fill = Math.max(0, Math.min(1, spell.charge - pip));
                      return (
                        <div
                          key={pip}
                          className="h-1.5 rounded-xs bg-slate-800 overflow-hidden"
                        >
                          <div
                            className={`h-full transition-[width] duration-75 ${
                              pip === 2
                                ? 'bg-cyan-400'
                                : armed
                                ? 'bg-amber-400'
                                : 'bg-slate-400'
                            }`}
                            style={{ width: `${Math.round(fill * 100)}%` }}
                          />
                        </div>
                      );
                    })}
                  </div>

                  <div className="flex items-center justify-between text-[10px] font-mono mt-1.5 text-slate-400">
                    <span>{armed ? 'READY (2/3+)' : 'CHARGING'}</span>
                    <span>{isAutoTarget ? 'AUTO 3→2' : 'MANUAL'}</span>
                  </div>
                </button>
              );
            })}

            {/* Jump / Air-Recovery Action Card */}
            <button
              type="button"
              onClick={handleP1JumpClick}
              disabled={hud.phase !== 'PLAYING'}
              className="col-span-2 sm:col-span-1 text-left px-3 py-2 rounded border border-cyan-500/60 bg-cyan-950/30 hover:bg-cyan-950/50 text-slate-100 transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
            >
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="font-semibold">Jump / Stomp</span>
                <span className="font-mono text-[11px] text-cyan-300">Space</span>
              </div>
              <div className="text-[11px] text-slate-400 mt-1.5">
                Double-jump recovery · Ledge climb · Head-stomp
              </div>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
