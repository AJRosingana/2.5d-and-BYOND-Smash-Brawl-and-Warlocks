import { warlockAudio } from './arenaAudio';
import {
  arenaInteractions,
  BumpTarget,
} from './interactionHandlers';
import { warlockProfiler } from './perfProfiler';
import {
  BakedSpatialGrid,
  buildFractureSegments,
} from './spatialGrid';
import {
  ArenaCareerStats,
  ArenaPresetId,
  ArenaTile,
  CardinalDir,
  CombatLogEntry,
  CompassRotation,
  DIR_E,
  DIR_N,
  DIR_S,
  DIR_W,
  Fighter,
  FloatingPlatform,
  MatchMode,
  RailTrain,
  SpellSlot,
  SubSlot,
  ThwompHazard,
  TilePropKind,
  WarlockArenaState,
} from './types';

// Zero-GC 128-bit NKRO Input Bitmask (DD-05)
export const NKRO_BITS = Object.freeze({
  P1_UP: 0,
  P1_DOWN: 1,
  P1_LEFT: 2,
  P1_RIGHT: 3,
  P1_JUMP: 4,
  P1_SPELL_0: 5,
  P1_SPELL_1: 6,
  P1_SPELL_2: 7,
  P1_SPELL_3: 8,

  P2_UP: 16,
  P2_DOWN: 17,
  P2_LEFT: 18,
  P2_RIGHT: 19,
  P2_JUMP: 20,
  P2_SPELL_0: 21,
  P2_SPELL_1: 22,
  P2_SPELL_2: 23,
  P2_SPELL_3: 24,
});

export class ZeroGCNKROInput {
  public readonly mask = new Uint32Array(4);
  private readonly edgeJustPressed = new Uint32Array(4);

  public setBit(bit: number, isDown: boolean): void {
    const w = bit >>> 5;
    const m = 1 << (bit & 31);
    const wasDown = (this.mask[w] & m) !== 0;
    if (isDown) {
      this.mask[w] |= m;
      if (!wasDown) {
        this.edgeJustPressed[w] |= m;
      }
    } else {
      this.mask[w] &= ~m;
    }
  }

  public isDown(bit: number): boolean {
    return (this.mask[bit >>> 5] & (1 << (bit & 31))) !== 0;
  }

  public consumeJustPressed(bit: number): boolean {
    const w = bit >>> 5;
    const m = 1 << (bit & 31);
    const pressed = (this.edgeJustPressed[w] & m) !== 0;
    if (pressed) {
      this.edgeJustPressed[w] &= ~m;
    }
    return pressed;
  }

  public clearAll(): void {
    this.mask.fill(0);
    this.edgeJustPressed.fill(0);
  }
}

export interface CameraRigPreset {
  id: string;
  label: string;
  yawDeg: number;
  pitchDeg: number;
  family: 'Isometric' | 'Dimetric' | 'Trimetric' | 'Orthographic' | 'Tactical';
  note: string;
}

export interface CameraOptics {
  yawDeg: number;
  pitchDeg: number;
  sinPitch: number; // Ground Y foreshortening (tileH / tileW)
  cosPitch: number; // Vertical height-field projection ratio
  cotPitch: number; // Height-to-depth occlusion ratio (1.0 = exact 1:1 balance)
  aspectLabel: string; // e.g., "1:2.0"
  staggerPct: number; // 0..100% azimuth stagger away from 0°/45°/90° stacking axes
  occlusionTier: 'Low' | 'Balanced' | 'High';
}

export function computeCameraOptics(yawDeg: number, pitchDeg: number): CameraOptics {
  const clampedPitch = Math.max(15, Math.min(82, pitchDeg));
  const pitchRad = (clampedPitch * Math.PI) / 180;
  const sinPitch = Math.sin(pitchRad);
  const cosPitch = Math.cos(pitchRad);
  const cotPitch = cosPitch / Math.max(0.15, sinPitch);
  const ratioDenom = 1 / Math.max(0.15, sinPitch);
  const aspectLabel =
    ratioDenom >= 1.05 ? `1:${ratioDenom.toFixed(1)}` : `1:1.0`;
  // Maximum wall/pillar stagger happens halfway between 0° and 45° (i.e. 22.5° + k*45°)
  const staggerPct = Math.round(Math.abs(Math.sin((4 * yawDeg * Math.PI) / 180)) * 100);
  const occlusionTier: CameraOptics['occlusionTier'] =
    cotPitch <= 0.9 ? 'Low' : cotPitch <= 1.85 ? 'Balanced' : 'High';

  return {
    yawDeg,
    pitchDeg: clampedPitch,
    sinPitch,
    cosPitch,
    cotPitch,
    aspectLabel,
    staggerPct,
    occlusionTier,
  };
}

export const CAMERA_RIG_PRESETS: CameraRigPreset[] = [
  {
    id: 'oblique_hero',
    label: 'Oblique 2:1',
    yawDeg: 22.5,
    pitchDeg: 30,
    family: 'Trimetric',
    note: 'Max corridor stagger (100%) with classic 2:1 ground ratio.',
  },
  {
    id: 'true_iso',
    label: 'True Iso',
    yawDeg: 0,
    pitchDeg: 35.3,
    family: 'Isometric',
    note: 'Exact arcsin(1/√3): equal X, Y, Z foreshortening at 120° axes.',
  },
  {
    id: 'dimetric_2_1',
    label: '2:1 Diamond',
    yawDeg: 0,
    pitchDeg: 30,
    family: 'Dimetric',
    note: 'Classic pixel-art 2:1 diamond (sin θ = 0.50, crisp 1:2 slopes).',
  },
  {
    id: 'diorama_3_1',
    label: '3:1 Diorama',
    yawDeg: 0,
    pitchDeg: 19.5,
    family: 'Dimetric',
    note: 'Exact arcsin(1/3): tall cliff strata & soaring sky-decks.',
  },
  {
    id: 'low_brawler',
    label: 'Low Brawler',
    yawDeg: 30,
    pitchDeg: 22,
    family: 'Trimetric',
    note: 'Smash-inspired low incidence emphasizing jumps & Thwomp drops.',
  },
  {
    id: 'trimetric_1_3',
    label: 'Tri 1:3',
    yawDeg: 18.4,
    pitchDeg: 26.6,
    family: 'Trimetric',
    note: 'arctan(1/3) yaw + arctan(1/2) pitch — breaks parallel wall overlap.',
  },
  {
    id: 'knight_step',
    label: 'Knight Step',
    yawDeg: 26.6,
    pitchDeg: 33.7,
    family: 'Trimetric',
    note: 'arctan(1/2) flank yaw paired with arctan(2/3) depth angle.',
  },
  {
    id: 'golden_phi',
    label: 'Golden φ',
    yawDeg: 22.5,
    pitchDeg: 38.2,
    family: 'Trimetric',
    note: 'sin θ = 1/φ (0.618) paired with max 22.5° wall stagger.',
  },
  {
    id: 'stage_45',
    label: 'Stage 45°',
    yawDeg: 45,
    pitchDeg: 45,
    family: 'Orthographic',
    note: 'Straight N/S/E/W compass edges with exact 1:1 ground vs wall.',
  },
  {
    id: 'rpg_3_4',
    label: '3/4 RPG',
    yawDeg: 45,
    pitchDeg: 48.6,
    family: 'Orthographic',
    note: 'Classic 4:3 tile aspect (sin θ = 0.75) for clear fence & deck edges.',
  },
  {
    id: 'rts_tactics',
    label: 'RTS High',
    yawDeg: 30,
    pitchDeg: 54.7,
    family: 'Tactical',
    note: 'arctan(√2) Warlocks sightline — low occlusion over fractures.',
  },
  {
    id: 'top_down',
    label: 'Top-Down',
    yawDeg: 45,
    pitchDeg: 74,
    family: 'Tactical',
    note: 'Near-overhead 22×22 grid view with minimal platform occlusion.',
  },
];

export const FAVORABLE_CAMERA_ANGLES: Array<{
  deg: number;
  label: string;
  note: string;
}> = [
  { deg: 0, label: '0°', note: 'Classic 2:1 Diamond' },
  { deg: 22.5, label: '22.5°', note: 'Oblique Tactical (Zero Wall Overlap)' },
  { deg: 30, label: '30°', note: 'Trimetric Hero Relief' },
  { deg: 45, label: '45°', note: 'Orthographic Stage Front' },
  { deg: 67.5, label: '67.5°', note: 'Reverse Tactical Flank' },
];

export const ARENA_PRESETS: Array<{
  id: ArenaPresetId;
  name: string;
  subtitle: string;
}> = [
  {
    id: 'citadel_ring',
    name: 'Citadel Lava Ring (22×22)',
    subtitle: '4-tier stepped summit, 4 floating sky-decks, hoppable fences & stumps',
  },
  {
    id: 'twin_rail_foundry',
    name: 'Grand Rail Foundry (22×22)',
    subtitle: 'Elevated cross-bridges, twin overhead catwalks & 4 rail switches',
  },
  {
    id: 'pillar_gauntlet',
    name: 'Obsidian Gauntlet (22×22)',
    subtitle: 'Terraced alcoves, translucent pillars, fenced lanes & floating bastion',
  },
];

const CAREER_STORAGE_KEY = 'double_r_warlock_arena_career_v1';

export function loadCareerStats(): ArenaCareerStats {
  try {
    const raw = localStorage.getItem(CAREER_STORAGE_KEY);
    if (!raw) {
      return {
        matchesPlayed: 0,
        p1Wins: 0,
        totalRingOuts: 0,
        bestDominoChain: 0,
        bestStompCombo: 0,
      };
    }
    const parsed = JSON.parse(raw) as Partial<ArenaCareerStats>;
    return {
      matchesPlayed: parsed.matchesPlayed ?? 0,
      p1Wins: parsed.p1Wins ?? 0,
      totalRingOuts: parsed.totalRingOuts ?? 0,
      bestDominoChain: parsed.bestDominoChain ?? 0,
      bestStompCombo: parsed.bestStompCombo ?? 0,
    };
  } catch {
    return {
      matchesPlayed: 0,
      p1Wins: 0,
      totalRingOuts: 0,
      bestDominoChain: 0,
      bestStompCombo: 0,
    };
  }
}

export function saveCareerStats(stats: ArenaCareerStats): void {
  try {
    localStorage.setItem(CAREER_STORAGE_KEY, JSON.stringify(stats));
  } catch {
    // Ignore storage quota errors
  }
}

// Quadrupled mat board: 22x22 = 484 tiles (exact 4x area of 11x11)
const GRID_SIZE = 22;
const CENTER_COORD = (GRID_SIZE - 1) / 2; // 10.5
const IMPULSE_TICK_SEC = 0.105; // DD-01 discrete impulse step cadence (~105 ms)
const GRAVITY = 15.2;
const SUB_SLOT_OFFSET = 0.28; // Visual split distance inside a shared tile
const FIGHTER_HEIGHT = 1.2; // Vertical silhouette height for floating-platform underpass / side collisions
const HOP_CLEARANCE_Z = 0.42; // Normal jump clears wooden fences & tree stumps
const PARAPET_CLEARANCE_Z = 1.05; // Higher jump required to clear stone parapets

const DIR_DELTAS: Record<CardinalDir, { dx: number; dy: number; mask: number; opp: number }> = {
  N: { dx: 0, dy: -1, mask: DIR_N, opp: DIR_S },
  E: { dx: 1, dy: 0, mask: DIR_E, opp: DIR_W },
  S: { dx: 0, dy: 1, mask: DIR_S, opp: DIR_N },
  W: { dx: -1, dy: 0, mask: DIR_W, opp: DIR_E },
};

export function oppositeDir(dir: CardinalDir): CardinalDir {
  switch (dir) {
    case 'N':
      return 'S';
    case 'S':
      return 'N';
    case 'E':
      return 'W';
    case 'W':
      return 'E';
  }
}

export function subSlotToOffset(slot: SubSlot): { ox: number; oy: number } {
  switch (slot) {
    case 'N':
      return { ox: 0, oy: -SUB_SLOT_OFFSET };
    case 'S':
      return { ox: 0, oy: SUB_SLOT_OFFSET };
    case 'E':
      return { ox: SUB_SLOT_OFFSET, oy: 0 };
    case 'W':
      return { ox: -SUB_SLOT_OFFSET, oy: 0 };
    default:
      return { ox: 0, oy: 0 };
  }
}

function deltaToDir(dx: number, dy: number): CardinalDir {
  if (Math.abs(dx) >= Math.abs(dy)) {
    return dx >= 0 ? 'E' : 'W';
  }
  return dy >= 0 ? 'S' : 'N';
}

// Compass-warped screen-space WASD -> discrete world tile direction (legacy 90° helper)
export function screenDirToWorldDir(
  screenDir: CardinalDir,
  compassRot: CompassRotation
): CardinalDir {
  const order: CardinalDir[] = ['N', 'E', 'S', 'W'];
  const idx = order.indexOf(screenDir);
  return order[(idx + compassRot) % 4];
}

// Arbitrary-angle screen-space WASD -> nearest discrete world cardinal direction (0°..360°)
// Matches isoRenderer's forward projection:
//   rx = dx*cos(rad) - dy*sin(rad)
//   ry = dx*sin(rad) + dy*cos(rad)
//   screenX ∝ (rx - ry), screenY ∝ (rx + ry)
export function screenDirToWorldDirByAngle(
  screenDir: CardinalDir,
  cameraAngleDeg: number
): CardinalDir {
  const targetScreen = {
    N: { sx: 0, sy: -1 },
    S: { sx: 0, sy: 1 },
    W: { sx: -1, sy: 0 },
    E: { sx: 1, sy: 0 },
  }[screenDir];

  const rad = (cameraAngleDeg * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);

  const candidates: Array<{ dir: CardinalDir; dx: number; dy: number }> = [
    { dir: 'N', dx: 0, dy: -1 },
    { dir: 'E', dx: 1, dy: 0 },
    { dir: 'S', dx: 0, dy: 1 },
    { dir: 'W', dx: -1, dy: 0 },
  ];

  let bestDir: CardinalDir = 'N';
  let bestDot = -Infinity;
  for (let i = 0; i < candidates.length; i++) {
    const c = candidates[i];
    const rx = c.dx * cos - c.dy * sin;
    const ry = c.dx * sin + c.dy * cos;
    const projX = rx - ry;
    const projY = (rx + ry) * 0.5;
    const len = Math.hypot(projX, projY) || 1;
    const dot = (projX / len) * targetScreen.sx + (projY / len) * targetScreen.sy;
    if (dot > bestDot) {
      bestDot = dot;
      bestDir = c.dir;
    }
  }
  return bestDir;
}

function createSpellDeck(): SpellSlot[] {
  return [
    {
      id: 'fireball',
      name: 'Fireball',
      keyHint: 'J / 1',
      p2KeyHint: 'Num1',
      charge: 2.0,
      chargeRate: 0.72,
      lastCastAtMs: 0,
      baseCooldownMs: 1400,
      flashTimer: 0,
    },
    {
      id: 'repulse',
      name: 'Repulse Blast',
      keyHint: 'K / 2',
      p2KeyHint: 'Num2',
      charge: 2.0,
      chargeRate: 0.56,
      lastCastAtMs: 0,
      baseCooldownMs: 1800,
      flashTimer: 0,
    },
    {
      id: 'hook',
      name: 'Scourge Hook',
      keyHint: 'L / 3',
      p2KeyHint: 'Num3',
      charge: 2.0,
      chargeRate: 0.48,
      lastCastAtMs: 0,
      baseCooldownMs: 2100,
      flashTimer: 0,
    },
    {
      id: 'blink',
      name: 'Phase Blink',
      keyHint: 'U / 4',
      p2KeyHint: 'Num0',
      charge: 2.0,
      chargeRate: 0.44,
      lastCastAtMs: 0,
      baseCooldownMs: 2300,
      flashTimer: 0,
    },
  ];
}

function buildRailLoop(size: number): Array<{ x: number; y: number }> {
  const loop: Array<{ x: number; y: number }> = [];
  const min = 0;
  const max = size - 1;
  for (let x = min; x < max; x++) loop.push({ x, y: min });
  for (let y = min; y < max; y++) loop.push({ x: max, y });
  for (let x = max; x > min; x--) loop.push({ x, y: max });
  for (let y = max; y > min; y--) loop.push({ x: min, y });
  return loop;
}

function buildFloatingPlatforms(presetId: ArenaPresetId): FloatingPlatform[] {
  if (presetId === 'citadel_ring') {
    return [
      {
        id: 'plat_west',
        label: 'West Sky-Deck',
        minX: 5,
        maxX: 6,
        minY: 9,
        maxY: 12,
        zBottom: 2.55,
        zTop: 2.95,
        color: '#0284c7',
        accentColor: '#7dd3fc',
        pulseTimer: 0,
      },
      {
        id: 'plat_east',
        label: 'East Sky-Deck',
        minX: 15,
        maxX: 16,
        minY: 9,
        maxY: 12,
        zBottom: 2.55,
        zTop: 2.95,
        color: '#0284c7',
        accentColor: '#7dd3fc',
        pulseTimer: 0,
      },
      {
        id: 'plat_north',
        label: 'North Overpass',
        minX: 9,
        maxX: 12,
        minY: 4,
        maxY: 5,
        zBottom: 1.65,
        zTop: 2.05,
        color: '#7c3aed',
        accentColor: '#ddd6fe',
        pulseTimer: 0,
      },
      {
        id: 'plat_south',
        label: 'South Overpass',
        minX: 9,
        maxX: 12,
        minY: 16,
        maxY: 17,
        zBottom: 1.65,
        zTop: 2.05,
        color: '#7c3aed',
        accentColor: '#ddd6fe',
        pulseTimer: 0,
      },
    ];
  }

  if (presetId === 'twin_rail_foundry') {
    return [
      {
        id: 'plat_foundry_nw',
        label: 'NW Gantry',
        minX: 6,
        maxX: 8,
        minY: 6,
        maxY: 7,
        zBottom: 1.75,
        zTop: 2.15,
        color: '#0284c7',
        accentColor: '#7dd3fc',
        pulseTimer: 0,
      },
      {
        id: 'plat_foundry_se',
        label: 'SE Gantry',
        minX: 13,
        maxX: 15,
        minY: 14,
        maxY: 15,
        zBottom: 1.75,
        zTop: 2.15,
        color: '#0284c7',
        accentColor: '#7dd3fc',
        pulseTimer: 0,
      },
      {
        id: 'plat_foundry_core',
        label: 'Foundry Crown',
        minX: 10,
        maxX: 11,
        minY: 10,
        maxY: 11,
        zBottom: 3.65,
        zTop: 4.05,
        color: '#d97706',
        accentColor: '#fde68a',
        pulseTimer: 0,
      },
    ];
  }

  // pillar_gauntlet
  return [
    {
      id: 'plat_gauntlet_w',
      label: 'West Bastion Loft',
      minX: 4,
      maxX: 5,
      minY: 9,
      maxY: 12,
      zBottom: 1.75,
      zTop: 2.15,
      color: '#0d9488',
      accentColor: '#99f6e4',
      pulseTimer: 0,
    },
    {
      id: 'plat_gauntlet_e',
      label: 'East Bastion Loft',
      minX: 16,
      maxX: 17,
      minY: 9,
      maxY: 12,
      zBottom: 1.75,
      zTop: 2.15,
      color: '#0d9488',
      accentColor: '#99f6e4',
      pulseTimer: 0,
    },
    {
      id: 'plat_gauntlet_center',
      label: 'Sky Altar',
      minX: 9,
      maxX: 12,
      minY: 9,
      maxY: 12,
      zBottom: 3.6,
      zTop: 4.0,
      color: '#7c3aed',
      accentColor: '#ddd6fe',
      pulseTimer: 0,
    },
  ];
}

function buildArenaTiles(presetId: ArenaPresetId): ArenaTile[][] {
  const tiles: ArenaTile[][] = [];

  for (let y = 0; y < GRID_SIZE; y++) {
    const row: ArenaTile[] = [];
    for (let x = 0; x < GRID_SIZE; x++) {
      const ringDist = Math.floor(
        Math.max(Math.abs(x - CENTER_COORD), Math.abs(y - CENTER_COORD))
      );
      const isMoat = ringDist >= 10;
      const ringTier = isMoat ? -1 : Math.max(0, 9 - ringDist);

      let kind: ArenaTile['kind'] = isMoat ? 'LAVA' : 'STONE';
      let zHeight = isMoat ? -1 : 0;
      let wallMask = 0;
      let fenceMask = 0;
      let prop: TilePropKind = 'NONE';
      let hasPillar = false;

      if (!isMoat) {
        if (presetId === 'citadel_ring') {
          // Dramatic 4-tier terraced height map: 0 (valley) -> 1 (terrace) -> 2 (bastion) -> 3 (citadel crown)
          if (ringDist <= 1) {
            zHeight = 3; // Towering 4x4 central citadel summit
          } else if (ringDist <= 3) {
            zHeight = 2; // High stone bastion plateau
          } else if (ringDist <= 6) {
            zHeight = 1; // Mid tactical terrace
          } else {
            zHeight = 0; // Lower valley flats
          }

          // Corner watch-mounds in outer valley for bold silhouette contrast
          if (
            ((x === 2 || x === 3) && (y === 2 || y === 3)) ||
            ((x === 18 || x === 19) && (y === 2 || y === 3)) ||
            ((x === 2 || x === 3) && (y === 18 || y === 19)) ||
            ((x === 18 || x === 19) && (y === 18 || y === 19))
          ) {
            zHeight = 1;
          }

          // Thin one-directional stone parapet corners (DD-01 wall-slam ricochets)
          if (x === 7 && y === 7) wallMask |= DIR_N | DIR_W;
          if (x === 14 && y === 7) wallMask |= DIR_N | DIR_E;
          if (x === 7 && y === 14) wallMask |= DIR_S | DIR_W;
          if (x === 14 && y === 14) wallMask |= DIR_S | DIR_E;
          if (x === 3 && y === 3) wallMask |= DIR_N | DIR_W;
          if (x === 18 && y === 3) wallMask |= DIR_N | DIR_E;
          if (x === 3 && y === 18) wallMask |= DIR_S | DIR_W;
          if (x === 18 && y === 18) wallMask |= DIR_S | DIR_E;

          // One-directional wooden fences (bump on ground, hop cleanly over when jumping!)
          if (y === 6 && (x === 8 || x === 9 || x === 12 || x === 13)) fenceMask |= DIR_N;
          if (y === 15 && (x === 8 || x === 9 || x === 12 || x === 13)) fenceMask |= DIR_S;
          if (x === 4 && (y === 7 || y === 8 || y === 13 || y === 14)) fenceMask |= DIR_W;
          if (x === 17 && (y === 7 || y === 8 || y === 13 || y === 14)) fenceMask |= DIR_E;

          // Hoppable tree stumps scattered across valley & terrace flank approaches
          if (
            (x === 5 && y === 6) ||
            (x === 16 && y === 6) ||
            (x === 5 && y === 15) ||
            (x === 16 && y === 15) ||
            (x === 8 && y === 12) ||
            (x === 13 && y === 9) ||
            (x === 3 && y === 11) ||
            (x === 18 && y === 10)
          ) {
            prop = 'STUMP';
          }

          // Four rail-switch pressure plates
          if (
            (x === 3 && y === 10) ||
            (x === 18 && y === 11) ||
            (x === 10 && y === 3) ||
            (x === 11 && y === 18)
          ) {
            kind = 'SWITCH';
          }

          // Four springboard pads positioned right beside the floating decks & bastion climbs!
          if (
            (x === 7 && y === 10) ||
            (x === 14 && y === 11) ||
            (x === 10 && y === 6) ||
            (x === 11 && y === 15)
          ) {
            kind = 'SPRING';
          }

          // Four O(1) compass-warped translucent pillars
          if (
            (x === 7 && y === 4) ||
            (x === 14 && y === 17) ||
            (x === 4 && y === 14) ||
            (x === 17 && y === 7)
          ) {
            hasPillar = true;
          }
        } else if (presetId === 'twin_rail_foundry') {
          const onCross = (x >= 9 && x <= 12) || (y >= 9 && y <= 12);
          if (onCross) {
            zHeight = 1;
          }
          if (ringDist <= 3 && onCross) {
            zHeight = 2;
          }
          if (ringDist <= 1) {
            zHeight = 2;
          }
          // Elevated corner foundry towers
          if (
            ((x >= 2 && x <= 4) || (x >= 17 && x <= 19)) &&
            ((y >= 2 && y <= 4) || (y >= 17 && y <= 19))
          ) {
            zHeight = 2;
          }
          if (
            ((x >= 2 && x <= 5) || (x >= 16 && x <= 19)) &&
            ((y >= 2 && y <= 5) || (y >= 16 && y <= 19)) &&
            zHeight === 0
          ) {
            zHeight = 1;
          }

          if (x === 8 && y === 8) wallMask |= DIR_N | DIR_W;
          if (x === 13 && y === 8) wallMask |= DIR_N | DIR_E;
          if (x === 8 && y === 13) wallMask |= DIR_S | DIR_W;
          if (x === 13 && y === 13) wallMask |= DIR_S | DIR_E;

          // Hoppable guard-fences along elevated bridges
          if (x === 9 && (y === 5 || y === 6 || y === 15 || y === 16)) fenceMask |= DIR_W;
          if (x === 12 && (y === 5 || y === 6 || y === 15 || y === 16)) fenceMask |= DIR_E;

          if (
            (x === 6 && y === 14) ||
            (x === 15 && y === 7) ||
            (x === 7 && y === 4) ||
            (x === 14 && y === 17)
          ) {
            prop = 'STUMP';
          }

          if (
            (x === 6 && y === 10) ||
            (x === 15 && y === 11) ||
            (x === 10 && y === 6) ||
            (x === 11 && y === 15)
          ) {
            kind = 'SWITCH';
          }
          if (
            (x === 5 && y === 5) ||
            (x === 16 && y === 5) ||
            (x === 5 && y === 16) ||
            (x === 16 && y === 16) ||
            (x === 9 && y === 9) ||
            (x === 12 && y === 12)
          ) {
            kind = 'SPRING';
          }
          if ((x === 5 && y === 8) || (x === 16 && y === 13)) {
            hasPillar = true;
          }
        } else {
          // pillar_gauntlet — stepped ridge contours + fenced alleys + floating altar
          if (ringDist <= 6 && (Math.floor(x / 2) + Math.floor(y / 2)) % 2 === 0) {
            zHeight = 1;
          }
          if (ringDist <= 3) {
            zHeight = 2;
          }
          if (ringDist <= 1) {
            zHeight = 2;
          }

          if (x === 6 && y === 6) wallMask |= DIR_N | DIR_W;
          if (x === 15 && y === 6) wallMask |= DIR_N | DIR_E;
          if (x === 6 && y === 15) wallMask |= DIR_S | DIR_W;
          if (x === 15 && y === 15) wallMask |= DIR_S | DIR_E;

          if (y === 8 && (x === 6 || x === 7 || x === 14 || x === 15)) fenceMask |= DIR_N;
          if (y === 13 && (x === 6 || x === 7 || x === 14 || x === 15)) fenceMask |= DIR_S;

          if (
            (x === 4 && y === 5) ||
            (x === 17 && y === 5) ||
            (x === 4 && y === 16) ||
            (x === 17 && y === 16) ||
            (x === 9 && y === 6) ||
            (x === 12 && y === 15)
          ) {
            prop = 'STUMP';
          }

          if (
            (x === 7 && y === 7) ||
            (x === 14 && y === 7) ||
            (x === 7 && y === 14) ||
            (x === 14 && y === 14)
          ) {
            hasPillar = true;
          }
          if ((x === 10 && y === 3) || (x === 11 && y === 18)) kind = 'SWITCH';
          if (
            (x === 3 && y === 10) ||
            (x === 18 && y === 11) ||
            (x === 8 && y === 10) ||
            (x === 13 && y === 11)
          ) {
            kind = 'SPRING';
          }
        }
      }

      row.push({
        x,
        y,
        kind,
        baseKind: kind,
        zHeight,
        wallMask,
        fenceMask,
        prop,
        propShakeTimer: 0,
        hasPillar,
        ringTier,
        crumbleTimer: 0,
      });
    }
    tiles.push(row);
  }

  return tiles;
}

function createFighter(
  id: string,
  name: string,
  archetype: Fighter['archetype'],
  controlType: Fighter['controlType'],
  teamId: number,
  x: number,
  y: number,
  color: string,
  accentColor: string,
  tiles: ArenaTile[][]
): Fighter {
  const zGround = Math.max(0, tiles[y][x].zHeight);
  return {
    id,
    name,
    archetype,
    controlType,
    teamId,
    color,
    accentColor,
    x,
    y,
    subSlot: 'CENTER',
    renderX: x,
    renderY: y,
    renderSubX: 0,
    renderSubY: 0,
    facing: x < CENTER_COORD ? 'E' : 'W',
    zGround,
    airZ: 0,
    vz: 0,
    airJumpsLeft: 1,
    springCombo: 0,
    hp: 100,
    maxHp: 100,
    damagePct: 0,
    stocks: 3,
    maxStocks: 3,
    alive: true,
    respawnTimer: 0,
    invulnTimer: 1.0,
    hitFlashTimer: 0,
    lavaBurnTimer: 0,
    moveCooldown: 0,
    shoveCooldown: 0,
    impulse: null,
    ridingTrainId: null,
    standingPlatformId: null,
    underPlatformId: null,
    spells: createSpellDeck(),
    aiThinkTimer: 0.25 + Math.random() * 0.2,
    kos: 0,
    ringOuts: 0,
    stomps: 0,
  };
}

function buildThwomps(presetId: ArenaPresetId, tiles: ArenaTile[][]): ThwompHazard[] {
  const coords =
    presetId === 'citadel_ring'
      ? [
          { id: 'thwomp_n', label: 'North Slammer', x: 10, y: 5 },
          { id: 'thwomp_e', label: 'East Monolith', x: 15, y: 11 },
          { id: 'thwomp_sw', label: 'SW Crusher', x: 6, y: 13 },
        ]
      : presetId === 'twin_rail_foundry'
      ? [
          { id: 'thwomp_nw', label: 'NW Hammer', x: 10, y: 7 },
          { id: 'thwomp_se', label: 'SE Hammer', x: 11, y: 14 },
          { id: 'thwomp_w', label: 'West Drop', x: 5, y: 10 },
        ]
      : [
          { id: 'thwomp_n', label: 'Altar Guard N', x: 10, y: 5 },
          { id: 'thwomp_s', label: 'Altar Guard S', x: 11, y: 16 },
          { id: 'thwomp_e', label: 'Ridge Drop', x: 15, y: 10 },
        ];

  return coords.map((c, idx) => {
    const zGround = Math.max(0, tiles[c.y][c.x].zHeight);
    const zHover = zGround + 2.4;
    return {
      id: c.id,
      label: c.label,
      x: c.x,
      y: c.y,
      homeX: c.x,
      homeY: c.y,
      zGround,
      zHover,
      zCurrent: zHover,
      height: 1.05,
      phase: 'HOVERING',
      timer: 0,
      idleCooldown: 1.8 + idx * 1.4,
      vz: 0,
      slamFlashTimer: 0,
    };
  });
}

export function createWarlockArenaState(
  mode: MatchMode = '1P_VS_AI',
  presetId: ArenaPresetId = 'citadel_ring',
  startPlaying = false
): WarlockArenaState {
  const tiles = buildArenaTiles(presetId);
  const matchSeed = Math.floor(Math.random() * 0x7fffffff);
  const spatialGrid = new BakedSpatialGrid(GRID_SIZE);
  const tBake = performance.now();
  spatialGrid.bake(tiles, 1);
  warlockProfiler.recordStage('sim.spatialBake', performance.now() - tBake);
  const fractureSegments = buildFractureSegments(tiles, GRID_SIZE, matchSeed);
  const floatingPlatforms = buildFloatingPlatforms(presetId);
  const thwomps = buildThwomps(presetId, tiles);
  const railLoop = buildRailLoop(GRID_SIZE);

  const quarter = Math.floor(railLoop.length / 4);
  const trains: RailTrain[] = [0, 1, 2, 3].map((i) => {
    const idx = (i * quarter + 6) % railLoop.length;
    return {
      id: `train_${i + 1}`,
      label: `Rail-0${i + 1}`,
      loopIndex: idx,
      stepProgress: 0,
      direction: 1,
      color: i % 2 === 0 ? '#38bdf8' : '#f59e0b',
      x: railLoop[idx].x,
      y: railLoop[idx].y,
      zHeight: 0,
    };
  });

  // Spawn fighters on clear bastion/terrace spots close to floating decks, fences & summit
  const fighters: Fighter[] = [
    createFighter(
      'p1',
      mode === 'AI_ROYALE' ? 'Vanguard AI' : 'Player 1',
      'VANGUARD',
      mode === 'AI_ROYALE' ? 'AI' : 'P1',
      1,
      8,
      10,
      '#06b6d4',
      '#a5f3fc',
      tiles
    ),
    createFighter(
      'p2',
      mode === '2P_LOCAL' ? 'Player 2' : 'Ignis Warlock',
      'PYROMANCER',
      mode === '2P_LOCAL' ? 'P2' : 'AI',
      2,
      13,
      11,
      '#f97316',
      '#fed7aa',
      tiles
    ),
    createFighter(
      'ai_3',
      'Vex Brawler',
      'BRAWLER',
      'AI',
      3,
      10,
      8,
      '#a855f7',
      '#e9d5ff',
      tiles
    ),
    createFighter(
      'ai_4',
      'Kael Void-Hook',
      'VOID_HOOKER',
      'AI',
      4,
      11,
      13,
      '#10b981',
      '#a7f3d0',
      tiles
    ),
  ];

  return {
    phase: startPlaying ? 'PLAYING' : 'TITLE',
    mode,
    presetId,
    gridSize: GRID_SIZE,
    tiles,
    spatialGrid,
    fractureSegments,
    nextSegmentCursor: 0,
    floatingPlatforms,
    thwomps,
    railLoop,
    trains,
    trainStepTimer: 0,
    trainSpeedBoostTimer: 0,
    trainDirection: 1,
    fighters,
    projectiles: [],
    callouts: [],
    impactRings: [],
    particles: [],
    combatLog: [],
    compassRot: 0,
    cameraAngleDeg: 22.5,
    cameraPitchDeg: 30,
    terrainVersion: 1,
    terrainFullRebuildNeeded: true,
    cameraMode: 'full',
    tempoScale: 1.0,
    autocastEnabled: true,
    lavaShrinkEnabled: true,
    bayerDither: false,
    roundTime: 0,
    shrinkStage: 0,
    maxShrinkStages: Math.max(1, Math.ceil(fractureSegments.length / 2)),
    nextShrinkIn: 11,
    shrinkInterval: 10.5,
    matchSeed,
    hitStopTimer: 0,
    shakeIntensity: 0,
    winnerId: null,
    winnerName: null,
    tickCount: 0,
    nextEntityId: 1,
    bestDominoThisMatch: 0,
    bestStompThisMatch: 0,
  };
}

function formatClock(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function pushCombatLog(
  state: WarlockArenaState,
  category: CombatLogEntry['category'],
  key: string,
  label: string,
  detail: string
): void {
  const ts = formatClock(state.roundTime);
  const existingIdx = state.combatLog.findIndex((e) => e.category === category && e.key === key);
  if (existingIdx >= 0) {
    const entry = state.combatLog[existingIdx];
    entry.count += 1;
    entry.detail = detail;
    entry.lastTimestamp = ts;
    state.combatLog.splice(existingIdx, 1);
    state.combatLog.unshift(entry);
    return;
  }
  state.combatLog.unshift({
    key,
    category,
    label,
    detail,
    count: 1,
    lastTimestamp: ts,
  });
  if (state.combatLog.length > 12) {
    state.combatLog.length = 12;
  }
}

function addCallout(
  state: WarlockArenaState,
  x: number,
  y: number,
  z: number,
  text: string,
  color: string
): void {
  state.callouts.push({
    id: state.nextEntityId++,
    x,
    y,
    z,
    text,
    color,
    life: 1.05,
    maxLife: 1.05,
  });
}

function addImpactRing(
  state: WarlockArenaState,
  x: number,
  y: number,
  z: number,
  maxRadius: number,
  color: string
): void {
  state.impactRings.push({
    x,
    y,
    z,
    radius: 0.25,
    maxRadius,
    color,
    life: 0.34,
    maxLife: 0.34,
  });
}

function spawnParticles(
  state: WarlockArenaState,
  x: number,
  y: number,
  z: number,
  color: string,
  count: number,
  speed = 2.6
): void {
  for (let i = 0; i < count; i++) {
    const a = Math.random() * Math.PI * 2;
    const sp = speed * (0.4 + Math.random() * 0.8);
    state.particles.push({
      x,
      y,
      z,
      vx: Math.cos(a) * sp,
      vy: Math.sin(a) * sp,
      vz: 1.4 + Math.random() * 2.8,
      color,
      size: 2.2 + Math.random() * 2.4,
      life: 0.32 + Math.random() * 0.28,
      maxLife: 0.6,
    });
  }
  if (state.particles.length > 180) {
    state.particles.splice(0, state.particles.length - 180);
  }
}

function inBounds(x: number, y: number): boolean {
  return x >= 0 && y >= 0 && x < GRID_SIZE && y < GRID_SIZE;
}

function getTrainAt(state: WarlockArenaState, x: number, y: number): RailTrain | null {
  for (let i = 0; i < state.trains.length; i++) {
    const tr = state.trains[i];
    if (tr.x === x && tr.y === y) return tr;
  }
  return null;
}

export function getFloatingPlatformAt(
  state: WarlockArenaState,
  x: number,
  y: number
): FloatingPlatform | null {
  for (let i = 0; i < state.floatingPlatforms.length; i++) {
    const p = state.floatingPlatforms[i];
    if (x >= p.minX && x <= p.maxX && y >= p.minY && y <= p.maxY) {
      return p;
    }
  }
  return null;
}

// Multi-layer vertical support query: returns highest valid surface <= worldZ + snapMargin
function getSupportSurfaceAt(
  state: WarlockArenaState,
  x: number,
  y: number,
  worldZ: number
): { z: number; platform: FloatingPlatform | null; train: RailTrain | null } {
  if (!inBounds(x, y)) return { z: -2, platform: null, train: null };

  const plat = getFloatingPlatformAt(state, x, y);
  if (plat && worldZ >= plat.zTop - 0.35) {
    return { z: plat.zTop, platform: plat, train: null };
  }

  const train = getTrainAt(state, x, y);
  if (train) {
    return { z: train.zHeight, platform: null, train };
  }

  return { z: state.tiles[y][x].zHeight, platform: null, train: null };
}

function isTileSafeStoneOrTrain(state: WarlockArenaState, x: number, y: number): boolean {
  if (!inBounds(x, y)) return false;
  if (getTrainAt(state, x, y)) return true;
  if (getFloatingPlatformAt(state, x, y)) return true;
  return state.tiles[y][x].kind !== 'LAVA';
}

function getFightersAt(
  state: WarlockArenaState,
  x: number,
  y: number,
  excludeId?: string
): Fighter[] {
  return state.fighters.filter(
    (f) => f.alive && f.id !== excludeId && f.x === x && f.y === y
  );
}

function reconcileTileSubSlots(state: WarlockArenaState, x: number, y: number): void {
  const occ = getFightersAt(state, x, y);
  if (occ.length === 1) {
    occ[0].subSlot = 'CENTER';
  }
}

// Inspects lateral obstacles between (fromX, fromY) -> (toX, toY) at fighter's current 3D height
type LateralCheckResult =
  | { blocked: false; hoppedObstacle: { kind: 'STUMP'; tile: ArenaTile } | { kind: 'FENCE'; tile: ArenaTile; edgeDir: CardinalDir } | null; passUnderPlatform: FloatingPlatform | null }
  | { blocked: true; target: BumpTarget };

function evaluateLateralPath(
  state: WarlockArenaState,
  fromX: number,
  fromY: number,
  toX: number,
  toY: number,
  fighterGroundZ: number,
  fighterAirZ: number
): LateralCheckResult {
  if (!inBounds(fromX, fromY) || !inBounds(toX, toY)) {
    return { blocked: false, hoppedObstacle: null, passUnderPlatform: null };
  }

  const dir = deltaToDir(toX - fromX, toY - fromY);
  const meta = DIR_DELTAS[dir];
  const srcTile = state.tiles[fromY][fromX];
  const dstTile = state.tiles[toY][toX];
  const worldZ = fighterGroundZ + fighterAirZ;

  // 1. Floating Platform 3D Slab Check (stand beneath, land/walk on top, or collide into its side!)
  const srcPlat = getFloatingPlatformAt(state, fromX, fromY);
  const dstPlat = getFloatingPlatformAt(state, toX, toY);
  let passUnderPlatform: FloatingPlatform | null = null;

  if (dstPlat) {
    if (worldZ >= dstPlat.zTop - 0.35) {
      // High enough to step/land cleanly on top of the floating platform
    } else if (worldZ + FIGHTER_HEIGHT <= dstPlat.zBottom + 0.1) {
      // Low enough to walk cleanly underneath the floating platform!
      if (!srcPlat || srcPlat.id !== dstPlat.id) {
        passUnderPlatform = dstPlat;
      }
    } else if (!srcPlat || srcPlat.id !== dstPlat.id) {
      // Fighter's vertical span intersects the floating platform's solid side slab -> BUMP!
      return {
        blocked: true,
        target: { kind: 'FLOATING_PLATFORM', platform: dstPlat },
      };
    }
  }

  // If fighter is high up on a floating platform well above ground obstacles, skip ground props/fences
  const onOverheadDeck = Boolean(srcPlat && worldZ >= srcPlat.zTop - 0.35);
  if (onOverheadDeck) {
    return { blocked: false, hoppedObstacle: null, passUnderPlatform };
  }

  // 2. Tall Translucent Pillars
  if (dstTile.hasPillar && worldZ < dstTile.zHeight + 1.7) {
    return { blocked: true, target: { kind: 'PILLAR', tile: dstTile } };
  }

  // 3. Tall One-Directional Stone Parapet Walls (requires high jump airZ >= 1.05 to clear)
  const parapetOnSrc = (srcTile.wallMask & meta.mask) !== 0;
  const parapetOnDst = (dstTile.wallMask & meta.opp) !== 0;
  if ((parapetOnSrc || parapetOnDst) && fighterAirZ < PARAPET_CLEARANCE_Z) {
    return {
      blocked: true,
      target: {
        kind: 'PARAPET',
        tile: parapetOnSrc ? srcTile : dstTile,
        edgeDir: dir,
      },
    };
  }

  // 4. Hoppable One-Directional Wooden Fences (bump on ground, hop cleanly over if jumping!)
  const fenceOnSrc = (srcTile.fenceMask & meta.mask) !== 0;
  const fenceOnDst = (dstTile.fenceMask & meta.opp) !== 0;
  let hoppedObstacle:
    | { kind: 'STUMP'; tile: ArenaTile }
    | { kind: 'FENCE'; tile: ArenaTile; edgeDir: CardinalDir }
    | null = null;

  if (fenceOnSrc || fenceOnDst) {
    const fenceTile = fenceOnSrc ? srcTile : dstTile;
    if (fighterAirZ < HOP_CLEARANCE_Z) {
      return {
        blocked: true,
        target: { kind: 'FENCE', tile: fenceTile, edgeDir: dir },
      };
    }
    hoppedObstacle = { kind: 'FENCE', tile: fenceTile, edgeDir: dir };
  }

  // 5. Hoppable Ground Tree Stumps (bump on ground, hop cleanly over if jumping!)
  if (dstTile.prop === 'STUMP') {
    const clearanceAboveDst = worldZ - dstTile.zHeight;
    if (clearanceAboveDst < HOP_CLEARANCE_Z) {
      return {
        blocked: true,
        target: { kind: 'STUMP', tile: dstTile },
      };
    }
    hoppedObstacle = { kind: 'STUMP', tile: dstTile };
  }

  return { blocked: false, hoppedObstacle, passUnderPlatform };
}

// Register default built-in arena rules via the public `arenaInteractions` bus
// so programmers can inspect, override, or append custom encounter behaviors cleanly!
let defaultHandlersRegistered = false;

function registerDefaultInteractionHandlers(): void {
  if (defaultHandlersRegistered) return;
  defaultHandlersRegistered = true;

  // --- onBump (Initiator Side) ---
  arenaInteractions.onBump(
    'core_initiator_bump',
    (ctx) => {
      const { state, actor, target, fromImpulse } = ctx;
      if (fromImpulse) return;

      if (target.kind === 'FIGHTER') {
        actor.shoveCooldown = 0.28;
        actor.moveCooldown = 0.15;
        actor.subSlot = 'CENTER';
        addCallout(
          state,
          actor.x,
          actor.y,
          actor.zGround + actor.airZ + 1.15,
          'BUMP OUT!',
          '#fb923c'
        );
      } else if (target.kind === 'STUMP') {
        actor.moveCooldown = 0.18;
        warlockAudio.playHit(false);
        addCallout(
          state,
          actor.x,
          actor.y,
          actor.zGround + 1.05,
          'STUMP BUMP',
          '#d97706'
        );
      } else if (target.kind === 'FENCE') {
        actor.moveCooldown = 0.18;
        warlockAudio.playHit(false);
        addCallout(
          state,
          actor.x,
          actor.y,
          actor.zGround + 1.05,
          'FENCE BUMP',
          '#f59e0b'
        );
      } else if (target.kind === 'FLOATING_PLATFORM') {
        actor.moveCooldown = 0.2;
        warlockAudio.playWallSlam();
        addCallout(
          state,
          actor.x,
          actor.y,
          actor.zGround + actor.airZ + 1.1,
          'DECK BUMP',
          '#38bdf8'
        );
      }
    },
    10
  );

  // --- onBumped (Receiver Side) ---
  arenaInteractions.onBumped(
    'core_receiver_bumped',
    (ctx) => {
      const { state, actor, target, dx, dy, fromImpulse } = ctx;

      if (target.kind === 'FIGHTER') {
        const steps = (ctx.metadata.steps as number) ?? 2;
        const damage = (ctx.metadata.damage as number) ?? 12;
        const chainDepth = (ctx.metadata.chainDepth as number) ?? 1;
        applyKnockback(state, target.fighter, dx, dy, steps, damage, actor.id, chainDepth, 0.55);
        pushCombatLog(
          state,
          'INTERACT',
          `bump_${actor.id}`,
          `${actor.name} Tile Bump`,
          `onBump → onBumped shoved ${target.fighter.name} out of (${actor.x},${actor.y})`
        );
      } else if (target.kind === 'STUMP') {
        target.tile.propShakeTimer = 0.28;
        spawnParticles(state, target.tile.x, target.tile.y, target.tile.zHeight + 0.45, '#b45309', 6, 1.8);
      } else if (target.kind === 'FENCE') {
        target.tile.propShakeTimer = 0.24;
        spawnParticles(state, target.tile.x, target.tile.y, target.tile.zHeight + 0.45, '#d97706', 5, 1.7);
      } else if (target.kind === 'FLOATING_PLATFORM') {
        target.platform.pulseTimer = 0.35;
        spawnParticles(
          state,
          actor.x,
          actor.y,
          target.platform.zBottom + 0.2,
          target.platform.accentColor,
          8,
          2.2
        );
        if (!fromImpulse) {
          pushCombatLog(
            state,
            'INTERACT',
            `plat_bump_${target.platform.id}`,
            `Platform Side Collision`,
            `${actor.name} collided into ${target.platform.label} (jump higher or walk under)`
          );
        }
      }
    },
    10
  );

  // --- onHopOver (Vaulting low fences & tree stumps) ---
  arenaInteractions.onHopOver(
    'core_hop_over',
    (ctx) => {
      const { state, actor, obstacle } = ctx;
      const label = obstacle.kind === 'FENCE' ? 'FENCE HOP' : 'STUMP HOP';
      addCallout(
        state,
        actor.x,
        actor.y,
        actor.zGround + actor.airZ + 0.9,
        label,
        '#34d399'
      );
      spawnParticles(
        state,
        obstacle.tile.x,
        obstacle.tile.y,
        obstacle.tile.zHeight + 0.35,
        '#a7f3d0',
        5,
        1.5
      );
    },
    10
  );

  // --- onPassUnder (Walking beneath a floating platform) ---
  arenaInteractions.onPassUnder(
    'core_pass_under',
    (ctx) => {
      const { state, actor, platform } = ctx;
      if (actor.underPlatformId !== platform.id) {
        actor.underPlatformId = platform.id;
        addCallout(
          state,
          actor.x,
          actor.y,
          actor.zGround + 0.9,
          'UNDER DECK',
          '#7dd3fc'
        );
      }
    },
    10
  );

  // --- onTileSplit (Shared-tile directional observation split) ---
  arenaInteractions.onTileSplit(
    'core_tile_split',
    (ctx) => {
      const { state, entering, occupant, dir, x, y } = ctx;
      entering.subSlot = oppositeDir(dir);
      occupant.subSlot = dir;
      addCallout(state, x, y, Math.max(0, entering.zGround) + 0.95, 'SPLIT', '#94a3b8');
    },
    10
  );

  // --- onLand (Lander Side) ---
  arenaInteractions.onLand(
    'core_lander_reset',
    (ctx) => {
      const { actor, target } = ctx;
      if (target.kind !== 'FIGHTER') {
        actor.airZ = 0;
        actor.vz = 0;
        actor.airJumpsLeft = 1;
        if (target.kind !== 'TILE' || target.tile.kind !== 'SPRING') {
          actor.springCombo = 0;
        }
      }
    },
    10
  );

  // --- onLandedOn (Target Surface / Fighter Side) ---
  arenaInteractions.onLandedOn(
    'core_target_landed_on',
    (ctx) => {
      const { state, actor, target } = ctx;

      if (target.kind === 'FIGHTER') {
        const other = target.fighter;
        if (other.teamId === actor.teamId) {
          actor.springCombo += 1;
          actor.airZ = 0.25;
          actor.vz = 9.2;
          actor.airJumpsLeft = 1;
          warlockAudio.playSpringboard(actor.springCombo);
          addCallout(
            state,
            actor.x,
            actor.y,
            actor.zGround + 1.5,
            `ALLY SPRING ×${actor.springCombo}`,
            '#22d3ee'
          );
        } else {
          const dmg = 22 + actor.springCombo * 6;
          actor.springCombo += 1;
          actor.stomps += 1;
          state.bestStompThisMatch = Math.max(state.bestStompThisMatch, actor.springCombo);
          actor.airZ = 0.35;
          actor.vz = 7.4;
          actor.airJumpsLeft = 1;

          const { dx, dy } = DIR_DELTAS[actor.facing];
          applyKnockback(state, other, dx, dy, 2, dmg, actor.id, 1, 0.45);
          warlockAudio.playStomp();
          addImpactRing(state, actor.x, actor.y, actor.zGround + 0.3, 1.9, '#facc15');
          addCallout(
            state,
            actor.x,
            actor.y,
            actor.zGround + 1.6,
            `METEOR STOMP -${dmg}`,
            '#facc15'
          );
          pushCombatLog(
            state,
            'STOMP',
            `stomp_${actor.id}`,
            `${actor.name} Meteor Stomp`,
            `onLand → onLandedOn crushed ${other.name} (-${dmg}, ×${actor.springCombo})`
          );
          if (other.hp <= 0) {
            handleRingOutKO(state, other, actor.id, 'Meteor Stomp');
          }
        }
      } else if (target.kind === 'FLOATING_PLATFORM') {
        target.platform.pulseTimer = 0.32;
        actor.standingPlatformId = target.platform.id;
        actor.underPlatformId = null;
        actor.zGround = target.platform.zTop;
        spawnParticles(
          state,
          actor.x,
          actor.y,
          target.platform.zTop + 0.1,
          target.platform.accentColor,
          6,
          1.7
        );
      } else if (target.kind === 'TRAIN') {
        actor.ridingTrainId = target.train.id;
        actor.standingPlatformId = null;
        actor.zGround = target.train.zHeight;
      } else if (target.kind === 'TILE') {
        actor.standingPlatformId = null;
        const tile = target.tile;
        if (tile.prop === 'STUMP') {
          // Bouncing lightly off a stump top when landing directly on it
          tile.propShakeTimer = 0.25;
          actor.vz = 4.6;
          actor.airZ = 0.22;
          warlockAudio.playJump(false);
          addCallout(state, actor.x, actor.y, tile.zHeight + 1.1, 'STUMP VAULT', '#fbbf24');
          spawnParticles(state, actor.x, actor.y, tile.zHeight + 0.4, '#d97706', 6, 1.8);
        } else if (tile.kind === 'LAVA') {
          actor.hp = Math.max(0, actor.hp - 16);
          actor.damagePct = Math.min(350, actor.damagePct + 16);
          actor.vz = 5.4;
          actor.airZ = 0.12;
          warlockAudio.playLavaSizzle();
          spawnParticles(state, actor.x, actor.y, 0.1, '#f97316', 14, 3.1);
          addCallout(state, actor.x, actor.y, 1.0, 'LAVA -16', '#f97316');
          if (actor.hp <= 0) {
            handleRingOutKO(state, actor, actor.impulse?.sourceId ?? null, 'Lava Sink');
          }
        } else {
          onEnterTile(state, actor);
        }
      }
    },
    10
  );
}

registerDefaultInteractionHandlers();

// Applies Smash Bros % + Warlock discrete knockback impulse
export function applyKnockback(
  state: WarlockArenaState,
  target: Fighter,
  dx: number,
  dy: number,
  baseSteps: number,
  damageDelta: number,
  sourceId: string,
  chainDepth = 1,
  airPop = 0.65
): void {
  if (!target.alive || target.invulnTimer > 0) return;

  target.damagePct = Math.min(350, target.damagePct + damageDelta);
  target.hp = Math.max(0, target.hp - Math.round(damageDelta * 0.6));
  target.hitFlashTimer = 0.16;
  target.ridingTrainId = null;
  target.subSlot = 'CENTER';

  const pctBonus = Math.floor(target.damagePct / 45);
  const totalSteps = Math.max(1, Math.min(9, baseSteps + pctBonus));

  const stepDx = dx === 0 ? 0 : dx > 0 ? 1 : -1;
  const stepDy = dy === 0 ? 0 : dy > 0 ? 1 : -1;

  target.impulse = {
    dx: stepDx,
    dy: stepDy,
    stepsRemaining: totalSteps,
    stepTimer: 0.03,
    sourceId,
    chainDepth,
    lavaBoosted: false,
  };

  const lift = airPop + Math.min(1.4, target.damagePct * 0.0045);
  target.vz = Math.max(target.vz, lift * 5.6);
  target.airZ = Math.max(target.airZ, 0.15);

  if (totalSteps >= 3 || chainDepth >= 2) {
    state.hitStopTimer = Math.max(state.hitStopTimer, 0.048);
    state.shakeIntensity = Math.max(state.shakeIntensity, totalSteps >= 4 ? 7 : 4);
    warlockAudio.playHit(true);
  } else {
    warlockAudio.playHit(false);
  }

  addCallout(
    state,
    target.x,
    target.y,
    target.zGround + target.airZ + 0.9,
    `+${damageDelta}%`,
    '#fbbf24'
  );
  spawnParticles(state, target.x, target.y, target.zGround + target.airZ, target.color, 8, 3.0);
}

// DD-01 Jump + Smash Bros Double-Jump Recovery (clears fences, stumps, and mounts floating platforms!)
export function triggerJump(state: WarlockArenaState, fighter: Fighter): void {
  if (!fighter.alive) return;
  if (fighter.airZ <= 0.05) {
    fighter.vz = 8.1; // Crisp arc (~2.15 tiles peak) to hop fences/stumps & mount overhead decks
    fighter.airZ = 0.08;
    fighter.ridingTrainId = null;
    warlockAudio.playJump(false);
    spawnParticles(state, fighter.x, fighter.y, fighter.zGround, '#cbd5e1', 5, 1.4);
  } else if (fighter.airJumpsLeft > 0) {
    fighter.airJumpsLeft -= 1;
    fighter.vz = 7.4;
    warlockAudio.playJump(true);
    addImpactRing(state, fighter.x, fighter.y, fighter.zGround + fighter.airZ, 0.9, fighter.accentColor);
    addCallout(state, fighter.x, fighter.y, fighter.zGround + fighter.airZ + 0.8, 'AIR JUMP', fighter.accentColor);
  }
}

function triggerRailSwitch(state: WarlockArenaState, actor: Fighter): void {
  state.trainDirection = state.trainDirection === 1 ? -1 : 1;
  state.trainSpeedBoostTimer = 5.5;
  for (const tr of state.trains) {
    tr.direction = state.trainDirection;
  }
  warlockAudio.playRailSwitch();
  addImpactRing(state, actor.x, actor.y, actor.zGround + 0.1, 1.8, '#38bdf8');
  addCallout(state, actor.x, actor.y, actor.zGround + 1.1, 'RAIL REVERSE!', '#38bdf8');
  pushCombatLog(
    state,
    'RAIL',
    'rail_switch',
    'Rail Switch Triggered',
    `${actor.name} reversed & boosted perimeter platforms (${state.trainDirection > 0 ? 'CW' : 'CCW'})`
  );
}

// DD-01 Discrete Tile Movement with:
// - Shared-tile directional split & directional bump-out (`arenaInteractions.bump` -> `onBump` + `onBumped`)
// - Hoppable fences & tree stumps (`arenaInteractions.hopOver` vs `bump`)
// - 3D floating platforms (walk underneath, land on top, or collide into side slab)
export function attemptDiscreteMove(
  state: WarlockArenaState,
  fighter: Fighter,
  dir: CardinalDir
): boolean {
  if (!fighter.alive || fighter.moveCooldown > 0) return false;
  fighter.facing = dir;

  const { dx, dy } = DIR_DELTAS[dir];
  const currentWorldZ = fighter.zGround + fighter.airZ;

  // Step 1: If sharing a tile and walking toward co-occupant's sub-slot -> dispatch Bump (`onBump` + `onBumped`)!
  const coOccupants = getFightersAt(state, fighter.x, fighter.y, fighter.id).filter(
    (o) => Math.abs((o.zGround + o.airZ) - currentWorldZ) <= 0.9
  );
  if (coOccupants.length > 0) {
    const targetToBump = coOccupants.find(
      (o) => o.subSlot === dir || fighter.subSlot === oppositeDir(dir)
    );
    if (targetToBump && fighter.shoveCooldown <= 0) {
      arenaInteractions.bump({
        state,
        actor: fighter,
        target: { kind: 'FIGHTER', fighter: targetToBump },
        dir,
        dx,
        dy,
        fromImpulse: false,
        cancelled: false,
        metadata: { steps: 2, damage: 12, chainDepth: 1 },
      });
      return true;
    }
  }

  // Step 2: Evaluate destination tile & 3D obstacles (fences, stumps, parapets, pillars, floating decks)
  const prevX = fighter.x;
  const prevY = fighter.y;
  const prevGroundZ = fighter.zGround;
  const nx = fighter.x + dx;
  const ny = fighter.y + dy;
  if (!inBounds(nx, ny)) return false;

  const lateral = evaluateLateralPath(
    state,
    fighter.x,
    fighter.y,
    nx,
    ny,
    fighter.zGround,
    fighter.airZ
  );
  if (lateral.blocked) {
    arenaInteractions.bump({
      state,
      actor: fighter,
      target: lateral.target,
      dir,
      dx,
      dy,
      fromImpulse: false,
      cancelled: false,
      metadata: {},
    });
    return false;
  }

  const support = getSupportSurfaceAt(state, nx, ny, currentWorldZ);
  const dh = support.z - fighter.zGround;

  // Ledge Climb invariant (DD-01): jumping mounts adjacent higher terraces & floating decks
  if (dh > 0.35) {
    if (dh <= 1.25 && fighter.airZ >= 0.28) {
      // Smooth step-up onto next terrace or low floating deck
    } else if (dh <= 3.1 && fighter.airZ >= 0.72) {
      fighter.x = nx;
      fighter.y = ny;
      fighter.subSlot = 'CENTER';
      fighter.zGround = Math.max(0, support.z);
      fighter.standingPlatformId = support.platform?.id ?? null;
      fighter.underPlatformId = null;
      fighter.airZ = 0.05;
      fighter.vz = 0;
      fighter.airJumpsLeft = 1;
      fighter.moveCooldown = 0.14;
      reconcileTileSubSlots(state, prevX, prevY);
      if (support.platform) support.platform.pulseTimer = 0.3;
      addCallout(
        state,
        nx,
        ny,
        fighter.zGround + 1.0,
        support.platform ? 'DECK CLIMB' : 'LEDGE CLIMB',
        '#38bdf8'
      );
      spawnParticles(state, nx, ny, fighter.zGround, '#38bdf8', 5, 1.5);
      onEnterTile(state, fighter);
      return true;
    } else if (dh > 1.15) {
      return false;
    }
  }

  // Prevent AI from walking blindly off solid ground into empty lava unless airborne
  const destSafe = isTileSafeStoneOrTrain(state, nx, ny);
  if (!destSafe && fighter.airZ <= 0.05 && fighter.controlType === 'AI') {
    return false;
  }

  // Step 3: Commit discrete move & preserve vertical altitude when stepping off ledges/floating decks!
  const destOccupants = getFightersAt(state, nx, ny, fighter.id).filter(
    (o) => Math.abs((o.zGround + o.airZ) - currentWorldZ) <= 0.9
  );

  fighter.x = nx;
  fighter.y = ny;
  fighter.zGround = support.z;
  fighter.standingPlatformId = support.platform?.id ?? null;
  fighter.moveCooldown = fighter.airZ > 0.1 ? 0.125 : 0.14;

  // Preserve absolute height if stepping off a higher plateau or floating platform edge
  if (support.z < prevGroundZ - 0.05) {
    fighter.airZ += prevGroundZ - support.z;
  } else if (support.z > prevGroundZ + 0.05 && fighter.airZ > 0) {
    fighter.airZ = Math.max(0, fighter.airZ - (support.z - prevGroundZ));
  }

  // Track under-platform shelter state
  const overheadPlat = getFloatingPlatformAt(state, nx, ny);
  if (overheadPlat && !support.platform && fighter.zGround + fighter.airZ + FIGHTER_HEIGHT <= overheadPlat.zBottom + 0.15) {
    arenaInteractions.passUnder({ state, actor: fighter, platform: overheadPlat });
  } else {
    fighter.underPlatformId = null;
  }

  // Trigger Hop-Over handler if we vaulted cleanly over a fence or stump
  if (lateral.hoppedObstacle) {
    arenaInteractions.hopOver({
      state,
      actor: fighter,
      obstacle: lateral.hoppedObstacle,
      dir,
      clearanceZ: fighter.airZ,
    });
  }

  // Shared-tile occupancy resolution
  if (destOccupants.length === 0) {
    fighter.subSlot = 'CENTER';
  } else if (destOccupants.length === 1) {
    arenaInteractions.tileSplit({
      state,
      entering: fighter,
      occupant: destOccupants[0],
      dir,
      x: nx,
      y: ny,
    });
  } else {
    const farSide = destOccupants.find((o) => o.subSlot === dir) ?? destOccupants[0];
    const staySide = destOccupants.find((o) => o.id !== farSide.id);
    arenaInteractions.bump({
      state,
      actor: fighter,
      target: { kind: 'FIGHTER', fighter: farSide },
      dir,
      dx,
      dy,
      fromImpulse: false,
      cancelled: false,
      metadata: { steps: 2, damage: 10, chainDepth: 1 },
    });
    fighter.subSlot = oppositeDir(dir);
    if (staySide) {
      staySide.subSlot = dir;
    }
  }

  reconcileTileSubSlots(state, prevX, prevY);
  onEnterTile(state, fighter);
  return true;
}

function onEnterTile(state: WarlockArenaState, fighter: Fighter): void {
  if (fighter.standingPlatformId) {
    fighter.ridingTrainId = null;
    return;
  }

  const train = getTrainAt(state, fighter.x, fighter.y);
  if (train && fighter.airZ <= 0.25) {
    fighter.ridingTrainId = train.id;
    fighter.zGround = train.zHeight;
    fighter.airJumpsLeft = 1;
    return;
  } else if (!train) {
    fighter.ridingTrainId = null;
  }

  if (!inBounds(fighter.x, fighter.y)) return;
  const tile = state.tiles[fighter.y][fighter.x];
  if (fighter.airZ <= 0.15) {
    if (tile.kind === 'SWITCH') {
      triggerRailSwitch(state, fighter);
    } else if (tile.kind === 'SPRING') {
      fighter.springCombo += 1;
      fighter.vz = 10.2; // Powerful springboard arc reaches high floating decks & summit!
      fighter.airZ = 0.15;
      fighter.airJumpsLeft = 1;
      warlockAudio.playSpringboard(fighter.springCombo);
      addImpactRing(state, fighter.x, fighter.y, tile.zHeight + 0.1, 1.3, '#22d3ee');
      addCallout(
        state,
        fighter.x,
        fighter.y,
        tile.zHeight + 1.1,
        `SPRING ×${fighter.springCombo}`,
        '#22d3ee'
      );
    }
  }
}

// DD-05 Universal 2->3 Autocast Spell Trigger
export function castSpell(
  state: WarlockArenaState,
  fighter: Fighter,
  spellIndex: number,
  isAutocast = false
): boolean {
  if (!fighter.alive || state.phase !== 'PLAYING') return false;
  const slot = fighter.spells[spellIndex];
  if (!slot || slot.charge < 2.0) return false;

  if (isAutocast) {
    slot.charge = 2.0;
  } else {
    slot.charge = Math.max(0.85, slot.charge - 1.15);
  }
  slot.lastCastAtMs = Math.round(state.roundTime * 1000);
  slot.flashTimer = 0.25;

  const { dx, dy } = DIR_DELTAS[fighter.facing];
  const originZ = fighter.zGround + fighter.airZ + 0.45;

  if (slot.id === 'fireball') {
    state.projectiles.push({
      id: `proj_${state.nextEntityId++}`,
      kind: 'FIREBALL',
      ownerId: fighter.id,
      teamId: fighter.teamId,
      x: fighter.x + dx * 0.45,
      y: fighter.y + dy * 0.45,
      z: originZ,
      vx: dx,
      vy: dy,
      speed: 8.8,
      life: 2.1,
      maxLife: 2.1,
      color: '#fb923c',
      reflected: false,
      returning: false,
      hookedFighterId: null,
    });
    warlockAudio.playFireball();
    spawnParticles(state, fighter.x + dx * 0.4, fighter.y + dy * 0.4, originZ, '#fb923c', 6, 2.2);
    return true;
  }

  if (slot.id === 'repulse') {
    warlockAudio.playRepulse();
    addImpactRing(state, fighter.x, fighter.y, originZ, 2.8, '#38bdf8');
    spawnParticles(state, fighter.x, fighter.y, originZ, '#38bdf8', 12, 3.4);

    for (const proj of state.projectiles) {
      if (proj.ownerId === fighter.id) continue;
      const dist = Math.hypot(proj.x - fighter.x, proj.y - fighter.y);
      if (dist <= 2.6) {
        proj.ownerId = fighter.id;
        proj.teamId = fighter.teamId;
        proj.vx = -proj.vx;
        proj.vy = -proj.vy;
        proj.speed = Math.min(12.0, proj.speed * 1.25);
        proj.reflected = true;
        proj.color = '#38bdf8';
        proj.life = 1.8;
        addCallout(state, proj.x, proj.y, proj.z + 0.6, 'REFLECT!', '#38bdf8');
      }
    }

    let hitCount = 0;
    for (const other of state.fighters) {
      if (!other.alive || other.id === fighter.id || other.teamId === fighter.teamId) continue;
      const dist = Math.hypot(other.x - fighter.x, other.y - fighter.y);
      if (dist <= 2.4 && Math.abs((other.zGround + other.airZ) - (fighter.zGround + fighter.airZ)) <= 1.6) {
        const pushDx = other.x === fighter.x ? dx : other.x - fighter.x;
        const pushDy = other.y === fighter.y ? dy : other.y - fighter.y;
        applyKnockback(state, other, pushDx, pushDy, 2, 16, fighter.id, 1, 0.85);
        hitCount += 1;
      }
    }
    if (hitCount > 0) {
      pushCombatLog(
        state,
        'SPELL',
        `repulse_${fighter.id}`,
        `${fighter.name} Repulse`,
        `Launched ${hitCount} rival${hitCount > 1 ? 's' : ''} radially`
      );
    }
    return true;
  }

  if (slot.id === 'hook') {
    state.projectiles.push({
      id: `proj_${state.nextEntityId++}`,
      kind: 'HOOK',
      ownerId: fighter.id,
      teamId: fighter.teamId,
      x: fighter.x + dx * 0.45,
      y: fighter.y + dy * 0.45,
      z: originZ,
      vx: dx,
      vy: dy,
      speed: 10.6,
      life: 1.65,
      maxLife: 1.65,
      color: '#34d399',
      reflected: false,
      returning: false,
      hookedFighterId: null,
    });
    warlockAudio.playHook();
    return true;
  }

  if (slot.id === 'blink') {
    const startX = fighter.x;
    const startY = fighter.y;
    let destX = fighter.x;
    let destY = fighter.y;

    for (let step = 1; step <= 4; step++) {
      const tx = fighter.x + dx * step;
      const ty = fighter.y + dy * step;
      if (!inBounds(tx, ty)) break;
      if (state.tiles[ty][tx].hasPillar) break;
      destX = tx;
      destY = ty;
    }

    spawnParticles(state, startX, startY, originZ, '#c084fc', 10, 2.5);
    const support = getSupportSurfaceAt(state, destX, destY, fighter.zGround + fighter.airZ + 0.6);
    fighter.x = destX;
    fighter.y = destY;
    fighter.renderX = destX;
    fighter.renderY = destY;
    fighter.subSlot = 'CENTER';
    fighter.zGround = support.z;
    fighter.standingPlatformId = support.platform?.id ?? null;
    fighter.underPlatformId = null;
    fighter.impulse = null;
    fighter.airZ = Math.max(fighter.airZ, 0.55);
    fighter.vz = 4.2;
    fighter.airJumpsLeft = 1;
    reconcileTileSubSlots(state, startX, startY);
    warlockAudio.playBlink();
    addImpactRing(state, destX, destY, fighter.zGround + 0.3, 1.4, '#c084fc');
    addCallout(state, destX, destY, fighter.zGround + 1.2, 'BLINK', '#c084fc');
    onEnterTile(state, fighter);
    return true;
  }

  return false;
}

function handleRingOutKO(
  state: WarlockArenaState,
  victim: Fighter,
  attackerId: string | null,
  reason: string
): void {
  const vx = victim.x;
  const vy = victim.y;
  victim.alive = false;
  victim.stocks -= 1;
  victim.impulse = null;
  victim.ridingTrainId = null;
  victim.standingPlatformId = null;
  victim.underPlatformId = null;
  victim.subSlot = 'CENTER';
  victim.hp = 0;
  reconcileTileSubSlots(state, vx, vy);

  state.hitStopTimer = 0.085;
  state.shakeIntensity = 11;
  warlockAudio.playRingOut();
  addImpactRing(state, vx, vy, 0.2, 3.2, '#f43f5e');
  spawnParticles(state, vx, vy, 0.2, '#f97316', 24, 4.5);
  addCallout(state, vx, vy, 1.6, 'RING-OUT KO!', '#f43f5e');

  const attacker = attackerId
    ? state.fighters.find((f) => f.id === attackerId && f.id !== victim.id)
    : undefined;
  if (attacker) {
    attacker.kos += 1;
    attacker.ringOuts += 1;
  }

  pushCombatLog(
    state,
    'RING_OUT',
    `ko_${victim.id}_${attacker?.id ?? 'lava'}`,
    `${victim.name} Ring-Out`,
    attacker ? `${attacker.name} blasted them (${reason})` : `Eliminated by ${reason}`
  );

  if (victim.stocks > 0) {
    victim.respawnTimer = 2.0;
  } else {
    const surviving = state.fighters.filter((f) => f.stocks > 0);
    if (surviving.length <= 1) {
      state.phase = 'ROUND_OVER';
      const champ = surviving[0] ?? null;
      state.winnerId = champ?.id ?? null;
      state.winnerName = champ?.name ?? 'Draw';
      warlockAudio.playVictory();
    }
  }
}

function respawnFighter(state: WarlockArenaState, fighter: Fighter): void {
  let bestX = 10;
  let bestY = 10;
  let bestScore = -999;

  for (let y = 4; y <= GRID_SIZE - 5; y++) {
    for (let x = 4; x <= GRID_SIZE - 5; x++) {
      const tile = state.tiles[y][x];
      if (tile.kind === 'LAVA' || tile.hasPillar || tile.prop === 'STUMP') continue;
      const distCenter = Math.hypot(x - CENTER_COORD, y - CENTER_COORD);
      const occupied = getFightersAt(state, x, y, fighter.id).length > 0;
      const score = tile.zHeight * 4 - distCenter * 1.6 - (occupied ? 15 : 0);
      if (score > bestScore) {
        bestScore = score;
        bestX = x;
        bestY = y;
      }
    }
  }

  fighter.x = bestX;
  fighter.y = bestY;
  fighter.subSlot = 'CENTER';
  fighter.renderX = bestX;
  fighter.renderY = bestY;
  fighter.renderSubX = 0;
  fighter.renderSubY = 0;
  fighter.zGround = Math.max(0, state.tiles[bestY][bestX].zHeight);
  fighter.airZ = 2.6;
  fighter.vz = -1.2;
  fighter.airJumpsLeft = 1;
  fighter.springCombo = 0;
  fighter.hp = fighter.maxHp;
  fighter.damagePct = 0;
  fighter.alive = true;
  fighter.invulnTimer = 1.8;
  fighter.lavaBurnTimer = 0;
  fighter.impulse = null;
  fighter.ridingTrainId = null;
  fighter.standingPlatformId = null;
  fighter.underPlatformId = null;
  addImpactRing(state, bestX, bestY, fighter.zGround + 0.2, 1.5, fighter.accentColor);
}

// DD-01 Discrete Impulse Tick + Billiard Domino Chain + Wall-Slam / Floating-Deck Ricochet
function stepFighterImpulse(state: WarlockArenaState, fighter: Fighter, dt: number): void {
  const imp = fighter.impulse;
  if (!imp || !fighter.alive) return;

  imp.stepTimer -= dt;
  if (imp.stepTimer > 0) return;

  imp.stepTimer = IMPULSE_TICK_SEC;
  imp.stepsRemaining -= 1;

  const prevX = fighter.x;
  const prevY = fighter.y;
  const prevGroundZ = fighter.zGround;
  const nx = fighter.x + imp.dx;
  const ny = fighter.y + imp.dy;

  if (!inBounds(nx, ny)) {
    handleRingOutKO(state, fighter, imp.sourceId, 'Boundary Blast');
    return;
  }

  const lateral = evaluateLateralPath(
    state,
    fighter.x,
    fighter.y,
    nx,
    ny,
    fighter.zGround,
    fighter.airZ
  );

  if (lateral.blocked) {
    const dir = deltaToDir(imp.dx, imp.dy);
    arenaInteractions.bump({
      state,
      actor: fighter,
      target: lateral.target,
      dir,
      dx: imp.dx,
      dy: imp.dy,
      fromImpulse: true,
      cancelled: false,
      metadata: {},
    });

    const isHeavyWall =
      lateral.target.kind === 'PARAPET' ||
      lateral.target.kind === 'PILLAR' ||
      lateral.target.kind === 'FLOATING_PLATFORM';
    const slamDmg = isHeavyWall ? 18 : 10;

    fighter.hp = Math.max(0, fighter.hp - slamDmg);
    fighter.damagePct = Math.min(350, fighter.damagePct + slamDmg);
    fighter.hitFlashTimer = 0.2;
    state.shakeIntensity = Math.max(state.shakeIntensity, isHeavyWall ? 6 : 3.5);
    warlockAudio.playWallSlam();
    addImpactRing(state, fighter.x, fighter.y, fighter.zGround + fighter.airZ + 0.4, 1.4, '#f43f5e');
    addCallout(
      state,
      fighter.x,
      fighter.y,
      fighter.zGround + fighter.airZ + 1.3,
      lateral.target.kind === 'FLOATING_PLATFORM'
        ? `DECK SLAM -${slamDmg}`
        : `WALL SLAM -${slamDmg}`,
      '#f43f5e'
    );
    pushCombatLog(
      state,
      'WALL_SLAM',
      `wall_${fighter.id}`,
      `${fighter.name} Impact Slam`,
      `-${slamDmg} HP collision (${lateral.target.kind.toLowerCase()}) & orthogonal ricochet`
    );

    const alt1 = { dx: -imp.dy, dy: imp.dx };
    const alt2 = { dx: imp.dy, dy: -imp.dx };
    if (
      inBounds(fighter.x + alt1.dx, fighter.y + alt1.dy) &&
      !evaluateLateralPath(state, fighter.x, fighter.y, fighter.x + alt1.dx, fighter.y + alt1.dy, fighter.zGround, fighter.airZ).blocked
    ) {
      imp.dx = alt1.dx;
      imp.dy = alt1.dy;
    } else if (
      inBounds(fighter.x + alt2.dx, fighter.y + alt2.dy) &&
      !evaluateLateralPath(state, fighter.x, fighter.y, fighter.x + alt2.dx, fighter.y + alt2.dy, fighter.zGround, fighter.airZ).blocked
    ) {
      imp.dx = alt2.dx;
      imp.dy = alt2.dy;
    } else {
      fighter.impulse = null;
    }

    if (fighter.hp <= 0) {
      handleRingOutKO(state, fighter, imp.sourceId, 'Impact Slam KO');
    }
    return;
  }

  // Billiard-ball Domino Chain collision with another fighter at same elevation band
  const hitOthers = getFightersAt(state, nx, ny, fighter.id).filter(
    (o) => Math.abs((o.zGround + o.airZ) - (fighter.zGround + fighter.airZ)) <= 1.25
  );
  if (hitOthers.length > 0) {
    const other = hitOthers[0];
    const nextChain = imp.chainDepth + 1;
    state.bestDominoThisMatch = Math.max(state.bestDominoThisMatch, nextChain);
    applyKnockback(
      state,
      other,
      imp.dx,
      imp.dy,
      Math.max(2, imp.stepsRemaining + 1),
      14,
      imp.sourceId,
      nextChain,
      0.75
    );
    addCallout(state, nx, ny, other.zGround + 1.5, `DOMINO ×${nextChain}!`, '#facc15');
    pushCombatLog(
      state,
      'DOMINO',
      `domino_${nextChain}`,
      `Billiard Domino ×${nextChain}`,
      `${fighter.name} slammed into ${other.name} transferring knockback`
    );
    fighter.impulse = null;
    return;
  }

  // Advance discrete tile
  const currentWorldZ = fighter.zGround + fighter.airZ;
  const support = getSupportSurfaceAt(state, nx, ny, currentWorldZ);
  fighter.x = nx;
  fighter.y = ny;
  fighter.subSlot = 'CENTER';
  fighter.zGround = support.z;
  fighter.standingPlatformId = support.platform?.id ?? null;
  if (support.z < prevGroundZ - 0.05) {
    fighter.airZ += prevGroundZ - support.z;
  }
  reconcileTileSubSlots(state, prevX, prevY);
  spawnParticles(state, nx, ny, fighter.zGround + fighter.airZ, '#94a3b8', 3, 1.2);

  // Check Warlock Lava Ring-Out hazard
  const tile = state.tiles[ny][nx];
  const train = getTrainAt(state, nx, ny);
  if (tile.kind === 'LAVA' && !train && !support.platform && fighter.airZ <= 0.35) {
    fighter.hp = Math.max(0, fighter.hp - 14);
    fighter.damagePct = Math.min(350, fighter.damagePct + 14);
    warlockAudio.playLavaSizzle();
    spawnParticles(state, nx, ny, 0.1, '#f97316', 12, 3.2);
    addCallout(state, nx, ny, 1.1, 'LAVA BURN -14', '#fb923c');
    if (!imp.lavaBoosted) {
      imp.lavaBoosted = true;
      imp.stepsRemaining += 1;
    }
    if (fighter.hp <= 0) {
      handleRingOutKO(state, fighter, imp.sourceId, 'Lava Ring-Out');
      return;
    }
  }

  onEnterTile(state, fighter);

  if (imp.stepsRemaining <= 0) {
    fighter.impulse = null;
  }
}

// DD-01 Vertical Landing Resolution dispatched via `arenaInteractions.land` (`onLand` -> `onLandedOn`)
function resolveLanding(state: WarlockArenaState, fighter: Fighter, impactSpeed: number): void {
  const tile = state.tiles[fighter.y][fighter.x];
  const support = getSupportSurfaceAt(state, fighter.x, fighter.y, fighter.zGround + 0.15);

  // 1. Check landing on another fighter's head at this vertical layer
  const below = getFightersAt(state, fighter.x, fighter.y, fighter.id).filter(
    (other) => Math.abs(other.zGround - support.z) <= 0.6 && other.airZ <= 0.65
  );
  if (below.length > 0) {
    arenaInteractions.land({
      state,
      actor: fighter,
      target: { kind: 'FIGHTER', fighter: below[0] },
      impactSpeed,
      cancelled: false,
      metadata: {},
    });
    return;
  }

  // 2. Landing on top of a floating platform deck
  if (support.platform) {
    arenaInteractions.land({
      state,
      actor: fighter,
      target: { kind: 'FLOATING_PLATFORM', platform: support.platform },
      impactSpeed,
      cancelled: false,
      metadata: {},
    });
    return;
  }

  // 3. Landing on a moving rail train
  if (support.train) {
    arenaInteractions.land({
      state,
      actor: fighter,
      target: { kind: 'TRAIN', train: support.train },
      impactSpeed,
      cancelled: false,
      metadata: {},
    });
    return;
  }

  // 4. Landing on a discrete arena tile (stone, stump, spring, switch, or lava)
  arenaInteractions.land({
    state,
    actor: fighter,
    target: { kind: 'TILE', tile },
    impactSpeed,
    cancelled: false,
    metadata: {},
  });
}

// DD-08 Multi-Train Moving Platform Loop
function stepTrains(state: WarlockArenaState, dt: number): void {
  if (state.trainSpeedBoostTimer > 0) {
    state.trainSpeedBoostTimer = Math.max(0, state.trainSpeedBoostTimer - dt);
  }
  const stepInterval = state.trainSpeedBoostTimer > 0 ? 0.34 : 0.56;
  state.trainStepTimer += dt;

  const progress = Math.min(1, state.trainStepTimer / stepInterval);
  for (const tr of state.trains) {
    tr.stepProgress = progress;
  }

  if (state.trainStepTimer < stepInterval) return;
  state.trainStepTimer -= stepInterval;

  const loopLen = state.railLoop.length;
  for (const tr of state.trains) {
    const nextIdx = (tr.loopIndex + tr.direction + loopLen) % loopLen;
    const blocked = state.trains.some((other) => {
      if (other.id === tr.id) return false;
      const dist = Math.min(
        Math.abs(other.loopIndex - nextIdx),
        loopLen - Math.abs(other.loopIndex - nextIdx)
      );
      return dist < 3;
    });
    if (blocked) continue;

    tr.loopIndex = nextIdx;
    tr.stepProgress = 0;
    const pos = state.railLoop[nextIdx];
    tr.x = pos.x;
    tr.y = pos.y;

    for (const f of state.fighters) {
      if (f.alive && f.ridingTrainId === tr.id) {
        f.x = tr.x;
        f.y = tr.y;
        f.zGround = tr.zHeight;
      }
    }
  }
}

// Non-Linear Tectonic Fracture Collapse (irregular blocks & segments fall away out of order!)
// Only marks affected segment tiles in spatialGrid.dirtyTileMask for clipped dirty-rect rebaking.
function stepShrinkingLavaRing(state: WarlockArenaState, dt: number): void {
  let terrainMutated = false;

  // Trigger next 1–2 fracture segments when countdown hits 0
  if (state.lavaShrinkEnabled && state.nextSegmentCursor < state.fractureSegments.length) {
    state.nextShrinkIn -= dt;
    if (state.nextShrinkIn <= 0) {
      const waveCount = state.nextSegmentCursor === 0 ? 2 : state.nextSegmentCursor % 3 === 0 ? 2 : 1;
      const pickedNames: string[] = [];

      for (let w = 0; w < waveCount && state.nextSegmentCursor < state.fractureSegments.length; w++) {
        const seg = state.fractureSegments[state.nextSegmentCursor++];
        if (seg.status !== 'INTACT') continue;
        seg.status = 'CRUMBLING';
        seg.crumbleTimer = 3.2;
        pickedNames.push(seg.label);

        for (let i = 0; i < seg.tileIndices.length; i++) {
          const idx = seg.tileIndices[i];
          const tx = idx % GRID_SIZE;
          const ty = (idx - tx) / GRID_SIZE;
          const tile = state.tiles[ty][tx];
          if (tile.kind !== 'LAVA') {
            tile.kind = 'CRUMBLING';
            tile.crumbleTimer = 3.2;
            state.spatialGrid.markDirty(tx, ty);
            terrainMutated = true;
          }
        }
        addCallout(state, seg.centroidX, seg.centroidY, 2.2, `FRACTURE: ${seg.label.toUpperCase()}`, '#fb923c');
      }

      if (pickedNames.length > 0) {
        state.shrinkStage += 1;
        state.nextShrinkIn = state.shrinkInterval;
        warlockAudio.playRingShrinkWarning();
        state.shakeIntensity = Math.max(state.shakeIntensity, 5.5);
        pushCombatLog(
          state,
          'RING_SHRINK',
          `seg_${state.shrinkStage}`,
          `Fracture: ${pickedNames.join(' + ')}`,
          `Irregular segment${pickedNames.length > 1 ? 's' : ''} dropping into magma in 3.2s`
        );
      }
    }
  }

  // Advance crumbling segments & drop them cleanly into lava
  for (let s = 0; s < state.fractureSegments.length; s++) {
    const seg = state.fractureSegments[s];
    if (seg.status !== 'CRUMBLING') continue;
    seg.crumbleTimer -= dt;
    if (seg.crumbleTimer > 0) continue;

    seg.status = 'FALLEN';
    for (let i = 0; i < seg.tileIndices.length; i++) {
      const idx = seg.tileIndices[i];
      const tx = idx % GRID_SIZE;
      const ty = (idx - tx) / GRID_SIZE;
      const tile = state.tiles[ty][tx];
      if (tile.kind !== 'LAVA') {
        tile.kind = 'LAVA';
        tile.zHeight = -1;
        tile.wallMask = 0;
        tile.fenceMask = 0;
        tile.prop = 'NONE';
        tile.hasPillar = false;
        state.spatialGrid.markDirty(tx, ty);
        terrainMutated = true;
        spawnParticles(state, tx, ty, 0, '#f97316', 3, 2.0);
      }
    }
  }

  // Re-bake ONLY the typed-array spatial grid & BFS recovery flow field when a segment actually changed!
  if (terrainMutated) {
    state.terrainVersion += 1;
    const tBake = performance.now();
    state.spatialGrid.bake(state.tiles, state.terrainVersion);
    warlockProfiler.recordStage('sim.spatialBake', performance.now() - tBake);
  }
}

// Floating Stone Thwomp Guardian State Machine:
// HOVERING -> TELEGRAPH (shake + red danger ring) -> SLAMMING (fast fall) -> GROUNDED (shockwave) -> RISING
function stepThwomps(state: WarlockArenaState, dt: number): void {
  for (let i = 0; i < state.thwomps.length; i++) {
    const th = state.thwomps[i];
    if (th.slamFlashTimer > 0) th.slamFlashTimer = Math.max(0, th.slamFlashTimer - dt);

    // If the stone tile beneath this Thwomp fractured into lava, relocate over nearest safe stone!
    const tile = state.tiles[th.y][th.x];
    if (tile.kind === 'LAVA') {
      let bestX = th.x;
      let bestY = th.y;
      let bestD = Infinity;
      for (let y = 3; y < GRID_SIZE - 3; y++) {
        for (let x = 3; x < GRID_SIZE - 3; x++) {
          if (!state.spatialGrid.isSafeTile(x, y)) continue;
          const d = Math.hypot(x - th.homeX, y - th.homeY);
          if (d < bestD) {
            bestD = d;
            bestX = x;
            bestY = y;
          }
        }
      }
      th.x = bestX;
      th.y = bestY;
    }

    const baseZ = Math.max(0, state.tiles[th.y][th.x].zHeight);
    th.zGround = baseZ;
    th.zHover = baseZ + 2.4;

    if (th.phase === 'HOVERING') {
      th.zCurrent += (th.zHover - th.zCurrent) * Math.min(1, dt * 6);
      if (th.idleCooldown > 0) th.idleCooldown = Math.max(0, th.idleCooldown - dt);

      const preyBeneath = state.fighters.some(
        (f) => f.alive && Math.abs(f.x - th.x) <= 1 && Math.abs(f.y - th.y) <= 1 && f.zGround + f.airZ < th.zCurrent
      );
      if (th.idleCooldown <= 0 && preyBeneath) {
        th.phase = 'TELEGRAPH';
        th.timer = 0.52;
      } else if (th.idleCooldown <= -2.8) {
        // Periodic ambient slam keeps the arena rhythm alive even if empty
        th.phase = 'TELEGRAPH';
        th.timer = 0.58;
      } else if (th.idleCooldown <= 0) {
        th.idleCooldown -= dt;
      }
    } else if (th.phase === 'TELEGRAPH') {
      th.timer -= dt;
      if (th.timer <= 0) {
        th.phase = 'SLAMMING';
        th.vz = -19.5;
      }
    } else if (th.phase === 'SLAMMING') {
      th.zCurrent += th.vz * dt;
      if (th.zCurrent <= baseZ) {
        th.zCurrent = baseZ;
        th.vz = 0;
        th.phase = 'GROUNDED';
        th.timer = 1.05;
        th.slamFlashTimer = 0.25;

        state.hitStopTimer = Math.max(state.hitStopTimer, 0.055);
        state.shakeIntensity = Math.max(state.shakeIntensity, 8.5);
        warlockAudio.playWallSlam();
        addImpactRing(state, th.x, th.y, baseZ + 0.1, 2.5, '#f43f5e');
        spawnParticles(state, th.x, th.y, baseZ + 0.2, '#94a3b8', 14, 3.6);
        addCallout(state, th.x, th.y, baseZ + 1.5, 'THWOMP SLAM!', '#f43f5e');

        // Crush fighters directly underneath & radially knock back nearby rivals!
        for (let fIdx = 0; fIdx < state.fighters.length; fIdx++) {
          const f = state.fighters[fIdx];
          if (!f.alive) continue;
          const dist = Math.hypot(f.x - th.x, f.y - th.y);
          if (f.x === th.x && f.y === th.y && f.zGround + f.airZ < baseZ + 1.1) {
            const outDir = f.facing;
            const { dx, dy } = DIR_DELTAS[outDir];
            applyKnockback(state, f, dx, dy, 3, 28, th.id, 1, 0.85);
            pushCombatLog(
              state,
              'INTERACT',
              `thwomp_${th.id}`,
              `${th.label} Slam`,
              `Crushed ${f.name} for +28% knockback`
            );
          } else if (dist <= 2.15 && Math.abs(f.zGround - baseZ) <= 1.2 && f.airZ <= 0.45) {
            const dx = f.x === th.x ? 1 : f.x - th.x;
            const dy = f.y === th.y ? 0 : f.y - th.y;
            applyKnockback(state, f, dx, dy, 2, 12, th.id, 1, 0.6);
          }
        }
      }
    } else if (th.phase === 'GROUNDED') {
      th.timer -= dt;
      if (th.timer <= 0) {
        th.phase = 'RISING';
      }
    } else if (th.phase === 'RISING') {
      th.zCurrent += 2.35 * dt;
      if (th.zCurrent >= th.zHover) {
        th.zCurrent = th.zHover;
        th.phase = 'HOVERING';
        th.idleCooldown = 2.1;
      }
    }
  }
}

function stepProjectiles(state: WarlockArenaState, dt: number): void {
  for (let i = state.projectiles.length - 1; i >= 0; i--) {
    const p = state.projectiles[i];
    p.life -= dt;
    if (p.life <= 0) {
      state.projectiles.splice(i, 1);
      continue;
    }

    const owner = state.fighters.find((f) => f.id === p.ownerId);

    if (p.kind === 'HOOK' && p.returning && owner && owner.alive) {
      const dx = owner.x - p.x;
      const dy = owner.y - p.y;
      const dist = Math.hypot(dx, dy);
      if (dist < 0.7) {
        state.projectiles.splice(i, 1);
        continue;
      }
      p.x += (dx / dist) * p.speed * 1.2 * dt;
      p.y += (dy / dist) * p.speed * 1.2 * dt;
      continue;
    }

    p.x += p.vx * p.speed * dt;
    p.y += p.vy * p.speed * dt;

    const tx = Math.round(p.x);
    const ty = Math.round(p.y);
    if (!inBounds(tx, ty)) {
      state.projectiles.splice(i, 1);
      continue;
    }

    if (state.tiles[ty][tx].hasPillar) {
      spawnParticles(state, p.x, p.y, p.z, p.color, 7, 2.5);
      state.projectiles.splice(i, 1);
      continue;
    }

    let hit = false;
    for (const target of state.fighters) {
      if (!target.alive || target.id === p.ownerId || target.teamId === p.teamId) continue;
      if (target.invulnTimer > 0) continue;
      const dist = Math.hypot(target.x - p.x, target.y - p.y);
      if (dist <= 0.78 && Math.abs((target.zGround + target.airZ) - p.z) < 1.55) {
        if (p.kind === 'FIREBALL') {
          applyKnockback(
            state,
            target,
            p.vx,
            p.vy,
            p.reflected ? 3 : 2,
            p.reflected ? 28 : 22,
            p.ownerId,
            1,
            0.8
          );
          addImpactRing(state, p.x, p.y, p.z, 1.5, '#fb923c');
          state.projectiles.splice(i, 1);
          hit = true;
          break;
        } else if (p.kind === 'HOOK' && owner && owner.alive) {
          const pullDx = owner.x - target.x;
          const pullDy = owner.y - target.y;
          applyKnockback(state, target, pullDx, pullDy, 3, 14, p.ownerId, 1, 0.55);
          addCallout(state, target.x, target.y, target.zGround + 1.3, 'HOOKED!', '#34d399');
          p.returning = true;
          p.hookedFighterId = target.id;
          hit = true;
          break;
        }
      }
    }
    if (hit) continue;
  }
}

// Deterministic FFXII Gambit Warlock AI
function stepGambitAI(state: WarlockArenaState, fighter: Fighter, dt: number): void {
  fighter.aiThinkTimer -= dt;
  if (fighter.aiThinkTimer > 0) return;
  fighter.aiThinkTimer = 0.16 + Math.random() * 0.1;

  const tile = state.tiles[fighter.y][fighter.x];
  const onTrain = fighter.ridingTrainId !== null;

  // O(1) Flow-Field Recovery: AI follows the pre-baked BFS safe-zone direction around fractured gaps!
  if ((tile.kind === 'LAVA' || tile.kind === 'CRUMBLING' || onTrain) && !fighter.standingPlatformId) {
    const recoveryDir = state.spatialGrid.getRecoveryDir(
      fighter.x,
      fighter.y,
      CENTER_COORD,
      CENTER_COORD
    );
    fighter.facing = recoveryDir;
    if (tile.kind === 'LAVA' && !onTrain) {
      if (fighter.spells[3].charge >= 2.0) {
        castSpell(state, fighter, 3, false);
        return;
      }
      if (fighter.airJumpsLeft > 0 && fighter.vz < 0.5) {
        triggerJump(state, fighter);
      }
    }
    attemptDiscreteMove(state, fighter, recoveryDir);
    return;
  }

  // Gambit 1B (Shared-Tile Directional Bump!)
  const sharedRival = getFightersAt(state, fighter.x, fighter.y, fighter.id).find(
    (o) => o.teamId !== fighter.teamId && o.subSlot !== 'CENTER'
  );
  if (sharedRival && sharedRival.subSlot !== 'CENTER') {
    attemptDiscreteMove(state, fighter, sharedRival.subSlot);
    return;
  }

  let nearest: Fighter | null = null;
  let nearestDist = 999;
  for (const other of state.fighters) {
    if (!other.alive || other.id === fighter.id || other.teamId === fighter.teamId) continue;
    const d = Math.hypot(other.x - fighter.x, other.y - fighter.y);
    if (d < nearestDist) {
      nearestDist = d;
      nearest = other;
    }
  }
  if (!nearest) return;

  const dx = nearest.x - fighter.x;
  const dy = nearest.y - fighter.y;
  const aimDir = deltaToDir(dx, dy);
  fighter.facing = aimDir;

  const incomingDanger = state.projectiles.some(
    (p) => p.ownerId !== fighter.id && Math.hypot(p.x - fighter.x, p.y - fighter.y) <= 2.4
  );
  if ((incomingDanger || nearestDist <= 1.85) && fighter.spells[1].charge >= 2.0) {
    castSpell(state, fighter, 1, false);
    return;
  }

  const aligned = Math.abs(dx) <= 1 || Math.abs(dy) <= 1;
  if (aligned && nearestDist >= 1.5 && nearestDist <= 9.0) {
    if (fighter.archetype === 'VOID_HOOKER' && fighter.spells[2].charge >= 2.0 && nearestDist >= 2.5) {
      castSpell(state, fighter, 2, false);
      return;
    }
    if (fighter.spells[0].charge >= 2.0) {
      castSpell(state, fighter, 0, false);
      return;
    }
  }

  if (nearestDist <= 1.5 && fighter.airZ <= 0.05 && Math.random() < 0.25) {
    triggerJump(state, fighter);
  }

  let moveDir = aimDir;
  if (fighter.archetype === 'PYROMANCER' && nearestDist < 2.2) {
    moveDir = deltaToDir(CENTER_COORD - fighter.x, CENTER_COORD - fighter.y);
  } else if (
    Math.abs(fighter.x - CENTER_COORD) >= 7.5 ||
    Math.abs(fighter.y - CENTER_COORD) >= 7.5
  ) {
    moveDir = deltaToDir(CENTER_COORD - fighter.x, CENTER_COORD - fighter.y);
  }

  // If path is blocked by a hoppable fence, tree stump, or ledge -> AI jumps over it!
  if (!attemptDiscreteMove(state, fighter, moveDir)) {
    if (fighter.airZ <= 0.05 && Math.random() < 0.65) {
      triggerJump(state, fighter);
    }
  }
}

// Main Fixed-Timestep Simulation Tick (called by exact fixed-dt accumulator for mathematically accurate tempo!)
export function stepWarlockArena(
  state: WarlockArenaState,
  input: ZeroGCNKROInput,
  dt: number,
  deferAi = false
): void {
  const tStart = performance.now();

  if (state.shakeIntensity > 0) {
    state.shakeIntensity = Math.max(0, state.shakeIntensity - dt * 28);
  }

  if (state.phase !== 'PLAYING') {
    warlockProfiler.recordStage('sim.step', performance.now() - tStart);
    return;
  }

  if (state.hitStopTimer > 0) {
    state.hitStopTimer = Math.max(0, state.hitStopTimer - dt);
    warlockProfiler.recordStage('sim.step', performance.now() - tStart);
    return;
  }

  state.roundTime += dt;
  state.tickCount += 1;

  // Decay prop shake & floating platform pulse timers (sparse check without unnecessary allocations)
  for (let y = 0; y < GRID_SIZE; y++) {
    const row = state.tiles[y];
    for (let x = 0; x < GRID_SIZE; x++) {
      const t = row[x];
      if (t.propShakeTimer > 0) t.propShakeTimer = Math.max(0, t.propShakeTimer - dt);
    }
  }
  for (let i = 0; i < state.floatingPlatforms.length; i++) {
    const plat = state.floatingPlatforms[i];
    if (plat.pulseTimer > 0) plat.pulseTimer = Math.max(0, plat.pulseTimer - dt);
  }

  // 1. Update Trains, Non-Linear Fracture Collapse & Floating Thwomp Guardians
  stepTrains(state, dt);
  stepShrinkingLavaRing(state, dt);
  stepThwomps(state, dt);

  // 2. Process Player NKRO Inputs (mapped to arbitrary cameraAngleDeg!)
  const p1 = state.fighters.find((f) => f.controlType === 'P1');
  if (p1 && p1.alive) {
    if (input.consumeJustPressed(NKRO_BITS.P1_JUMP)) triggerJump(state, p1);
    if (input.consumeJustPressed(NKRO_BITS.P1_SPELL_0)) castSpell(state, p1, 0, false);
    if (input.consumeJustPressed(NKRO_BITS.P1_SPELL_1)) castSpell(state, p1, 1, false);
    if (input.consumeJustPressed(NKRO_BITS.P1_SPELL_2)) castSpell(state, p1, 2, false);
    if (input.consumeJustPressed(NKRO_BITS.P1_SPELL_3)) castSpell(state, p1, 3, false);

    if (p1.moveCooldown <= 0) {
      let sDir: CardinalDir | null = null;
      if (input.isDown(NKRO_BITS.P1_UP)) sDir = 'N';
      else if (input.isDown(NKRO_BITS.P1_DOWN)) sDir = 'S';
      else if (input.isDown(NKRO_BITS.P1_LEFT)) sDir = 'W';
      else if (input.isDown(NKRO_BITS.P1_RIGHT)) sDir = 'E';
      if (sDir) {
        attemptDiscreteMove(state, p1, screenDirToWorldDirByAngle(sDir, state.cameraAngleDeg));
      }
    }
  }

  const p2 = state.fighters.find((f) => f.controlType === 'P2');
  if (p2 && p2.alive) {
    if (input.consumeJustPressed(NKRO_BITS.P2_JUMP)) triggerJump(state, p2);
    if (input.consumeJustPressed(NKRO_BITS.P2_SPELL_0)) castSpell(state, p2, 0, false);
    if (input.consumeJustPressed(NKRO_BITS.P2_SPELL_1)) castSpell(state, p2, 1, false);
    if (input.consumeJustPressed(NKRO_BITS.P2_SPELL_2)) castSpell(state, p2, 2, false);
    if (input.consumeJustPressed(NKRO_BITS.P2_SPELL_3)) castSpell(state, p2, 3, false);

    if (p2.moveCooldown <= 0) {
      let sDir: CardinalDir | null = null;
      if (input.isDown(NKRO_BITS.P2_UP)) sDir = 'N';
      else if (input.isDown(NKRO_BITS.P2_DOWN)) sDir = 'S';
      else if (input.isDown(NKRO_BITS.P2_LEFT)) sDir = 'W';
      else if (input.isDown(NKRO_BITS.P2_RIGHT)) sDir = 'E';
      if (sDir) {
        attemptDiscreteMove(state, p2, screenDirToWorldDirByAngle(sDir, state.cameraAngleDeg));
      }
    }
  }

  // 3. Step All Fighters (with staggered AI evaluation & optional heavy-stack deferral!)
  let aiEvaluatedThisTick = false;
  let aiTimeAccum = 0;

  for (let fIdx = 0; fIdx < state.fighters.length; fIdx++) {
    const f = state.fighters[fIdx];
    if (!f.alive) {
      if (f.stocks > 0 && f.respawnTimer > 0) {
        f.respawnTimer -= dt;
        if (f.respawnTimer <= 0) {
          respawnFighter(state, f);
        }
      }
      continue;
    }

    const lerpSpeed = Math.min(1, dt * 20);
    f.renderX += (f.x - f.renderX) * lerpSpeed;
    f.renderY += (f.y - f.renderY) * lerpSpeed;
    const targetSub = subSlotToOffset(f.subSlot);
    f.renderSubX += (targetSub.ox - f.renderSubX) * lerpSpeed;
    f.renderSubY += (targetSub.oy - f.renderSubY) * lerpSpeed;

    if (f.moveCooldown > 0) f.moveCooldown = Math.max(0, f.moveCooldown - dt);
    if (f.shoveCooldown > 0) f.shoveCooldown = Math.max(0, f.shoveCooldown - dt);
    if (f.invulnTimer > 0) f.invulnTimer = Math.max(0, f.invulnTimer - dt);
    if (f.hitFlashTimer > 0) f.hitFlashTimer = Math.max(0, f.hitFlashTimer - dt);

    // DD-05 Universal 2->3 Autocast Meter Charging
    for (let sIdx = 0; sIdx < f.spells.length; sIdx++) {
      const sp = f.spells[sIdx];
      if (sp.flashTimer > 0) sp.flashTimer = Math.max(0, sp.flashTimer - dt);
      sp.charge = Math.min(3.0, sp.charge + sp.chargeRate * dt);

      if (
        state.autocastEnabled &&
        f.controlType !== 'AI' &&
        sp.charge >= 3.0 &&
        (sp.id === 'fireball' || sp.id === 'repulse')
      ) {
        if (sp.id === 'fireball') {
          let bestEnemy: Fighter | null = null;
          let minD = 999;
          for (const other of state.fighters) {
            if (!other.alive || other.id === f.id || other.teamId === f.teamId) continue;
            const d = Math.hypot(other.x - f.x, other.y - f.y);
            if (d < minD) {
              minD = d;
              bestEnemy = other;
            }
          }
          if (bestEnemy) {
            f.facing = deltaToDir(bestEnemy.x - f.x, bestEnemy.y - f.y);
          }
        }
        castSpell(state, f, sIdx, true);
      }
    }

    stepFighterImpulse(state, f, dt);
    if (!f.alive) continue;

    // Multi-layer vertical support & overhead ceiling bonk check
    const prevWorldZ = f.zGround + f.airZ;
    const support = getSupportSurfaceAt(state, f.x, f.y, prevWorldZ);
    f.zGround = support.z;
    f.standingPlatformId = support.platform?.id ?? null;

    const overheadPlat = getFloatingPlatformAt(state, f.x, f.y);
    if (overheadPlat && !support.platform) {
      f.underPlatformId = overheadPlat.id;
    } else {
      f.underPlatformId = null;
    }

    if (f.airZ > 0 || f.vz > 0) {
      const prevImpactVz = f.vz;
      f.airZ += f.vz * dt;
      f.vz -= GRAVITY * dt;

      if (overheadPlat && !support.platform && f.vz > 0) {
        const headZ = f.zGround + f.airZ + FIGHTER_HEIGHT;
        if (headZ >= overheadPlat.zBottom) {
          f.airZ = Math.max(0, overheadPlat.zBottom - f.zGround - FIGHTER_HEIGHT);
          f.vz = -1.6;
          overheadPlat.pulseTimer = 0.28;
          warlockAudio.playHit(false);
          addCallout(state, f.x, f.y, overheadPlat.zBottom + 0.1, 'BONK!', '#7dd3fc');
        }
      }

      if (f.airZ <= 0) {
        resolveLanding(state, f, Math.abs(prevImpactVz));
      }
    } else if (
      !f.standingPlatformId &&
      state.tiles[f.y][f.x].kind === 'LAVA' &&
      !getTrainAt(state, f.x, f.y)
    ) {
      f.lavaBurnTimer += dt;
      if (f.lavaBurnTimer >= 0.42) {
        f.lavaBurnTimer = 0;
        resolveLanding(state, f, 0);
      }
    }

    // Intelligent AI call-stack staggering: run at most 1 AI brain per tick, or defer during catch-up frames
    if (f.controlType === 'AI' && f.alive) {
      if (deferAi || aiEvaluatedThisTick) {
        // Still advance timer cleanly, defer actual evaluation by 1 tick to smooth frame spikes
        if (f.aiThinkTimer <= dt) {
          warlockProfiler.recordDeferredAi();
        } else {
          f.aiThinkTimer -= dt;
        }
      } else {
        const aiT0 = performance.now();
        const prevTimer = f.aiThinkTimer;
        stepGambitAI(state, f, dt);
        if (prevTimer <= dt) {
          aiEvaluatedThisTick = true;
        }
        aiTimeAccum += performance.now() - aiT0;
      }
    }
  }

  if (aiTimeAccum > 0) {
    warlockProfiler.recordStage('sim.ai', aiTimeAccum);
  }

  // 4. Projectiles
  stepProjectiles(state, dt);

  // 5. Particles, Impact Rings, Floating Callouts
  for (let i = state.particles.length - 1; i >= 0; i--) {
    const pt = state.particles[i];
    pt.life -= dt;
    if (pt.life <= 0) {
      state.particles.splice(i, 1);
      continue;
    }
    pt.x += pt.vx * dt;
    pt.y += pt.vy * dt;
    pt.z += pt.vz * dt;
    pt.vz -= 8.5 * dt;
  }

  for (let i = state.impactRings.length - 1; i >= 0; i--) {
    const r = state.impactRings[i];
    r.life -= dt;
    if (r.life <= 0) {
      state.impactRings.splice(i, 1);
      continue;
    }
    const t = 1 - r.life / r.maxLife;
    r.radius = 0.25 + (r.maxRadius - 0.25) * t;
  }

  for (let i = state.callouts.length - 1; i >= 0; i--) {
    const c = state.callouts[i];
    c.life -= dt;
    c.z += dt * 1.15;
    if (c.life <= 0) {
      state.callouts.splice(i, 1);
    }
  }

  warlockProfiler.recordStage('sim.step', performance.now() - tStart);
}
