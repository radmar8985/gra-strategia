import {
  getPlayerUnitStackDmg,
  getPlayerUnitStackMaxHp,
} from '../core/metaProgression';
import {
  buyUnitAtRestStop,
  canHealPartyAtRestStop,
  getRemainingRestStopPurchases,
  getRestStopCurrentHealCost,
  getRestStopUnitPurchaseCost,
  healPartyAtRestStop,
} from '../core/runLoop';
import {
  FloorRunState,
  RestStopState,
  SaveSlotId,
} from '../core/types';
import { UNIT_DEFINITIONS, UNIT_TYPES_ORDER } from '../data';
import { assetManager } from '../render/assets';
import {
  renderExpeditionPartyCardsMarkup,
  renderExpeditionPartySidebarShell,
} from './partySidebar';
import { renderUnitStackPortraitMarkup } from './portrait';
import { createEmeraldHeartSvg, renderSharedTopBarMarkup } from './topBar';

export interface RestStopScreenCallbacks {
  readonly onStateChanged: (nextFloorState: FloorRunState, nextRestStop: RestStopState) => void;
  readonly onProceedToNextFloor: (nextFloorNumber: 2 | 3) => void;
  readonly onEvacuateToCastle: () => void;
  readonly onManualSave: () => void;
  readonly onReturnToMainMenu: () => void;
}

export class RestStopScreenController {
  private floorState: FloorRunState;
  private restStopState: RestStopState;
  private readonly callbacks: RestStopScreenCallbacks;
  private readonly unsubscribeAssets: () => void;

  private readonly bgMediaElement: HTMLElement;
  private readonly titleElement: HTMLElement;
  private readonly backpackGoldHeaderElement: HTMLElement;
  private readonly manualSaveButton: HTMLButtonElement;
  private readonly mainMenuButton: HTMLButtonElement;
  private readonly recruitHeadingElement: HTMLElement;
  private readonly shopGridElement: HTMLElement;
  private readonly healCaptionElement: HTMLElement;
  private readonly healButton: HTMLButtonElement;
  private readonly nextFloorButton: HTMLButtonElement;
  private readonly nextFloorButtonLabelElement: HTMLElement;
  private readonly evacuateButton: HTMLButtonElement;
  private readonly evacuateButtonLabelElement: HTMLElement;
  private readonly partyListElement: HTMLElement;

  public constructor(
    rootContainer: HTMLElement,
    _slotId: SaveSlotId,
    initialFloorState: FloorRunState,
    initialRestStopState: RestStopState,
    _vaultGold: number,
    callbacks: RestStopScreenCallbacks
  ) {
    this.floorState = initialFloorState;
    this.restStopState = initialRestStopState;
    this.callbacks = callbacks;

    assetManager.preloadAll();
    rootContainer.innerHTML = this.createLayoutMarkup();

    this.bgMediaElement = this.requireElement<HTMLElement>(
      rootContainer,
      '#rest-stop-bg-media'
    );
    this.titleElement = this.requireElement<HTMLElement>(rootContainer, '#rest-stop-title');
    this.backpackGoldHeaderElement = this.requireElement<HTMLElement>(
      rootContainer,
      '#rest-stop-backpack-gold'
    );
    this.manualSaveButton = this.requireElement<HTMLButtonElement>(
      rootContainer,
      '#rest-stop-manual-save-btn'
    );
    this.mainMenuButton = this.requireElement<HTMLButtonElement>(
      rootContainer,
      '#rest-stop-main-menu-btn'
    );
    this.recruitHeadingElement = this.requireElement<HTMLElement>(
      rootContainer,
      '#rest-stop-recruit-heading'
    );
    this.shopGridElement = this.requireElement<HTMLElement>(
      rootContainer,
      '#rest-stop-shop-grid'
    );
    this.healCaptionElement = this.requireElement<HTMLElement>(
      rootContainer,
      '#rest-stop-heal-caption'
    );
    this.healButton = this.requireElement<HTMLButtonElement>(
      rootContainer,
      '#rest-stop-heal-btn'
    );
    this.nextFloorButton = this.requireElement<HTMLButtonElement>(
      rootContainer,
      '#rest-stop-next-floor-btn'
    );
    this.nextFloorButtonLabelElement = this.requireElement<HTMLElement>(
      rootContainer,
      '#rest-stop-next-floor-label'
    );
    this.evacuateButton = this.requireElement<HTMLButtonElement>(
      rootContainer,
      '#rest-stop-evacuate-btn'
    );
    this.evacuateButtonLabelElement = this.requireElement<HTMLElement>(
      rootContainer,
      '#rest-stop-evacuate-label'
    );
    this.partyListElement = this.requireElement<HTMLElement>(
      rootContainer,
      '#rest-stop-party-list'
    );

    this.bindEvents();
    this.refreshView();

    this.unsubscribeAssets = assetManager.subscribe(() => {
      this.refreshView();
    });
  }

  public setFloorRunState(nextFloorState: FloorRunState): void {
    this.floorState = nextFloorState;
    this.refreshView();
  }

  public destroy(): void {
    this.unsubscribeAssets();
  }

  private requireElement<T extends Element>(parent: ParentNode, selector: string): T {
    const element = parent.querySelector<T>(selector);
    if (element === null) {
      throw new Error(`Brak wymaganego elementu ekranu Przystanku: ${selector}`);
    }
    return element;
  }

  private createLayoutMarkup(): string {
    const topBarMarkup = renderSharedTopBarMarkup({
      titleId: 'rest-stop-title',
      initialTitle: `Arena ${this.floorState.arenaNumber} • Przystanek`,
      goldValueId: 'rest-stop-backpack-gold',
      initialGold: this.floorState.backpackGold,
      goldTooltip: 'Złoto w plecaku',
      saveButtonId: 'rest-stop-manual-save-btn',
      menuButtonId: 'rest-stop-main-menu-btn',
    });

    return `
      <div class="expedition-screen-shell">
        ${topBarMarkup}

        <div class="expedition-main-layout">
          <section class="rest-stop-camp-stage">
            <div id="rest-stop-bg-media" class="rest-stop-bg-media" aria-hidden="true"></div>
            <div class="rest-stop-bottom-gradient" aria-hidden="true"></div>

            <div class="rest-stop-bottom-dock">
              <div class="rest-stop-dock-cards-row">
                <div class="rest-stop-recruit-group">
                  <div id="rest-stop-recruit-heading" class="rest-stop-dock-heading">ZACIĄG (0/0)</div>
                  <div id="rest-stop-shop-grid" class="rest-stop-shop-grid"></div>
                </div>

                <div class="rest-stop-medic-group">
                  <div class="rest-stop-dock-heading">MEDYK</div>
                  <div class="rest-stop-medic-card">
                    <div class="rest-stop-medic-icon-wrap">
                      ${createEmeraldHeartSvg('rest-stop-heart-svg')}
                    </div>
                    <div id="rest-stop-heal-caption" class="rest-stop-medic-caption"></div>
                    <button id="rest-stop-heal-btn" type="button" class="ornate-btn ornate-btn-gold rest-stop-card-btn">
                      <span>ULECZ ARMIĘ</span>
                    </button>
                  </div>
                </div>
              </div>

              <div class="rest-stop-dock-actions-row">
                <button id="rest-stop-next-floor-btn" type="button" class="ornate-btn ornate-btn-emerald rest-stop-cta-btn">
                  <span class="ornate-btn-glyph">⚔</span>
                  <span id="rest-stop-next-floor-label">IDŹ NA PIĘTRO 2</span>
                </button>
                <button id="rest-stop-evacuate-btn" type="button" class="ornate-btn ornate-btn-amber rest-stop-cta-btn">
                  <span class="ornate-btn-glyph">🏰</span>
                  <span id="rest-stop-evacuate-label">EWAKUACJA (0)</span>
                </button>
              </div>
            </div>
          </section>

          ${renderExpeditionPartySidebarShell('rest-stop-party-list')}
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

    this.healButton.addEventListener('click', () => {
      const result = healPartyAtRestStop(this.floorState, this.restStopState);
      this.floorState = result.floorState;
      this.restStopState = result.restStop;
      this.callbacks.onStateChanged(this.floorState, this.restStopState);
      this.refreshView();
    });

    this.nextFloorButton.addEventListener('click', () => {
      this.callbacks.onProceedToNextFloor(this.restStopState.nextFloorNumber);
    });

    this.evacuateButton.addEventListener('click', () => {
      this.callbacks.onEvacuateToCastle();
    });
  }

  private renderBackgroundMedia(): void {
    const resolvedSrc = assetManager.getResolvedSrc('bg_intermission');
    const existingImg = this.bgMediaElement.querySelector<HTMLImageElement>('img');
    if (resolvedSrc !== null) {
      if (existingImg === null || existingImg.getAttribute('src') !== resolvedSrc) {
        this.bgMediaElement.innerHTML = `<img src="${resolvedSrc}" alt="" class="screen-bg rest-stop-bg-img" draggable="false" />`;
      }
    } else if (existingImg !== null) {
      this.bgMediaElement.innerHTML = '';
    }
  }

  private refreshView(): void {
    this.renderBackgroundMedia();
    const remainingPurchases = getRemainingRestStopPurchases(this.restStopState);

    this.titleElement.textContent = `Arena ${this.floorState.arenaNumber} • Przystanek`;
    this.backpackGoldHeaderElement.textContent = `${this.floorState.backpackGold}`;
    this.recruitHeadingElement.textContent = `ZACIĄG (${remainingPurchases}/${this.restStopState.purchaseLimit})`;

    this.renderPartySidebar();
    this.renderShopCards(remainingPurchases);
    this.renderHealSection();

    this.nextFloorButtonLabelElement.textContent = `IDŹ NA PIĘTRO ${this.restStopState.nextFloorNumber}`;
    this.evacuateButtonLabelElement.textContent = `EWAKUACJA (${this.floorState.backpackGold})`;
  }

  private renderPartySidebar(): void {
    this.partyListElement.innerHTML = renderExpeditionPartyCardsMarkup(
      this.floorState.hero,
      this.floorState.army,
      this.floorState.buildingLevels
    );
  }

  private renderShopCards(remainingPurchases: number): void {
    const forgeLevel = this.floorState.buildingLevels.forge;

    this.shopGridElement.innerHTML = UNIT_TYPES_ORDER.map((unitType) => {
      const unitDef = UNIT_DEFINITIONS[unitType];
      const purchaseCost = getRestStopUnitPurchaseCost(this.floorState, unitType);
      const hasEnoughGold = this.floorState.backpackGold >= purchaseCost;
      const canBuy = remainingPurchases > 0 && hasEnoughGold;
      const disabledAttr = canBuy ? '' : 'disabled';
      const existingStack = this.floorState.army.find((stack) => stack.unitType === unitType);
      const currentCount = existingStack !== undefined ? existingStack.count : 0;
      const currentMaxHp = existingStack?.maxHp ?? 0;
      const currentDmg =
        currentCount > 0 ? getPlayerUnitStackDmg(unitType, currentCount, forgeLevel) : 0;
      const nextMaxHp = getPlayerUnitStackMaxHp(unitType, currentCount + 1, forgeLevel);
      const nextDmg = getPlayerUnitStackDmg(unitType, currentCount + 1, forgeLevel);
      const addedHp = nextMaxHp - currentMaxHp;
      const addedDmg = nextDmg - currentDmg;

      const btnClass = canBuy
        ? 'ornate-btn ornate-btn-gold rest-stop-card-btn'
        : 'ornate-btn ornate-btn-slate rest-stop-card-btn';

      return `
        <article class="rest-stop-recruit-card ${canBuy ? 'rest-stop-recruit-card-ready' : ''}">
          <div class="rest-stop-recruit-top">
            ${renderUnitStackPortraitMarkup({
              unitType,
              count: Math.max(1, currentCount),
              size: 'md',
              badgeMode: 'none',
            })}
            <div class="rest-stop-recruit-info">
              <div class="rest-stop-recruit-name">${unitDef.name}</div>
              <div class="rest-stop-recruit-gain">+${addedHp} HP • +${addedDmg} DMG</div>
            </div>
          </div>
          <button
            type="button"
            class="${btnClass}"
            data-buy-unit="${unitType}"
            ${disabledAttr}
          >
            <span>WERBUJ (${purchaseCost} zł)</span>
          </button>
        </article>
      `;
    }).join('');

    const buyButtons = this.shopGridElement.querySelectorAll<HTMLButtonElement>(
      'button[data-buy-unit]'
    );
    buyButtons.forEach((button) => {
      button.addEventListener('click', () => {
        const unitType = button.dataset.buyUnit;
        if (unitType === 'dwarf' || unitType === 'elf' || unitType === 'assassin') {
          const result = buyUnitAtRestStop(this.floorState, this.restStopState, unitType);
          this.floorState = result.floorState;
          this.restStopState = result.restStop;
          this.callbacks.onStateChanged(this.floorState, this.restStopState);
          this.refreshView();
        }
      });
    });
  }

  private renderHealSection(): void {
    const effectiveHealCost = getRestStopCurrentHealCost(
      this.floorState,
      this.restStopState.floorNumberCompleted
    );
    if (this.restStopState.healCost !== effectiveHealCost) {
      this.restStopState = {
        ...this.restStopState,
        healCost: effectiveHealCost,
      };
    }
    const needsHeal = canHealPartyAtRestStop(this.floorState);
    const hasEnoughGold = this.floorState.backpackGold >= effectiveHealCost;
    const canHeal = needsHeal && hasEnoughGold;

    this.healCaptionElement.textContent = `Pełne uleczenie armii (${effectiveHealCost} zł)`;
    this.healButton.disabled = !canHeal;
    this.healButton.className = canHeal
      ? 'ornate-btn ornate-btn-gold rest-stop-card-btn'
      : 'ornate-btn ornate-btn-slate rest-stop-card-btn';
  }
}
