import { isSamePosition } from '../core/battle';
import { BattleState, BoardPiece, GridPosition } from '../core/types';
import {
  getUnitAssetKeyForPiece,
  SpriteAnimationClipKind,
  SpriteSheetConfig,
  UnitAssetKey,
} from './assets';

export interface SpriteFrameRect {
  readonly sx: number;
  readonly sy: number;
  readonly sw: number;
  readonly sh: number;
}

export interface ProceduralSpritePose {
  readonly offsetX: number;
  readonly offsetY: number;
  readonly scaleX: number;
  readonly scaleY: number;
  readonly rotationRad: number;
  readonly shadowScale: number;
}

export type ProjectileStyle = 'arrow' | 'nature_orb' | 'dark_bolt';

export interface ActiveProjectileEffect {
  readonly id: number;
  readonly style: ProjectileStyle;
  readonly from: GridPosition;
  readonly to: GridPosition;
  readonly startMs: number;
  readonly durationMs: number;
}

export interface FloatingCombatText {
  readonly id: number;
  readonly tile: GridPosition;
  readonly text: string;
  readonly kind: 'damage' | 'heal' | 'gold' | 'recruit';
  readonly startMs: number;
  readonly durationMs: number;
  readonly stackOffset: number;
}

export interface ImpactBurstEffect {
  readonly id: number;
  readonly tile: GridPosition;
  readonly kind: 'hit' | 'heal' | 'ranged';
  readonly startMs: number;
  readonly durationMs: number;
}

export interface DyingPieceGhost {
  readonly piece: BoardPiece;
  readonly assetKey: UnitAssetKey;
  readonly visibleUntilMs: number;
  readonly fadeEndMs: number;
}

interface PieceMoveTween {
  readonly pieceId: string;
  readonly from: GridPosition;
  readonly to: GridPosition;
  readonly startMs: number;
  readonly durationMs: number;
}

interface PieceAttackTween {
  readonly pieceId: string;
  readonly attackerPos: GridPosition;
  readonly targetPos: GridPosition;
  readonly isRanged: boolean;
  readonly startMs: number;
  readonly durationMs: number;
}

interface PieceFlashTween {
  readonly pieceId: string;
  readonly kind: 'damage' | 'heal';
  readonly startMs: number;
  readonly durationMs: number;
}

export interface EvaluatedPieceAnimationState {
  readonly renderGridX: number;
  readonly renderGridY: number;
  readonly clip: SpriteAnimationClipKind;
  readonly clipProgress01: number;
  readonly lungeDirX: number;
  readonly lungeDirY: number;
  readonly isRangedAttack: boolean;
  readonly damageFlashAlpha: number;
  readonly healFlashAlpha: number;
}

function clamp01(value: number): number {
  if (value <= 0) {
    return 0;
  }
  if (value >= 1) {
    return 1;
  }
  return value;
}

function easeOutCubic(t: number): number {
  const clamped = clamp01(t);
  const inv = 1 - clamped;
  return 1 - inv * inv * inv;
}

function easeInOutQuad(t: number): number {
  const clamped = clamp01(t);
  return clamped < 0.5
    ? 2 * clamped * clamped
    : 1 - Math.pow(-2 * clamped + 2, 2) / 2;
}

export function hashStringPhase(id: string): number {
  let hash = 2166136261;
  for (let i = 0; i < id.length; i += 1) {
    hash ^= id.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return ((hash >>> 0) % 628) / 100;
}

export function evaluateSpriteSheetFrame(
  config: SpriteSheetConfig,
  sourceWidth: number,
  sourceHeight: number,
  timeSec: number,
  clip: SpriteAnimationClipKind,
  clipProgress01 = 0
): SpriteFrameRect {
  if (config.frames <= 1) {
    return {
      sx: 0,
      sy: 0,
      sw: sourceWidth,
      sh: sourceHeight,
    };
  }

  const columns = Math.max(1, Math.floor(sourceWidth / Math.max(1, config.frameWidth)));
  const rawFrame =
    clip === 'attack'
      ? Math.min(config.frames - 1, Math.floor(clamp01(clipProgress01) * config.frames))
      : Math.floor(timeSec * Math.max(1, config.fps)) % config.frames;
  const col = rawFrame % columns;
  const row = Math.floor(rawFrame / columns);

  return {
    sx: col * config.frameWidth,
    sy: row * config.frameHeight,
    sw: Math.min(config.frameWidth, sourceWidth),
    sh: Math.min(config.frameHeight, sourceHeight),
  };
}

export function evaluateProceduralPose(
  config: SpriteSheetConfig,
  clip: SpriteAnimationClipKind,
  timeSec: number,
  phaseSeed: number,
  options: {
    readonly clipProgress01?: number;
    readonly lungeDirX?: number;
    readonly lungeDirY?: number;
    readonly isRangedAttack?: boolean;
    readonly tileSize?: number;
  } = {}
): ProceduralSpritePose {
  if (config.frames > 1) {
    return {
      offsetX: 0,
      offsetY: 0,
      scaleX: 1,
      scaleY: 1,
      rotationRad: 0,
      shadowScale: 1,
    };
  }

  const progress = clamp01(options.clipProgress01 ?? 0);
  const tileSize = options.tileSize ?? 72;

  if (clip === 'walk') {
    const hopArc = Math.sin(progress * Math.PI);
    const doubleStep = Math.abs(Math.sin(progress * Math.PI * 2));
    return {
      offsetX: 0,
      offsetY: -(hopArc * 5.2 + doubleStep * 2.1),
      scaleX: 1 - hopArc * 0.025,
      scaleY: 1 + hopArc * 0.035,
      rotationRad: Math.sin(progress * Math.PI * 2) * 0.045,
      shadowScale: 1 - hopArc * 0.14,
    };
  }

  if (clip === 'attack') {
    const dirX = options.lungeDirX ?? 0;
    const dirY = options.lungeDirY ?? 0;

    if (options.isRangedAttack === true) {
      const castLift =
        progress < 0.4
          ? easeOutCubic(progress / 0.4)
          : 1 - easeOutCubic((progress - 0.4) / 0.6);
      return {
        offsetX: -dirX * castLift * 4,
        offsetY: -castLift * 3.5,
        scaleX: 1 - castLift * 0.02,
        scaleY: 1 + castLift * 0.045,
        rotationRad: dirX * castLift * 0.04,
        shadowScale: 1 - castLift * 0.06,
      };
    }

    let lungeFactor = 0;
    if (progress < 0.2) {
      lungeFactor = -0.14 * (progress / 0.2);
    } else if (progress < 0.54) {
      const t = (progress - 0.2) / 0.34;
      lungeFactor = -0.14 + 0.58 * easeOutCubic(t);
    } else {
      const t = (progress - 0.54) / 0.46;
      lungeFactor = 0.44 * (1 - easeInOutQuad(t));
    }

    const reachPx = tileSize * 0.46;
    const hop = progress >= 0.2 && progress <= 0.65 ? Math.sin(((progress - 0.2) / 0.45) * Math.PI) : 0;

    return {
      offsetX: dirX * lungeFactor * reachPx,
      offsetY: dirY * lungeFactor * reachPx - hop * 4.5,
      scaleX: 1 + Math.max(0, lungeFactor) * 0.06,
      scaleY: 1 + Math.max(0, lungeFactor) * 0.04,
      rotationRad: dirX * lungeFactor * 0.14,
      shadowScale: 1 - hop * 0.1,
    };
  }

  const wave = Math.sin(timeSec * 2.55 + phaseSeed);
  const lift = Math.abs(Math.sin(timeSec * 1.275 + phaseSeed * 0.5));
  return {
    offsetX: 0,
    offsetY: -lift * 1.5,
    scaleX: 1 - wave * 0.011,
    scaleY: 1 + wave * 0.022,
    rotationRad: 0,
    shadowScale: 1 - lift * 0.045,
  };
}

function isRangedPiece(piece: BoardPiece): boolean {
  if (piece.unitType === 'elf') {
    return true;
  }
  if (piece.heroId === 'herbalist') {
    return true;
  }
  if (
    piece.side === 'enemy' &&
    piece.kind === 'hero' &&
    (piece.range > 1 || piece.enemyAuraDmgBonus > 0)
  ) {
    return true;
  }
  return false;
}

function resolveProjectileStyle(piece: BoardPiece): ProjectileStyle {
  if (piece.unitType === 'elf') {
    return 'arrow';
  }
  if (piece.heroId === 'herbalist') {
    return 'nature_orb';
  }
  return 'dark_bolt';
}

export class BattleAnimationDirector {
  private nextEffectId = 1;
  private readonly moveTweens = new Map<string, PieceMoveTween>();
  private readonly attackTweens = new Map<string, PieceAttackTween>();
  private readonly flashTweens = new Map<string, PieceFlashTween>();
  private projectiles: ActiveProjectileEffect[] = [];
  private floatingTexts: FloatingCombatText[] = [];
  private bursts: ImpactBurstEffect[] = [];
  private ghosts: DyingPieceGhost[] = [];

  public reset(): void {
    this.moveTweens.clear();
    this.attackTweens.clear();
    this.flashTweens.clear();
    this.projectiles = [];
    this.floatingTexts = [];
    this.bursts = [];
    this.ghosts = [];
  }

  public recordStateTransition(
    prevState: BattleState,
    nextState: BattleState,
    nowMs: number = performance.now()
  ): number {
    this.pruneExpired(nowMs);

    if (nextState.phase === 'deployment') {
      if (prevState.phase !== 'deployment') {
        this.reset();
        return 0;
      }
      let movedAny = false;
      for (const nextPiece of nextState.pieces) {
        const prevPiece = prevState.pieces.find((p) => p.id === nextPiece.id);
        if (prevPiece !== undefined && !isSamePosition(prevPiece.position, nextPiece.position)) {
          this.moveTweens.set(nextPiece.id, {
            pieceId: nextPiece.id,
            from: prevPiece.position,
            to: nextPiece.position,
            startMs: nowMs,
            durationMs: 165,
          });
          movedAny = true;
        }
      }
      return movedAny ? 165 : 0;
    }

    if (prevState.phase === 'deployment' && nextState.phase === 'combat') {
      return 0;
    }

    let maxBlockingDurationMs = 0;
    const action = nextState.lastAction;
    const actionChanged = action !== null && action !== prevState.lastAction;

    let moveEndOffsetMs = 0;
    let didAttackNow = false;
    let impactOffsetMs = 0;

    if (actionChanged && action !== null) {
      const prevActor = prevState.pieces.find((p) => p.id === action.actorId);
      const nextActor = nextState.pieces.find((p) => p.id === action.actorId);
      const actorRef = nextActor ?? prevActor;

      const didMoveNow =
        prevActor !== undefined &&
        nextActor !== undefined &&
        !isSamePosition(prevActor.position, nextActor.position);

      if (didMoveNow && prevActor !== undefined && nextActor !== undefined) {
        const moveDurationMs = action.attackedPosition !== null ? 210 : 240;
        this.moveTweens.set(nextActor.id, {
          pieceId: nextActor.id,
          from: prevActor.position,
          to: nextActor.position,
          startMs: nowMs,
          durationMs: moveDurationMs,
        });
        moveEndOffsetMs = moveDurationMs;
        maxBlockingDurationMs = Math.max(maxBlockingDurationMs, moveDurationMs);
      }

      if (action.attackedPosition !== null && actorRef !== undefined) {
        didAttackNow = true;
        const attackerPos = nextActor !== undefined ? nextActor.position : action.to;
        const targetPos = action.attackedPosition;
        const ranged = isRangedPiece(actorRef);
        const attackStartMs = nowMs + moveEndOffsetMs;
        const attackDurationMs = 250;

        this.attackTweens.set(actorRef.id, {
          pieceId: actorRef.id,
          attackerPos,
          targetPos,
          isRanged: ranged,
          startMs: attackStartMs,
          durationMs: attackDurationMs,
        });

        if (ranged) {
          const projDelay = 45;
          const projFlightMs = 155;
          this.projectiles.push({
            id: this.allocateId(),
            style: resolveProjectileStyle(actorRef),
            from: attackerPos,
            to: targetPos,
            startMs: attackStartMs + projDelay,
            durationMs: projFlightMs,
          });
          impactOffsetMs = moveEndOffsetMs + projDelay + projFlightMs;
        } else {
          impactOffsetMs = moveEndOffsetMs + 120;
        }

        const prevTarget = prevState.pieces.find((p) =>
          isSamePosition(p.position, targetPos)
        );
        const nextTarget =
          prevTarget !== undefined
            ? nextState.pieces.find((p) => p.id === prevTarget.id)
            : undefined;

        const impactMs = nowMs + impactOffsetMs;
        const rawDamage =
          actorRef.dmg > 0
            ? actorRef.dmg
            : prevTarget !== undefined
              ? Math.max(1, prevTarget.currentHp - (nextTarget?.currentHp ?? 0))
              : 1;

        this.bursts.push({
          id: this.allocateId(),
          tile: targetPos,
          kind: ranged ? 'ranged' : 'hit',
          startMs: impactMs,
          durationMs: 220,
        });

        this.floatingTexts.push({
          id: this.allocateId(),
          tile: targetPos,
          text: `-${rawDamage}`,
          kind: 'damage',
          startMs: impactMs,
          durationMs: 680,
          stackOffset: 0,
        });

        if (prevTarget !== undefined && nextTarget !== undefined) {
          this.flashTweens.set(nextTarget.id, {
            pieceId: nextTarget.id,
            kind: 'damage',
            startMs: impactMs,
            durationMs: 210,
          });
        } else if (prevTarget !== undefined && nextTarget === undefined) {
          this.ghosts.push({
            piece: prevTarget,
            assetKey: getUnitAssetKeyForPiece(prevTarget),
            visibleUntilMs: impactMs,
            fadeEndMs: impactMs + 210,
          });
        }

        maxBlockingDurationMs = Math.max(
          maxBlockingDurationMs,
          moveEndOffsetMs + attackDurationMs
        );
      }
    }

    const healDelayMs = didAttackNow
      ? impactOffsetMs + 70
      : moveEndOffsetMs > 0
        ? moveEndOffsetMs
        : 0;

    let healIndex = 0;
    for (const nextPiece of nextState.pieces) {
      const prevPiece = prevState.pieces.find((p) => p.id === nextPiece.id);
      if (
        prevPiece !== undefined &&
        nextPiece.count === prevPiece.count &&
        nextPiece.baseCurrentHp > prevPiece.baseCurrentHp + 0.05
      ) {
        const restoredHp = Math.max(1, nextPiece.currentHp - prevPiece.currentHp);
        const startMs = nowMs + healDelayMs + healIndex * 35;
        healIndex += 1;

        this.flashTweens.set(nextPiece.id, {
          pieceId: nextPiece.id,
          kind: 'heal',
          startMs,
          durationMs: 260,
        });

        this.bursts.push({
          id: this.allocateId(),
          tile: nextPiece.position,
          kind: 'heal',
          startMs,
          durationMs: 280,
        });

        this.floatingTexts.push({
          id: this.allocateId(),
          tile: nextPiece.position,
          text: `+${restoredHp} HP`,
          kind: 'heal',
          startMs,
          durationMs: 720,
          stackOffset: didAttackNow ? 14 : 0,
        });
      }
    }

    return maxBlockingDurationMs;
  }

  public evaluatePiece(piece: BoardPiece, nowMs: number): EvaluatedPieceAnimationState {
    let renderGridX = piece.position.x;
    let renderGridY = piece.position.y;
    let clip: SpriteAnimationClipKind = 'idle';
    let clipProgress01 = 0;
    let lungeDirX = 0;
    let lungeDirY = 0;
    let isRangedAttack = false;

    const moveTween = this.moveTweens.get(piece.id);
    if (moveTween !== undefined) {
      if (nowMs < moveTween.startMs) {
        renderGridX = moveTween.from.x;
        renderGridY = moveTween.from.y;
      } else if (nowMs <= moveTween.startMs + moveTween.durationMs) {
        const rawT = (nowMs - moveTween.startMs) / moveTween.durationMs;
        const eased = easeInOutQuad(rawT);
        renderGridX = moveTween.from.x + (moveTween.to.x - moveTween.from.x) * eased;
        renderGridY = moveTween.from.y + (moveTween.to.y - moveTween.from.y) * eased;
        clip = 'walk';
        clipProgress01 = clamp01(rawT);
      } else {
        this.moveTweens.delete(piece.id);
      }
    }

    const attackTween = this.attackTweens.get(piece.id);
    if (attackTween !== undefined) {
      if (nowMs >= attackTween.startMs && nowMs <= attackTween.startMs + attackTween.durationMs) {
        const dx = attackTween.targetPos.x - attackTween.attackerPos.x;
        const dy = attackTween.targetPos.y - attackTween.attackerPos.y;
        const len = Math.hypot(dx, dy) || 1;
        clip = 'attack';
        clipProgress01 = clamp01((nowMs - attackTween.startMs) / attackTween.durationMs);
        lungeDirX = dx / len;
        lungeDirY = dy / len;
        isRangedAttack = attackTween.isRanged;
      } else if (nowMs > attackTween.startMs + attackTween.durationMs) {
        this.attackTweens.delete(piece.id);
      }
    }

    let damageFlashAlpha = 0;
    let healFlashAlpha = 0;
    const flashTween = this.flashTweens.get(piece.id);
    if (flashTween !== undefined) {
      if (nowMs >= flashTween.startMs && nowMs <= flashTween.startMs + flashTween.durationMs) {
        const t = (nowMs - flashTween.startMs) / flashTween.durationMs;
        const pulse = Math.sin(clamp01(t) * Math.PI);
        if (flashTween.kind === 'damage') {
          damageFlashAlpha = pulse * 0.78;
        } else {
          healFlashAlpha = pulse * 0.62;
        }
      } else if (nowMs > flashTween.startMs + flashTween.durationMs) {
        this.flashTweens.delete(piece.id);
      }
    }

    return {
      renderGridX,
      renderGridY,
      clip,
      clipProgress01,
      lungeDirX,
      lungeDirY,
      isRangedAttack,
      damageFlashAlpha,
      healFlashAlpha,
    };
  }

  public getActiveProjectiles(nowMs: number): readonly ActiveProjectileEffect[] {
    this.pruneExpired(nowMs);
    return this.projectiles.filter(
      (proj) => nowMs >= proj.startMs && nowMs <= proj.startMs + proj.durationMs
    );
  }

  public getActiveBursts(nowMs: number): readonly ImpactBurstEffect[] {
    return this.bursts.filter(
      (burst) => nowMs >= burst.startMs && nowMs <= burst.startMs + burst.durationMs
    );
  }

  public getActiveFloatingTexts(nowMs: number): readonly FloatingCombatText[] {
    return this.floatingTexts.filter(
      (ft) => nowMs >= ft.startMs && nowMs <= ft.startMs + ft.durationMs
    );
  }

  public getActiveGhosts(nowMs: number): readonly DyingPieceGhost[] {
    return this.ghosts.filter((ghost) => nowMs <= ghost.fadeEndMs);
  }

  private pruneExpired(nowMs: number): void {
    this.projectiles = this.projectiles.filter(
      (proj) => nowMs <= proj.startMs + proj.durationMs
    );
    this.bursts = this.bursts.filter(
      (burst) => nowMs <= burst.startMs + burst.durationMs
    );
    this.floatingTexts = this.floatingTexts.filter(
      (ft) => nowMs <= ft.startMs + ft.durationMs
    );
    this.ghosts = this.ghosts.filter((ghost) => nowMs <= ghost.fadeEndMs);
  }

  private allocateId(): number {
    const id = this.nextEffectId;
    this.nextEffectId += 1;
    return id;
  }
}

export class MapHeroAnimationDirector {
  private nextPopupId = 1;
  private fromPosition: GridPosition | null = null;
  private toPosition: GridPosition | null = null;
  private stepStartMs = 0;
  private stepDurationMs = 115;
  private facingLeft = false;
  private popups: FloatingCombatText[] = [];

  public syncHeroPosition(position: GridPosition): void {
    this.fromPosition = position;
    this.toPosition = position;
    this.stepStartMs = 0;
  }

  public recordStep(
    from: GridPosition,
    to: GridPosition,
    durationMs: number,
    nowMs: number = performance.now()
  ): void {
    if (to.x < from.x) {
      this.facingLeft = true;
    } else if (to.x > from.x) {
      this.facingLeft = false;
    }
    this.fromPosition = from;
    this.toPosition = to;
    this.stepStartMs = nowMs;
    this.stepDurationMs = Math.max(40, durationMs);
  }

  public addPickupPopup(
    tile: GridPosition,
    text: string,
    kind: 'gold' | 'recruit',
    nowMs: number = performance.now()
  ): void {
    this.popups.push({
      id: this.nextPopupId,
      tile,
      text,
      kind,
      startMs: nowMs,
      durationMs: 850,
      stackOffset: 0,
    });
    this.nextPopupId += 1;
  }

  public evaluateHero(
    logicalPosition: GridPosition,
    nowMs: number
  ): {
    readonly gridX: number;
    readonly gridY: number;
    readonly clip: SpriteAnimationClipKind;
    readonly clipProgress01: number;
    readonly facingLeft: boolean;
  } {
    if (
      this.fromPosition !== null &&
      this.toPosition !== null &&
      !isSamePosition(this.fromPosition, this.toPosition) &&
      nowMs >= this.stepStartMs &&
      nowMs <= this.stepStartMs + this.stepDurationMs
    ) {
      const t = clamp01((nowMs - this.stepStartMs) / this.stepDurationMs);
      return {
        gridX: this.fromPosition.x + (this.toPosition.x - this.fromPosition.x) * t,
        gridY: this.fromPosition.y + (this.toPosition.y - this.fromPosition.y) * t,
        clip: 'walk',
        clipProgress01: t,
        facingLeft: this.facingLeft,
      };
    }

    return {
      gridX: logicalPosition.x,
      gridY: logicalPosition.y,
      clip: 'idle',
      clipProgress01: 0,
      facingLeft: this.facingLeft,
    };
  }

  public getActivePopups(nowMs: number): readonly FloatingCombatText[] {
    this.popups = this.popups.filter((p) => nowMs <= p.startMs + p.durationMs);
    return this.popups;
  }
}
