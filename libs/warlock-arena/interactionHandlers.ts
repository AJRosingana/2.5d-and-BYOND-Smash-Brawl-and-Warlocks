// Extensible Pathing & Interactivity Event/Action Handler Registry
// Designed for easy programmer expansion using asymmetric actor/target lifecycle pairs:
//   - bump(...)   -> invokes onBump(actor) followed by onBumped(target)
//   - land(...)   -> invokes onLand(actor) followed by onLandedOn(target)
//   - hopOver(...) -> invokes onHopOver(actor, obstacle)
//   - passUnder(...) -> invokes onPassUnder(actor, platform)
//   - tileSplit(...) -> invokes onTileSplit(actor, partner)
//
// Programmers can register custom rules via `arenaInteractions.onBump(...)`,
// `arenaInteractions.onBumped(...)`, `arenaInteractions.onLandedOn(...)`, etc.,
// and even cancel default follow-up behavior by setting `ctx.cancelled = true`.

import {
  ArenaTile,
  CardinalDir,
  Fighter,
  FloatingPlatform,
  RailTrain,
  WarlockArenaState,
} from './types';

export type BumpTarget =
  | { kind: 'FIGHTER'; fighter: Fighter }
  | { kind: 'STUMP'; tile: ArenaTile }
  | { kind: 'FENCE'; tile: ArenaTile; edgeDir: CardinalDir }
  | { kind: 'PARAPET'; tile: ArenaTile; edgeDir: CardinalDir }
  | { kind: 'PILLAR'; tile: ArenaTile }
  | { kind: 'FLOATING_PLATFORM'; platform: FloatingPlatform };

export type LandTarget =
  | { kind: 'FIGHTER'; fighter: Fighter }
  | { kind: 'FLOATING_PLATFORM'; platform: FloatingPlatform }
  | { kind: 'TRAIN'; train: RailTrain }
  | { kind: 'TILE'; tile: ArenaTile };

export type HopObstacle =
  | { kind: 'STUMP'; tile: ArenaTile }
  | { kind: 'FENCE'; tile: ArenaTile; edgeDir: CardinalDir };

export interface BumpContext {
  state: WarlockArenaState;
  actor: Fighter; // The entity doing the bumping
  target: BumpTarget; // The entity or prop that was bumped
  dir: CardinalDir;
  dx: number;
  dy: number;
  fromImpulse: boolean;
  cancelled: boolean;
  metadata: Record<string, number | string | boolean>;
}

export interface LandContext {
  state: WarlockArenaState;
  actor: Fighter; // The airborne entity landing
  target: LandTarget; // The fighter, floating deck, train, or tile landed on
  impactSpeed: number;
  cancelled: boolean;
  metadata: Record<string, number | string | boolean>;
}

export interface HopOverContext {
  state: WarlockArenaState;
  actor: Fighter;
  obstacle: HopObstacle;
  dir: CardinalDir;
  clearanceZ: number;
}

export interface PassUnderContext {
  state: WarlockArenaState;
  actor: Fighter;
  platform: FloatingPlatform;
}

export interface TileSplitContext {
  state: WarlockArenaState;
  entering: Fighter;
  occupant: Fighter;
  dir: CardinalDir;
  x: number;
  y: number;
}

export type InteractionHandler<T> = (ctx: T) => void;

interface RegisteredHandler<T> {
  id: string;
  priority: number;
  fn: InteractionHandler<T>;
}

export class ArenaInteractionBus {
  private readonly bumpInitiators: Array<RegisteredHandler<BumpContext>> = [];
  private readonly bumpReceivers: Array<RegisteredHandler<BumpContext>> = [];
  private readonly landInitiators: Array<RegisteredHandler<LandContext>> = [];
  private readonly landReceivers: Array<RegisteredHandler<LandContext>> = [];
  private readonly hopOverHandlers: Array<RegisteredHandler<HopOverContext>> = [];
  private readonly passUnderHandlers: Array<RegisteredHandler<PassUnderContext>> = [];
  private readonly tileSplitHandlers: Array<RegisteredHandler<TileSplitContext>> = [];

  private addSorted<T>(
    list: Array<RegisteredHandler<T>>,
    id: string,
    fn: InteractionHandler<T>,
    priority = 0
  ): () => void {
    const existingIdx = list.findIndex((item) => item.id === id);
    if (existingIdx >= 0) {
      list.splice(existingIdx, 1);
    }
    list.push({ id, priority, fn });
    list.sort((a, b) => b.priority - a.priority);
    return () => {
      const idx = list.findIndex((item) => item.id === id);
      if (idx >= 0) list.splice(idx, 1);
    };
  }

  /** Fires on the initiator performing a bump action (e.g., attacker shoving or walking into a prop). */
  public onBump(id: string, fn: InteractionHandler<BumpContext>, priority = 0): () => void {
    return this.addSorted(this.bumpInitiators, id, fn, priority);
  }

  /** Fires on the target that was bumped (e.g., co-occupant pushed out, stump shaking, platform ringing). */
  public onBumped(id: string, fn: InteractionHandler<BumpContext>, priority = 0): () => void {
    return this.addSorted(this.bumpReceivers, id, fn, priority);
  }

  /** Fires on the falling actor landing on a fighter, floating platform, or tile. */
  public onLand(id: string, fn: InteractionHandler<LandContext>, priority = 0): () => void {
    return this.addSorted(this.landInitiators, id, fn, priority);
  }

  /** Fires on the target being landed on (e.g., enemy head-stomped, ally springboard, floating deck pulse). */
  public onLandedOn(id: string, fn: InteractionHandler<LandContext>, priority = 0): () => void {
    return this.addSorted(this.landReceivers, id, fn, priority);
  }

  /** Fires when an airborne fighter cleanly hops over a low obstacle (tree stump or fence). */
  public onHopOver(id: string, fn: InteractionHandler<HopOverContext>, priority = 0): () => void {
    return this.addSorted(this.hopOverHandlers, id, fn, priority);
  }

  /** Fires when a fighter walks underneath an overhead floating platform. */
  public onPassUnder(
    id: string,
    fn: InteractionHandler<PassUnderContext>,
    priority = 0
  ): () => void {
    return this.addSorted(this.passUnderHandlers, id, fn, priority);
  }

  /** Fires when an entering fighter splits a discrete tile with an existing occupant. */
  public onTileSplit(
    id: string,
    fn: InteractionHandler<TileSplitContext>,
    priority = 0
  ): () => void {
    return this.addSorted(this.tileSplitHandlers, id, fn, priority);
  }

  /** Core Bump Action: runs `onBump` (initiator) followed by `onBumped` (receiver). */
  public bump(ctx: BumpContext): BumpContext {
    for (let i = 0; i < this.bumpInitiators.length; i++) {
      this.bumpInitiators[i].fn(ctx);
      if (ctx.cancelled) return ctx;
    }
    for (let i = 0; i < this.bumpReceivers.length; i++) {
      this.bumpReceivers[i].fn(ctx);
      if (ctx.cancelled) return ctx;
    }
    return ctx;
  }

  /** Core Land Action: runs `onLand` (lander) followed by `onLandedOn` (target). */
  public land(ctx: LandContext): LandContext {
    for (let i = 0; i < this.landInitiators.length; i++) {
      this.landInitiators[i].fn(ctx);
      if (ctx.cancelled) return ctx;
    }
    for (let i = 0; i < this.landReceivers.length; i++) {
      this.landReceivers[i].fn(ctx);
      if (ctx.cancelled) return ctx;
    }
    return ctx;
  }

  /** Core Hop-Over Action: runs all `onHopOver` listeners. */
  public hopOver(ctx: HopOverContext): HopOverContext {
    for (let i = 0; i < this.hopOverHandlers.length; i++) {
      this.hopOverHandlers[i].fn(ctx);
    }
    return ctx;
  }

  /** Core Pass-Under Action: runs all `onPassUnder` listeners. */
  public passUnder(ctx: PassUnderContext): PassUnderContext {
    for (let i = 0; i < this.passUnderHandlers.length; i++) {
      this.passUnderHandlers[i].fn(ctx);
    }
    return ctx;
  }

  /** Core Tile-Split Action: runs all `onTileSplit` listeners. */
  public tileSplit(ctx: TileSplitContext): TileSplitContext {
    for (let i = 0; i < this.tileSplitHandlers.length; i++) {
      this.tileSplitHandlers[i].fn(ctx);
    }
    return ctx;
  }
}

// Default global interaction bus for Warlock Arena (extensible by external modules)
export const arenaInteractions = new ArenaInteractionBus();
