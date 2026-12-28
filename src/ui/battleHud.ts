import { executeEnemyAiTurn } from '../core/ai';
import {
  canPlayerSkipPostMoveAttack,
  createStarterTestBattleState,
  forceDevBattleDefeat,
  forceDevBattleVictory,
  formatPieceDisplayName,
  getEffectiveAttackDamage,
  getPieceAt,
  getSelectedPiece,
  handleBoardTileClick,
  healPlayerPiecesInBattle,
  isPieceBlockedByAntiSpam,
  isRangedPieceEngagedInMelee,
  isSamePosition,
  reinforcePlayerArmyInBattle,
  selectDeploymentHero,
  skipPlayerPostMoveAttack,
  startCombatPhase,
} from '../core/battle';
import {
  formatHeroShortAura,
  getHeroAuraPercent,
  getHeroAuraValue,
} from '../core/metaProgression';
import {
  BattleState,
  BoardPiece,
  EnemyEncounterSpec,
  FloorNumber,
  GridPosition,
  HospitalHealReport,
  SaveSlotId,
} from '../core/types';
import { ECONOMY_CONSTANTS, HERO_DEFINITIONS, HERO_IDS_ORDER } from '../data';
import { assetManager } from '../render/assets';
import { BattleCanvasRenderer } from '../render/battleRenderer';
import {
  renderBoardPiecePortraitMarkup,
  renderHeroPortraitMarkup,
} from './portrait';
import { createCrestShieldSvg, createMenuGearSvg } from './topBar';

const AI_TURN_BASE_DELAY_MS = 350;

export interface RunBattleSession {
  readonly slotId: SaveSlotId;
  readonly initialBattleState: BattleState;
  readonly encounter: EnemyEncounterSpec;
  readonly floorNumber: FloorNumber;
  readonly onVictoryResolved: (finalBattleState: BattleState) => HospitalHealReport | null;
  readonly onContinueAfterVictory: () => void;
  readonly onDefeatConfirmed: () => void;
  readonly onReturnToMainMenuConfirmed: () => void;
  readonly onBattleStateChanged?: (state: BattleState) => void;
}

export class BattleScreenController {
  private state: BattleState;
  private runSession: RunBattleSession | null = null;
  private readonly unsubscribeAssets: () => void;
  private victoryResolvedForSession = false;
  private postBattleHospitalReport: HospitalHealReport | null = null;
  private leaveConfirmOpen = false;
  private resultOverlayDelayPending = false;
  private hoveredTile: GridPosition | null = null;
  private hoveredRosterPieceId: string | null = null;
  private aiTurnTimeoutId: number | null = null;
  private resultOverlayTimeoutId: number | null = null;
  private readonly renderer: BattleCanvasRenderer;
  private readonly canvasElement: HTMLCanvasElement;
  private readonly encounterTitleElement: HTMLElement;
  private readonly phaseBadgeElement: HTMLElement;
  private readonly heroSwitcherBoxElement: HTMLElement;
  private readonly heroButtonsContainerElement: HTMLElement;
  private readonly turnBannerBoxElement: HTMLElement;
  private readonly turnHeadlineElement: HTMLElement;
  private readonly statusMessageElement: HTMLElement;
  private readonly selectionTitleElement: HTMLElement;
  private readonly selectionCardElement: HTMLElement;
  private readonly playerRosterElement: HTMLElement;
  private readonly enemyRosterElement: HTMLElement;
  private readonly actionLogListElement: HTMLElement;
  private readonly startBattleButton: HTMLButtonElement;
  private readonly endTurnButton: HTMLButtonElement;
  private readonly resetBattleButton: HTMLButtonElement;
  private readonly resetButtonLabelElement: HTMLElement;
  private readonly resultOverlayElement: HTMLElement;
  private readonly resultCardElement: HTMLElement;
  private readonly resultEyebrowElement: HTMLElement;
  private readonly resultTitleElement: HTMLElement;
  private readonly resultSummaryElement: HTMLElement;
  private readonly resultHospitalBannerElement: HTMLElement;
  private readonly primaryResultButton: HTMLButtonElement;
  private readonly primaryResultLabelElement: HTMLElement;
  private readonly battleMainMenuButton: HTMLButtonElement;
  private readonly leaveOverlayElement: HTMLElement;
  private readonly confirmLeaveButton: HTMLButtonElement;
  private readonly cancelLeaveButton: HTMLButtonElement;

  private readonly handleWindowResize = (): void => {
    this.renderer.configureCanvasResolution(true);
    this.renderer.render(
      this.state,
      this.hoveredTile,
      this.getHoveredRosterPiece()?.id ?? null
    );
  };

  public constructor(
    rootContainer: HTMLElement,
    initialRunSession: RunBattleSession | null = null
  ) {
    this.runSession = initialRunSession;
    this.state =
      initialRunSession !== null
        ? initialRunSession.initialBattleState
        : createStarterTestBattleState('warlord');

    assetManager.preloadAll();
    rootContainer.innerHTML = this.createLayoutMarkup();

    this.canvasElement = this.requireElement<HTMLCanvasElement>(rootContainer, '#battle-canvas');
    this.encounterTitleElement = this.requireElement<HTMLElement>(
      rootContainer,
      '#encounter-title'
    );
    this.phaseBadgeElement = this.requireElement<HTMLElement>(rootContainer, '#phase-badge');
    this.heroSwitcherBoxElement = this.requireElement<HTMLElement>(
      rootContainer,
      '#hero-switcher-box'
    );
    this.heroButtonsContainerElement = this.requireElement<HTMLElement>(
      rootContainer,
      '#hero-switcher-buttons'
    );
    this.turnBannerBoxElement = this.requireElement<HTMLElement>(
      rootContainer,
      '#turn-banner-box'
    );
    this.turnHeadlineElement = this.requireElement<HTMLElement>(rootContainer, '#turn-headline');
    this.statusMessageElement = this.requireElement<HTMLElement>(
      rootContainer,
      '#status-message'
    );
    this.selectionTitleElement = this.requireElement<HTMLElement>(
      rootContainer,
      '#selection-title'
    );
    this.selectionCardElement = this.requireElement<HTMLElement>(
      rootContainer,
      '#selection-card'
    );
    this.playerRosterElement = this.requireElement<HTMLElement>(rootContainer, '#player-roster');
    this.enemyRosterElement = this.requireElement<HTMLElement>(rootContainer, '#enemy-roster');
    this.actionLogListElement = this.requireElement<HTMLElement>(
      rootContainer,
      '#action-log-list'
    );
    this.startBattleButton = this.requireElement<HTMLButtonElement>(
      rootContainer,
      '#start-battle-btn'
    );
    this.endTurnButton = this.requireElement<HTMLButtonElement>(rootContainer, '#end-turn-btn');
    this.resetBattleButton = this.requireElement<HTMLButtonElement>(
      rootContainer,
      '#reset-battle-btn'
    );
    this.resetButtonLabelElement = this.requireElement<HTMLElement>(
      rootContainer,
      '#reset-btn-label'
    );
    this.resultOverlayElement = this.requireElement<HTMLElement>(
      rootContainer,
      '#battle-result-overlay'
    );
    this.resultCardElement = this.requireElement<HTMLElement>(
      rootContainer,
      '#battle-result-card'
    );
    this.resultEyebrowElement = this.requireElement<HTMLElement>(
      rootContainer,
      '#result-eyebrow'
    );
    this.resultTitleElement = this.requireElement<HTMLElement>(rootContainer, '#result-title');
    this.resultSummaryElement = this.requireElement<HTMLElement>(
      rootContainer,
      '#result-summary'
    );
    this.resultHospitalBannerElement = this.requireElement<HTMLElement>(
      rootContainer,
      '#result-hospital-banner'
    );
    this.primaryResultButton = this.requireElement<HTMLButtonElement>(
      rootContainer,
      '#play-again-btn'
    );
    this.primaryResultLabelElement = this.requireElement<HTMLElement>(
      rootContainer,
      '#primary-result-label'
    );
    this.battleMainMenuButton = this.requireElement<HTMLButtonElement>(
      rootContainer,
      '#battle-main-menu-btn'
    );
    this.leaveOverlayElement = this.requireElement<HTMLElement>(
      rootContainer,
      '#battle-leave-overlay'
    );
    this.confirmLeaveButton = this.requireElement<HTMLButtonElement>(
      rootContainer,
      '#battle-confirm-leave-btn'
    );
    this.cancelLeaveButton = this.requireElement<HTMLButtonElement>(
      rootContainer,
      '#battle-cancel-leave-btn'
    );

    this.renderer = new BattleCanvasRenderer(this.canvasElement);
    this.bindEvents();
    this.refreshView(0);

    this.unsubscribeAssets = assetManager.subscribe(() => {
      this.renderHeroSwitcher();
      this.renderSelectionDetails();
      this.renderRosterLists();
    });
  }

  public startRunEncounter(session: RunBattleSession): void {
    this.cancelPendingTimers();
    this.runSession = session;
    this.victoryResolvedForSession = false;
    this.postBattleHospitalReport = null;
    this.leaveConfirmOpen = false;
    this.resultOverlayDelayPending = false;
    this.hoveredTile = null;
    this.hoveredRosterPieceId = null;
    this.state = session.initialBattleState;
    this.renderer.resetAnimations();
    this.refreshView(0);
  }

  public isBattleActive(): boolean {
    return this.state.phase !== 'finished';
  }

  public forceDevVictory(): void {
    if (this.state.phase === 'finished') {
      return;
    }
    this.cancelPendingTimers();
    this.resultOverlayDelayPending = false;
    this.state = forceDevBattleVictory(this.state);
    this.refreshView(0);
  }

  public forceDevDefeat(): void {
    if (this.state.phase === 'finished') {
      return;
    }
    this.cancelPendingTimers();
    this.resultOverlayDelayPending = false;
    this.state = forceDevBattleDefeat(this.state);
    this.refreshView(0);
  }

  public healPlayerArmyInBattle(): void {
    if (this.state.phase === 'finished') {
      return;
    }
    const nextState = healPlayerPiecesInBattle(this.state);
    this.applyBattleStateTransition(nextState);
  }

  public reinforcePlayerArmyInBattle(): void {
    if (this.state.phase === 'finished') {
      return;
    }
    this.state = reinforcePlayerArmyInBattle(this.state);
    this.refreshView(0);
  }

  public destroy(): void {
    this.cancelPendingTimers();
    this.unsubscribeAssets();
    this.hoveredTile = null;
    this.hoveredRosterPieceId = null;
    window.removeEventListener('resize', this.handleWindowResize);
    this.renderer.destroy();
  }

  private requireElement<T extends Element>(parent: ParentNode, selector: string): T {
    const element = parent.querySelector<T>(selector);
    if (element === null) {
      throw new Error(`Brak wymaganego elementu interfejsu: ${selector}`);
    }
    return element;
  }

  private createLayoutMarkup(): string {
    return `
      <div class="battle-screen-shell">
        <header class="fantasy-topbar battle-topbar">
          <div class="fantasy-topbar-left">
            <span class="fantasy-topbar-crest">
              ${createCrestShieldSvg('topbar-crest-svg')}
            </span>
            <h1 id="encounter-title" class="fantasy-topbar-title"></h1>
          </div>

          <div class="fantasy-topbar-center">
            <span id="phase-badge" class="phase-badge"></span>
          </div>

          <div class="fantasy-topbar-right">
            <button id="battle-main-menu-btn" type="button" class="topbar-action-btn">
              ${createMenuGearSvg()}
              <span>MENU</span>
            </button>
          </div>
        </header>

        <div class="battle-main-layout">
          <section class="battle-board-panel">
            <div class="canvas-wrapper">
              <canvas id="battle-canvas"></canvas>
            </div>
            <footer class="board-legend">
              <span class="legend-item"><i class="shape-aura-box"></i> Aura gracza</span>
              <span class="legend-item"><i class="shape-enemy-aura-box"></i> Aura Arcywroga</span>
              <span class="legend-item"><i class="shape-move-box"></i> Ruch</span>
              <span class="legend-item"><i class="shape-attack-box"></i> Atak</span>
            </footer>
          </section>

          <aside class="battle-hud-panel">
            <span class="ornate-corner ornate-corner-tl" aria-hidden="true"></span>
            <span class="ornate-corner ornate-corner-tr" aria-hidden="true"></span>
            <span class="ornate-corner ornate-corner-bl" aria-hidden="true"></span>
            <span class="ornate-corner ornate-corner-br" aria-hidden="true"></span>

            <section id="hero-switcher-box" class="hero-switcher-section hidden">
              <div class="section-heading">BOHATER</div>
              <div id="hero-switcher-buttons" class="hero-switcher-buttons"></div>
            </section>

            <section id="turn-banner-box" class="turn-banner-box">
              <div id="turn-headline" class="turn-headline"></div>
              <p id="status-message" class="turn-subline"></p>
            </section>

            <section class="selection-section">
              <div id="selection-title" class="section-heading">WYBRANA FIGURA</div>
              <div id="selection-card" class="selection-card"></div>
            </section>

            <section class="rosters-grid">
              <div class="roster-column">
                <div class="section-heading">TWOJA ARMIA</div>
                <ul id="player-roster" class="roster-list"></ul>
              </div>
              <div class="roster-column">
                <div class="section-heading">SIŁY WROGA</div>
                <ul id="enemy-roster" class="roster-list"></ul>
              </div>
            </section>

            <section class="action-log-section">
              <div class="section-heading">OSTATNIE AKCJE</div>
              <div class="action-log-box">
                <ul id="action-log-list" class="action-log-list"></ul>
              </div>
            </section>

            <footer class="actions-box">
              <button id="start-battle-btn" type="button" class="ornate-btn ornate-btn-emerald battle-action-btn">
                <span class="ornate-btn-glyph">⚔</span>
                <span>ROZPOCZNIJ WALKĘ</span>
              </button>
              <button id="end-turn-btn" type="button" class="ornate-btn ornate-btn-gold battle-action-btn hidden">
                <span>ZAKOŃCZ TURĘ</span>
              </button>
              <button id="reset-battle-btn" type="button" class="ornate-btn ornate-btn-slate battle-action-btn">
                <span id="reset-btn-label">RESETUJ</span>
              </button>
            </footer>
          </aside>
        </div>

        <div id="battle-result-overlay" class="result-overlay hidden">
          <div id="battle-result-card" class="result-card fantasy-ornate-panel">
            <div id="result-eyebrow" class="result-eyebrow">KONIEC STARCIA</div>
            <h2 id="result-title" class="result-title"></h2>
            <p id="result-summary" class="result-summary"></p>
            <div id="result-hospital-banner" class="result-hospital-banner hidden"></div>
            <div class="result-actions-stack">
              <button id="play-again-btn" type="button" class="ornate-btn ornate-btn-emerald result-play-again-btn">
                <span id="primary-result-label">DALEJ</span>
              </button>
            </div>
          </div>
        </div>

        <div id="battle-leave-overlay" class="result-overlay hidden">
          <div class="result-card fantasy-ornate-panel result-card-defeat battle-leave-card">
            <div class="result-eyebrow">TRWA BITWA</div>
            <h2 class="result-title battle-leave-title">Powrót do Menu?</h2>
            <p class="result-summary">
              Bieżąca bitwa nie zostanie zapisana. Po wznowieniu wrócisz do stanu sprzed rozpoczęcia walki.
            </p>
            <div class="result-actions-stack">
              <button id="battle-confirm-leave-btn" type="button" class="ornate-btn ornate-btn-crimson result-play-again-btn">
                <span>WYJDŹ DO MENU</span>
              </button>
              <button id="battle-cancel-leave-btn" type="button" class="ornate-btn ornate-btn-slate result-secondary-btn">
                <span>ZOSTAŃ W WALCE</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    `;
  }

  private bindEvents(): void {
    this.canvasElement.addEventListener('click', (event: MouseEvent) => {
      if (this.state.phase === 'finished' || this.leaveConfirmOpen) {
        return;
      }
      if (this.state.phase === 'combat' && this.state.activeSide !== 'player') {
        return;
      }

      const clickedTile = this.renderer.getGridPositionFromClientPoint(
        event.clientX,
        event.clientY
      );
      if (clickedTile === null) {
        return;
      }

      const nextState = handleBoardTileClick(this.state, clickedTile);
      this.applyBattleStateTransition(nextState);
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
        if (this.state.selectedPieceId === null && this.hoveredRosterPieceId === null) {
          this.renderSelectionDetails();
        }
        this.renderer.render(
          this.state,
          this.hoveredTile,
          this.getHoveredRosterPiece()?.id ?? null
        );
      }
    });

    this.canvasElement.addEventListener('mouseleave', () => {
      if (this.hoveredTile !== null) {
        this.hoveredTile = null;
        if (this.state.selectedPieceId === null && this.hoveredRosterPieceId === null) {
          this.renderSelectionDetails();
        }
        this.renderer.render(
          this.state,
          this.hoveredTile,
          this.getHoveredRosterPiece()?.id ?? null
        );
      }
    });

    this.startBattleButton.addEventListener('click', () => {
      this.cancelPendingTimers();
      this.resultOverlayDelayPending = false;
      this.state = startCombatPhase(this.state);
      this.refreshView(0);
    });

    this.endTurnButton.addEventListener('click', () => {
      if (!canPlayerSkipPostMoveAttack(this.state)) {
        return;
      }
      const nextState = skipPlayerPostMoveAttack(this.state);
      this.applyBattleStateTransition(nextState);
    });

    this.resetBattleButton.addEventListener('click', () => {
      this.resetToDeployment();
    });

    this.primaryResultButton.addEventListener('click', () => {
      this.handlePrimaryResultAction();
    });

    this.battleMainMenuButton.addEventListener('click', () => {
      if (this.leaveConfirmOpen) {
        return;
      }
      this.cancelPendingAiTurn();
      this.leaveConfirmOpen = true;
      this.leaveOverlayElement.classList.remove('hidden');
    });

    this.cancelLeaveButton.addEventListener('click', () => {
      if (!this.leaveConfirmOpen) {
        return;
      }
      this.leaveConfirmOpen = false;
      this.leaveOverlayElement.classList.add('hidden');
      this.scheduleAiTurnIfNeeded(0);
    });

    this.confirmLeaveButton.addEventListener('click', () => {
      this.cancelPendingTimers();
      this.leaveConfirmOpen = false;
      this.leaveOverlayElement.classList.add('hidden');
      this.runSession?.onReturnToMainMenuConfirmed();
    });

    window.addEventListener('resize', this.handleWindowResize);
  }

  private applyBattleStateTransition(nextState: BattleState): void {
    const prevState = this.state;
    this.state = nextState;

    const animDurationMs =
      prevState !== nextState ? this.renderer.recordTransition(prevState, nextState) : 0;

    if (
      nextState.phase === 'finished' &&
      prevState.phase !== 'finished' &&
      animDurationMs > 0
    ) {
      this.cancelPendingResultOverlay();
      this.resultOverlayDelayPending = true;
      this.resultOverlayTimeoutId = window.setTimeout(() => {
        this.resultOverlayTimeoutId = null;
        this.resultOverlayDelayPending = false;
        this.renderResultOverlay();
      }, animDurationMs + 65);
    }

    this.refreshView(animDurationMs);
  }

  private handlePrimaryResultAction(): void {
    this.cancelPendingTimers();
    this.resultOverlayDelayPending = false;

    if (this.runSession === null) {
      this.resetToDeployment();
      return;
    }

    if (this.state.result === 'victory') {
      if (!this.victoryResolvedForSession) {
        this.victoryResolvedForSession = true;
        this.postBattleHospitalReport = this.runSession.onVictoryResolved(this.state);
      }
      this.runSession.onContinueAfterVictory();
      return;
    }

    if (this.state.result === 'defeat') {
      this.runSession.onDefeatConfirmed();
    }
  }

  private cancelPendingAiTurn(): void {
    if (this.aiTurnTimeoutId !== null) {
      window.clearTimeout(this.aiTurnTimeoutId);
      this.aiTurnTimeoutId = null;
    }
  }

  private cancelPendingResultOverlay(): void {
    if (this.resultOverlayTimeoutId !== null) {
      window.clearTimeout(this.resultOverlayTimeoutId);
      this.resultOverlayTimeoutId = null;
    }
  }

  private cancelPendingTimers(): void {
    this.cancelPendingAiTurn();
    this.cancelPendingResultOverlay();
  }

  private scheduleAiTurnIfNeeded(minWaitMs: number): void {
    if (
      this.leaveConfirmOpen ||
      this.state.phase !== 'combat' ||
      this.state.activeSide !== 'enemy'
    ) {
      this.cancelPendingAiTurn();
      return;
    }

    if (this.aiTurnTimeoutId !== null) {
      return;
    }

    const delayMs = Math.max(AI_TURN_BASE_DELAY_MS, minWaitMs + 95);

    this.aiTurnTimeoutId = window.setTimeout(() => {
      this.aiTurnTimeoutId = null;
      if (
        this.leaveConfirmOpen ||
        this.state.phase !== 'combat' ||
        this.state.activeSide !== 'enemy'
      ) {
        return;
      }
      const nextState = executeEnemyAiTurn(this.state);
      this.applyBattleStateTransition(nextState);
    }, delayMs);
  }

  private resetToDeployment(): void {
    if (this.runSession !== null) {
      if (this.state.phase !== 'deployment') {
        return;
      }
      this.cancelPendingTimers();
      this.resultOverlayDelayPending = false;
      this.hoveredRosterPieceId = null;
      this.state = this.runSession.initialBattleState;
      this.renderer.resetAnimations();
      this.refreshView(0);
      return;
    }

    this.cancelPendingTimers();
    this.resultOverlayDelayPending = false;
    this.hoveredRosterPieceId = null;
    this.state = createStarterTestBattleState(this.state.selectedHeroId);
    this.renderer.resetAnimations();
    this.refreshView(0);
  }

  private resolveRunVictoryIfNeeded(): void {
    if (
      this.runSession !== null &&
      this.state.phase === 'finished' &&
      this.state.result === 'victory' &&
      !this.victoryResolvedForSession
    ) {
      this.victoryResolvedForSession = true;
      this.postBattleHospitalReport = this.runSession.onVictoryResolved(this.state);
    }
  }

  private getHoveredRosterPiece(): BoardPiece | null {
    if (this.hoveredRosterPieceId === null) {
      return null;
    }
    return (
      this.state.pieces.find(
        (piece) => piece.id === this.hoveredRosterPieceId && piece.currentHp > 0
      ) ?? null
    );
  }

  private refreshView(latestAnimDurationMs: number): void {
    if (this.hoveredRosterPieceId !== null && this.getHoveredRosterPiece() === null) {
      this.hoveredRosterPieceId = null;
    }
    this.resolveRunVictoryIfNeeded();
    this.leaveOverlayElement.classList.toggle('hidden', !this.leaveConfirmOpen);
    this.encounterTitleElement.textContent = this.state.encounterTitle;
    this.updateHeaderAndPhaseControls();
    this.renderHeroSwitcher();
    this.renderTurnBanner();
    this.renderSelectionDetails();
    this.renderRosterLists();
    this.renderActionLog();
    this.renderResultOverlay();
    this.renderer.render(
      this.state,
      this.hoveredTile,
      this.getHoveredRosterPiece()?.id ?? null
    );
    this.scheduleAiTurnIfNeeded(latestAnimDurationMs);
    this.runSession?.onBattleStateChanged?.(this.state);
  }

  private updateHeaderAndPhaseControls(): void {
    const isRunBattle = this.runSession !== null;

    if (this.state.phase === 'deployment') {
      this.phaseBadgeElement.textContent = 'Rozstawienie';
      this.phaseBadgeElement.className = 'phase-badge phase-deployment';

      if (isRunBattle) {
        this.heroSwitcherBoxElement.classList.add('hidden');
      } else {
        this.heroSwitcherBoxElement.classList.remove('hidden');
      }

      this.startBattleButton.classList.remove('hidden');
      this.startBattleButton.disabled = false;
      this.endTurnButton.classList.add('hidden');
      this.resetBattleButton.classList.remove('hidden');
      this.resetBattleButton.disabled = false;
      this.resetButtonLabelElement.textContent = 'RESETUJ ROZSTAWIENIE';
      return;
    }

    this.heroSwitcherBoxElement.classList.add('hidden');
    this.startBattleButton.classList.add('hidden');

    if (this.state.phase === 'combat') {
      if (this.state.activeSide === 'player') {
        this.phaseBadgeElement.textContent = `Tura ${this.state.turnNumber} • Gracz`;
        this.phaseBadgeElement.className = 'phase-badge phase-player-turn';
      } else {
        this.phaseBadgeElement.textContent = `Tura ${this.state.turnNumber} • Wróg`;
        this.phaseBadgeElement.className = 'phase-badge phase-combat';
      }

      if (isRunBattle) {
        this.resetBattleButton.classList.add('hidden');
        this.endTurnButton.classList.remove('hidden');
        this.endTurnButton.disabled = !canPlayerSkipPostMoveAttack(this.state);
      } else {
        this.resetBattleButton.classList.remove('hidden');
        this.resetBattleButton.disabled = false;
        this.resetButtonLabelElement.textContent = 'RESETUJ WALKĘ';

        if (canPlayerSkipPostMoveAttack(this.state)) {
          this.endTurnButton.classList.remove('hidden');
          this.endTurnButton.disabled = false;
        } else {
          this.endTurnButton.classList.add('hidden');
        }
      }
      return;
    }

    this.endTurnButton.classList.add('hidden');
    if (isRunBattle) {
      this.resetBattleButton.classList.add('hidden');
    } else {
      this.resetBattleButton.classList.remove('hidden');
      this.resetButtonLabelElement.textContent = 'RESETUJ WALKĘ';
    }

    if (this.state.result === 'victory') {
      this.phaseBadgeElement.textContent = 'Zwycięstwo';
      this.phaseBadgeElement.className = 'phase-badge phase-victory';
    } else {
      this.phaseBadgeElement.textContent = 'Porażka';
      this.phaseBadgeElement.className = 'phase-badge phase-combat';
    }
  }

  private renderHeroSwitcher(): void {
    if (this.state.phase !== 'deployment' || this.runSession !== null) {
      return;
    }

    this.heroButtonsContainerElement.innerHTML = HERO_IDS_ORDER.map((heroId) => {
      const hero = HERO_DEFINITIONS[heroId];
      const shortAura = formatHeroShortAura(heroId, this.state.tavernLevel);
      const isActive = this.state.selectedHeroId === heroId;
      const activeClass = isActive ? 'hero-choice-card-active' : '';

      return `
        <button
          type="button"
          class="hero-choice-card ${activeClass}"
          data-hero-id="${heroId}"
        >
          <div class="hero-card-main">
            ${renderHeroPortraitMarkup({ heroId, size: 'xs', showCodeBadge: false })}
            <div class="hero-card-titles">
              <span class="hero-card-name">${hero.name}</span>
              <span class="hero-card-bonus">${shortAura}</span>
            </div>
          </div>
        </button>
      `;
    }).join('');

    const buttons =
      this.heroButtonsContainerElement.querySelectorAll<HTMLButtonElement>(
        'button[data-hero-id]'
      );
    buttons.forEach((button) => {
      button.addEventListener('click', () => {
        const rawHeroId = button.dataset.heroId;
        if (
          rawHeroId === 'warlord' ||
          rawHeroId === 'bastion' ||
          rawHeroId === 'herbalist'
        ) {
          this.state = selectDeploymentHero(this.state, rawHeroId);
          this.refreshView(0);
        }
      });
    });
  }

  private renderTurnBanner(): void {
    this.statusMessageElement.textContent = this.state.statusMessage;

    if (this.state.phase === 'deployment') {
      const heroDef = HERO_DEFINITIONS[this.state.selectedHeroId];
      const shortAura = formatHeroShortAura(
        this.state.selectedHeroId,
        this.state.tavernLevel
      );
      this.turnBannerBoxElement.className = 'turn-banner-box turn-banner-deployment';
      this.turnHeadlineElement.textContent = `ROZSTAWIENIE • ${heroDef.name.toUpperCase()} (${shortAura})`;
      return;
    }

    if (this.state.phase === 'finished') {
      const isVictory = this.state.result === 'victory';
      this.turnBannerBoxElement.className = isVictory
        ? 'turn-banner-box turn-banner-victory'
        : 'turn-banner-box turn-banner-defeat';
      this.turnHeadlineElement.textContent = isVictory
        ? `TURA ${this.state.turnNumber} • ZWYCIĘSTWO`
        : `TURA ${this.state.turnNumber} • PORAŻKA`;
      return;
    }

    if (this.state.activeSide === 'player') {
      this.turnBannerBoxElement.className = 'turn-banner-box turn-banner-player';
      this.turnHeadlineElement.textContent = `TURA ${this.state.turnNumber} • RUCH GRACZA`;
    } else {
      this.turnBannerBoxElement.className = 'turn-banner-box turn-banner-enemy';
      this.turnHeadlineElement.textContent = `TURA ${this.state.turnNumber} • RUCH WROGA`;
    }
  }

  private formatAuraStatusMarkup(piece: BoardPiece): string {
    if (piece.kind === 'hero' && piece.heroId !== null) {
      const shortAura = formatHeroShortAura(piece.heroId, this.state.tavernLevel);
      return `<div class="aura-badge aura-badge-gold">✴ Aura: ${shortAura}</div>`;
    }

    if (piece.side === 'player' && piece.kind === 'unit') {
      if (piece.activeAuraHeroId === 'warlord') {
        const bonusDmg = piece.dmg - piece.baseDmg;
        const auraPercent = getHeroAuraPercent('warlord', this.state.tavernLevel);
        return `<div class="aura-badge aura-badge-gold">✴ Aura Wodza: +${auraPercent}% DMG (+${bonusDmg})</div>`;
      }
      if (piece.activeAuraHeroId === 'bastion') {
        const bonusHp = piece.maxHp - piece.baseMaxHp;
        const auraPercent = getHeroAuraPercent('bastion', this.state.tavernLevel);
        return `<div class="aura-badge aura-badge-gold">✴ Aura Bastionu: +${auraPercent}% Max HP (+${bonusHp})</div>`;
      }
      if (piece.activeAuraHeroId === 'herbalist') {
        const healRatio = getHeroAuraValue('herbalist', this.state.tavernLevel);
        const healPerTurn = Math.max(1, Math.round(piece.maxHp * healRatio));
        return `<div class="aura-badge aura-badge-gold">✴ Aura Zielarza: +${healPerTurn} HP/turę</div>`;
      }
      return '<div class="aura-badge aura-badge-muted">Poza aurą bohatera</div>';
    }

    if (piece.kind === 'hero') {
      if (piece.enemyAuraDmgBonus > 0) {
        const bonusPercent = Math.round(piece.enemyAuraDmgBonus * 100);
        return `<div class="aura-badge aura-badge-crimson">✴ Aura Arcywroga: +${bonusPercent}% DMG</div>`;
      }
      return '<div class="aura-badge aura-badge-ruby">Wrogi dowódca</div>';
    }

    if (piece.side === 'enemy' && piece.activeEnemyAuraDmgBonus > 0) {
      const bonusDmg = piece.dmg - piece.baseDmg;
      const bonusPercent = Math.round(piece.activeEnemyAuraDmgBonus * 100);
      return `<div class="aura-badge aura-badge-crimson">✴ Aura Arcywroga: +${bonusPercent}% DMG (+${bonusDmg})</div>`;
    }

    return '<div class="aura-badge aura-badge-muted">Oddział wroga</div>';
  }

  private renderSelectionDetails(): void {
    const rosterHoveredPiece = this.getHoveredRosterPiece();
    const selected = getSelectedPiece(this.state);
    const boardHoveredPiece =
      selected === null && this.hoveredTile !== null
        ? getPieceAt(this.state, this.hoveredTile)
        : null;
    const targetPiece = rosterHoveredPiece ?? selected ?? boardHoveredPiece;

    this.selectionTitleElement.textContent =
      targetPiece !== null && (selected === null || targetPiece.id !== selected.id)
        ? 'WYBRANA FIGURA • PODGLĄD'
        : 'WYBRANA FIGURA';

    if (targetPiece === null) {
      this.selectionCardElement.innerHTML = `
        <div class="empty-selection-placeholder">
          <span>Wybierz figurę na planszy</span>
        </div>
      `;
      return;
    }

    const isBlocked = isPieceBlockedByAntiSpam(this.state, targetPiece);
    const displayName = formatPieceDisplayName(targetPiece);
    const lockBadgeMarkup = isBlocked
      ? '<span class="status-pill-rest">Odpoczywa</span>'
      : '';

    const hpPercent =
      targetPiece.maxHp > 0
        ? Math.max(0, Math.min(100, Math.round((targetPiece.currentHp / targetPiece.maxHp) * 100)))
        : 0;
    const hpBarColorClass =
      targetPiece.side === 'player' ? 'hp-fill-emerald' : 'hp-fill-ruby';

    const hpBaseNote =
      targetPiece.maxHp !== targetPiece.baseMaxHp
        ? ` <span class="stat-base-note">(${targetPiece.baseMaxHp})</span>`
        : '';
    const effectiveDmgInfo = getEffectiveAttackDamage(this.state.pieces, targetPiece);
    const meleePenaltyActive = isRangedPieceEngagedInMelee(this.state.pieces, targetPiece);
    const displayedDmg = effectiveDmgInfo.damage;
    const dmgBaseNote =
      displayedDmg !== targetPiece.baseDmg
        ? ` <span class="stat-base-note">(${targetPiece.baseDmg})</span>`
        : '';
    const meleePenaltyBadgeMarkup = meleePenaltyActive
      ? '<div class="aura-badge aura-badge-crimson">⚠ W zwarciu: -50% DMG</div>'
      : '';

    this.selectionCardElement.innerHTML = `
      <div class="selected-unit-layout">
        ${renderBoardPiecePortraitMarkup(targetPiece, 'lg', false)}

        <div class="selected-unit-details">
          <div class="selected-top-row">
            <div class="selected-title-group">
              <span class="selected-unit-name">${displayName}</span>
              ${lockBadgeMarkup}
            </div>
            <div class="selected-unit-location">(${targetPiece.position.x},${targetPiece.position.y})</div>
          </div>

          <div class="selected-stats-bar">
            <div class="stat-hp-column">
              <div class="stat-hp-header">
                <span class="stat-label-inline">HP</span>
                <span class="stat-hp-numbers"><strong>${targetPiece.currentHp}/${targetPiece.maxHp}</strong>${hpBaseNote}</span>
              </div>
              <div class="selected-hp-track">
                <div class="selected-hp-fill ${hpBarColorClass}" style="width: ${hpPercent}%"></div>
              </div>
            </div>

            <div class="stat-compact-item">
              <span class="stat-compact-label">DMG</span>
              <span class="stat-compact-val"><strong>${displayedDmg}</strong>${dmgBaseNote}</span>
            </div>

            <div class="stat-compact-item">
              <span class="stat-compact-label">RUCH</span>
              <span class="stat-compact-val"><strong>${targetPiece.speed}</strong></span>
            </div>

            <div class="stat-compact-item">
              <span class="stat-compact-label">ZASIĘG</span>
              <span class="stat-compact-val"><strong>${targetPiece.range}</strong></span>
            </div>
          </div>

          ${this.formatAuraStatusMarkup(targetPiece)}
          ${meleePenaltyBadgeMarkup}
        </div>
      </div>
    `;
  }

  private renderRosterLists(): void {
    const playerInitial = this.state.initialRoster.filter((piece) => piece.side === 'player');
    const enemyInitial = this.state.initialRoster.filter((piece) => piece.side === 'enemy');

    const canSelectPlayerPieces =
      this.state.phase === 'deployment' ||
      (this.state.phase === 'combat' &&
        this.state.activeSide === 'player' &&
        !this.state.hasMovedThisTurn);

    this.playerRosterElement.innerHTML = playerInitial
      .map((initialPiece) => {
        const livePiece =
          this.state.pieces.find((candidate) => candidate.id === initialPiece.id) ?? null;
        return this.createRosterItemMarkup(initialPiece, livePiece, canSelectPlayerPieces);
      })
      .join('');

    this.enemyRosterElement.innerHTML = enemyInitial
      .map((initialPiece) => {
        const livePiece =
          this.state.pieces.find((candidate) => candidate.id === initialPiece.id) ?? null;
        return this.createRosterItemMarkup(initialPiece, livePiece, false);
      })
      .join('');

    const bindRosterHoverEvents = (container: HTMLElement): void => {
      const items = container.querySelectorAll<HTMLLIElement>('li[data-piece-id]');
      items.forEach((item) => {
        item.addEventListener('mouseenter', () => {
          const pieceId = item.dataset.pieceId ?? null;
          if (pieceId === null) {
            return;
          }
          this.hoveredRosterPieceId = pieceId;
          item.classList.add('roster-card-inspected');
          this.renderSelectionDetails();
          this.renderer.render(
            this.state,
            this.hoveredTile,
            this.getHoveredRosterPiece()?.id ?? null
          );
        });

        item.addEventListener('mouseleave', () => {
          const pieceId = item.dataset.pieceId ?? null;
          item.classList.remove('roster-card-inspected');
          if (pieceId !== null && this.hoveredRosterPieceId === pieceId) {
            this.hoveredRosterPieceId = null;
            this.renderSelectionDetails();
            this.renderer.render(this.state, this.hoveredTile, null);
          }
        });
      });
    };

    bindRosterHoverEvents(this.playerRosterElement);
    bindRosterHoverEvents(this.enemyRosterElement);

    if (canSelectPlayerPieces) {
      const items =
        this.playerRosterElement.querySelectorAll<HTMLLIElement>('li[data-piece-id]');
      items.forEach((item) => {
        item.addEventListener('click', () => {
          const pieceId = item.dataset.pieceId;
          const targetPiece = this.state.pieces.find(
            (piece) => piece.side === 'player' && piece.id === pieceId
          );
          if (targetPiece !== undefined) {
            this.hoveredRosterPieceId = null;
            const nextState = handleBoardTileClick(this.state, targetPiece.position);
            this.applyBattleStateTransition(nextState);
          }
        });
      });
    }
  }

  private createRosterItemMarkup(
    initialPiece: BoardPiece,
    livePiece: BoardPiece | null,
    interactive: boolean
  ): string {
    if (livePiece === null) {
      return `
        <li class="roster-card roster-card-dead">
          ${renderBoardPiecePortraitMarkup(initialPiece, 'xs', true)}
          <div class="roster-card-main">
            <div class="roster-card-top">
              <div class="roster-card-identity">
                <span class="roster-unit-name">${formatPieceDisplayName(initialPiece)}</span>
                <span class="roster-dead-label">Poległy</span>
              </div>
            </div>
            <div class="roster-mini-hp-track">
              <div class="roster-mini-hp-fill" style="width: 0%"></div>
            </div>
            <div class="roster-card-bottom">
              <span class="roster-hp-text">0/${initialPiece.baseMaxHp} HP</span>
            </div>
          </div>
        </li>
      `;
    }

    const isSelected = this.state.selectedPieceId === livePiece.id;
    const isInspected = this.hoveredRosterPieceId === livePiece.id;
    const isBlocked = isPieceBlockedByAntiSpam(this.state, livePiece);
    const isClickable = interactive && !isBlocked;
    const hpPercent =
      livePiece.maxHp > 0
        ? Math.max(0, Math.min(100, Math.round((livePiece.currentHp / livePiece.maxHp) * 100)))
        : 0;
    const hpColorClass =
      livePiece.side === 'player' ? 'hp-fill-emerald' : 'hp-fill-ruby';

    const classes = [
      'roster-card',
      'roster-card-hoverable',
      isClickable ? 'roster-card-clickable' : '',
      isSelected ? 'roster-card-selected' : '',
      isInspected ? 'roster-card-inspected' : '',
      isBlocked ? 'roster-card-resting' : '',
    ]
      .filter((cls) => cls.length > 0)
      .join(' ');

    const auraPill =
      livePiece.activeAuraHeroId !== null
        ? '<span class="status-pill-aura">✴ Aura</span>'
        : livePiece.activeEnemyAuraDmgBonus > 0
          ? `<span class="status-pill-enemy-aura">✴ +${Math.round(livePiece.activeEnemyAuraDmgBonus * 100)}%</span>`
          : '';
    const restPill = isBlocked
      ? '<span class="status-pill-rest">Odp.</span>'
      : '';

    return `
      <li class="${classes}" data-piece-id="${livePiece.id}">
        ${renderBoardPiecePortraitMarkup(livePiece, 'xs', false)}
        <div class="roster-card-main">
          <div class="roster-card-top">
            <div class="roster-card-identity">
              <span class="roster-unit-name">${formatPieceDisplayName(livePiece)}</span>
              ${auraPill}
              ${restPill}
            </div>
            <span class="roster-coords">(${livePiece.position.x},${livePiece.position.y})</span>
          </div>
          <div class="roster-mini-hp-track">
            <div class="roster-mini-hp-fill ${hpColorClass}" style="width: ${hpPercent}%"></div>
          </div>
          <div class="roster-card-bottom">
            <span class="roster-hp-text">${livePiece.currentHp}/${livePiece.maxHp} HP</span>
            <span class="roster-dmg-text">⚔ ${livePiece.dmg}</span>
          </div>
        </div>
      </li>
    `;
  }

  private classifyActionLogEntry(entry: string): {
    readonly icon: string;
    readonly formattedMarkup: string;
  } {
    let icon = '⚔';
    if (
      entry.includes('pokonuje') ||
      entry.includes('pokonany') ||
      entry.includes('poległ')
    ) {
      icon = '☠';
    } else if (entry.includes('Aura') || entry.includes('leczy')) {
      icon = '✴';
    } else if (entry.includes('przemieszcza')) {
      icon = '»';
    }

    const colonIndex = entry.indexOf(':');
    if (colonIndex > 0 && colonIndex < 24) {
      const prefix = entry.slice(0, colonIndex + 1);
      const rest = entry.slice(colonIndex + 1);
      let prefixClass = 'log-prefix-neutral';
      if (prefix.includes('Gracz')) {
        prefixClass = 'log-prefix-player';
      } else if (prefix.includes('Wróg')) {
        prefixClass = 'log-prefix-enemy';
      } else if (prefix.includes('Aura')) {
        prefixClass = 'log-prefix-aura';
      }

      return {
        icon,
        formattedMarkup: `<span class="${prefixClass}">${prefix}</span>${rest}`,
      };
    }

    if (entry.startsWith('Zwycięstwo')) {
      return {
        icon: '✴',
        formattedMarkup: `<span class="log-prefix-aura">${entry}</span>`,
      };
    }

    if (entry.startsWith('Porażka')) {
      return {
        icon: '☠',
        formattedMarkup: `<span class="log-prefix-enemy">${entry}</span>`,
      };
    }

    return {
      icon,
      formattedMarkup: entry,
    };
  }

  private renderActionLog(): void {
    if (this.state.actionLog.length === 0) {
      this.actionLogListElement.innerHTML =
        '<li class="action-log-empty">Oczekiwanie na rozpoczęcie starcia.</li>';
      return;
    }

    this.actionLogListElement.innerHTML = this.state.actionLog
      .map((entry, index) => {
        const isLatest = index === this.state.actionLog.length - 1;
        const latestClass = isLatest ? 'action-log-item-latest' : '';
        const classified = this.classifyActionLogEntry(entry);
        return `
          <li class="action-log-item ${latestClass}">
            <span class="action-log-icon">${classified.icon}</span>
            <span class="action-log-text">${classified.formattedMarkup}</span>
          </li>
        `;
      })
      .join('');
  }

  private renderResultOverlay(): void {
    if (
      this.state.phase !== 'finished' ||
      this.state.result === null ||
      this.resultOverlayDelayPending
    ) {
      this.resultOverlayElement.classList.add('hidden');
      return;
    }

    this.resultOverlayElement.classList.remove('hidden');
    const survivingPlayerPieces = this.state.pieces.filter(
      (piece) => piece.side === 'player' && piece.currentHp > 0
    ).length;

    if (this.runSession === null) {
      this.resultHospitalBannerElement.classList.add('hidden');
      this.primaryResultButton.className = 'ornate-btn ornate-btn-emerald result-play-again-btn';
      this.primaryResultLabelElement.textContent = 'ZAGRAJ PONOWNIE';

      if (this.state.result === 'victory') {
        this.resultEyebrowElement.textContent = 'KONIEC STARCIA';
        this.resultCardElement.className =
          'result-card fantasy-ornate-panel result-card-victory';
        this.resultTitleElement.textContent = 'Zwycięstwo';
        this.resultSummaryElement.textContent = `Wrogi dowódca pokonany w ${this.state.turnNumber}. turze. Przetrwało oddziałów: ${survivingPlayerPieces}.`;
      } else {
        this.resultEyebrowElement.textContent = 'KONIEC STARCIA';
        this.resultCardElement.className =
          'result-card fantasy-ornate-panel result-card-defeat';
        this.resultTitleElement.textContent = 'Porażka';
        this.resultSummaryElement.textContent = `Twój bohater poległ w ${this.state.turnNumber}. turze.`;
      }
      return;
    }

    const encounter = this.runSession.encounter;

    if (this.state.result === 'victory') {
      this.resultCardElement.className =
        'result-card fantasy-ornate-panel result-card-victory';
      this.primaryResultButton.className = 'ornate-btn ornate-btn-emerald result-play-again-btn';

      if (
        this.postBattleHospitalReport !== null &&
        this.postBattleHospitalReport.totalRestoredHp > 0
      ) {
        const report = this.postBattleHospitalReport;
        this.resultHospitalBannerElement.classList.remove('hidden');
        this.resultHospitalBannerElement.textContent = `Szpital (+${report.healRatioPercent}% HP): uleczono +${report.totalRestoredHp} HP.`;
      } else {
        this.resultHospitalBannerElement.classList.add('hidden');
      }

      if (encounter.isFinalBoss) {
        this.resultEyebrowElement.textContent = 'ARENA ZDOBYTA';
        this.resultTitleElement.textContent = 'Arcywróg pokonany!';
        this.resultSummaryElement.textContent = `Zwycięstwo w ${this.state.turnNumber}. turze • Nagroda: +${encounter.goldReward} złota (premia zwycięstwa x${ECONOMY_CONSTANTS.victoryGoldMultiplier.toFixed(1)}).`;
        this.primaryResultLabelElement.textContent = 'PODSUMOWANIE WYPRAWY';
      } else if (encounter.isBoss) {
        this.resultEyebrowElement.textContent = `PIĘTRO ${this.runSession.floorNumber} UKOŃCZONE`;
        this.resultTitleElement.textContent = 'Zwycięstwo!';
        this.resultSummaryElement.textContent = `${encounter.label} pokonany w ${this.state.turnNumber}. turze • +${encounter.goldReward} złota.`;
        this.primaryResultLabelElement.textContent = 'PRZEJDŹ NA PRZYSTANEK';
      } else {
        this.resultEyebrowElement.textContent = 'STARCIE WYGRANE';
        this.resultTitleElement.textContent = 'Zwycięstwo';
        this.resultSummaryElement.textContent = `${encounter.label} pokonany w ${this.state.turnNumber}. turze • +${encounter.goldReward} złota.`;
        this.primaryResultLabelElement.textContent = 'WRÓĆ NA MAPĘ';
      }
      return;
    }

    this.resultHospitalBannerElement.classList.add('hidden');
    this.resultEyebrowElement.textContent = 'ŚMIERĆ BOHATERA';
    this.resultCardElement.className =
      'result-card fantasy-ornate-panel result-card-defeat';
    this.resultTitleElement.textContent = 'Porażka';
    this.resultSummaryElement.textContent = `Bohater poległ w ${this.state.turnNumber}. turze (${encounter.label}). Uratowano 30% złota do Skarbca.`;
    this.primaryResultButton.className = 'ornate-btn ornate-btn-crimson result-play-again-btn';
    this.primaryResultLabelElement.textContent = 'PODSUMOWANIE WYPRAWY';
  }
}
