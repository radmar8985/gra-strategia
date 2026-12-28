import {
  canUpgradeBuilding,
  formatHeroShortAura,
  getArenaScalingPreview,
  getBuildingUpgradeCost,
  getForgeBonusPercent,
  getHeroAuraPercent,
  getHeroMaxHp,
  getHospitalHealDiscountPercent,
  getHospitalPostBattleHealPercent,
  getPlayerUnitStackDmg,
  getPlayerUnitStackMaxHp,
  getRestStopHealCost,
  getRestStopPurchaseLimit,
  getStartingArmyComposition,
  isHeroUnlocked,
} from '../core/metaProgression';
import {
  ArmyComposition,
  BuildingId,
  CastleSaveData,
  HeroId,
  SaveSlotId,
} from '../core/types';
import {
  BUILDING_DEFINITIONS,
  BUILDING_IDS_ORDER,
  HERO_DEFINITIONS,
  HERO_IDS_ORDER,
  MAX_BUILDING_LEVEL,
  UNIT_DEFINITIONS,
  UNIT_TYPES_ORDER,
} from '../data';
import { assetManager, getUnitAssetKeyForUnitType } from '../render/assets';
import {
  createCastleBuildingGraphicMarkup,
  createUnitPortraitMarkup,
  renderHeroPortraitMarkup,
  resolveUnitFrameVariant,
} from './portrait';
import { renderSharedTopBarMarkup } from './topBar';

const BUILDING_ICONS: Readonly<Record<BuildingId, string>> = {
  barracks: '⚔',
  tavern: '🍺',
  forge: '⚒',
  hospital: '✚',
};

interface PanoramaBuildingPlacement {
  readonly plotLeftPercent: number;
  readonly plotTopPercent: number;
  readonly hitWidthPercent: number;
  readonly hitHeightPercent: number;
  readonly artScalePercent: number;
  readonly zIndex: number;
  readonly labelOffsetXPercent: number;
  readonly labelOffsetYPercent: number;
  readonly preferredCardSide: 'left' | 'right';
}

const PANORAMA_PLACEMENTS: Readonly<Record<BuildingId, PanoramaBuildingPlacement>> = {
  barracks: {
    plotLeftPercent: 44.2,
    plotTopPercent: 48.6,
    hitWidthPercent: 18.5,
    hitHeightPercent: 25.0,
    artScalePercent: 132,
    zIndex: 2,
    labelOffsetXPercent: 50.0,
    labelOffsetYPercent: -6.0,
    preferredCardSide: 'right',
  },
  tavern: {
    plotLeftPercent: 69.4,
    plotTopPercent: 54.8,
    hitWidthPercent: 19.5,
    hitHeightPercent: 27.0,
    artScalePercent: 132,
    zIndex: 3,
    labelOffsetXPercent: 50.0,
    labelOffsetYPercent: -5.5,
    preferredCardSide: 'right',
  },
  forge: {
    plotLeftPercent: 32.0,
    plotTopPercent: 64.2,
    hitWidthPercent: 19.5,
    hitHeightPercent: 26.5,
    artScalePercent: 134,
    zIndex: 4,
    labelOffsetXPercent: 48.0,
    labelOffsetYPercent: 104.5,
    preferredCardSide: 'right',
  },
  hospital: {
    plotLeftPercent: 55.4,
    plotTopPercent: 73.4,
    hitWidthPercent: 19.5,
    hitHeightPercent: 26.5,
    artScalePercent: 132,
    zIndex: 5,
    labelOffsetXPercent: 50.0,
    labelOffsetYPercent: 104.5,
    preferredCardSide: 'right',
  },
};

export interface CastleScreenCallbacks {
  readonly onUpgradeBuilding: (buildingId: BuildingId) => void;
  readonly onSelectHero: (heroId: HeroId) => void;
  readonly onSelectArena: (arenaNumber: number) => void;
  readonly onStartExpedition: () => void;
  readonly onManualSave: () => void;
  readonly onReturnToMainMenu: () => void;
  readonly onResetSaveConfirmed?: () => void;
  readonly onQuitApp?: () => void;
}

export class CastleScreenController {
  private save: CastleSaveData;
  private readonly callbacks: CastleScreenCallbacks;
  private readonly unsubscribeAssets: () => void;
  private selectedBuildingId: BuildingId | null = null;

  private readonly vaultGoldElement: HTMLElement;
  private readonly manualSaveButton: HTMLButtonElement;
  private readonly mainMenuButton: HTMLButtonElement;
  private readonly panoramaViewportElement: HTMLElement;
  private readonly panoramaBgMediaElement: HTMLElement;
  private readonly panoramaBuildingsLayerElement: HTMLElement;
  private readonly floatingCardHostElement: HTMLElement;
  private readonly heroesListElement: HTMLElement;
  private readonly arenaPrevButton: HTMLButtonElement;
  private readonly arenaNextButton: HTMLButtonElement;
  private readonly arenaTitleElement: HTMLElement;
  private readonly arenaMultipliersElement: HTMLElement;
  private readonly startingArmyListElement: HTMLElement;
  private readonly startExpeditionButton: HTMLButtonElement;

  private readonly handleWindowResize = (): void => {
    this.positionFloatingUpgradeCard();
  };

  private readonly handleKeyDown = (event: KeyboardEvent): void => {
    if (event.key === 'Escape' && this.selectedBuildingId !== null) {
      this.selectedBuildingId = null;
      this.renderCastlePanorama();
      this.renderFloatingUpgradeCard();
    }
  };

  public constructor(
    rootContainer: HTMLElement,
    _slotId: SaveSlotId,
    initialSave: CastleSaveData,
    callbacks: CastleScreenCallbacks
  ) {
    this.save = initialSave;
    this.callbacks = callbacks;

    assetManager.preloadAll();
    rootContainer.innerHTML = this.createLayoutMarkup();

    this.vaultGoldElement = this.requireElement<HTMLElement>(
      rootContainer,
      '#castle-vault-gold'
    );
    this.manualSaveButton = this.requireElement<HTMLButtonElement>(
      rootContainer,
      '#castle-manual-save-btn'
    );
    this.mainMenuButton = this.requireElement<HTMLButtonElement>(
      rootContainer,
      '#castle-main-menu-btn'
    );
    this.panoramaViewportElement = this.requireElement<HTMLElement>(
      rootContainer,
      '#castle-panorama-viewport'
    );
    this.panoramaBgMediaElement = this.requireElement<HTMLElement>(
      rootContainer,
      '#castle-panorama-bg-media'
    );
    this.panoramaBuildingsLayerElement = this.requireElement<HTMLElement>(
      rootContainer,
      '#castle-buildings-layer'
    );
    this.floatingCardHostElement = this.requireElement<HTMLElement>(
      rootContainer,
      '#castle-floating-card-host'
    );
    this.heroesListElement = this.requireElement<HTMLElement>(
      rootContainer,
      '#castle-heroes-list'
    );
    this.arenaPrevButton = this.requireElement<HTMLButtonElement>(
      rootContainer,
      '#castle-arena-prev-btn'
    );
    this.arenaNextButton = this.requireElement<HTMLButtonElement>(
      rootContainer,
      '#castle-arena-next-btn'
    );
    this.arenaTitleElement = this.requireElement<HTMLElement>(
      rootContainer,
      '#castle-arena-title'
    );
    this.arenaMultipliersElement = this.requireElement<HTMLElement>(
      rootContainer,
      '#castle-arena-multipliers'
    );
    this.startingArmyListElement = this.requireElement<HTMLElement>(
      rootContainer,
      '#castle-starting-army-list'
    );
    this.startExpeditionButton = this.requireElement<HTMLButtonElement>(
      rootContainer,
      '#castle-start-expedition-btn'
    );

    this.bindEvents();
    this.refreshView();

    this.unsubscribeAssets = assetManager.subscribe(() => {
      this.refreshView();
    });
  }

  public setSaveData(nextSave: CastleSaveData): void {
    this.save = nextSave;
    this.refreshView();
  }

  public destroy(): void {
    this.unsubscribeAssets();
    window.removeEventListener('resize', this.handleWindowResize);
    window.removeEventListener('keydown', this.handleKeyDown);
  }

  private requireElement<T extends Element>(parent: ParentNode, selector: string): T {
    const element = parent.querySelector<T>(selector);
    if (element === null) {
      throw new Error(`Brak wymaganego elementu ekranu Zamku: ${selector}`);
    }
    return element;
  }

  private createLayoutMarkup(): string {
    const topBarMarkup = renderSharedTopBarMarkup({
      titleId: 'castle-topbar-title',
      initialTitle: 'Zamek',
      goldValueId: 'castle-vault-gold',
      initialGold: this.save.vaultGold,
      goldTooltip: 'Skarbiec w Zamku',
      saveButtonId: 'castle-manual-save-btn',
      menuButtonId: 'castle-main-menu-btn',
    });

    return `
      <div class="castle-screen-shell">
        ${topBarMarkup}

        <div class="castle-main-layout">
          <section id="castle-panorama-viewport" class="castle-panorama-viewport">
            <div id="castle-panorama-stage" class="castle-panorama-stage">
              <div id="castle-panorama-bg-media" class="castle-panorama-bg-media" aria-hidden="true"></div>
              <div class="castle-panorama-vignette" aria-hidden="true"></div>
              <div id="castle-buildings-layer" class="castle-buildings-layer"></div>
            </div>
            <div id="castle-floating-card-host" class="castle-floating-card-host"></div>
          </section>

          <aside class="castle-sidebar-panel">
            <span class="ornate-corner ornate-corner-tl" aria-hidden="true"></span>
            <span class="ornate-corner ornate-corner-tr" aria-hidden="true"></span>
            <span class="ornate-corner ornate-corner-bl" aria-hidden="true"></span>
            <span class="ornate-corner ornate-corner-br" aria-hidden="true"></span>

            <div class="castle-sidebar-section">
              <div class="castle-section-title-wrap">
                <h2 class="castle-section-title">BOHATER</h2>
                <div class="castle-section-divider" aria-hidden="true"></div>
              </div>
              <div id="castle-heroes-list" class="castle-heroes-list"></div>
            </div>

            <div class="castle-sidebar-section">
              <div class="castle-section-title-wrap">
                <h2 class="castle-section-title">ARENA</h2>
                <div class="castle-section-divider" aria-hidden="true"></div>
              </div>
              <div class="castle-arena-box">
                <button id="castle-arena-prev-btn" type="button" class="castle-arena-arrow-btn" aria-label="Poprzednia Arena">‹</button>
                <div class="castle-arena-center">
                  <div id="castle-arena-title" class="castle-arena-name"></div>
                  <div id="castle-arena-multipliers" class="castle-arena-multipliers"></div>
                </div>
                <button id="castle-arena-next-btn" type="button" class="castle-arena-arrow-btn" aria-label="Następna Arena">›</button>
              </div>
            </div>

            <div class="castle-sidebar-section">
              <div class="castle-section-title-wrap">
                <h2 class="castle-section-title">ARMIA</h2>
                <div class="castle-section-divider" aria-hidden="true"></div>
              </div>
              <div id="castle-starting-army-list" class="castle-army-tiles-grid"></div>
            </div>

            <button id="castle-start-expedition-btn" type="button" class="ornate-btn ornate-btn-emerald castle-start-cta-btn">
              <span class="ornate-btn-glyph">⚔</span>
              <span>ROZPOCZNIJ WYPRAWĘ</span>
            </button>
          </aside>
        </div>
      </div>
    `;
  }

  private bindEvents(): void {
    this.manualSaveButton.addEventListener('click', () => {
      this.callbacks.onManualSave();
    });

    this.mainMenuButton.addEventListener('click', () => {
      this.callbacks.onReturnToMainMenu();
    });

    this.panoramaViewportElement.addEventListener('click', (event: MouseEvent) => {
      const target = event.target;
      if (!(target instanceof Element)) {
        return;
      }
      if (
        target.closest('[data-panorama-building]') !== null ||
        target.closest('.castle-floating-card') !== null
      ) {
        return;
      }
      if (this.selectedBuildingId !== null) {
        this.selectedBuildingId = null;
        this.renderCastlePanorama();
        this.renderFloatingUpgradeCard();
      }
    });

    this.arenaPrevButton.addEventListener('click', () => {
      if (this.save.selectedArena > 1) {
        this.callbacks.onSelectArena(this.save.selectedArena - 1);
      }
    });

    this.arenaNextButton.addEventListener('click', () => {
      if (this.save.selectedArena < this.save.maxUnlockedArena) {
        this.callbacks.onSelectArena(this.save.selectedArena + 1);
      }
    });

    this.startExpeditionButton.addEventListener('click', () => {
      this.callbacks.onStartExpedition();
    });

    window.addEventListener('resize', this.handleWindowResize);
    window.addEventListener('keydown', this.handleKeyDown);
  }

  private toggleBuildingSelection(buildingId: BuildingId): void {
    if (this.selectedBuildingId === buildingId) {
      this.selectedBuildingId = null;
    } else {
      this.selectedBuildingId = buildingId;
    }
    this.renderCastlePanorama();
    this.renderFloatingUpgradeCard();
  }

  private renderBackgroundMedia(): void {
    const resolvedSrc = assetManager.getResolvedSrc('bg_castle');
    const existingImg = this.panoramaBgMediaElement.querySelector<HTMLImageElement>('img');
    if (resolvedSrc !== null) {
      if (existingImg === null || existingImg.getAttribute('src') !== resolvedSrc) {
        this.panoramaBgMediaElement.innerHTML = `<img src="${resolvedSrc}" alt="" class="screen-bg castle-panorama-bg-img" draggable="false" />`;
      }
    } else if (existingImg !== null) {
      this.panoramaBgMediaElement.innerHTML = '';
    }
  }

  private refreshView(): void {
    this.renderBackgroundMedia();
    this.vaultGoldElement.textContent = `${this.save.vaultGold}`;
    this.renderCastlePanorama();
    this.renderFloatingUpgradeCard();
    this.renderHeroesList();
    this.renderArenaSelector();
    this.renderStartingArmyPreview();
  }

  private renderCastlePanorama(): void {
    const buildingUnitsMarkup = BUILDING_IDS_ORDER.map((buildingId) => {
      const definition = BUILDING_DEFINITIONS[buildingId];
      const level = this.save.buildings[buildingId];
      const placement = PANORAMA_PLACEMENTS[buildingId];
      const isBuilt = level > 0;
      const isMax = level >= definition.maxLevel;
      const isSelected = this.selectedBuildingId === buildingId;

      const hotspotClasses = [
        'castle-panorama-hotspot',
        isBuilt ? 'castle-hotspot-built' : 'castle-hotspot-unbuilt',
        isMax ? 'castle-hotspot-max' : '',
        isSelected ? 'castle-hotspot-selected' : '',
      ]
        .filter((cls) => cls.length > 0)
        .join(' ');

      const labelClasses = [
        'castle-building-label-pill',
        isBuilt ? 'castle-building-label-built' : 'castle-building-label-unbuilt',
        isSelected ? 'castle-building-label-selected' : '',
      ]
        .filter((cls) => cls.length > 0)
        .join(' ');

      const unbuiltMarker = !isBuilt
        ? '<span class="castle-hotspot-plot-plus" aria-hidden="true">+</span>'
        : '';

      const labelInnerMarkup = isBuilt
        ? `<span class="castle-label-lvl-circle">${level}</span><span>${definition.name} • Poz. ${level}</span>`
        : `<span class="castle-label-plus-circle">+</span><span>${definition.name} • Plac</span>`;

      return `
        <button
          type="button"
          class="${hotspotClasses}"
          data-panorama-building="${buildingId}"
          data-hotspot-anchor="${buildingId}"
          style="left: ${placement.plotLeftPercent}%; top: ${placement.plotTopPercent}%; width: ${placement.hitWidthPercent}%; height: ${placement.hitHeightPercent}%; z-index: ${placement.zIndex};"
          aria-label="${definition.name} — poziom ${level} z ${definition.maxLevel}"
        >
          <span class="castle-hotspot-plot-ring" aria-hidden="true"></span>
          <span class="castle-hotspot-artwork" style="width: ${placement.artScalePercent}%; height: ${placement.artScalePercent}%;">
            ${createCastleBuildingGraphicMarkup(buildingId)}
          </span>
          ${unbuiltMarker}
          <span
            class="${labelClasses}"
            style="left: ${placement.labelOffsetXPercent}%; top: ${placement.labelOffsetYPercent}%;"
          >
            ${labelInnerMarkup}
          </span>
        </button>
      `;
    }).join('');

    this.panoramaBuildingsLayerElement.innerHTML = buildingUnitsMarkup;

    const triggers = this.panoramaBuildingsLayerElement.querySelectorAll<HTMLButtonElement>(
      'button[data-panorama-building]'
    );
    triggers.forEach((trigger) => {
      trigger.addEventListener('click', (event: MouseEvent) => {
        event.stopPropagation();
        const rawId = trigger.dataset.panoramaBuilding;
        if (
          rawId === 'barracks' ||
          rawId === 'tavern' ||
          rawId === 'forge' ||
          rawId === 'hospital'
        ) {
          this.toggleBuildingSelection(rawId);
        }
      });
    });
  }

  private renderFloatingUpgradeCard(): void {
    const buildingId = this.selectedBuildingId;
    if (buildingId === null) {
      this.floatingCardHostElement.innerHTML = '';
      return;
    }

    const definition = BUILDING_DEFINITIONS[buildingId];
    const level = this.save.buildings[buildingId];
    const isMax = level >= definition.maxLevel;
    const upgradeCost = getBuildingUpgradeCost(buildingId, level);
    const canAfford = canUpgradeBuilding(this.save, buildingId);
    const currentLines = this.describeBuildingCurrentShort(buildingId, level);
    const nextLines = this.describeBuildingNextShort(buildingId, level);

    const disabledAttr = isMax || !canAfford ? 'disabled' : '';
    const buttonVariant =
      isMax || !canAfford ? 'ornate-btn-slate' : 'ornate-btn-gold';
    const buttonLabel = isMax
      ? 'MAKS.'
      : level === 0
        ? `WYBUDUJ • ${upgradeCost ?? 0} ZŁOTA`
        : `ULEPSZ • ${upgradeCost ?? 0} ZŁOTA`;

    const nextBlockMarkup = !isMax
      ? `<div class="castle-floating-next">${nextLines}</div>`
      : '';

    this.floatingCardHostElement.innerHTML = `
      <div id="castle-floating-card" class="castle-floating-card">
        <div class="castle-floating-header">
          <span class="castle-floating-icon">${BUILDING_ICONS[buildingId]}</span>
          <span class="castle-floating-title">${definition.name} • Poz. ${level}/${definition.maxLevel}</span>
        </div>
        <div class="castle-floating-divider" aria-hidden="true"></div>
        <div class="castle-floating-current">${currentLines}</div>
        ${nextBlockMarkup}
        <button
          id="castle-floating-upgrade-btn"
          type="button"
          class="ornate-btn ${buttonVariant} castle-floating-cta-btn"
          ${disabledAttr}
        >
          <span>${buttonLabel}</span>
        </button>
      </div>
    `;

    const upgradeButton = this.floatingCardHostElement.querySelector<HTMLButtonElement>(
      '#castle-floating-upgrade-btn'
    );
    if (upgradeButton !== null) {
      upgradeButton.addEventListener('click', (event: MouseEvent) => {
        event.stopPropagation();
        this.callbacks.onUpgradeBuilding(buildingId);
      });
    }

    this.positionFloatingUpgradeCard();
  }

  private positionFloatingUpgradeCard(): void {
    const buildingId = this.selectedBuildingId;
    if (buildingId === null) {
      return;
    }

    const cardEl = this.floatingCardHostElement.querySelector<HTMLElement>(
      '#castle-floating-card'
    );
    const anchorEl = this.panoramaBuildingsLayerElement.querySelector<HTMLElement>(
      `[data-hotspot-anchor="${buildingId}"]`
    );
    if (cardEl === null || anchorEl === null) {
      return;
    }

    const viewportRect = this.panoramaViewportElement.getBoundingClientRect();
    const anchorRect = anchorEl.getBoundingClientRect();
    const cardRect = cardEl.getBoundingClientRect();
    if (viewportRect.width <= 0 || viewportRect.height <= 0) {
      return;
    }

    const margin = 10;
    const gap = 8;
    const anchorLeft = anchorRect.left - viewportRect.left;
    const anchorRight = anchorRect.right - viewportRect.left;
    const anchorCenterY = anchorRect.top - viewportRect.top + anchorRect.height * 0.42;

    const placement = PANORAMA_PLACEMENTS[buildingId];
    const rightCandidate = anchorRight + gap;
    const leftCandidate = anchorLeft - cardRect.width - gap;

    let chosenLeft = rightCandidate;
    if (placement.preferredCardSide === 'right') {
      if (rightCandidate + cardRect.width > viewportRect.width - margin) {
        chosenLeft =
          leftCandidate >= margin
            ? leftCandidate
            : viewportRect.width - cardRect.width - margin;
      }
    } else {
      chosenLeft =
        leftCandidate >= margin ? leftCandidate : rightCandidate;
    }

    const clampedLeft = Math.max(
      margin,
      Math.min(chosenLeft, viewportRect.width - cardRect.width - margin)
    );
    const clampedTop = Math.max(
      margin,
      Math.min(
        anchorCenterY - cardRect.height / 2,
        viewportRect.height - cardRect.height - margin
      )
    );

    cardEl.style.left = `${Math.round(clampedLeft)}px`;
    cardEl.style.top = `${Math.round(clampedTop)}px`;
  }

  private formatCompositionShort(comp: ArmyComposition): string {
    const parts: string[] = [`K${comp.dwarf}`, `E${comp.elf}`];
    if (comp.assassin > 0) {
      parts.push(`A${comp.assassin}`);
    }
    return parts.join(' • ');
  }

  private describeBuildingCurrentShort(buildingId: BuildingId, level: number): string {
    if (buildingId === 'barracks') {
      const comp = getStartingArmyComposition(level);
      const limit = getRestStopPurchaseLimit(level);
      return `Start: ${this.formatCompositionShort(comp)} • Zaciąg: ${limit}`;
    }

    if (buildingId === 'tavern') {
      const hpBonus = level * 15;
      const wPct = getHeroAuraPercent('warlord', level);
      const bPct = getHeroAuraPercent('bastion', level);
      const hPct = getHeroAuraPercent('herbalist', level);
      return `Bohater: +${hpBonus} HP •<br/>Aury: +${wPct}% / +${bPct}% / +${hPct}%`;
    }

    if (buildingId === 'forge') {
      const pct = getForgeBonusPercent(level);
      return `Jednostki: +${pct}% DMG • +${pct}% Max HP`;
    }

    const healPct = getHospitalPostBattleHealPercent(level);
    const healCost = getRestStopHealCost(level);
    const discountPct = getHospitalHealDiscountPercent(level);
    if (level === 0) {
      return `Po walce: +0% HP • Medyk: od ${healCost} zł`;
    }
    return `Po walce: +${healPct}% HP • Medyk: od ${healCost} zł (-${discountPct}%)`;
  }

  private describeBuildingNextShort(buildingId: BuildingId, level: number): string {
    if (level >= MAX_BUILDING_LEVEL) {
      return '';
    }

    const nextLevel = level + 1;

    if (buildingId === 'barracks') {
      const nextLimit = getRestStopPurchaseLimit(nextLevel);
      const deltaByNextLevel: Readonly<Record<number, string>> = {
        1: '+1 Asasyn',
        2: '+1 Krasnolud',
        3: '+1 Elf',
        4: '+1 Asasyn',
        5: '+1 K, +1 E, +1 A',
      };
      return `Poz. ${nextLevel}: ${deltaByNextLevel[nextLevel] ?? ''} • Zaciąg: ${nextLimit}`;
    }

    if (buildingId === 'tavern') {
      const unlockNote =
        nextLevel === 1
          ? 'Bastion • '
          : nextLevel === 2
            ? 'Zielarz • '
            : '';
      const wPct = getHeroAuraPercent('warlord', nextLevel);
      const bPct = getHeroAuraPercent('bastion', nextLevel);
      const hPct = getHeroAuraPercent('herbalist', nextLevel);
      return `Poz. ${nextLevel}: ${unlockNote}+${nextLevel * 15} HP •<br/>Aury: +${wPct}% / +${bPct}% / +${hPct}%`;
    }

    if (buildingId === 'forge') {
      const nextPct = getForgeBonusPercent(nextLevel);
      return `Poz. ${nextLevel}: +${nextPct}% DMG • +${nextPct}% Max HP`;
    }

    const nextHealPct = getHospitalPostBattleHealPercent(nextLevel);
    const nextCost = getRestStopHealCost(nextLevel);
    return `Poz. ${nextLevel}: Po walce +${nextHealPct}% HP • Medyk: od ${nextCost} zł`;
  }

  private renderHeroesList(): void {
    const tavernLevel = this.save.buildings.tavern;

    this.heroesListElement.innerHTML = HERO_IDS_ORDER.map((heroId) => {
      const heroDef = HERO_DEFINITIONS[heroId];
      const unlocked = isHeroUnlocked(heroId, tavernLevel);
      const isSelected = this.save.selectedHeroId === heroId;
      const heroMaxHp = getHeroMaxHp(heroId, tavernLevel);
      const shortAura = formatHeroShortAura(heroId, tavernLevel);

      const cardClasses = [
        'castle-hero-card',
        isSelected ? 'castle-hero-card-selected' : '',
        !unlocked ? 'castle-hero-card-locked' : '',
      ]
        .filter((cls) => cls.length > 0)
        .join(' ');

      const topBadgeMarkup = !unlocked
        ? `<span class="castle-hero-pill-locked">Tawerna poz. ${heroDef.unlockTavernLevel}</span>`
        : isSelected
          ? '<span class="castle-hero-pill-selected">WYBRANO</span>'
          : '';

      const disabledAttr = unlocked ? '' : 'disabled';

      return `
        <button
          type="button"
          class="${cardClasses}"
          data-castle-hero="${heroId}"
          ${disabledAttr}
        >
          ${renderHeroPortraitMarkup({
            heroId,
            size: 'md',
            showCodeBadge: true,
            locked: !unlocked,
          })}
          <div class="castle-hero-body">
            <div class="castle-hero-head">
              <span class="castle-hero-name">${heroDef.name}</span>
              ${topBadgeMarkup}
            </div>
            <div class="party-hp-bar castle-hero-hp-bar">
              <div class="party-hp-bar-fill" style="width: 100%"></div>
              <span class="party-hp-bar-text">${heroMaxHp}/${heroMaxHp} HP</span>
            </div>
            <div class="castle-hero-meta-line">
              <span class="party-stat-glyph">⚔</span>
              <span>DMG ${heroDef.baseDmg}</span>
            </div>
            <div class="castle-hero-aura-line">Aura: ${shortAura}</div>
          </div>
        </button>
      `;
    }).join('');

    const heroButtons = this.heroesListElement.querySelectorAll<HTMLButtonElement>(
      'button[data-castle-hero]'
    );
    heroButtons.forEach((button) => {
      button.addEventListener('click', () => {
        const rawHeroId = button.dataset.castleHero;
        if (
          rawHeroId === 'warlord' ||
          rawHeroId === 'bastion' ||
          rawHeroId === 'herbalist'
        ) {
          this.callbacks.onSelectHero(rawHeroId);
        }
      });
    });
  }

  private renderArenaSelector(): void {
    const selectedArena = this.save.selectedArena;
    const maxUnlocked = this.save.maxUnlockedArena;
    const scaling = getArenaScalingPreview(selectedArena);

    this.arenaPrevButton.disabled = selectedArena <= 1;
    this.arenaNextButton.disabled = selectedArena >= maxUnlocked;
    this.arenaTitleElement.textContent = `Arena ${selectedArena}`;
    this.arenaMultipliersElement.innerHTML = `HP/DMG: <strong>x${scaling.heroStatMultiplier.toFixed(2)}</strong> • Nagrody: <strong>x${scaling.goldMultiplier.toFixed(1)}</strong>`;
  }

  private renderStartingArmyPreview(): void {
    const { barracks, forge } = this.save.buildings;
    const composition = getStartingArmyComposition(barracks);

    this.startingArmyListElement.innerHTML = UNIT_TYPES_ORDER.map((unitType) => {
      const unitDef = UNIT_DEFINITIONS[unitType];
      const count = composition[unitType];
      const isEmpty = count <= 0;
      const portraitMarkup = createUnitPortraitMarkup({
        assetKey: getUnitAssetKeyForUnitType(unitType),
        size: 'sm',
        frame: isEmpty ? 'dead' : resolveUnitFrameVariant(unitType),
        dimmed: isEmpty,
      });

      if (isEmpty) {
        return `
          <div class="castle-army-tile castle-army-tile-locked">
            ${portraitMarkup}
            <div class="castle-army-tile-name">${unitDef.name} x0</div>
            <div class="castle-army-tile-stats">Koszary poz. 1</div>
          </div>
        `;
      }

      const stackMaxHp = getPlayerUnitStackMaxHp(unitType, count, forge);
      const stackDmg = getPlayerUnitStackDmg(unitType, count, forge);

      return `
        <div class="castle-army-tile">
          ${portraitMarkup}
          <div class="castle-army-tile-name">${unitDef.name} x${count}</div>
          <div class="castle-army-tile-stats">${stackMaxHp} HP • ${stackDmg} DMG</div>
        </div>
      `;
    }).join('');
  }
}
