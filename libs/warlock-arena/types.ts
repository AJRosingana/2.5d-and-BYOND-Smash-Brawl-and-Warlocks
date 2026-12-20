// Warlock Arena Types — Implements DD-01 (2.5D Discrete-Tile Tactics + WC3 Warlock Knockback),
// DD-05 (Universal 2->3 Autocast & Zero-GC NKRO), DD-08 (Multi-Train Rail-Loop Platforms),
// DD-11 T3#4 (Shrinking Lava Ring + Rail-Switch Pressure Plates),
// Floating Platforms (walk under / stand on / side-collide), Hoppable Props (Tree Stumps & Fences),
// and Extensible Encounter Event/Action Handlers (bump/onBump/onBumped, land/onLand/onLandedOn, etc.).

import { BakedSpatialGrid, FractureSegment } from './spatialGrid';

export type GamePhase = 'TITLE' | 'PLAYING' | 'PAUSED' | 'ROUND_OVER';

export type MatchMode = '1P_VS_AI' | '2P_LOCAL' | 'AI_ROYALE';

export type ArenaPresetId = 'citadel_ring' | 'twin_rail_foundry' | 'pillar_gauntlet';

export type CompassRotation = 0 | 1 | 2 | 3; // 0°, 90°, 180°, 270°

// Directional edge bitmask (DD-01) — shared by thin stone parapets and hoppable wooden fences
export const DIR_N = 1;
export const DIR_E = 2;
export const DIR_S = 4;
export const DIR_W = 8;

export type CardinalDir = 'N' | 'E' | 'S' | 'W';

export type TileKind = 'STONE' | 'LAVA' | 'CRUMBLING' | 'SWITCH' | 'SPRING';

export type TilePropKind = 'NONE' | 'STUMP';

export interface ArenaTile {
  x: number;
  y: number;
  kind: TileKind;
  baseKind: TileKind;
  zHeight: number; // -1 = lava abyss, 0 = valley floor, 1 = terrace, 2 = high bastion, 3 = summit crown
  wallMask: number; // Tall one-directional stone parapets (requires high jump airZ >= 1.05 to clear)
  fenceMask: number; // Low one-directional wooden fences (hoppable with normal jump airZ >= 0.45)
  prop: TilePropKind; // Hoppable ground prop (e.g., tree stump: bump on ground, hop over when airborne)
  propShakeTimer: number; // Tactile visual wobble when bumped
  hasPillar: boolean; // Tall obstacle that becomes translucent via O(1) compass check
  ringTier: number; // -1 = outer lava moat, 0..6 = inward shrinking rings
  crumbleTimer: number; // Seconds until dropping to LAVA
}

// Multi-layer 3D Floating Platform:
// - Stand beneath if fighter head stays below zBottom
// - Stand/walk on top if fighter lands at >= zTop
// - Collide laterally (bump / wall-slam) if fighter strikes side slab between zBottom and zTop
export interface FloatingPlatform {
  id: string;
  label: string;
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  zBottom: number; // Underside clearance height (e.g., 1.85 above z=0)
  zTop: number; // Walkable upper deck height (e.g., 2.25)
  color: string;
  accentColor: string;
  pulseTimer: number; // Visual feedback pulse when landed on or bumped
}

export type ThwompPhase = 'HOVERING' | 'TELEGRAPH' | 'SLAMMING' | 'GROUNDED' | 'RISING';

// Floating stone slam-guardian (hover -> telegraph shake -> fast-fall slam -> grounded -> float back up)
export interface ThwompHazard {
  id: string;
  label: string;
  x: number;
  y: number;
  homeX: number;
  homeY: number;
  zGround: number;
  zHover: number; // Elevation above ground while hovering
  zCurrent: number; // Current underside height in world z units
  height: number; // Vertical block thickness
  phase: ThwompPhase;
  timer: number;
  idleCooldown: number;
  vz: number;
  slamFlashTimer: number;
}

export type SpellId = 'fireball' | 'repulse' | 'hook' | 'blink';

export interface SpellSlot {
  id: SpellId;
  name: string;
  keyHint: string;
  p2KeyHint: string;
  charge: number; // 0..3.0 (DD-05: 2.0 = armed manual cast, 3.0 = autocast retaining 2.0)
  chargeRate: number; // Pips per second
  lastCastAtMs: number;
  baseCooldownMs: number;
  flashTimer: number;
}

export interface KnockbackImpulse {
  dx: number; // -1 | 0 | 1
  dy: number; // -1 | 0 | 1
  stepsRemaining: number;
  stepTimer: number; // ~0.105s discrete impulse tick (DD-01)
  sourceId: string;
  chainDepth: number; // Domino chain counter
  lavaBoosted: boolean;
}

export type SubSlot = 'CENTER' | CardinalDir;

export interface Fighter {
  id: string;
  name: string;
  archetype: 'PYROMANCER' | 'BRAWLER' | 'VOID_HOOKER' | 'VANGUARD';
  controlType: 'P1' | 'P2' | 'AI';
  teamId: number; // Same team enables ally synergy
  color: string;
  accentColor: string;

  // Discrete integer tile coordinates (DD-01)
  x: number;
  y: number;
  // Directional sub-slot when splitting a tile with another fighter (CENTER or N/E/S/W half)
  subSlot: SubSlot;
  // Smooth visual interpolation offsets (purely cosmetic, state stays strictly discrete)
  renderX: number;
  renderY: number;
  renderSubX: number;
  renderSubY: number;

  facing: CardinalDir;
  zGround: number; // Support height directly under shadow (terrain, train, or floating platform top)
  airZ: number; // Vertical height above zGround
  vz: number; // Vertical velocity
  airJumpsLeft: number; // Smash Bros double-jump recovery
  springCombo: number; // x1..xN consecutive springboard bounces

  hp: number;
  maxHp: number;
  damagePct: number; // Smash Bros knockback scaling percentage (0%..300%+)
  stocks: number;
  maxStocks: number;
  alive: boolean;
  respawnTimer: number;
  invulnTimer: number;
  hitFlashTimer: number;
  lavaBurnTimer: number;

  // Action cooldowns
  moveCooldown: number;
  shoveCooldown: number;

  // Discrete impulse queue (DD-01 WC3 Warlock knockback)
  impulse: KnockbackImpulse | null;

  // DD-08 Moving Train Platform binding
  ridingTrainId: string | null;
  // Floating platform ID if standing on top of one
  standingPlatformId: string | null;
  // Floating platform ID if currently sheltered underneath one
  underPlatformId: string | null;

  // DD-05 Universal 2->3 Autocast Spell Deck
  spells: SpellSlot[];

  // AI Gambit timer
  aiThinkTimer: number;

  // Round telemetry
  kos: number;
  ringOuts: number;
  stomps: number;
}

export type ProjectileKind = 'FIREBALL' | 'HOOK';

export interface Projectile {
  id: string;
  kind: ProjectileKind;
  ownerId: string;
  teamId: number;
  x: number; // Float in tile space for crisp projectile flight
  y: number;
  z: number;
  vx: number;
  vy: number;
  speed: number;
  life: number;
  maxLife: number;
  color: string;
  reflected: boolean;
  returning: boolean;
  hookedFighterId: string | null;
}

export interface RailTrain {
  id: string;
  label: string;
  loopIndex: number; // Current discrete index on railLoop
  stepProgress: number; // 0..1 smooth visual slide between loopIndex and next
  direction: 1 | -1;
  color: string;
  x: number;
  y: number;
  zHeight: number;
}

export interface FloatingCallout {
  id: number;
  x: number;
  y: number;
  z: number;
  text: string;
  color: string;
  life: number;
  maxLife: number;
}

export interface ImpactRing {
  x: number;
  y: number;
  z: number;
  radius: number;
  maxRadius: number;
  color: string;
  life: number;
  maxLife: number;
}

export interface Particle {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  color: string;
  size: number;
  life: number;
  maxLife: number;
}

// DD-00 Smart Log Stacking (deduplicated recursive entries with expanding params)
export interface CombatLogEntry {
  key: string;
  category:
    | 'RING_OUT'
    | 'DOMINO'
    | 'STOMP'
    | 'WALL_SLAM'
    | 'RAIL'
    | 'SPELL'
    | 'RING_SHRINK'
    | 'INTERACT';
  label: string;
  detail: string;
  count: number;
  lastTimestamp: string;
}

export interface ArenaCareerStats {
  matchesPlayed: number;
  p1Wins: number;
  totalRingOuts: number;
  bestDominoChain: number;
  bestStompCombo: number;
}

export interface WarlockArenaState {
  phase: GamePhase;
  mode: MatchMode;
  presetId: ArenaPresetId;
  gridSize: number;
  tiles: ArenaTile[][];
  spatialGrid: BakedSpatialGrid;
  fractureSegments: FractureSegment[];
  nextSegmentCursor: number;
  floatingPlatforms: FloatingPlatform[];
  thwomps: ThwompHazard[];
  railLoop: Array<{ x: number; y: number }>;
  trains: RailTrain[];
  trainStepTimer: number;
  trainSpeedBoostTimer: number;
  trainDirection: 1 | -1;

  fighters: Fighter[];
  projectiles: Projectile[];
  callouts: FloatingCallout[];
  impactRings: ImpactRing[];
  particles: Particle[];
  combatLog: CombatLogEntry[];

  compassRot: CompassRotation;
  cameraAngleDeg: number; // Continuous map yaw/azimuth around Z axis (0..360°)
  cameraPitchDeg: number; // Continuous angle of incidence / pitch above horizon (15..82°)
  terrainVersion: number; // Incremented whenever static terrain geometry changes
  terrainFullRebuildNeeded: boolean; // True when angle/preset changes; false for partial dirty-rect segment collapses!
  cameraMode: 'full' | 'follow';
  tempoScale: number;
  autocastEnabled: boolean;
  lavaShrinkEnabled: boolean;
  bayerDither: boolean;

  // Non-linear segmented collapse state
  roundTime: number;
  shrinkStage: number; // Number of collapse waves triggered
  maxShrinkStages: number;
  nextShrinkIn: number;
  shrinkInterval: number;
  matchSeed: number;

  // Hit-stop & screen shake (Smash Bros tactile juice)
  hitStopTimer: number;
  shakeIntensity: number;

  winnerId: string | null;
  winnerName: string | null;
  tickCount: number;
  nextEntityId: number;
  bestDominoThisMatch: number;
  bestStompThisMatch: number;
}
