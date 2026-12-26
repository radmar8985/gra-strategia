import { isSamePosition } from '../core/battle';
import { FloorRunState, GridPosition, MapTile, UnitType } from '../core/types';
import {
  FLOOR_MAP_HEIGHT,
  FLOOR_MAP_WIDTH,
  UNIT_DEFINITIONS,
} from '../data';
import {
  evaluateProceduralPose,
  evaluateSpriteSheetFrame,
  FloatingCombatText,
  hashStringPhase,
  MapHeroAnimationDirector,
} from './animator';
import {
  assetManager,
  drawStylizedUnitFallback,
  getUnitAssetKeyForHero,
  getUnitAssetKeyForUnitType,
} from './assets';

const TILE_SIZE = 80;
const CANVAS_LOGICAL_WIDTH = FLOOR_MAP_WIDTH * TILE_SIZE;
const CANVAS_LOGICAL_HEIGHT = FLOOR_MAP_HEIGHT * TILE_SIZE;

export interface FloorMapRenderOptions {
  readonly hoveredTile: GridPosition | null;
  readonly previewPath: readonly GridPosition[] | null;
  readonly activeWalkPath: readonly GridPosition[] | null;
  readonly isWalking: boolean;
}

export interface MapTileClientBox {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
  readonly width: number;
  readonly height: number;
}

const DEFAULT_RENDER_OPTIONS: FloorMapRenderOptions = {
  hoveredTile: null,
  previewPath: null,
  activeWalkPath: null,
  isWalking: false,
};

export class FloorMapCanvasRenderer {
  private readonly canvas: HTMLCanvasElement;
  private readonly context: CanvasRenderingContext2D;
  private readonly heroAnimator = new MapHeroAnimationDirector();
  private readonly unsubscribeAssets: () => void;
  private currentState: FloorRunState | null = null;
  private currentOptions: FloorMapRenderOptions = DEFAULT_RENDER_OPTIONS;
  private rafId: number | null = null;
  private destroyed = false;
  private resolutionLocked = false;
  private lastBackingWidth = 0;
  private lastBackingHeight = 0;
  private lastDisplayWidth = 0;
  private lastDisplayHeight = 0;

  public constructor(canvas: HTMLCanvasElement) {
    const renderingContext = canvas.getContext('2d');
    if (renderingContext === null) {
      throw new Error('Nie udało się zainicjalizować kontekstu Canvas 2D dla mapy piętra.');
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
    this.currentState = null;
  }

  public recordHeroStep(
    from: GridPosition,
    to: GridPosition,
    durationMs: number
  ): void {
    this.heroAnimator.recordStep(from, to, durationMs, performance.now());
  }

  public syncHeroInstant(position: GridPosition): void {
    this.heroAnimator.syncHeroPosition(position);
  }

  public addMapPickupPopup(
    tile: GridPosition,
    text: string,
    kind: 'gold' | 'recruit'
  ): void {
    this.heroAnimator.addPickupPopup(tile, text, kind, performance.now());
  }

  public configureCanvasResolution(force = false): void {
    if (this.resolutionLocked && !force) {
      return;
    }

    const parent = this.canvas.parentElement;
    const parentWidth = parent !== null ? parent.clientWidth : 0;
    const parentHeight = parent !== null ? parent.clientHeight : 0;

    const maxBoardWidth =
      parentWidth > 240
        ? parentWidth - 4
        : Math.max(480, window.innerWidth - 318);
    const maxBoardHeight =
      parentHeight > 180
        ? parentHeight - 4
        : Math.max(320, window.innerHeight - 72);

    const widthRatio = maxBoardWidth / CANVAS_LOGICAL_WIDTH;
    const heightRatio = maxBoardHeight / CANVAS_LOGICAL_HEIGHT;
    const displayScale = Math.max(0.45, Math.min(widthRatio, heightRatio));

    const displayWidth = Math.floor(CANVAS_LOGICAL_WIDTH * displayScale);
    const displayHeight = Math.floor(CANVAS_LOGICAL_HEIGHT * displayScale);

    const deviceScale = window.devicePixelRatio || 1;
    const backingScale = (displayWidth / CANVAS_LOGICAL_WIDTH) * deviceScale;
    const targetWidth = Math.round(CANVAS_LOGICAL_WIDTH * backingScale);
    const targetHeight = Math.round(CANVAS_LOGICAL_HEIGHT * backingScale);

    if (parentWidth > 240 && parentHeight > 180) {
      this.resolutionLocked = true;
    }

    if (
      !force &&
      targetWidth === this.lastBackingWidth &&
      targetHeight === this.lastBackingHeight &&
      displayWidth === this.lastDisplayWidth &&
      displayHeight === this.lastDisplayHeight
    ) {
      return;
    }

    this.lastBackingWidth = targetWidth;
    this.lastBackingHeight = targetHeight;
    this.lastDisplayWidth = displayWidth;
    this.lastDisplayHeight = displayHeight;

    this.canvas.width = targetWidth;
    this.canvas.height = targetHeight;
    this.canvas.style.width = `${displayWidth}px`;
    this.canvas.style.height = `${displayHeight}px`;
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

    const scaleX = CANVAS_LOGICAL_WIDTH / bounds.width;
    const scaleY = CANVAS_LOGICAL_HEIGHT / bounds.height;
    const gridPixelX = (clientX - bounds.left) * scaleX;
    const gridPixelY = (clientY - bounds.top) * scaleY;

    if (gridPixelX < 0 || gridPixelY < 0) {
      return null;
    }

    const x = Math.floor(gridPixelX / TILE_SIZE);
    const y = Math.floor(gridPixelY / TILE_SIZE);

    if (x < 0 || x >= FLOOR_MAP_WIDTH || y < 0 || y >= FLOOR_MAP_HEIGHT) {
      return null;
    }

    return { x, y };
  }

  public getTileClientBox(position: GridPosition): MapTileClientBox | null {
    const bounds = this.canvas.getBoundingClientRect();
    if (bounds.width <= 0 || bounds.height <= 0) {
      return null;
    }

    const tileDisplayW = bounds.width / FLOOR_MAP_WIDTH;
    const tileDisplayH = bounds.height / FLOOR_MAP_HEIGHT;
    const left = bounds.left + position.x * tileDisplayW;
    const top = bounds.top + position.y * tileDisplayH;

    return {
      left,
      top,
      right: left + tileDisplayW,
      bottom: top + tileDisplayH,
      width: tileDisplayW,
      height: tileDisplayH,
    };
  }

  public render(state: FloorRunState, options: FloorMapRenderOptions): void {
    if (this.currentState === null) {
      this.heroAnimator.syncHeroPosition(state.heroPosition);
    }
    this.currentState = state;
    this.currentOptions = options;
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
    if (!this.resolutionLocked && this.canvas.offsetParent !== null) {
      this.configureCanvasResolution(false);
    }

    const ctx = this.context;
    const options = this.currentOptions;
    const timeSec = nowMs / 1000;

    ctx.clearRect(0, 0, CANVAS_LOGICAL_WIDTH, CANVAS_LOGICAL_HEIGHT);
    ctx.fillStyle = '#0e1218';
    ctx.fillRect(0, 0, CANVAS_LOGICAL_WIDTH, CANVAS_LOGICAL_HEIGHT);

    this.drawTerrainLayer(state);

    const activePath = options.isWalking ? options.activeWalkPath : options.previewPath;

    for (let row = 0; row < state.height; row += 1) {
      for (let col = 0; col < state.width; col += 1) {
        const tile = state.tiles[row]?.[col];
        if (tile !== undefined) {
          this.drawBaseTileOverlay(tile, state.heroPosition, timeSec);
        }
      }
    }

    this.drawPathOverlay(state, activePath, options, timeSec);

    const heroEval = this.heroAnimator.evaluateHero(state.heroPosition, nowMs);
    this.drawPathRouteLine(heroEval.gridX, heroEval.gridY, activePath, timeSec);

    const heroSortRow = Math.max(0, Math.min(state.height - 1, Math.round(heroEval.gridY)));
    for (let row = 0; row < state.height; row += 1) {
      for (let col = 0; col < state.width; col += 1) {
        const tile = state.tiles[row]?.[col];
        if (tile !== undefined) {
          this.drawTileObject(tile, state.heroPosition, timeSec);
        }
      }

      if (heroSortRow === row) {
        this.drawPlayerHero(state, heroEval, timeSec);
      }
    }

    for (const popup of this.heroAnimator.getActivePopups(nowMs)) {
      this.drawFloatingPopup(popup, nowMs);
    }

    this.drawMapVignette();
  }

  private drawTerrainLayer(state: FloorRunState): void {
    const ctx = this.context;
    const boardWidth = state.width * TILE_SIZE;
    const boardHeight = state.height * TILE_SIZE;
    const terrainAsset = assetManager.getDrawable('map_terrain');

    if (terrainAsset !== null) {
      ctx.save();
      const patchSize = TILE_SIZE * 4;
      for (let py = 0; py < boardHeight; py += patchSize) {
        for (let px = 0; px < boardWidth; px += patchSize) {
          ctx.drawImage(terrainAsset.source, px, py, patchSize, patchSize);
        }
      }
      ctx.fillStyle = 'rgba(9, 13, 17, 0.12)';
      ctx.fillRect(0, 0, boardWidth, boardHeight);
      ctx.restore();
      return;
    }

    for (let row = 0; row < state.height; row += 1) {
      for (let col = 0; col < state.width; col += 1) {
        const tileX = col * TILE_SIZE;
        const tileY = row * TILE_SIZE;
        const isLight = (row + col) % 2 === 0;
        const grad = ctx.createLinearGradient(
          tileX,
          tileY,
          tileX + TILE_SIZE,
          tileY + TILE_SIZE
        );
        if (isLight) {
          grad.addColorStop(0, '#323f2b');
          grad.addColorStop(1, '#252f20');
        } else {
          grad.addColorStop(0, '#293524');
          grad.addColorStop(1, '#1e271b');
        }
        ctx.fillStyle = grad;
        ctx.fillRect(tileX, tileY, TILE_SIZE, TILE_SIZE);
      }
    }
  }

  private drawMapVignette(): void {
    const ctx = this.context;
    const cx = CANVAS_LOGICAL_WIDTH / 2;
    const cy = CANVAS_LOGICAL_HEIGHT / 2;
    const radius = Math.max(CANVAS_LOGICAL_WIDTH, CANVAS_LOGICAL_HEIGHT) * 0.68;

    const vignette = ctx.createRadialGradient(cx, cy, radius * 0.56, cx, cy, radius);
    vignette.addColorStop(0, 'rgba(0, 0, 0, 0)');
    vignette.addColorStop(0.8, 'rgba(7, 10, 15, 0.12)');
    vignette.addColorStop(1, 'rgba(5, 7, 11, 0.42)');
    ctx.fillStyle = vignette;
    ctx.fillRect(0, 0, CANVAS_LOGICAL_WIDTH, CANVAS_LOGICAL_HEIGHT);
  }

  private drawBaseTileOverlay(
    tile: MapTile,
    heroPosition: GridPosition,
    timeSec: number
  ): void {
    const ctx = this.context;
    const tileX = tile.position.x * TILE_SIZE;
    const tileY = tile.position.y * TILE_SIZE;
    const isLightTile = (tile.position.x + tile.position.y) % 2 === 0;
    const isHeroHere = isSamePosition(tile.position, heroPosition);

    if (tile.kind === 'mountain') {
      ctx.fillStyle = 'rgba(10, 14, 19, 0.18)';
      ctx.fillRect(tileX, tileY, TILE_SIZE, TILE_SIZE);
      ctx.strokeStyle = 'rgba(18, 24, 32, 0.28)';
      ctx.lineWidth = 1;
      ctx.strokeRect(tileX + 0.5, tileY + 0.5, TILE_SIZE - 1, TILE_SIZE - 1);
      return;
    }

    ctx.fillStyle = isLightTile
      ? 'rgba(248, 232, 190, 0.03)'
      : 'rgba(10, 14, 20, 0.08)';
    ctx.fillRect(tileX, tileY, TILE_SIZE, TILE_SIZE);

    if (tile.kind === 'start' && !isHeroHere) {
      this.drawStartRuneRing(tileX, tileY, timeSec);
    } else if (tile.kind === 'gold' && !isHeroHere) {
      const glow = 0.16 + 0.07 * Math.sin(timeSec * 3.1 + tile.position.x);
      const grad = ctx.createRadialGradient(
        tileX + TILE_SIZE / 2,
        tileY + TILE_SIZE * 0.5,
        4,
        tileX + TILE_SIZE / 2,
        tileY + TILE_SIZE * 0.5,
        TILE_SIZE * 0.54
      );
      grad.addColorStop(0, `rgba(255, 214, 96, ${(glow * 1.5).toFixed(3)})`);
      grad.addColorStop(1, 'rgba(212, 155, 53, 0)');
      ctx.fillStyle = grad;
      ctx.fillRect(tileX, tileY, TILE_SIZE, TILE_SIZE);
    } else if (tile.kind === 'spawner' && tile.spawnerUnitType !== null && !isHeroHere) {
      const grad = ctx.createRadialGradient(
        tileX + TILE_SIZE / 2,
        tileY + TILE_SIZE * 0.52,
        4,
        tileX + TILE_SIZE / 2,
        tileY + TILE_SIZE * 0.52,
        TILE_SIZE * 0.52
      );
      grad.addColorStop(0, this.getSpawnerGlowColor(tile.spawnerUnitType));
      grad.addColorStop(1, 'rgba(15, 20, 32, 0)');
      ctx.fillStyle = grad;
      ctx.fillRect(tileX, tileY, TILE_SIZE, TILE_SIZE);
    } else if (tile.kind === 'boss' && !isHeroHere) {
      const bossPulse = 0.2 + 0.09 * Math.sin(timeSec * 3.2);
      const grad = ctx.createRadialGradient(
        tileX + TILE_SIZE / 2,
        tileY + TILE_SIZE * 0.48,
        6,
        tileX + TILE_SIZE / 2,
        tileY + TILE_SIZE * 0.48,
        TILE_SIZE * 0.62
      );
      grad.addColorStop(0, `rgba(235, 48, 72, ${(bossPulse * 1.4).toFixed(3)})`);
      grad.addColorStop(1, 'rgba(120, 16, 28, 0)');
      ctx.fillStyle = grad;
      ctx.fillRect(tileX, tileY, TILE_SIZE, TILE_SIZE);
    }

    ctx.strokeStyle = 'rgba(22, 28, 36, 0.32)';
    ctx.lineWidth = 1;
    ctx.strokeRect(tileX + 0.5, tileY + 0.5, TILE_SIZE - 1, TILE_SIZE - 1);

    if (isHeroHere && !this.currentOptions.isWalking) {
      ctx.fillStyle = 'rgba(228, 184, 88, 0.08)';
      ctx.fillRect(tileX + 1, tileY + 1, TILE_SIZE - 2, TILE_SIZE - 2);
      ctx.strokeStyle = 'rgba(228, 184, 88, 0.62)';
      ctx.lineWidth = 1.6;
      ctx.strokeRect(tileX + 1.5, tileY + 1.5, TILE_SIZE - 3, TILE_SIZE - 3);
    }
  }

  private getSpawnerGlowColor(unitType: UnitType): string {
    if (unitType === 'dwarf') {
      return 'rgba(84, 158, 238, 0.26)';
    }
    if (unitType === 'elf') {
      return 'rgba(82, 206, 126, 0.25)';
    }
    return 'rgba(174, 98, 235, 0.28)';
  }

  private drawStartRuneRing(tileX: number, tileY: number, timeSec: number): void {
    const ctx = this.context;
    const centerX = tileX + TILE_SIZE / 2;
    const centerY = tileY + TILE_SIZE / 2;

    ctx.save();
    ctx.setLineDash([6, 4]);
    ctx.lineDashOffset = -timeSec * 8;
    ctx.beginPath();
    ctx.arc(centerX, centerY, 18, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(214, 178, 102, 0.36)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.restore();
  }

  private drawPathOverlay(
    state: FloorRunState,
    activePath: readonly GridPosition[] | null,
    options: FloorMapRenderOptions,
    timeSec: number
  ): void {
    const ctx = this.context;
    const pulse = 0.5 + 0.5 * Math.sin(timeSec * 4.2);

    if (activePath !== null && activePath.length > 0) {
      const destination = activePath[activePath.length - 1];
      if (destination !== undefined) {
        const tileX = destination.x * TILE_SIZE;
        const tileY = destination.y * TILE_SIZE;
        const targetTile = state.tiles[destination.y]?.[destination.x];
        const isHostile =
          targetTile !== undefined &&
          (targetTile.kind === 'enemy' || targetTile.kind === 'boss');

        if (isHostile) {
          ctx.fillStyle = `rgba(228, 154, 62, ${(0.14 + pulse * 0.09).toFixed(3)})`;
          ctx.fillRect(tileX + 1, tileY + 1, TILE_SIZE - 2, TILE_SIZE - 2);
          ctx.strokeStyle = '#f2be5c';
          ctx.lineWidth = 2.2;
          ctx.strokeRect(tileX + 2, tileY + 2, TILE_SIZE - 4, TILE_SIZE - 4);
        } else {
          ctx.fillStyle = `rgba(232, 186, 88, ${(0.12 + pulse * 0.08).toFixed(3)})`;
          ctx.fillRect(tileX + 1, tileY + 1, TILE_SIZE - 2, TILE_SIZE - 2);
          ctx.strokeStyle = 'rgba(244, 204, 112, 0.85)';
          ctx.lineWidth = 1.9;
          ctx.strokeRect(tileX + 2, tileY + 2, TILE_SIZE - 4, TILE_SIZE - 4);
        }
      }
      return;
    }

    if (
      !options.isWalking &&
      options.hoveredTile !== null &&
      !isSamePosition(options.hoveredTile, state.heroPosition)
    ) {
      const hoveredData = state.tiles[options.hoveredTile.y]?.[options.hoveredTile.x];
      if (hoveredData !== undefined && hoveredData.kind !== 'mountain') {
        const tileX = options.hoveredTile.x * TILE_SIZE;
        const tileY = options.hoveredTile.y * TILE_SIZE;
        ctx.save();
        ctx.setLineDash([5, 4]);
        ctx.strokeStyle = 'rgba(225, 92, 78, 0.68)';
        ctx.lineWidth = 1.8;
        ctx.strokeRect(tileX + 2, tileY + 2, TILE_SIZE - 4, TILE_SIZE - 4);
        ctx.restore();
      }
    }
  }

  private drawPathRouteLine(
    heroGridX: number,
    heroGridY: number,
    activePath: readonly GridPosition[] | null,
    timeSec: number
  ): void {
    if (activePath === null || activePath.length === 0) {
      return;
    }

    const ctx = this.context;
    const points: { readonly x: number; readonly y: number }[] = [
      {
        x: heroGridX * TILE_SIZE + TILE_SIZE / 2,
        y: heroGridY * TILE_SIZE + TILE_SIZE * 0.56,
      },
    ];

    for (const step of activePath) {
      points.push({
        x: step.x * TILE_SIZE + TILE_SIZE / 2,
        y: step.y * TILE_SIZE + TILE_SIZE * 0.54,
      });
    }

    if (points.length < 2) {
      return;
    }

    const traceSmoothPath = (): void => {
      const first = points[0];
      if (first === undefined) {
        return;
      }
      ctx.beginPath();
      ctx.moveTo(first.x, first.y);

      if (points.length === 2) {
        const second = points[1];
        if (second !== undefined) {
          ctx.lineTo(second.x, second.y);
        }
        return;
      }

      for (let i = 1; i < points.length - 1; i += 1) {
        const curr = points[i];
        const next = points[i + 1];
        if (curr === undefined || next === undefined) {
          continue;
        }
        const midX = (curr.x + next.x) / 2;
        const midY = (curr.y + next.y) / 2;
        ctx.quadraticCurveTo(curr.x, curr.y, midX, midY);
      }

      const last = points[points.length - 1];
      if (last !== undefined) {
        ctx.lineTo(last.x, last.y);
      }
    };

    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    ctx.setLineDash([7, 7]);
    ctx.lineDashOffset = -timeSec * 30;
    traceSmoothPath();
    ctx.strokeStyle = 'rgba(255, 196, 68, 0.34)';
    ctx.lineWidth = 6.5;
    ctx.stroke();

    traceSmoothPath();
    ctx.strokeStyle = '#ffe596';
    ctx.lineWidth = 2.8;
    ctx.stroke();
    ctx.restore();

    const prevPoint = points[points.length - 2];
    const endPoint = points[points.length - 1];
    if (prevPoint !== undefined && endPoint !== undefined) {
      const angle = Math.atan2(endPoint.y - prevPoint.y, endPoint.x - prevPoint.x);
      ctx.save();
      ctx.translate(endPoint.x, endPoint.y);
      ctx.rotate(angle);
      ctx.beginPath();
      ctx.moveTo(5, 0);
      ctx.lineTo(-6, -5.5);
      ctx.lineTo(-3.5, 0);
      ctx.lineTo(-6, 5.5);
      ctx.closePath();
      ctx.fillStyle = '#ffe596';
      ctx.shadowColor = 'rgba(255, 196, 68, 0.85)';
      ctx.shadowBlur = 8;
      ctx.fill();
      ctx.restore();
    }
  }

  private drawTileObject(
    tile: MapTile,
    heroPosition: GridPosition,
    timeSec: number
  ): void {
    const tileX = tile.position.x * TILE_SIZE;
    const tileY = tile.position.y * TILE_SIZE;

    if (tile.kind === 'mountain') {
      this.drawMountainObject(tileX, tileY);
      return;
    }

    if (isSamePosition(tile.position, heroPosition)) {
      return;
    }

    if (tile.kind === 'gold') {
      this.drawGoldPileObject(tileX, tileY, tile.goldAmount ?? 0, timeSec, tile.position.x);
      return;
    }

    if (tile.kind === 'spawner' && tile.spawnerUnitType !== null) {
      this.drawSpawnerObject(
        tileX,
        tileY,
        tile.spawnerUnitType,
        tile.spawnerCount ?? 1,
        timeSec
      );
      return;
    }

    if (tile.kind === 'enemy' && tile.encounter !== null) {
      this.drawRegularEnemyObject(tileX, tileY);
      return;
    }

    if (tile.kind === 'boss' && tile.encounter !== null) {
      this.drawBossObject(tileX, tileY, tile.encounter.isFinalBoss, timeSec);
    }
  }

  private drawMountainObject(tileX: number, tileY: number): void {
    const ctx = this.context;
    const mountainAsset = assetManager.getDrawable('map_mountain');

    if (mountainAsset !== null) {
      const drawSize = TILE_SIZE * 1.05;
      ctx.drawImage(
        mountainAsset.source,
        tileX + (TILE_SIZE - drawSize) / 2,
        tileY + TILE_SIZE - drawSize + 2,
        drawSize,
        drawSize
      );
      return;
    }

    ctx.beginPath();
    ctx.moveTo(tileX + 8, tileY + TILE_SIZE - 8);
    ctx.lineTo(tileX + 28, tileY + 18);
    ctx.lineTo(tileX + 50, tileY + TILE_SIZE - 8);
    ctx.closePath();
    ctx.fillStyle = '#2d394b';
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(tileX + 24, tileY + TILE_SIZE - 7);
    ctx.lineTo(tileX + 48, tileY + 11);
    ctx.lineTo(tileX + 72, tileY + TILE_SIZE - 7);
    ctx.closePath();
    ctx.fillStyle = '#3b4c63';
    ctx.fill();
  }

  private drawGoldPileObject(
    tileX: number,
    tileY: number,
    amount: number,
    timeSec: number,
    seedX: number
  ): void {
    const ctx = this.context;
    const goldAsset = assetManager.getDrawable('map_gold');
    const centerX = tileX + TILE_SIZE / 2;
    const centerY = tileY + TILE_SIZE * 0.48;

    if (goldAsset !== null) {
      const size = TILE_SIZE * 0.8;
      ctx.drawImage(
        goldAsset.source,
        centerX - size / 2,
        centerY - size / 2,
        size,
        size
      );
    } else {
      ctx.beginPath();
      ctx.arc(centerX, centerY, 14, 0, Math.PI * 2);
      ctx.fillStyle = '#d49b35';
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = '#ffe082';
      ctx.stroke();
    }

    const sparkleAlpha = 0.4 + 0.45 * Math.sin(timeSec * 4.2 + seedX * 1.7);
    ctx.fillStyle = `rgba(255, 244, 184, ${sparkleAlpha.toFixed(3)})`;
    ctx.beginPath();
    ctx.arc(centerX + 14, centerY - 12, 2.1, 0, Math.PI * 2);
    ctx.arc(centerX - 13, centerY - 7, 1.6, 0, Math.PI * 2);
    ctx.fill();

    this.drawCornerPill(
      tileX,
      tileY,
      `+${amount}`,
      'rgba(24, 18, 9, 0.88)',
      'rgba(232, 182, 78, 0.8)',
      '#ffe8a3'
    );
  }

  private drawSpawnerObject(
    tileX: number,
    tileY: number,
    unitType: UnitType,
    count: number,
    timeSec: number
  ): void {
    const ctx = this.context;
    const definition = UNIT_DEFINITIONS[unitType];
    const spawnerAsset = assetManager.getDrawable('map_spawner');
    const unitAssetKey = getUnitAssetKeyForUnitType(unitType);
    const unitAsset = assetManager.getDrawable(unitAssetKey);
    const centerX = tileX + TILE_SIZE / 2;
    const centerY = tileY + TILE_SIZE * 0.52;

    if (spawnerAsset !== null) {
      const size = TILE_SIZE * 0.84;
      ctx.drawImage(
        spawnerAsset.source,
        centerX - size / 2,
        centerY - size / 2,
        size,
        size
      );
    } else {
      ctx.beginPath();
      ctx.arc(centerX, centerY, 18, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(13, 18, 27, 0.72)';
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = definition.color;
      ctx.stroke();
    }

    const emblemX = tileX + TILE_SIZE - 15;
    const emblemY = tileY + 15 + Math.sin(timeSec * 2.8) * 1.2;
    ctx.save();
    ctx.beginPath();
    ctx.arc(emblemX, emblemY, 11, 0, Math.PI * 2);
    ctx.fillStyle = '#0f141e';
    ctx.fill();
    ctx.lineWidth = 1.6;
    ctx.strokeStyle = definition.color;
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(emblemX, emblemY, 9.6, 0, Math.PI * 2);
    ctx.clip();
    if (unitAsset !== null) {
      ctx.drawImage(unitAsset.source, emblemX - 10, emblemY - 10, 20, 22);
    } else {
      drawStylizedUnitFallback(ctx, unitAssetKey, emblemX, emblemY + 1, 16);
    }
    ctx.restore();

    this.drawCornerPill(
      tileX,
      tileY,
      `+${count} ${definition.code}`,
      'rgba(13, 18, 28, 0.9)',
      definition.color,
      '#f2f6fc'
    );
  }

  private drawRegularEnemyObject(tileX: number, tileY: number): void {
    const ctx = this.context;
    const campAsset = assetManager.getDrawable('map_enemy_camp');
    const centerX = tileX + TILE_SIZE / 2;
    const centerY = tileY + TILE_SIZE * 0.49;

    if (campAsset !== null) {
      const size = TILE_SIZE * 0.92;
      ctx.drawImage(
        campAsset.source,
        centerX - size / 2,
        centerY - size / 2,
        size,
        size
      );
      return;
    }

    ctx.beginPath();
    ctx.moveTo(centerX, centerY - 18);
    ctx.lineTo(centerX + 18, centerY);
    ctx.lineTo(centerX, centerY + 18);
    ctx.lineTo(centerX - 18, centerY);
    ctx.closePath();
    ctx.fillStyle = '#b71c1c';
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#ff8a80';
    ctx.stroke();
  }

  private drawBossObject(
    tileX: number,
    tileY: number,
    isFinalBoss: boolean,
    timeSec: number
  ): void {
    const ctx = this.context;
    const gateAsset = assetManager.getDrawable('map_boss_gate');
    const centerX = tileX + TILE_SIZE / 2;
    const centerY = tileY + TILE_SIZE * 0.47;
    const pulse = 0.5 + 0.5 * Math.sin(timeSec * 3.2);

    ctx.save();
    ctx.strokeStyle = isFinalBoss
      ? `rgba(255, 76, 112, ${(0.38 + pulse * 0.34).toFixed(3)})`
      : `rgba(232, 180, 68, ${(0.34 + pulse * 0.3).toFixed(3)})`;
    ctx.lineWidth = 1.6;
    ctx.strokeRect(tileX + 2, tileY + 2, TILE_SIZE - 4, TILE_SIZE - 4);
    ctx.restore();

    if (gateAsset !== null) {
      const size = TILE_SIZE * 1.02;
      ctx.drawImage(
        gateAsset.source,
        centerX - size / 2,
        centerY - size / 2,
        size,
        size
      );
      return;
    }

    ctx.beginPath();
    ctx.arc(centerX, centerY, 20, 0, Math.PI * 2);
    ctx.fillStyle = '#7f1019';
    ctx.fill();
    ctx.lineWidth = 2.2;
    ctx.strokeStyle = '#ffd54f';
    ctx.stroke();
  }

  private drawCornerPill(
    tileX: number,
    tileY: number,
    text: string,
    bgColor: string,
    borderColor: string,
    textColor: string
  ): void {
    const ctx = this.context;
    ctx.save();
    ctx.font = '800 10px "Segoe UI", sans-serif';
    const textWidth = ctx.measureText(text).width;
    const pillW = Math.max(26, Math.ceil(textWidth + 11));
    const pillH = 15;
    const pillX = tileX + TILE_SIZE - pillW - 4;
    const pillY = tileY + TILE_SIZE - pillH - 4;

    ctx.fillStyle = bgColor;
    ctx.beginPath();
    ctx.roundRect(pillX, pillY, pillW, pillH, 4);
    ctx.fill();
    ctx.strokeStyle = borderColor;
    ctx.lineWidth = 1.1;
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = textColor;
    ctx.fillText(text, pillX + pillW / 2, pillY + pillH / 2 + 0.4);
    ctx.restore();
  }

  private drawPlayerHero(
    state: FloorRunState,
    heroEval: {
      readonly gridX: number;
      readonly gridY: number;
      readonly clip: 'idle' | 'walk' | 'attack';
      readonly clipProgress01: number;
      readonly facingLeft: boolean;
    },
    timeSec: number
  ): void {
    const ctx = this.context;
    const assetKey = getUnitAssetKeyForHero(state.hero.heroId);
    const drawable = assetManager.getDrawable(assetKey);
    const config = assetManager.getUnitAnimationConfig(assetKey, heroEval.clip);
    const pose = evaluateProceduralPose(
      config,
      heroEval.clip,
      timeSec,
      hashStringPhase(state.hero.heroId),
      {
        clipProgress01: heroEval.clipProgress01,
        tileSize: TILE_SIZE,
      }
    );

    const tileX = heroEval.gridX * TILE_SIZE;
    const tileY = heroEval.gridY * TILE_SIZE;
    const footX = tileX + TILE_SIZE / 2;
    const footY = tileY + TILE_SIZE - 8;
    const spriteSize = TILE_SIZE * 0.92;

    ctx.save();
    ctx.beginPath();
    ctx.ellipse(
      footX,
      footY,
      20 * pose.shadowScale,
      7.5 * pose.shadowScale,
      0,
      0,
      Math.PI * 2
    );
    ctx.fillStyle = 'rgba(5, 8, 12, 0.58)';
    ctx.fill();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = 'rgba(244, 200, 96, 0.72)';
    ctx.stroke();

    ctx.translate(footX + pose.offsetX, footY + pose.offsetY + 2);
    ctx.rotate(pose.rotationRad);
    ctx.scale((heroEval.facingLeft ? -1 : 1) * pose.scaleX, pose.scaleY);

    if (drawable !== null) {
      const frame = evaluateSpriteSheetFrame(
        config,
        drawable.width,
        drawable.height,
        timeSec,
        heroEval.clip,
        heroEval.clipProgress01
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
      drawStylizedUnitFallback(ctx, assetKey, 0, -spriteSize * 0.48, spriteSize * 0.84);
    }
    ctx.restore();
  }

  private drawFloatingPopup(popup: FloatingCombatText, nowMs: number): void {
    const ctx = this.context;
    const t = Math.max(
      0,
      Math.min(1, (nowMs - popup.startMs) / Math.max(1, popup.durationMs))
    );
    const alpha = t < 0.7 ? 1 : 1 - (t - 0.7) / 0.3;
    const x = popup.tile.x * TILE_SIZE + TILE_SIZE / 2;
    const y = popup.tile.y * TILE_SIZE + 18 - t * 24;

    ctx.save();
    ctx.globalAlpha = Math.max(0, alpha);
    ctx.font = '900 14px Georgia, "Segoe UI", serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineWidth = 3.6;
    ctx.strokeStyle = '#0e0c07';
    ctx.strokeText(popup.text, x, y);
    ctx.fillStyle = popup.kind === 'gold' ? '#ffe07d' : '#7ef2b1';
    ctx.fillText(popup.text, x, y);
    ctx.restore();
  }
}
