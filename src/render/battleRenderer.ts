import {
  BATTLE_GRID_SIZE,
  getEnemyHeroAuraBounds,
  getPlayerHeroAuraBounds,
  getSelectedPieceAttackTargets,
  getSelectedPieceMoveHighlights,
  isEnemyDeploymentRow,
  isPieceBlockedByAntiSpam,
  isPlayerDeploymentRow,
  isSamePosition,
} from '../core/battle';
import {
  AuraBounds,
  BattleState,
  BoardPiece,
  EnemyAuraBounds,
  GridPosition,
} from '../core/types';
import {
  ActiveProjectileEffect,
  BattleAnimationDirector,
  DyingPieceGhost,
  EvaluatedPieceAnimationState,
  evaluateProceduralPose,
  evaluateSpriteSheetFrame,
  FloatingCombatText,
  hashStringPhase,
  ImpactBurstEffect,
} from './animator';
import {
  assetManager,
  drawStylizedUnitFallback,
  getUnitAssetKeyForPiece,
  UnitAssetKey,
} from './assets';

const CANVAS_LOGICAL_SIZE = 640;
const HEADER_GUTTER = 32;
const TRAILING_PADDING = 32;
const TILE_SIZE =
  (CANVAS_LOGICAL_SIZE - HEADER_GUTTER - TRAILING_PADDING) / BATTLE_GRID_SIZE;

export class BattleCanvasRenderer {
  private readonly canvas: HTMLCanvasElement;
  private readonly context: CanvasRenderingContext2D;
  private readonly animator = new BattleAnimationDirector();
  private readonly unsubscribeAssets: () => void;
  private currentState: BattleState | null = null;
  private hoveredTile: GridPosition | null = null;
  private inspectedPieceId: string | null = null;
  private rafId: number | null = null;
  private destroyed = false;
  private lastBackingWidth = 0;
  private lastBackingHeight = 0;
  private lastDisplaySize = 0;

  public constructor(canvas: HTMLCanvasElement) {
    const renderingContext = canvas.getContext('2d');
    if (renderingContext === null) {
      throw new Error('Nie udało się zainicjalizować kontekstu Canvas 2D.');
    }
    this.canvas = canvas;
    this.context = renderingContext;
    assetManager.preloadAll();
    this.unsubscribeAssets = assetManager.subscribe(() => {
      if (!this.destroyed && this.currentState !== null) {
        this.drawFrame(performance.now());
      }
    });
    this.configureCanvasResolution(true);
    this.startAnimationLoop();
  }

  public destroy(): void {
    this.destroyed = true;
    if (this.rafId !== null) {
      window.cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.unsubscribeAssets();
    this.animator.reset();
    this.currentState = null;
  }

  public resetAnimations(): void {
    this.animator.reset();
  }

  public recordTransition(prevState: BattleState, nextState: BattleState): number {
    this.currentState = nextState;
    return this.animator.recordStateTransition(prevState, nextState, performance.now());
  }

  public configureCanvasResolution(force = false): void {
    const parent = this.canvas.parentElement;
    const parentWidth = parent !== null ? parent.clientWidth : 0;
    const parentHeight = parent !== null ? parent.clientHeight : 0;
    const availableHeight = parentHeight > 120 ? parentHeight - 4 : window.innerHeight - 120;
    const maxWidthForBoard =
      parentWidth > 200
        ? parentWidth - 4
        : Math.max(340, window.innerWidth - 456);
    const displaySize = Math.floor(
      Math.max(340, Math.min(CANVAS_LOGICAL_SIZE, availableHeight, maxWidthForBoard))
    );

    const deviceScale = window.devicePixelRatio || 1;
    const backingScale = (displaySize / CANVAS_LOGICAL_SIZE) * deviceScale;
    const targetWidth = Math.round(CANVAS_LOGICAL_SIZE * backingScale);
    const targetHeight = Math.round(CANVAS_LOGICAL_SIZE * backingScale);

    if (
      !force &&
      targetWidth === this.lastBackingWidth &&
      targetHeight === this.lastBackingHeight &&
      displaySize === this.lastDisplaySize
    ) {
      return;
    }

    this.lastBackingWidth = targetWidth;
    this.lastBackingHeight = targetHeight;
    this.lastDisplaySize = displaySize;

    this.canvas.width = targetWidth;
    this.canvas.height = targetHeight;
    this.canvas.style.width = `${displaySize}px`;
    this.canvas.style.height = `${displaySize}px`;
    this.context.setTransform(backingScale, 0, 0, backingScale, 0, 0);
    this.context.imageSmoothingEnabled = true;
    this.context.imageSmoothingQuality = 'high';
  }

  public getGridPositionFromClientPoint(
    clientX: number,
    clientY: number
  ): GridPosition | null {
    const bounds = this.canvas.getBoundingClientRect();
    if (bounds.width === 0 || bounds.height === 0) {
      return null;
    }

    const scaleX = CANVAS_LOGICAL_SIZE / bounds.width;
    const scaleY = CANVAS_LOGICAL_SIZE / bounds.height;
    const canvasX = (clientX - bounds.left) * scaleX;
    const canvasY = (clientY - bounds.top) * scaleY;

    const gridPixelX = canvasX - HEADER_GUTTER;
    const gridPixelY = canvasY - HEADER_GUTTER;

    if (gridPixelX < 0 || gridPixelY < 0) {
      return null;
    }

    const x = Math.floor(gridPixelX / TILE_SIZE);
    const y = Math.floor(gridPixelY / TILE_SIZE);

    if (x < 0 || x >= BATTLE_GRID_SIZE || y < 0 || y >= BATTLE_GRID_SIZE) {
      return null;
    }

    return { x, y };
  }

  public render(
    state: BattleState,
    hoveredTile: GridPosition | null,
    inspectedPieceId: string | null = null
  ): void {
    this.currentState = state;
    this.hoveredTile = hoveredTile;
    this.inspectedPieceId = inspectedPieceId;
    this.drawFrame(performance.now());
  }

  private startAnimationLoop(): void {
    const step = (nowMs: number): void => {
      if (this.destroyed) {
        return;
      }
      if (this.currentState !== null) {
        this.drawFrame(nowMs);
      }
      this.rafId = window.requestAnimationFrame(step);
    };
    this.rafId = window.requestAnimationFrame(step);
  }

  private drawFrame(nowMs: number): void {
    const state = this.currentState;
    if (state === null) {
      return;
    }
    if (this.canvas.offsetParent !== null) {
      this.configureCanvasResolution(false);
    }

    const ctx = this.context;
    const timeSec = nowMs / 1000;

    ctx.clearRect(0, 0, CANVAS_LOGICAL_SIZE, CANVAS_LOGICAL_SIZE);
    this.drawArenaFloorBackdrop();

    const auraBounds = getPlayerHeroAuraBounds(state);
    const enemyAuraBounds = getEnemyHeroAuraBounds(state);
    const moveHighlights = getSelectedPieceMoveHighlights(state);
    const attackTargets = getSelectedPieceAttackTargets(state);

    this.drawGridTiles(
      state,
      this.hoveredTile,
      auraBounds,
      enemyAuraBounds,
      moveHighlights,
      attackTargets,
      timeSec
    );
    this.drawDeploymentZoneBorders(state, timeSec);
    this.drawEnemyAuraOutline(enemyAuraBounds, timeSec);
    this.drawHeroAuraOutline(auraBounds, timeSec);
    this.drawLastActionMarkers(state);

    const activeGhosts = this.animator.getActiveGhosts(nowMs);
    for (const ghost of activeGhosts) {
      this.drawDyingGhost(ghost, nowMs);
    }

    const evaluatedPieces: Array<{
      readonly piece: BoardPiece;
      readonly anim: EvaluatedPieceAnimationState;
    }> = state.pieces.map((piece) => ({
      piece,
      anim: this.animator.evaluatePiece(piece, nowMs),
    }));

    evaluatedPieces.sort((first, second) => {
      if (Math.abs(first.anim.renderGridY - second.anim.renderGridY) > 0.01) {
        return first.anim.renderGridY - second.anim.renderGridY;
      }
      if (first.anim.clip === 'attack' && second.anim.clip !== 'attack') {
        return 1;
      }
      if (second.anim.clip === 'attack' && first.anim.clip !== 'attack') {
        return -1;
      }
      return first.anim.renderGridX - second.anim.renderGridX;
    });

    for (const entry of evaluatedPieces) {
      const isSelected = state.selectedPieceId === entry.piece.id;
      const isInspected = this.inspectedPieceId === entry.piece.id;
      const isBlocked = isPieceBlockedByAntiSpam(state, entry.piece);
      const isAttackTarget = attackTargets.some((target) => target.id === entry.piece.id);
      this.drawPiece(
        entry.piece,
        entry.anim,
        isSelected,
        isInspected,
        isBlocked,
        isAttackTarget,
        timeSec
      );
    }

    for (const burst of this.animator.getActiveBursts(nowMs)) {
      this.drawImpactBurst(burst, nowMs);
    }

    for (const projectile of this.animator.getActiveProjectiles(nowMs)) {
      this.drawProjectile(projectile, nowMs);
    }

    for (const floatingText of this.animator.getActiveFloatingTexts(nowMs)) {
      this.drawFloatingCombatText(floatingText, nowMs);
    }

    this.drawArenaVignette();
    this.drawCoordinateHeaders();
  }

  private drawArenaFloorBackdrop(): void {
    const ctx = this.context;
    const floorAsset = assetManager.getDrawable('bg_battle_floor');

    if (floorAsset !== null) {
      ctx.drawImage(
        floorAsset.source,
        0,
        0,
        CANVAS_LOGICAL_SIZE,
        CANVAS_LOGICAL_SIZE
      );
      ctx.fillStyle = 'rgba(10, 14, 22, 0.24)';
      ctx.fillRect(0, 0, CANVAS_LOGICAL_SIZE, CANVAS_LOGICAL_SIZE);
      return;
    }

    const outerGrad = ctx.createLinearGradient(0, 0, 0, CANVAS_LOGICAL_SIZE);
    outerGrad.addColorStop(0, '#1d222c');
    outerGrad.addColorStop(0.5, '#131720');
    outerGrad.addColorStop(1, '#0e1118');
    ctx.fillStyle = outerGrad;
    ctx.fillRect(0, 0, CANVAS_LOGICAL_SIZE, CANVAS_LOGICAL_SIZE);

    ctx.strokeStyle = '#3b4354';
    ctx.lineWidth = 3;
    ctx.strokeRect(3, 3, CANVAS_LOGICAL_SIZE - 6, CANVAS_LOGICAL_SIZE - 6);

    const boardSpan = BATTLE_GRID_SIZE * TILE_SIZE;
    ctx.strokeStyle = '#090c11';
    ctx.lineWidth = 4;
    ctx.strokeRect(
      HEADER_GUTTER - 2,
      HEADER_GUTTER - 2,
      boardSpan + 4,
      boardSpan + 4
    );
  }

  private drawArenaVignette(): void {
    const ctx = this.context;
    const center = CANVAS_LOGICAL_SIZE / 2;
    const vignette = ctx.createRadialGradient(
      center,
      center,
      CANVAS_LOGICAL_SIZE * 0.34,
      center,
      center,
      CANVAS_LOGICAL_SIZE * 0.72
    );
    vignette.addColorStop(0, 'rgba(0, 0, 0, 0)');
    vignette.addColorStop(0.75, 'rgba(6, 9, 15, 0.18)');
    vignette.addColorStop(1, 'rgba(4, 6, 11, 0.54)');
    ctx.fillStyle = vignette;
    ctx.fillRect(0, 0, CANVAS_LOGICAL_SIZE, CANVAS_LOGICAL_SIZE);
  }

  private drawCoordinateHeaders(): void {
    const ctx = this.context;
    ctx.save();
    ctx.font = '700 11.5px Georgia, "Palatino Linotype", serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    for (let col = 0; col < BATTLE_GRID_SIZE; col += 1) {
      const centerX = HEADER_GUTTER + col * TILE_SIZE + TILE_SIZE / 2;
      const centerY = HEADER_GUTTER / 2;
      ctx.fillStyle = 'rgba(12, 16, 23, 0.72)';
      ctx.beginPath();
      ctx.roundRect(centerX - 11, centerY - 8, 22, 16, 4);
      ctx.fill();
      ctx.fillStyle = '#d4c39e';
      ctx.fillText(`${col}`, centerX, centerY + 0.5);
    }

    for (let row = 0; row < BATTLE_GRID_SIZE; row += 1) {
      const centerX = HEADER_GUTTER / 2;
      const centerY = HEADER_GUTTER + row * TILE_SIZE + TILE_SIZE / 2;
      ctx.fillStyle = 'rgba(12, 16, 23, 0.74)';
      ctx.beginPath();
      ctx.roundRect(centerX - 13, centerY - 8, 26, 16, 4);
      ctx.fill();

      if (isEnemyDeploymentRow(row)) {
        ctx.fillStyle = '#ff9d94';
      } else if (isPlayerDeploymentRow(row)) {
        ctx.fillStyle = '#9dd0ff';
      } else {
        ctx.fillStyle = '#d4c39e';
      }
      ctx.fillText(`R${row}`, centerX, centerY + 0.5);
    }
    ctx.restore();
  }

  private isTileInBounds(
    col: number,
    row: number,
    bounds: {
      readonly minCol: number;
      readonly maxCol: number;
      readonly minRow: number;
      readonly maxRow: number;
    } | null
  ): boolean {
    if (bounds === null) {
      return false;
    }
    return (
      col >= bounds.minCol &&
      col <= bounds.maxCol &&
      row >= bounds.minRow &&
      row <= bounds.maxRow
    );
  }

  private drawFallbackStoneTile(
    tileX: number,
    tileY: number,
    col: number,
    row: number,
    isLightTile: boolean
  ): void {
    const ctx = this.context;
    const grad = ctx.createLinearGradient(tileX, tileY, tileX + TILE_SIZE, tileY + TILE_SIZE);
    if (isLightTile) {
      grad.addColorStop(0, '#2a323e');
      grad.addColorStop(1, '#1e252f');
    } else {
      grad.addColorStop(0, '#202733');
      grad.addColorStop(1, '#171c25');
    }
    ctx.fillStyle = grad;
    ctx.fillRect(tileX, tileY, TILE_SIZE, TILE_SIZE);

    ctx.strokeStyle = 'rgba(255, 240, 205, 0.06)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(tileX + 2, tileY + TILE_SIZE - 2);
    ctx.lineTo(tileX + 2, tileY + 2);
    ctx.lineTo(tileX + TILE_SIZE - 2, tileY + 2);
    ctx.stroke();

    const seed = (col * 17 + row * 31) % 7;
    ctx.strokeStyle = 'rgba(10, 13, 18, 0.35)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(tileX + 12 + seed * 4, tileY + 18 + seed * 2);
    ctx.lineTo(tileX + 22 + seed * 3, tileY + 25 + seed * 3);
    ctx.lineTo(tileX + 28 + seed * 2, tileY + 22 + seed * 2);
    ctx.stroke();
  }

  private drawGridTiles(
    state: BattleState,
    hoveredTile: GridPosition | null,
    auraBounds: AuraBounds | null,
    enemyAuraBounds: EnemyAuraBounds | null,
    moveHighlights: readonly GridPosition[],
    attackTargets: readonly BoardPiece[],
    timeSec: number
  ): void {
    const ctx = this.context;
    const hasFloorTexture = assetManager.isLoaded('bg_battle_floor');
    const hasSelectionInDeployment =
      state.phase === 'deployment' && state.selectedPieceId !== null;
    const pulse = 0.5 + 0.5 * Math.sin(timeSec * 4.2);

    for (let row = 0; row < BATTLE_GRID_SIZE; row += 1) {
      for (let col = 0; col < BATTLE_GRID_SIZE; col += 1) {
        const tileX = HEADER_GUTTER + col * TILE_SIZE;
        const tileY = HEADER_GUTTER + row * TILE_SIZE;
        const isLightTile = (row + col) % 2 === 0;

        if (hasFloorTexture) {
          ctx.fillStyle = isLightTile
            ? 'rgba(235, 220, 185, 0.045)'
            : 'rgba(10, 14, 22, 0.22)';
          ctx.fillRect(tileX, tileY, TILE_SIZE, TILE_SIZE);
        } else {
          this.drawFallbackStoneTile(tileX, tileY, col, row, isLightTile);
        }

        if (state.phase === 'deployment') {
          if (isEnemyDeploymentRow(row)) {
            ctx.fillStyle = 'rgba(190, 38, 38, 0.16)';
            ctx.fillRect(tileX, tileY, TILE_SIZE, TILE_SIZE);
          } else if (isPlayerDeploymentRow(row)) {
            const deployAlpha = hasSelectionInDeployment ? 0.2 + pulse * 0.08 : 0.14;
            ctx.fillStyle = `rgba(62, 138, 214, ${deployAlpha.toFixed(3)})`;
            ctx.fillRect(tileX, tileY, TILE_SIZE, TILE_SIZE);
          }
        }

        if (this.isTileInBounds(col, row, enemyAuraBounds)) {
          const enemyAuraFill = 0.08 + 0.04 * Math.sin(timeSec * 3.1);
          ctx.fillStyle = `rgba(220, 38, 86, ${enemyAuraFill.toFixed(3)})`;
          ctx.fillRect(tileX, tileY, TILE_SIZE, TILE_SIZE);
        }

        if (this.isTileInBounds(col, row, auraBounds)) {
          const allyAuraFill = 0.08 + 0.04 * Math.sin(timeSec * 2.7 + 0.8);
          ctx.fillStyle = `rgba(242, 193, 94, ${allyAuraFill.toFixed(3)})`;
          ctx.fillRect(tileX, tileY, TILE_SIZE, TILE_SIZE);
        }

        const currentPosition: GridPosition = { x: col, y: row };
        const isMoveTile = moveHighlights.some((tile) =>
          isSamePosition(tile, currentPosition)
        );
        const isAttackTile = attackTargets.some((target) =>
          isSamePosition(target.position, currentPosition)
        );

        if (isMoveTile) {
          const moveAlpha = 0.24 + pulse * 0.1;
          ctx.fillStyle = `rgba(42, 148, 244, ${moveAlpha.toFixed(3)})`;
          ctx.fillRect(tileX, tileY, TILE_SIZE, TILE_SIZE);
        }

        if (isAttackTile) {
          const atkAlpha = 0.28 + pulse * 0.14;
          ctx.fillStyle = `rgba(228, 60, 48, ${atkAlpha.toFixed(3)})`;
          ctx.fillRect(tileX, tileY, TILE_SIZE, TILE_SIZE);
        }

        const pieceOnTile = state.pieces.find((piece) =>
          isSamePosition(piece.position, currentPosition)
        );
        const isSelectedTile =
          pieceOnTile !== undefined && pieceOnTile.id === state.selectedPieceId;
        const isInspectedTile =
          pieceOnTile !== undefined && pieceOnTile.id === this.inspectedPieceId;

        if (isSelectedTile) {
          ctx.fillStyle = 'rgba(228, 174, 68, 0.25)';
          ctx.fillRect(tileX, tileY, TILE_SIZE, TILE_SIZE);
        } else if (isInspectedTile && pieceOnTile !== undefined) {
          const inspectAlpha = 0.14 + pulse * 0.08;
          ctx.fillStyle =
            pieceOnTile.side === 'player'
              ? `rgba(244, 212, 126, ${inspectAlpha.toFixed(3)})`
              : `rgba(255, 162, 128, ${inspectAlpha.toFixed(3)})`;
          ctx.fillRect(tileX, tileY, TILE_SIZE, TILE_SIZE);
        }

        ctx.strokeStyle = hasFloorTexture
          ? 'rgba(12, 16, 24, 0.52)'
          : 'rgba(38, 50, 68, 0.85)';
        ctx.lineWidth = 1;
        ctx.strokeRect(tileX + 0.5, tileY + 0.5, TILE_SIZE - 1, TILE_SIZE - 1);

        if (isMoveTile) {
          ctx.strokeStyle = `rgba(105, 195, 255, ${(0.7 + pulse * 0.28).toFixed(3)})`;
          ctx.lineWidth = 2;
          ctx.strokeRect(tileX + 2, tileY + 2, TILE_SIZE - 4, TILE_SIZE - 4);

          ctx.beginPath();
          ctx.arc(
            tileX + TILE_SIZE / 2,
            tileY + TILE_SIZE / 2,
            3.8 + pulse * 1.1,
            0,
            Math.PI * 2
          );
          ctx.fillStyle = 'rgba(176, 224, 255, 0.92)';
          ctx.fill();
        }

        if (isAttackTile) {
          ctx.strokeStyle = `rgba(255, 90, 82, ${(0.76 + pulse * 0.24).toFixed(3)})`;
          ctx.lineWidth = 2.4;
          ctx.strokeRect(tileX + 2, tileY + 2, TILE_SIZE - 4, TILE_SIZE - 4);
          this.drawAttackTargetCorners(tileX, tileY, pulse);
        }

        if (hasSelectionInDeployment && isPlayerDeploymentRow(row) && !isSelectedTile) {
          ctx.strokeStyle = 'rgba(124, 200, 255, 0.52)';
          ctx.lineWidth = 1.4;
          ctx.strokeRect(tileX + 2, tileY + 2, TILE_SIZE - 4, TILE_SIZE - 4);
        }

        if (hoveredTile !== null && hoveredTile.x === col && hoveredTile.y === row) {
          if (isAttackTile) {
            ctx.strokeStyle = '#ffb0a8';
          } else if (isMoveTile) {
            ctx.strokeStyle = '#a8d8ff';
          } else if (state.phase === 'deployment' && isPlayerDeploymentRow(row)) {
            ctx.strokeStyle = '#a8d8ff';
          } else {
            ctx.strokeStyle = 'rgba(245, 224, 175, 0.52)';
          }
          ctx.lineWidth = 2;
          ctx.strokeRect(tileX + 1.5, tileY + 1.5, TILE_SIZE - 3, TILE_SIZE - 3);
        }

        if (isSelectedTile) {
          ctx.strokeStyle = '#ffd970';
          ctx.lineWidth = 2.8;
          ctx.strokeRect(tileX + 2, tileY + 2, TILE_SIZE - 4, TILE_SIZE - 4);
        } else if (isInspectedTile && pieceOnTile !== undefined) {
          ctx.strokeStyle =
            pieceOnTile.side === 'player'
              ? `rgba(255, 228, 150, ${(0.72 + pulse * 0.2).toFixed(3)})`
              : `rgba(255, 182, 148, ${(0.72 + pulse * 0.2).toFixed(3)})`;
          ctx.lineWidth = 2.2;
          ctx.strokeRect(tileX + 2, tileY + 2, TILE_SIZE - 4, TILE_SIZE - 4);
        }

        ctx.font = '600 9.5px "Segoe UI", sans-serif';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';
        ctx.fillStyle = 'rgba(214, 206, 186, 0.36)';
        ctx.fillText(`${col},${row}`, tileX + 4, tileY + 3);
      }
    }
  }

  private drawAttackTargetCorners(tileX: number, tileY: number, pulse: number): void {
    const ctx = this.context;
    const inset = 5 - pulse * 1.2;
    const arm = 8.5;
    const left = tileX + inset;
    const right = tileX + TILE_SIZE - inset;
    const top = tileY + inset;
    const bottom = tileY + TILE_SIZE - inset;

    ctx.strokeStyle = '#ffc0b8';
    ctx.lineWidth = 2.1;

    ctx.beginPath();
    ctx.moveTo(left, top + arm);
    ctx.lineTo(left, top);
    ctx.lineTo(left + arm, top);

    ctx.moveTo(right - arm, top);
    ctx.lineTo(right, top);
    ctx.lineTo(right, top + arm);

    ctx.moveTo(left, bottom - arm);
    ctx.lineTo(left, bottom);
    ctx.lineTo(left + arm, bottom);

    ctx.moveTo(right - arm, bottom);
    ctx.lineTo(right, bottom);
    ctx.lineTo(right, bottom - arm);
    ctx.stroke();
  }

  private drawDeploymentZoneBorders(state: BattleState, timeSec: number): void {
    if (state.phase !== 'deployment') {
      return;
    }

    const ctx = this.context;
    const boardWidth = BATTLE_GRID_SIZE * TILE_SIZE;
    const pulse = 0.55 + 0.25 * Math.sin(timeSec * 3);

    const enemyZoneTop = HEADER_GUTTER;
    const enemyZoneHeight = 2 * TILE_SIZE;
    ctx.strokeStyle = 'rgba(229, 105, 98, 0.5)';
    ctx.lineWidth = 2;
    ctx.strokeRect(HEADER_GUTTER, enemyZoneTop, boardWidth, enemyZoneHeight);

    const playerZoneTop = HEADER_GUTTER + 6 * TILE_SIZE;
    const playerZoneHeight = 2 * TILE_SIZE;
    ctx.strokeStyle = `rgba(110, 190, 255, ${pulse.toFixed(3)})`;
    ctx.lineWidth = 2.2;
    ctx.strokeRect(HEADER_GUTTER, playerZoneTop, boardWidth, playerZoneHeight);
  }

  private drawEnemyAuraOutline(
    enemyAuraBounds: EnemyAuraBounds | null,
    timeSec: number
  ): void {
    if (enemyAuraBounds === null) {
      return;
    }

    const ctx = this.context;
    const auraX = HEADER_GUTTER + enemyAuraBounds.minCol * TILE_SIZE;
    const auraY = HEADER_GUTTER + enemyAuraBounds.minRow * TILE_SIZE;
    const auraWidth = (enemyAuraBounds.maxCol - enemyAuraBounds.minCol + 1) * TILE_SIZE;
    const auraHeight = (enemyAuraBounds.maxRow - enemyAuraBounds.minRow + 1) * TILE_SIZE;
    const pulse = 0.5 + 0.5 * Math.sin(timeSec * 3.4);

    ctx.save();
    ctx.strokeStyle = `rgba(225, 35, 86, ${(0.22 + pulse * 0.22).toFixed(3)})`;
    ctx.lineWidth = 6 + pulse * 2;
    ctx.strokeRect(auraX + 2.5, auraY + 2.5, auraWidth - 5, auraHeight - 5);

    ctx.setLineDash([8, 5]);
    ctx.lineDashOffset = -timeSec * 18;
    ctx.strokeStyle = `rgba(255, 77, 122, ${(0.75 + pulse * 0.25).toFixed(3)})`;
    ctx.lineWidth = 2.4;
    ctx.strokeRect(auraX + 2.5, auraY + 2.5, auraWidth - 5, auraHeight - 5);
    ctx.restore();
  }

  private drawHeroAuraOutline(auraBounds: AuraBounds | null, timeSec: number): void {
    if (auraBounds === null) {
      return;
    }

    const ctx = this.context;
    const auraX = HEADER_GUTTER + auraBounds.minCol * TILE_SIZE;
    const auraY = HEADER_GUTTER + auraBounds.minRow * TILE_SIZE;
    const auraWidth = (auraBounds.maxCol - auraBounds.minCol + 1) * TILE_SIZE;
    const auraHeight = (auraBounds.maxRow - auraBounds.minRow + 1) * TILE_SIZE;
    const pulse = 0.5 + 0.5 * Math.sin(timeSec * 2.8);

    ctx.save();
    ctx.strokeStyle = `rgba(232, 178, 72, ${(0.2 + pulse * 0.22).toFixed(3)})`;
    ctx.lineWidth = 5.5 + pulse * 2;
    ctx.strokeRect(auraX + 1.5, auraY + 1.5, auraWidth - 3, auraHeight - 3);

    ctx.strokeStyle = `rgba(250, 208, 108, ${(0.76 + pulse * 0.24).toFixed(3)})`;
    ctx.lineWidth = 2.4;
    ctx.strokeRect(auraX + 1.5, auraY + 1.5, auraWidth - 3, auraHeight - 3);
    ctx.restore();
  }

  private drawLastActionMarkers(state: BattleState): void {
    if (
      state.phase === 'deployment' ||
      state.lastAction === null ||
      state.selectedPieceId !== null
    ) {
      return;
    }

    const ctx = this.context;
    const action = state.lastAction;

    if (!isSamePosition(action.from, action.to)) {
      const fromX = HEADER_GUTTER + action.from.x * TILE_SIZE;
      const fromY = HEADER_GUTTER + action.from.y * TILE_SIZE;
      ctx.save();
      ctx.setLineDash([5, 4]);
      ctx.strokeStyle =
        action.side === 'enemy'
          ? 'rgba(255, 167, 38, 0.5)'
          : 'rgba(129, 212, 250, 0.42)';
      ctx.lineWidth = 1.8;
      ctx.strokeRect(fromX + 3, fromY + 3, TILE_SIZE - 6, TILE_SIZE - 6);
      ctx.restore();
    }

    const toX = HEADER_GUTTER + action.to.x * TILE_SIZE;
    const toY = HEADER_GUTTER + action.to.y * TILE_SIZE;
    ctx.strokeStyle =
      action.side === 'enemy'
        ? 'rgba(255, 183, 77, 0.7)'
        : 'rgba(129, 212, 250, 0.6)';
    ctx.lineWidth = 1.8;
    ctx.strokeRect(toX + 3, toY + 3, TILE_SIZE - 6, TILE_SIZE - 6);

    if (action.attackedPosition !== null) {
      const targetX = HEADER_GUTTER + action.attackedPosition.x * TILE_SIZE;
      const targetY = HEADER_GUTTER + action.attackedPosition.y * TILE_SIZE;
      ctx.strokeStyle = 'rgba(255, 82, 82, 0.72)';
      ctx.lineWidth = 1.8;
      ctx.strokeRect(targetX + 3, targetY + 3, TILE_SIZE - 6, TILE_SIZE - 6);
    }
  }

  private drawDyingGhost(ghost: DyingPieceGhost, nowMs: number): void {
    const ctx = this.context;
    const tileX = HEADER_GUTTER + ghost.piece.position.x * TILE_SIZE;
    const tileY = HEADER_GUTTER + ghost.piece.position.y * TILE_SIZE;
    const fadeProgress =
      nowMs <= ghost.visibleUntilMs
        ? 0
        : Math.min(
            1,
            (nowMs - ghost.visibleUntilMs) /
              Math.max(1, ghost.fadeEndMs - ghost.visibleUntilMs)
          );

    const alpha = 1 - fadeProgress;
    if (alpha <= 0.02) {
      return;
    }

    const footX = tileX + TILE_SIZE / 2;
    const footY = tileY + TILE_SIZE - 15 + fadeProgress * 5;
    const spriteSize = TILE_SIZE * 0.84 * (1 - fadeProgress * 0.14);

    ctx.save();
    ctx.globalAlpha = alpha;
    this.drawGroundShadow(footX, footY, 18 * (1 - fadeProgress * 0.25), 'enemy' === ghost.piece.side ? 'enemy' : 'player', false, false);
    this.drawUnitModelAt(
      ghost.assetKey,
      footX,
      footY,
      spriteSize,
      ghost.piece.side === 'enemy',
      nowMs / 1000,
      'idle',
      0,
      {
        scaleX: 1,
        scaleY: 1 - fadeProgress * 0.15,
        rotationRad: 0,
      },
      fadeProgress > 0 ? 0.65 : 0,
      0
    );
    ctx.restore();
  }

  private drawPiece(
    piece: BoardPiece,
    anim: EvaluatedPieceAnimationState,
    isSelected: boolean,
    isInspected: boolean,
    isBlocked: boolean,
    isAttackTarget: boolean,
    timeSec: number
  ): void {
    const ctx = this.context;
    const tileX = HEADER_GUTTER + anim.renderGridX * TILE_SIZE;
    const tileY = HEADER_GUTTER + anim.renderGridY * TILE_SIZE;
    const assetKey = getUnitAssetKeyForPiece(piece);
    const animConfig = assetManager.getUnitAnimationConfig(assetKey, anim.clip);
    const phaseSeed = hashStringPhase(piece.id);
    const pose = evaluateProceduralPose(animConfig, anim.clip, timeSec, phaseSeed, {
      clipProgress01: anim.clipProgress01,
      lungeDirX: anim.lungeDirX,
      lungeDirY: anim.lungeDirY,
      isRangedAttack: anim.isRangedAttack,
      tileSize: TILE_SIZE,
    });

    const footX = tileX + TILE_SIZE / 2 + pose.offsetX;
    const footY = tileY + TILE_SIZE - 15 + pose.offsetY;
    const baseSpriteSize = piece.kind === 'hero' ? TILE_SIZE * 0.88 : TILE_SIZE * 0.82;

    this.drawGroundShadow(
      tileX + TILE_SIZE / 2 + pose.offsetX * 0.7,
      tileY + TILE_SIZE - 14,
      (piece.kind === 'hero' ? 20 : 17.5) * pose.shadowScale,
      piece.side,
      isSelected || isInspected,
      isAttackTarget
    );

    ctx.save();
    if (isBlocked) {
      ctx.globalAlpha = 0.5;
    }

    this.drawUnitModelAt(
      assetKey,
      footX,
      footY,
      baseSpriteSize,
      piece.side === 'enemy',
      timeSec,
      anim.clip,
      anim.clipProgress01,
      pose,
      anim.damageFlashAlpha,
      anim.healFlashAlpha
    );
    ctx.restore();

    this.drawPieceCodeTag(tileX, tileY, piece, isSelected);

    if (piece.activeAuraHeroId !== null) {
      this.drawAuraBuffDiamond(tileX + TILE_SIZE - 10, tileY + 25, '#ffd54f');
    } else if (piece.activeEnemyAuraDmgBonus > 0) {
      this.drawAuraBuffDiamond(tileX + TILE_SIZE - 10, tileY + 25, '#ff4d79');
    }

    if (isBlocked) {
      this.drawAntiSpamLockBadge(tileX + TILE_SIZE - 11, tileY + 11);
    }

    this.drawHealthBar(tileX, tileY, piece);
  }

  private drawGroundShadow(
    centerX: number,
    centerY: number,
    radiusX: number,
    side: 'player' | 'enemy',
    isSelected: boolean,
    isAttackTarget: boolean
  ): void {
    const ctx = this.context;
    const radiusY = radiusX * 0.42;

    ctx.save();
    ctx.beginPath();
    ctx.ellipse(centerX, centerY, radiusX, radiusY, 0, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(4, 6, 10, 0.58)';
    ctx.fill();

    ctx.beginPath();
    ctx.ellipse(centerX, centerY, radiusX + 2.5, radiusY + 1.4, 0, 0, Math.PI * 2);
    if (isSelected) {
      ctx.strokeStyle = 'rgba(255, 217, 102, 0.92)';
      ctx.lineWidth = 2;
    } else if (isAttackTarget) {
      ctx.strokeStyle = 'rgba(255, 88, 82, 0.92)';
      ctx.lineWidth = 2;
    } else if (side === 'player') {
      ctx.strokeStyle = 'rgba(116, 192, 255, 0.46)';
      ctx.lineWidth = 1.4;
    } else {
      ctx.strokeStyle = 'rgba(240, 88, 88, 0.48)';
      ctx.lineWidth = 1.4;
    }
    ctx.stroke();
    ctx.restore();
  }

  private drawUnitModelAt(
    assetKey: UnitAssetKey,
    footX: number,
    footY: number,
    spriteSize: number,
    flipHorizontal: boolean,
    timeSec: number,
    clip: 'idle' | 'walk' | 'attack',
    clipProgress01: number,
    pose: {
      readonly scaleX: number;
      readonly scaleY: number;
      readonly rotationRad: number;
    },
    damageFlashAlpha: number,
    healFlashAlpha: number
  ): void {
    const ctx = this.context;
    const drawable = assetManager.getDrawable(assetKey);
    const config = assetManager.getUnitAnimationConfig(assetKey, clip);

    ctx.save();
    ctx.translate(footX, footY + 3);
    ctx.rotate(pose.rotationRad);
    ctx.scale((flipHorizontal ? -1 : 1) * pose.scaleX, pose.scaleY);

    if (drawable !== null) {
      const frame = evaluateSpriteSheetFrame(
        config,
        drawable.width,
        drawable.height,
        timeSec,
        clip,
        clipProgress01
      );
      ctx.drawImage(
        drawable.source,
        frame.sx,
        frame.sy,
        frame.sw,
        frame.sh,
        -spriteSize / 2,
        -spriteSize,
        spriteSize,
        spriteSize
      );
    } else {
      drawStylizedUnitFallback(ctx, assetKey, 0, -spriteSize * 0.48, spriteSize * 0.85);
    }

    if (damageFlashAlpha > 0.01) {
      const grad = ctx.createRadialGradient(
        0,
        -spriteSize * 0.48,
        2,
        0,
        -spriteSize * 0.48,
        spriteSize * 0.5
      );
      grad.addColorStop(0, `rgba(255, 235, 230, ${(damageFlashAlpha * 0.85).toFixed(3)})`);
      grad.addColorStop(0.55, `rgba(255, 68, 56, ${(damageFlashAlpha * 0.65).toFixed(3)})`);
      grad.addColorStop(1, 'rgba(255, 45, 45, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(0, -spriteSize * 0.48, spriteSize * 0.5, 0, Math.PI * 2);
      ctx.fill();
    }

    if (healFlashAlpha > 0.01) {
      const grad = ctx.createRadialGradient(
        0,
        -spriteSize * 0.45,
        2,
        0,
        -spriteSize * 0.45,
        spriteSize * 0.52
      );
      grad.addColorStop(0, `rgba(210, 255, 226, ${(healFlashAlpha * 0.72).toFixed(3)})`);
      grad.addColorStop(0.6, `rgba(46, 214, 118, ${(healFlashAlpha * 0.48).toFixed(3)})`);
      grad.addColorStop(1, 'rgba(46, 214, 118, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(0, -spriteSize * 0.45, spriteSize * 0.52, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }

  private drawPieceCodeTag(
    tileX: number,
    tileY: number,
    piece: BoardPiece,
    isSelected: boolean
  ): void {
    const ctx = this.context;
    const text = piece.label;
    ctx.save();
    ctx.font = '800 10px "Segoe UI", sans-serif';
    const textWidth = ctx.measureText(text).width;
    const pillW = Math.max(20, Math.ceil(textWidth + 9));
    const pillH = 14;
    const pillX = tileX + 4;
    const pillY = tileY + TILE_SIZE - 29;

    ctx.fillStyle =
      piece.side === 'player' ? 'rgba(13, 22, 36, 0.88)' : 'rgba(38, 13, 18, 0.88)';
    ctx.beginPath();
    ctx.roundRect(pillX, pillY, pillW, pillH, 4);
    ctx.fill();

    ctx.strokeStyle = isSelected
      ? '#ffd970'
      : piece.kind === 'hero'
        ? piece.side === 'player'
          ? '#e0ae48'
          : '#ff6e66'
        : piece.side === 'player'
          ? '#6eb8ff'
          : '#e57368';
    ctx.lineWidth = 1.2;
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle =
      piece.kind === 'hero' && piece.side === 'player' ? '#ffe599' : '#f5f7fc';
    ctx.fillText(text, pillX + pillW / 2, pillY + pillH / 2 + 0.5);
    ctx.restore();
  }

  private drawProjectile(projectile: ActiveProjectileEffect, nowMs: number): void {
    const ctx = this.context;
    const t = Math.max(
      0,
      Math.min(1, (nowMs - projectile.startMs) / Math.max(1, projectile.durationMs))
    );

    const startX = HEADER_GUTTER + projectile.from.x * TILE_SIZE + TILE_SIZE / 2;
    const startY = HEADER_GUTTER + projectile.from.y * TILE_SIZE + TILE_SIZE * 0.42;
    const endX = HEADER_GUTTER + projectile.to.x * TILE_SIZE + TILE_SIZE / 2;
    const endY = HEADER_GUTTER + projectile.to.y * TILE_SIZE + TILE_SIZE * 0.44;

    const arcLift = projectile.style === 'arrow' ? Math.sin(t * Math.PI) * 14 : Math.sin(t * Math.PI) * 6;
    const curX = startX + (endX - startX) * t;
    const curY = startY + (endY - startY) * t - arcLift;
    const angle = Math.atan2(endY - startY, endX - startX);

    ctx.save();

    if (projectile.style === 'arrow') {
      const tailX = curX - Math.cos(angle) * 20;
      const tailY = curY - Math.sin(angle) * 20;
      const trailGrad = ctx.createLinearGradient(tailX, tailY, curX, curY);
      trailGrad.addColorStop(0, 'rgba(130, 238, 168, 0)');
      trailGrad.addColorStop(1, 'rgba(246, 212, 118, 0.85)');
      ctx.strokeStyle = trailGrad;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(tailX, tailY);
      ctx.lineTo(curX, curY);
      ctx.stroke();

      ctx.translate(curX, curY);
      ctx.rotate(angle);

      ctx.strokeStyle = '#d9a441';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(-15, 0);
      ctx.lineTo(7, 0);
      ctx.stroke();

      ctx.fillStyle = '#eef6ff';
      ctx.beginPath();
      ctx.moveTo(11, 0);
      ctx.lineTo(3, -3.6);
      ctx.lineTo(5, 0);
      ctx.lineTo(3, 3.6);
      ctx.closePath();
      ctx.fill();

      ctx.strokeStyle = '#5ee295';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(-15, 0);
      ctx.lineTo(-19, -3.5);
      ctx.moveTo(-15, 0);
      ctx.lineTo(-19, 3.5);
      ctx.stroke();
    } else if (projectile.style === 'nature_orb') {
      for (let i = 1; i <= 3; i += 1) {
        const backT = Math.max(0, t - i * 0.08);
        const bx = startX + (endX - startX) * backT;
        const by = startY + (endY - startY) * backT - Math.sin(backT * Math.PI) * 6;
        ctx.beginPath();
        ctx.arc(bx, by, 5 - i * 1.1, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(82, 238, 148, ${(0.45 - i * 0.1).toFixed(2)})`;
        ctx.fill();
      }

      const orbGrad = ctx.createRadialGradient(curX, curY, 1, curX, curY, 11);
      orbGrad.addColorStop(0, '#f2fff6');
      orbGrad.addColorStop(0.45, '#4ef092');
      orbGrad.addColorStop(1, 'rgba(26, 168, 88, 0)');
      ctx.fillStyle = orbGrad;
      ctx.beginPath();
      ctx.arc(curX, curY, 11, 0, Math.PI * 2);
      ctx.fill();
    } else {
      for (let i = 1; i <= 3; i += 1) {
        const backT = Math.max(0, t - i * 0.08);
        const bx = startX + (endX - startX) * backT;
        const by = startY + (endY - startY) * backT - Math.sin(backT * Math.PI) * 6;
        ctx.beginPath();
        ctx.arc(bx, by, 6 - i * 1.2, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(235, 38, 86, ${(0.5 - i * 0.11).toFixed(2)})`;
        ctx.fill();
      }

      const boltGrad = ctx.createRadialGradient(curX, curY, 1, curX, curY, 13);
      boltGrad.addColorStop(0, '#fff0d6');
      boltGrad.addColorStop(0.4, '#ff3d6e');
      boltGrad.addColorStop(0.75, '#9e0e35');
      boltGrad.addColorStop(1, 'rgba(120, 10, 35, 0)');
      ctx.fillStyle = boltGrad;
      ctx.beginPath();
      ctx.arc(curX, curY, 13, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }

  private drawImpactBurst(burst: ImpactBurstEffect, nowMs: number): void {
    const ctx = this.context;
    const t = Math.max(
      0,
      Math.min(1, (nowMs - burst.startMs) / Math.max(1, burst.durationMs))
    );
    const centerX = HEADER_GUTTER + burst.tile.x * TILE_SIZE + TILE_SIZE / 2;
    const centerY = HEADER_GUTTER + burst.tile.y * TILE_SIZE + TILE_SIZE * 0.44;
    const alpha = 1 - t;

    ctx.save();
    if (burst.kind === 'heal') {
      ctx.strokeStyle = `rgba(94, 242, 152, ${(alpha * 0.85).toFixed(3)})`;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.arc(centerX, centerY + 6, 10 + t * 18, 0, Math.PI * 2);
      ctx.stroke();
    } else {
      ctx.strokeStyle = `rgba(255, 214, 150, ${(alpha * 0.9).toFixed(3)})`;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(centerX, centerY, 6 + t * 20, 0, Math.PI * 2);
      ctx.stroke();

      const slashSpan = 8 + t * 14;
      ctx.strokeStyle = `rgba(255, 96, 84, ${(alpha * 0.95).toFixed(3)})`;
      ctx.lineWidth = 2.8;
      ctx.beginPath();
      ctx.moveTo(centerX - slashSpan, centerY - slashSpan * 0.75);
      ctx.lineTo(centerX + slashSpan, centerY + slashSpan * 0.75);
      ctx.moveTo(centerX + slashSpan * 0.7, centerY - slashSpan * 0.85);
      ctx.lineTo(centerX - slashSpan * 0.7, centerY + slashSpan * 0.85);
      ctx.stroke();
    }
    ctx.restore();
  }

  private drawFloatingCombatText(item: FloatingCombatText, nowMs: number): void {
    const ctx = this.context;
    const t = Math.max(
      0,
      Math.min(1, (nowMs - item.startMs) / Math.max(1, item.durationMs))
    );
    const fadeAlpha = t < 0.7 ? 1 : 1 - (t - 0.7) / 0.3;
    const popScale = t < 0.16 ? 0.82 + (t / 0.16) * 0.3 : 1.12 - Math.min(0.12, (t - 0.16) * 0.25);

    const x = HEADER_GUTTER + item.tile.x * TILE_SIZE + TILE_SIZE / 2;
    const y =
      HEADER_GUTTER +
      item.tile.y * TILE_SIZE +
      16 -
      item.stackOffset -
      t * 24;

    ctx.save();
    ctx.globalAlpha = Math.max(0, fadeAlpha);
    ctx.translate(x, y);
    ctx.scale(popScale, popScale);
    ctx.font = '900 15px Georgia, "Segoe UI", serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineWidth = 4;
    ctx.lineJoin = 'round';

    if (item.kind === 'heal') {
      ctx.strokeStyle = '#071a10';
      ctx.strokeText(item.text, 0, 0);
      ctx.fillStyle = '#5ef29a';
      ctx.fillText(item.text, 0, 0);
    } else {
      ctx.strokeStyle = '#1c0608';
      ctx.strokeText(item.text, 0, 0);
      ctx.fillStyle = '#ff6359';
      ctx.fillText(item.text, 0, 0);
    }
    ctx.restore();
  }

  private drawAuraBuffDiamond(centerX: number, centerY: number, fillColor: string): void {
    const ctx = this.context;
    const radius = 4.6;
    ctx.beginPath();
    ctx.moveTo(centerX, centerY - radius);
    ctx.lineTo(centerX + radius, centerY);
    ctx.lineTo(centerX, centerY + radius);
    ctx.lineTo(centerX - radius, centerY);
    ctx.closePath();
    ctx.fillStyle = fillColor;
    ctx.fill();
    ctx.lineWidth = 1.2;
    ctx.strokeStyle = '#0d1017';
    ctx.stroke();
  }

  private drawAntiSpamLockBadge(centerX: number, centerY: number): void {
    const ctx = this.context;

    ctx.beginPath();
    ctx.arc(centerX, centerY, 8.5, 0, Math.PI * 2);
    ctx.fillStyle = '#10141f';
    ctx.fill();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = '#ffb74d';
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(centerX, centerY - 1.5, 2.8, Math.PI, 0);
    ctx.lineWidth = 1.6;
    ctx.strokeStyle = '#ffe082';
    ctx.stroke();

    ctx.fillStyle = '#ffe082';
    ctx.fillRect(centerX - 3.8, centerY - 1, 7.6, 5.4);

    ctx.fillStyle = '#10141f';
    ctx.fillRect(centerX - 0.8, centerY + 0.8, 1.6, 2.4);
  }

  private drawHealthBar(tileX: number, tileY: number, piece: BoardPiece): void {
    const ctx = this.context;
    const barMarginX = 5;
    const barWidth = TILE_SIZE - barMarginX * 2;
    const barHeight = 10;
    const barX = tileX + barMarginX;
    const barY = tileY + TILE_SIZE - barHeight - 3;

    const hpRatio =
      piece.maxHp > 0 ? Math.max(0, Math.min(1, piece.currentHp / piece.maxHp)) : 0;

    ctx.fillStyle = 'rgba(9, 12, 18, 0.92)';
    ctx.fillRect(barX, barY, barWidth, barHeight);

    const fillW = Math.round((barWidth - 2) * hpRatio);
    if (fillW > 0) {
      const grad = ctx.createLinearGradient(barX, barY, barX, barY + barHeight);
      if (piece.side === 'player') {
        grad.addColorStop(0, '#44db84');
        grad.addColorStop(1, '#1e8f4d');
      } else {
        grad.addColorStop(0, '#ff6b5e');
        grad.addColorStop(1, '#b82a20');
      }
      ctx.fillStyle = grad;
      ctx.fillRect(barX + 1, barY + 1, fillW, barHeight - 2);
    }

    ctx.strokeStyle =
      piece.activeAuraHeroId === 'bastion'
        ? '#e8b954'
        : piece.kind === 'hero'
          ? piece.side === 'player'
            ? '#c99b3b'
            : '#c74646'
          : '#384963';
    ctx.lineWidth = 1;
    ctx.strokeRect(barX + 0.5, barY + 0.5, barWidth - 1, barHeight - 1);

    ctx.font = '700 8.8px "Segoe UI", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#f7f9fd';
    ctx.fillText(
      `${piece.currentHp}/${piece.maxHp}`,
      barX + barWidth / 2,
      barY + barHeight / 2 + 0.3
    );
  }
}
