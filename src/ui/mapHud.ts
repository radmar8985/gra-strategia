import { isSamePosition } from '../core/battle';
import {
  advanceHeroStepOnMap,
  findFloorMapPathBfs,
  getMapTileAt,
} from '../core/floorMap';
import {
  getPlayerUnitStackDmg,
  getPlayerUnitStackMaxHp,
} from '../core/metaProgression';
import {
  EnemyEncounterSpec,
  FloorRunState,
  GridPosition,
  MapTile,
  SaveSlotId,
} from '../core/types';
import { UNIT_DEFINITIONS } from '../data';
import { assetManager } from '../render/assets';
import { FloorMapCanvasRenderer } from '../render/mapRenderer';
import {
  renderExpeditionPartyCardsMarkup,
  renderExpeditionPartySidebarShell,
} from './partySidebar';
import { createGoldCoinSvg, renderSharedTopBarMarkup } from './topBar';

const WALK_STEP_INTERVAL_MS = 115;

export interface MapScreenCallbacks {
  readonly onStateChanged: (nextState: FloorRunState) => void;
  readonly onEncounterTriggered: (
    nextState: FloorRunState,
    encounter: EnemyEncounterSpec
  ) => void;
  readonly onManualSave: (currentState: FloorRunState) => void;
  readonly onReturnToMainMenu: () => void;
}

export class MapScreenController {
  private state: FloorRunState;
  private readonly callbacks: MapScreenCallbacks;
  private readonly unsubscribeAssets: () => void;
  private hoveredTile: GridPosition | null = null;
  private previewPath: readonly GridPosition[] | null = null;
  private pendingWalkPath: GridPosition[] = [];
  private currentStepTarget: GridPosition | null = null;
  private walkTimeoutId: number | null = null;
  private isWalking = false;

  private readonly renderer: FloorMapCanvasRenderer;
  private readonly boardViewportElement: HTMLElement;
  private readonly canvasElement: HTMLCanvasElement;
  private readonly floatingTooltipElement: HTMLElement;
  private readonly floorTitleElement: HTMLElement;
  private readonly headerGoldValueElement: HTMLElement;
  private readonly manualSaveButton: HTMLButtonElement;
  private readonly mainMenuButton: HTMLButtonElement;
  private readonly partyListElement: HTMLElement;

  private readonly handleWindowResize = (): void => {
    this.renderer.configureCanvasResolution(true);
    this.renderCanvas();
    this.renderFloatingTooltip();
  };

  public constructor(
    rootContainer: HTMLElement,
    _slotId: SaveSlotId,
    initialState: FloorRunState,
    callbacks: MapScreenCallbacks
  ) {
    this.state = initialState;
    this.callbacks = callbacks;

    assetManager.preloadAll();
    rootContainer.innerHTML = this.createLayoutMarkup();

    this.boardViewportElement = this.requireElement<HTMLElement>(
      rootContainer,
      '#map-board-viewport'
    );
    this.canvasElement = this.requireElement<HTMLCanvasElement>(
      rootContainer,
      '#floor-map-canvas'
    );
    this.floatingTooltipElement = this.requireElement<HTMLElement>(
      rootContainer,
      '#map-floating-tooltip'
    );
    this.floorTitleElement = this.requireElement<HTMLElement>(
      rootContainer,
      '#map-floor-title'
    );
    this.headerGoldValueElement = this.requireElement<HTMLElement>(
      rootContainer,
      '#map-header-gold'
    );
    this.manualSaveButton = this.requireElement<HTMLButtonElement>(
      rootContainer,
      '#map-manual-save-btn'
    );
    this.mainMenuButton = this.requireElement<HTMLButtonElement>(
      rootContainer,
      '#map-main-menu-btn'
    );
    this.partyListElement = this.requireElement<HTMLElement>(
      rootContainer,
      '#map-party-list'
    );

    this.renderer = new FloorMapCanvasRenderer(this.canvasElement);
    this.renderer.syncHeroInstant(this.state.heroPosition);
    this.bindEvents();
    this.refreshView();

    this.unsubscribeAssets = assetManager.subscribe(() => {
      this.renderPartySidebar();
      this.renderFloatingTooltip();
    });
  }

  public setFloorRunState(nextState: FloorRunState): void {
    this.stopWalking();
    this.state = nextState;
    this.renderer.syncHeroInstant(nextState.heroPosition);
    this.recomputePreviewPath();
    this.refreshView();
  }

  public destroy(): void {
    this.stopWalking();
    this.unsubscribeAssets();
    this.hoveredTile = null;
    this.previewPath = null;
    window.removeEventListener('resize', this.handleWindowResize);
    this.renderer.destroy();
  }

  private requireElement<T extends Element>(parent: ParentNode, selector: string): T {
    const element = parent.querySelector<T>(selector);
    if (element === null) {
      throw new Error(`Brak wymaganego elementu interfejsu mapy: ${selector}`);
    }
    return element;
  }

  private createLayoutMarkup(): string {
    const topBarMarkup = renderSharedTopBarMarkup({
      titleId: 'map-floor-title',
      initialTitle: `Arena ${this.state.arenaNumber} • Piętro ${this.state.floorNumber}/3`,
      goldValueId: 'map-header-gold',
      initialGold: this.state.backpackGold,
      goldTooltip: 'Złoto w plecaku',
      saveButtonId: 'map-manual-save-btn',
      menuButtonId: 'map-main-menu-btn',
    });

    return `
      <div class="expedition-screen-shell">
        ${topBarMarkup}

        <div class="expedition-main-layout">
          <section id="map-board-viewport" class="map-board-viewport">
            <canvas id="floor-map-canvas"></canvas>
            <div id="map-floating-tooltip" class="map-floating-tooltip hidden" role="tooltip"></div>
          </section>

          ${renderExpeditionPartySidebarShell('map-party-list')}
        </div>
      </div>
    `;
  }

  private bindEvents(): void {
    this.canvasElement.addEventListener('click', (event: MouseEvent) => {
      if (this.isWalking) {
        return;
      }

      const clickedPosition = this.renderer.getGridPositionFromClientPoint(
        event.clientX,
        event.clientY
      );
      if (clickedPosition === null) {
        return;
      }

      this.handleMapTileClick(clickedPosition);
    });

    this.canvasElement.addEventListener('mousemove', (event: MouseEvent) => {
      const nextTile = this.renderer.getGridPositionFromClientPoint(
        event.clientX,
        event.clientY
      );
      const changed =
        (this.hoveredTile === null && nextTile !== null) ||
        (this.hoveredTile !== null && nextTile === null) ||
        (this.hoveredTile !== null &&
          nextTile !== null &&
          !isSamePosition(this.hoveredTile, nextTile));

      if (changed) {
        this.hoveredTile = nextTile;
        this.recomputePreviewPath();
        this.renderFloatingTooltip();
        this.renderCanvas();
      }
    });

    this.canvasElement.addEventListener('mouseleave', () => {
      if (this.hoveredTile !== null) {
        this.hoveredTile = null;
        this.previewPath = null;
        this.renderFloatingTooltip();
        this.renderCanvas();
      }
    });

    this.manualSaveButton.addEventListener('click', () => {
      if (this.isWalking) {
        this.finishWalkingOnMap();
      }
      this.callbacks.onManualSave(this.state);
    });

    this.mainMenuButton.addEventListener('click', () => {
      this.stopWalking();
      this.callbacks.onReturnToMainMenu();
    });

    window.addEventListener('resize', this.handleWindowResize);
  }

  private recomputePreviewPath(): void {
    if (this.isWalking || this.hoveredTile === null) {
      this.previewPath = null;
      return;
    }
    this.previewPath = findFloorMapPathBfs(this.state, this.hoveredTile);
  }

  private handleMapTileClick(target: GridPosition): void {
    if (isSamePosition(this.state.heroPosition, target)) {
      return;
    }

    const path = findFloorMapPathBfs(this.state, target);
    if (path === null || path.length === 0) {
      return;
    }

    this.startWalkingAlongPath(path);
  }

  private startWalkingAlongPath(path: readonly GridPosition[]): void {
    this.stopWalking();
    this.isWalking = true;
    this.pendingWalkPath = [...path];
    this.previewPath = null;
    this.floatingTooltipElement.classList.add('hidden');
    this.canvasElement.style.cursor = 'default';
    this.beginNextWalkStride();
  }

  private beginNextWalkStride(): void {
    const nextStep = this.pendingWalkPath.shift();
    if (nextStep === undefined) {
      this.finishWalkingOnMap();
      return;
    }

    this.currentStepTarget = nextStep;
    this.renderer.recordHeroStep(
      this.state.heroPosition,
      nextStep,
      WALK_STEP_INTERVAL_MS
    );
    this.renderCanvas();

    this.walkTimeoutId = window.setTimeout(() => {
      this.walkTimeoutId = null;
      const stepToApply = this.currentStepTarget;
      this.currentStepTarget = null;
      if (stepToApply === null) {
        this.finishWalkingOnMap();
        return;
      }

      const tileBeforeStep = getMapTileAt(this.state, stepToApply);
      if (tileBeforeStep !== null) {
        if (tileBeforeStep.kind === 'gold') {
          this.renderer.addMapPickupPopup(
            stepToApply,
            `+${tileBeforeStep.goldAmount ?? 0} zł`,
            'gold'
          );
        } else if (
          tileBeforeStep.kind === 'spawner' &&
          tileBeforeStep.spawnerUnitType !== null
        ) {
          const def = UNIT_DEFINITIONS[tileBeforeStep.spawnerUnitType];
          this.renderer.addMapPickupPopup(
            stepToApply,
            `+${tileBeforeStep.spawnerCount ?? 1} ${def.name}`,
            'recruit'
          );
        }
      }

      const outcome = advanceHeroStepOnMap(this.state, stepToApply);
      this.state = outcome.state;
      this.callbacks.onStateChanged(this.state);

      if (outcome.triggeredEncounter !== null) {
        this.stopWalking();
        this.renderer.syncHeroInstant(this.state.heroPosition);
        this.refreshView();
        this.callbacks.onEncounterTriggered(this.state, outcome.triggeredEncounter);
        return;
      }

      this.headerGoldValueElement.textContent = `${this.state.backpackGold}`;
      this.renderPartySidebar();

      if (this.pendingWalkPath.length === 0) {
        this.finishWalkingOnMap();
        return;
      }

      this.beginNextWalkStride();
    }, WALK_STEP_INTERVAL_MS);
  }

  private finishWalkingOnMap(): void {
    this.stopWalking();
    this.renderer.syncHeroInstant(this.state.heroPosition);
    this.recomputePreviewPath();
    this.refreshView();
  }

  private stopWalking(): void {
    if (this.walkTimeoutId !== null) {
      window.clearTimeout(this.walkTimeoutId);
      this.walkTimeoutId = null;
    }
    this.isWalking = false;
    this.currentStepTarget = null;
    this.pendingWalkPath = [];
    this.canvasElement.style.cursor = 'pointer';
  }

  private getRemainingVisualWalkPath(): readonly GridPosition[] | null {
    if (!this.isWalking) {
      return null;
    }
    if (this.currentStepTarget !== null) {
      return [this.currentStepTarget, ...this.pendingWalkPath];
    }
    return this.pendingWalkPath;
  }

  private renderCanvas(): void {
    this.renderer.render(this.state, {
      hoveredTile: this.hoveredTile,
      previewPath: this.previewPath,
      activeWalkPath: this.getRemainingVisualWalkPath(),
      isWalking: this.isWalking,
    });
  }

  private refreshView(): void {
    this.floorTitleElement.textContent = `Arena ${this.state.arenaNumber} • Piętro ${this.state.floorNumber}/3`;
    this.headerGoldValueElement.textContent = `${this.state.backpackGold}`;
    this.renderPartySidebar();
    this.renderFloatingTooltip();
    this.renderCanvas();
  }

  private renderPartySidebar(): void {
    this.partyListElement.innerHTML = renderExpeditionPartyCardsMarkup(
      this.state.hero,
      this.state.army,
      this.state.buildingLevels
    );
  }

  private buildTooltipMarkupForTile(tile: MapTile): string | null {
    if ((tile.kind === 'enemy' || tile.kind === 'boss') && tile.encounter !== null) {
      const encounter = tile.encounter;
      const unitsSummary = encounter.units
        .map((spec) => `${UNIT_DEFINITIONS[spec.unitType].code}${spec.count}`)
        .join(' • ');
      const compositionText =
        unitsSummary.length > 0
          ? `${encounter.hero.name} • ${unitsSummary}`
          : encounter.hero.name;
      const auraLine =
        encounter.hero.auraDmgBonus > 0
          ? `<div class="map-tooltip-aura">✴ Aura +${Math.round(encounter.hero.auraDmgBonus * 100)}% DMG</div>`
          : '';

      return `
        <div class="map-tooltip-title">${encounter.label}</div>
        <div class="map-tooltip-line">
          <span class="map-tooltip-helmet">🪖</span>
          <span>${compositionText}</span>
        </div>
        ${auraLine}
        <div class="map-tooltip-divider" aria-hidden="true"></div>
        <div class="map-tooltip-gold-row">
          ${createGoldCoinSvg('map-tooltip-coin-svg')}
          <span>+${encounter.goldReward} złota</span>
        </div>
      `;
    }

    if (tile.kind === 'spawner' && tile.spawnerUnitType !== null) {
      const unitDef = UNIT_DEFINITIONS[tile.spawnerUnitType];
      const count = tile.spawnerCount ?? 1;
      const forgeLevel = this.state.buildingLevels.forge;
      const existingStack = this.state.army.find(
        (stack) => stack.unitType === tile.spawnerUnitType
      );
      const currentCount = existingStack?.count ?? 0;
      const currentMaxHp = existingStack?.maxHp ?? 0;
      const currentDmg =
        currentCount > 0
          ? getPlayerUnitStackDmg(tile.spawnerUnitType, currentCount, forgeLevel)
          : 0;
      const addedHp =
        getPlayerUnitStackMaxHp(tile.spawnerUnitType, currentCount + count, forgeLevel) -
        currentMaxHp;
      const addedDmg =
        getPlayerUnitStackDmg(tile.spawnerUnitType, currentCount + count, forgeLevel) -
        currentDmg;

      return `
        <div class="map-tooltip-title">+${count} ${unitDef.name}</div>
        <div class="map-tooltip-line">
          <span>+${addedHp} HP • +${addedDmg} DMG</span>
        </div>
      `;
    }

    if (tile.kind === 'gold') {
      const amount = tile.goldAmount ?? 0;
      return `
        <div class="map-tooltip-title">Skrzynia złota</div>
        <div class="map-tooltip-gold-row">
          ${createGoldCoinSvg('map-tooltip-coin-svg')}
          <span>+${amount} złota</span>
        </div>
      `;
    }

    return null;
  }

  private renderFloatingTooltip(): void {
    if (
      this.isWalking ||
      this.hoveredTile === null ||
      isSamePosition(this.hoveredTile, this.state.heroPosition)
    ) {
      this.floatingTooltipElement.classList.add('hidden');
      return;
    }

    const tile = getMapTileAt(this.state, this.hoveredTile);
    if (tile === null) {
      this.floatingTooltipElement.classList.add('hidden');
      return;
    }

    const markup = this.buildTooltipMarkupForTile(tile);
    if (markup === null) {
      this.floatingTooltipElement.classList.add('hidden');
      return;
    }

    this.floatingTooltipElement.innerHTML = markup;
    this.floatingTooltipElement.classList.remove('hidden');

    const tileBox = this.renderer.getTileClientBox(tile.position);
    const viewportRect = this.boardViewportElement.getBoundingClientRect();
    const tooltipRect = this.floatingTooltipElement.getBoundingClientRect();

    if (tileBox === null || viewportRect.width <= 0 || viewportRect.height <= 0) {
      return;
    }

    const margin = 8;
    const gap = 8;
    const tileLeftInViewport = tileBox.left - viewportRect.left;
    const tileRightInViewport = tileBox.right - viewportRect.left;
    const tileTopInViewport = tileBox.top - viewportRect.top;

    let left = tileRightInViewport + gap;
    if (left + tooltipRect.width > viewportRect.width - margin) {
      left = tileLeftInViewport - tooltipRect.width - gap;
    }
    const clampedLeft = Math.max(
      margin,
      Math.min(left, viewportRect.width - tooltipRect.width - margin)
    );

    const desiredTop = tileTopInViewport + tileBox.height * 0.25;
    const clampedTop = Math.max(
      margin,
      Math.min(desiredTop, viewportRect.height - tooltipRect.height - margin)
    );

    this.floatingTooltipElement.style.left = `${Math.round(clampedLeft)}px`;
    this.floatingTooltipElement.style.top = `${Math.round(clampedTop)}px`;
  }
}
