import { getContinueSlotFromFile, SAVE_SLOT_IDS } from '../core/saveSlots';
import { SaveSlotData, SaveSlotId, SaveSlotsFileData } from '../core/types';
import { HERO_DEFINITIONS } from '../data';
import { assetManager } from '../render/assets';
import { AppUpdateStatus } from '../types';
import { renderHeroPortraitMarkup } from './portrait';
import { createCrestShieldSvg } from './topBar';

const CONFIRM_RESET_TIMEOUT_MS = 4500;

type StartMenuModalMode = 'closed' | 'newGame' | 'loadGame';

export interface StartMenuCallbacks {
  readonly onContinueSlot: (slotId: SaveSlotId) => void;
  readonly onStartNewGameInSlot: (slotId: SaveSlotId) => void;
  readonly onLoadSlot: (slotId: SaveSlotId) => void;
  readonly onDeleteSlot: (slotId: SaveSlotId) => void;
  readonly onQuitApp: () => void;
}

function createTitleFlourishSvg(): string {
  return `
    <svg viewBox="0 0 260 22" class="start-menu-flourish-svg" aria-hidden="true">
      <defs>
        <linearGradient id="menuFlourishGrad" x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stop-color="rgba(214, 158, 54, 0)" />
          <stop offset="28%" stop-color="#c9963b" />
          <stop offset="50%" stop-color="#ffe59e" />
          <stop offset="72%" stop-color="#c9963b" />
          <stop offset="100%" stop-color="rgba(214, 158, 54, 0)" />
        </linearGradient>
      </defs>
      <line x1="12" y1="8" x2="108" y2="8" stroke="url(#menuFlourishGrad)" stroke-width="1.6" />
      <line x1="152" y1="8" x2="248" y2="8" stroke="url(#menuFlourishGrad)" stroke-width="1.6" />
      <path d="M108 8 C116 8 120 3 125 6 C128 8 128 13 123 15 C119 16 116 13 118 11" fill="none" stroke="#eac16a" stroke-width="1.5" stroke-linecap="round" />
      <path d="M152 8 C144 8 140 3 135 6 C132 8 132 13 137 15 C141 16 144 13 142 11" fill="none" stroke="#eac16a" stroke-width="1.5" stroke-linecap="round" />
      <polygon points="130,3 134,8 130,17 126,8" fill="#ffe59e" stroke="#9e6d1c" stroke-width="1" />
    </svg>
  `;
}

export class StartMenuScreenController {
  private slotsFile: SaveSlotsFileData;
  private readonly callbacks: StartMenuCallbacks;
  private readonly unsubscribeAssets: () => void;
  private readonly unsubscribeUpdateStatus: (() => void) | null;
  private modalMode: StartMenuModalMode = 'closed';
  private pendingOverwriteSlotId: SaveSlotId | null = null;
  private pendingDeleteSlotId: SaveSlotId | null = null;
  private confirmTimeoutId: number | null = null;
  private appVersion: string | null = null;
  private updateStatus: AppUpdateStatus | null = null;
  private downloadRequested = false;

  private readonly backdropImgWrapElement: HTMLElement;
  private readonly continueButton: HTMLButtonElement;
  private readonly continueTooltipElement: HTMLElement;
  private readonly newGameButton: HTMLButtonElement;
  private readonly loadGameButton: HTMLButtonElement;
  private readonly quitButton: HTMLButtonElement;
  private readonly updateBannerElement: HTMLElement;
  private readonly versionBadgeElement: HTMLElement;
  private readonly modalOverlayElement: HTMLElement;
  private readonly modalTitleElement: HTMLElement;
  private readonly modalBodyElement: HTMLElement;
  private readonly modalBackButton: HTMLButtonElement;

  private readonly handleKeyDown = (event: KeyboardEvent): void => {
    if (event.key === 'Escape' && this.modalMode !== 'closed') {
      event.preventDefault();
      this.closeModal();
    }
  };

  public constructor(
    rootContainer: HTMLElement,
    initialSlotsFile: SaveSlotsFileData,
    callbacks: StartMenuCallbacks
  ) {
    this.slotsFile = initialSlotsFile;
    this.callbacks = callbacks;

    assetManager.preloadAll();
    rootContainer.innerHTML = this.createLayoutMarkup();

    this.backdropImgWrapElement = this.requireElement<HTMLElement>(
      rootContainer,
      '#start-menu-bg-media'
    );
    this.continueButton = this.requireElement<HTMLButtonElement>(
      rootContainer,
      '#start-menu-continue-btn'
    );
    this.continueTooltipElement = this.requireElement<HTMLElement>(
      rootContainer,
      '#start-menu-continue-tooltip'
    );
    this.newGameButton = this.requireElement<HTMLButtonElement>(
      rootContainer,
      '#start-menu-new-game-btn'
    );
    this.loadGameButton = this.requireElement<HTMLButtonElement>(
      rootContainer,
      '#start-menu-load-game-btn'
    );
    this.quitButton = this.requireElement<HTMLButtonElement>(
      rootContainer,
      '#start-menu-quit-btn'
    );
    this.updateBannerElement = this.requireElement<HTMLElement>(
      rootContainer,
      '#start-menu-update-banner'
    );
    this.versionBadgeElement = this.requireElement<HTMLElement>(
      rootContainer,
      '#start-menu-version-badge'
    );
    this.modalOverlayElement = this.requireElement<HTMLElement>(
      rootContainer,
      '#start-menu-modal-overlay'
    );
    this.modalTitleElement = this.requireElement<HTMLElement>(
      rootContainer,
      '#start-menu-modal-title'
    );
    this.modalBodyElement = this.requireElement<HTMLElement>(
      rootContainer,
      '#start-menu-modal-body'
    );
    this.modalBackButton = this.requireElement<HTMLButtonElement>(
      rootContainer,
      '#start-menu-modal-back-btn'
    );

    this.bindEvents();
    this.refreshView();

    this.unsubscribeAssets = assetManager.subscribe(() => {
      this.refreshView();
    });

    if (window.gameApi !== undefined) {
      void window.gameApi
        .getAppVersion()
        .then((version) => {
          this.appVersion = version;
          this.renderUpdateDock();
        })
        .catch(() => undefined);

      this.unsubscribeUpdateStatus = window.gameApi.onUpdateStatus((status) => {
        this.updateStatus = status;
        if (status.currentVersion.trim().length > 0) {
          this.appVersion = status.currentVersion;
        }
        if (status.status !== 'available') {
          this.downloadRequested = false;
        }
        this.renderUpdateDock();
      });
    } else {
      this.unsubscribeUpdateStatus = null;
    }
  }

  public setSlotsFile(nextFile: SaveSlotsFileData): void {
    this.slotsFile = nextFile;
    this.clearPendingConfirmations();
    this.refreshView();
  }

  public destroy(): void {
    this.unsubscribeAssets();
    if (this.unsubscribeUpdateStatus !== null) {
      this.unsubscribeUpdateStatus();
    }
    this.clearPendingConfirmations();
    window.removeEventListener('keydown', this.handleKeyDown);
  }

  private requireElement<T extends Element>(parent: ParentNode, selector: string): T {
    const element = parent.querySelector<T>(selector);
    if (element === null) {
      throw new Error(`Brak wymaganego elementu Menu głównego: ${selector}`);
    }
    return element;
  }

  private createLayoutMarkup(): string {
    return `
      <div class="start-menu-screen">
        <div id="start-menu-bg-media" class="start-menu-bg-media" aria-hidden="true"></div>
        <div class="start-menu-left-vignette" aria-hidden="true"></div>

        <aside class="start-menu-hero-column">
          <div class="start-menu-logo-block">
            <div class="start-menu-crest-wrap">
              ${createCrestShieldSvg('start-menu-crest-svg')}
            </div>
            <h1 class="start-menu-main-title">
              <span>BOHATERZY</span>
              <span>MROCZNEJ</span>
              <span>KRAINY</span>
            </h1>
            ${createTitleFlourishSvg()}
          </div>

          <nav class="start-menu-plaque-nav" aria-label="Menu główne">
            <div class="start-menu-continue-wrap">
              <button id="start-menu-continue-btn" type="button" class="menu-plaque-btn menu-plaque-btn-amber">
                <span class="menu-plaque-inner">KONTYNUUJ</span>
              </button>
              <div id="start-menu-continue-tooltip" class="start-menu-continue-tooltip hidden" role="tooltip"></div>
            </div>

            <button id="start-menu-new-game-btn" type="button" class="menu-plaque-btn">
              <span class="menu-plaque-inner">NOWA GRA</span>
            </button>

            <button id="start-menu-load-game-btn" type="button" class="menu-plaque-btn">
              <span class="menu-plaque-inner">WCZYTAJ GRĘ</span>
            </button>

            <button id="start-menu-quit-btn" type="button" class="menu-plaque-btn">
              <span class="menu-plaque-inner">WYJDŹ Z GRY</span>
            </button>
          </nav>
        </aside>

        <div id="start-menu-update-dock" class="start-menu-update-dock">
          <div id="start-menu-update-banner" class="start-menu-update-banner hidden" role="status" aria-live="polite"></div>
          <div id="start-menu-version-badge" class="start-menu-version-badge"></div>
        </div>

        <div id="start-menu-modal-overlay" class="start-menu-modal-overlay hidden" role="dialog" aria-modal="true">
          <div class="start-menu-modal-card">
            <span class="ornate-corner ornate-corner-tl" aria-hidden="true"></span>
            <span class="ornate-corner ornate-corner-tr" aria-hidden="true"></span>
            <span class="ornate-corner ornate-corner-bl" aria-hidden="true"></span>
            <span class="ornate-corner ornate-corner-br" aria-hidden="true"></span>

            <header class="start-menu-modal-header">
              <h2 id="start-menu-modal-title" class="start-menu-modal-title"></h2>
            </header>

            <div id="start-menu-modal-body" class="start-menu-modal-body"></div>

            <footer class="start-menu-modal-footer">
              <button id="start-menu-modal-back-btn" type="button" class="ornate-btn ornate-btn-slate start-menu-back-btn">
                <span>POWRÓT DO MENU</span>
              </button>
            </footer>
          </div>
        </div>
      </div>
    `;
  }

  private bindEvents(): void {
    this.continueButton.addEventListener('click', () => {
      this.clearPendingConfirmations();
      const continueSlot = getContinueSlotFromFile(this.slotsFile);
      if (continueSlot !== null) {
        this.callbacks.onContinueSlot(continueSlot.id);
      }
    });

    this.newGameButton.addEventListener('click', () => {
      this.clearPendingConfirmations();
      this.modalMode = 'newGame';
      this.refreshView();
    });

    this.loadGameButton.addEventListener('click', () => {
      this.clearPendingConfirmations();
      this.modalMode = 'loadGame';
      this.refreshView();
    });

    this.quitButton.addEventListener('click', () => {
      this.clearPendingConfirmations();
      this.callbacks.onQuitApp();
    });

    this.modalBackButton.addEventListener('click', () => {
      this.closeModal();
    });

    this.modalOverlayElement.addEventListener('click', (event: MouseEvent) => {
      if (event.target === this.modalOverlayElement) {
        this.closeModal();
      }
    });

    window.addEventListener('keydown', this.handleKeyDown);
  }

  private closeModal(): void {
    this.clearPendingConfirmations();
    this.modalMode = 'closed';
    this.refreshView();
  }

  private armConfirmTimeout(): void {
    if (this.confirmTimeoutId !== null) {
      window.clearTimeout(this.confirmTimeoutId);
    }
    this.confirmTimeoutId = window.setTimeout(() => {
      this.confirmTimeoutId = null;
      this.pendingOverwriteSlotId = null;
      this.pendingDeleteSlotId = null;
      this.refreshView();
    }, CONFIRM_RESET_TIMEOUT_MS);
  }

  private clearPendingConfirmations(): void {
    if (this.confirmTimeoutId !== null) {
      window.clearTimeout(this.confirmTimeoutId);
      this.confirmTimeoutId = null;
    }
    this.pendingOverwriteSlotId = null;
    this.pendingDeleteSlotId = null;
  }

  private formatContinueSummary(slot: SaveSlotData): string {
    const heroId =
      slot.activeRun !== null ? slot.activeRun.selectedHeroId : slot.meta.selectedHeroId;
    const heroName = HERO_DEFINITIONS[heroId].name;
    if (slot.activeRun !== null) {
      if (
        slot.activeRun.view === 'intermission' &&
        slot.activeRun.intermission !== null
      ) {
        return `Slot ${slot.id} • ${heroName} • Arena ${slot.activeRun.arenaNumber} (Przystanek)`;
      }
      return `Slot ${slot.id} • ${heroName} • Arena ${slot.activeRun.arenaNumber}, Piętro ${slot.activeRun.floorNumber}/3`;
    }
    return `Slot ${slot.id} • ${heroName} • Zamek (${slot.meta.vaultGold} zł)`;
  }

  private formatSlotStatusText(slot: SaveSlotData): string {
    if (slot.activeRun === null) {
      return `Zamek • Arena ${slot.meta.selectedArena} • Skarbiec: ${slot.meta.vaultGold} zł`;
    }
    if (
      slot.activeRun.view === 'intermission' &&
      slot.activeRun.intermission !== null
    ) {
      return `Arena ${slot.activeRun.arenaNumber} • Przystanek • Złoto: ${slot.activeRun.backpackGold} zł`;
    }
    return `Arena ${slot.activeRun.arenaNumber} • Piętro ${slot.activeRun.floorNumber}/3 • Złoto: ${slot.activeRun.backpackGold} zł`;
  }

  private formatTimestampPl(isoString: string): string {
    if (isoString.trim().length === 0) {
      return '—';
    }
    const parsed = new Date(isoString);
    if (Number.isNaN(parsed.getTime())) {
      return '—';
    }
    return parsed.toLocaleString('pl-PL', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    });
  }

  private renderBackgroundMedia(): void {
    const resolvedSrc = assetManager.getResolvedSrc('bg_menu');
    const existingImg = this.backdropImgWrapElement.querySelector<HTMLImageElement>('img');
    if (resolvedSrc !== null) {
      if (existingImg === null || existingImg.getAttribute('src') !== resolvedSrc) {
        this.backdropImgWrapElement.innerHTML = `<img src="${resolvedSrc}" alt="" class="screen-bg start-menu-bg-img" draggable="false" />`;
      }
    } else if (existingImg !== null) {
      this.backdropImgWrapElement.innerHTML = '';
    }
  }

  private renderUpdateDock(): void {
    if (this.appVersion !== null && this.appVersion.trim().length > 0) {
      this.versionBadgeElement.textContent = `v${this.appVersion}`;
      this.versionBadgeElement.classList.remove('hidden');
    } else {
      this.versionBadgeElement.textContent = '';
      this.versionBadgeElement.classList.add('hidden');
    }

    const status = this.updateStatus;
    if (
      status === null ||
      (status.status !== 'available' &&
        status.status !== 'downloading' &&
        status.status !== 'downloaded')
    ) {
      this.updateBannerElement.classList.add('hidden');
      this.updateBannerElement.innerHTML = '';
      return;
    }

    const versionLabel =
      status.latestVersion !== null && status.latestVersion.trim().length > 0
        ? `v${status.latestVersion}`
        : '';

    this.updateBannerElement.classList.remove('hidden');

    if (status.status === 'available' && status.mode === 'portable') {
      this.updateBannerElement.innerHTML = `
        <div class="start-menu-update-title">Dostępna aktualizacja ${versionLabel}</div>
        <button id="start-menu-update-portable-btn" type="button" class="ornate-btn ornate-btn-gold start-menu-update-btn">
          <span>Pobierz z GitHuba</span>
        </button>
      `;
      const openBtn = this.updateBannerElement.querySelector<HTMLButtonElement>(
        '#start-menu-update-portable-btn'
      );
      if (openBtn !== null) {
        openBtn.addEventListener('click', () => {
          void window.gameApi?.openReleasesPage();
        });
      }
      return;
    }

    if (status.status === 'available') {
      const disabledAttr = this.downloadRequested ? 'disabled' : '';
      const btnLabel = this.downloadRequested ? 'Uruchamianie...' : 'Pobierz';
      this.updateBannerElement.innerHTML = `
        <div class="start-menu-update-title">Dostępna aktualizacja ${versionLabel}</div>
        <button id="start-menu-update-download-btn" type="button" class="ornate-btn ornate-btn-gold start-menu-update-btn" ${disabledAttr}>
          <span>${btnLabel}</span>
        </button>
      `;
      const downloadBtn = this.updateBannerElement.querySelector<HTMLButtonElement>(
        '#start-menu-update-download-btn'
      );
      if (downloadBtn !== null) {
        downloadBtn.addEventListener('click', () => {
          if (this.downloadRequested) {
            return;
          }
          this.downloadRequested = true;
          this.renderUpdateDock();
          void window.gameApi?.downloadUpdate();
        });
      }
      return;
    }

    if (status.status === 'downloading') {
      const percent = Math.max(0, Math.min(100, status.percent ?? 0));
      this.updateBannerElement.innerHTML = `
        <div class="start-menu-update-title">Pobieranie ${versionLabel} • ${percent}%</div>
        <div class="start-menu-update-progress-track">
          <div class="start-menu-update-progress-fill" style="width: ${percent}%"></div>
        </div>
      `;
      return;
    }

    this.updateBannerElement.innerHTML = `
      <div class="start-menu-update-title">Aktualizacja ${versionLabel} gotowa</div>
      <button id="start-menu-update-install-btn" type="button" class="ornate-btn ornate-btn-emerald start-menu-update-btn">
        <span>Zainstaluj i uruchom ponownie</span>
      </button>
    `;
    const installBtn = this.updateBannerElement.querySelector<HTMLButtonElement>(
      '#start-menu-update-install-btn'
    );
    if (installBtn !== null) {
      installBtn.addEventListener('click', () => {
        void window.gameApi?.installUpdate();
      });
    }
  }

  private refreshView(): void {
    this.renderBackgroundMedia();
    this.renderUpdateDock();

    const continueSlot = getContinueSlotFromFile(this.slotsFile);
    if (continueSlot !== null) {
      const summary = this.formatContinueSummary(continueSlot);
      this.continueButton.disabled = false;
      this.continueTooltipElement.textContent = summary;
      this.continueTooltipElement.classList.remove('hidden');
    } else {
      this.continueButton.disabled = true;
      this.continueTooltipElement.textContent = '';
      this.continueTooltipElement.classList.add('hidden');
    }

    if (this.modalMode === 'closed') {
      this.modalOverlayElement.classList.add('hidden');
      return;
    }

    this.modalOverlayElement.classList.remove('hidden');

    if (this.modalMode === 'newGame') {
      this.renderNewGameModal();
      return;
    }

    this.renderLoadGameModal(continueSlot?.id ?? null);
  }

  private renderNewGameModal(): void {
    this.modalTitleElement.textContent = 'NOWA GRA';

    this.modalBodyElement.innerHTML = `
      <div class="start-modal-slots-list">
        ${SAVE_SLOT_IDS.map((slotId) => this.createNewGameSlotMarkup(slotId)).join('')}
      </div>
    `;

    this.bindModalSlotActions();
  }

  private renderLoadGameModal(continueSlotId: SaveSlotId | null): void {
    this.modalTitleElement.textContent = 'WCZYTAJ GRĘ';

    this.modalBodyElement.innerHTML = `
      <div class="start-modal-slots-list">
        ${SAVE_SLOT_IDS.map((slotId) =>
          this.createLoadSlotMarkup(slotId, continueSlotId === slotId)
        ).join('')}
      </div>
    `;

    this.bindModalSlotActions();
  }

  private bindModalSlotActions(): void {
    const newButtons = this.modalBodyElement.querySelectorAll<HTMLButtonElement>(
      'button[data-new-game-slot]'
    );
    newButtons.forEach((button) => {
      button.addEventListener('click', () => {
        const parsedId = Number(button.dataset.newGameSlot);
        if (parsedId !== 1 && parsedId !== 2 && parsedId !== 3) {
          return;
        }
        const slot = this.slotsFile.slots[parsedId - 1];
        if (slot !== undefined && slot.occupied && this.pendingOverwriteSlotId !== parsedId) {
          this.pendingDeleteSlotId = null;
          this.pendingOverwriteSlotId = parsedId;
          this.armConfirmTimeout();
          this.refreshView();
          return;
        }
        this.clearPendingConfirmations();
        this.callbacks.onStartNewGameInSlot(parsedId);
      });
    });

    const loadButtons = this.modalBodyElement.querySelectorAll<HTMLButtonElement>(
      'button[data-load-slot]'
    );
    loadButtons.forEach((button) => {
      button.addEventListener('click', () => {
        const parsedId = Number(button.dataset.loadSlot);
        if (parsedId === 1 || parsedId === 2 || parsedId === 3) {
          this.clearPendingConfirmations();
          this.callbacks.onLoadSlot(parsedId);
        }
      });
    });

    const deleteButtons = this.modalBodyElement.querySelectorAll<HTMLButtonElement>(
      'button[data-delete-slot]'
    );
    deleteButtons.forEach((button) => {
      button.addEventListener('click', () => {
        const parsedId = Number(button.dataset.deleteSlot);
        if (parsedId !== 1 && parsedId !== 2 && parsedId !== 3) {
          return;
        }
        if (this.pendingDeleteSlotId !== parsedId) {
          this.pendingOverwriteSlotId = null;
          this.pendingDeleteSlotId = parsedId;
          this.armConfirmTimeout();
          this.refreshView();
          return;
        }
        this.clearPendingConfirmations();
        this.callbacks.onDeleteSlot(parsedId);
      });
    });

    const cancelButtons = this.modalBodyElement.querySelectorAll<HTMLButtonElement>(
      'button[data-cancel-confirm]'
    );
    cancelButtons.forEach((button) => {
      button.addEventListener('click', () => {
        this.clearPendingConfirmations();
        this.refreshView();
      });
    });
  }

  private createNewGameSlotMarkup(slotId: SaveSlotId): string {
    const slot = this.slotsFile.slots[slotId - 1];
    const isOccupied = slot !== undefined && slot.occupied;
    const isConfirmingOverwrite = this.pendingOverwriteSlotId === slotId;
    const isConfirmingDelete = this.pendingDeleteSlotId === slotId;

    if (!isOccupied || slot === undefined) {
      return `
        <article class="start-slot-row start-slot-row-empty">
          <div class="start-slot-main">
            <div class="start-slot-header-line">
              <span class="start-slot-title">Slot ${slotId}</span>
              <span class="start-slot-tag start-slot-tag-empty">Pusty</span>
            </div>
            <div class="start-slot-status">Wolny slot zapisu</div>
          </div>
          <div class="start-slot-controls">
            <button type="button" class="ornate-btn ornate-btn-gold" data-new-game-slot="${slotId}">
              <span>ROZPOCZNIJ</span>
            </button>
          </div>
        </article>
      `;
    }

    const heroId =
      slot.activeRun !== null ? slot.activeRun.selectedHeroId : slot.meta.selectedHeroId;
    const heroDef = HERO_DEFINITIONS[heroId];
    const dangerClass =
      isConfirmingOverwrite || isConfirmingDelete ? 'start-slot-row-danger' : '';

    let controlsMarkup = '';
    if (isConfirmingOverwrite) {
      controlsMarkup = `
        <button type="button" class="ornate-btn ornate-btn-crimson" data-new-game-slot="${slotId}">
          <span>NADPISZ</span>
        </button>
        <button type="button" class="ornate-btn ornate-btn-slate" data-cancel-confirm="${slotId}">
          <span>ANULUJ</span>
        </button>
      `;
    } else if (isConfirmingDelete) {
      controlsMarkup = `
        <button type="button" class="ornate-btn ornate-btn-crimson" data-delete-slot="${slotId}">
          <span>POTWIERDŹ</span>
        </button>
        <button type="button" class="ornate-btn ornate-btn-slate" data-cancel-confirm="${slotId}">
          <span>ANULUJ</span>
        </button>
      `;
    } else {
      controlsMarkup = `
        <button type="button" class="ornate-btn ornate-btn-gold" data-new-game-slot="${slotId}">
          <span>NOWA GRA</span>
        </button>
        <button type="button" class="ornate-btn ornate-btn-slate start-slot-del-btn" data-delete-slot="${slotId}" title="Usuń zapis">
          <span>USUŃ</span>
        </button>
      `;
    }

    return `
      <article class="start-slot-row ${dangerClass}">
        ${renderHeroPortraitMarkup({ heroId, size: 'md', showCodeBadge: true })}
        <div class="start-slot-main">
          <div class="start-slot-header-line">
            <span class="start-slot-title">Slot ${slotId} • ${heroDef.name}</span>
            <span class="start-slot-date">${this.formatTimestampPl(slot.updatedAt)}</span>
          </div>
          <div class="start-slot-status">${this.formatSlotStatusText(slot)}</div>
        </div>
        <div class="start-slot-controls">
          ${controlsMarkup}
        </div>
      </article>
    `;
  }

  private createLoadSlotMarkup(slotId: SaveSlotId, isLastUsed: boolean): string {
    const slot = this.slotsFile.slots[slotId - 1];
    if (slot === undefined || !slot.occupied) {
      return `
        <article class="start-slot-row start-slot-row-empty">
          <div class="start-slot-main">
            <div class="start-slot-header-line">
              <span class="start-slot-title">Slot ${slotId}</span>
              <span class="start-slot-tag start-slot-tag-empty">Pusty</span>
            </div>
            <div class="start-slot-status">Brak zapisu</div>
          </div>
          <div class="start-slot-controls">
            <button type="button" class="ornate-btn ornate-btn-slate" disabled>
              <span>PUSTY</span>
            </button>
          </div>
        </article>
      `;
    }

    const isConfirmingDelete = this.pendingDeleteSlotId === slotId;
    const heroId =
      slot.activeRun !== null ? slot.activeRun.selectedHeroId : slot.meta.selectedHeroId;
    const heroDef = HERO_DEFINITIONS[heroId];
    const lastTag = isLastUsed
      ? '<span class="start-slot-tag start-slot-tag-gold">Ostatni</span>'
      : '';
    const rowVariantClass = isConfirmingDelete
      ? 'start-slot-row-danger'
      : isLastUsed
        ? 'start-slot-row-featured'
        : '';

    const controlsMarkup = isConfirmingDelete
      ? `
        <button type="button" class="ornate-btn ornate-btn-crimson" data-delete-slot="${slotId}">
          <span>POTWIERDŹ</span>
        </button>
        <button type="button" class="ornate-btn ornate-btn-slate" data-cancel-confirm="${slotId}">
          <span>ANULUJ</span>
        </button>
      `
      : `
        <button type="button" class="ornate-btn ornate-btn-emerald" data-load-slot="${slotId}">
          <span>WCZYTAJ</span>
        </button>
        <button type="button" class="ornate-btn ornate-btn-slate start-slot-del-btn" data-delete-slot="${slotId}">
          <span>USUŃ</span>
        </button>
      `;

    return `
      <article class="start-slot-row ${rowVariantClass}">
        ${renderHeroPortraitMarkup({ heroId, size: 'md', showCodeBadge: true })}
        <div class="start-slot-main">
          <div class="start-slot-header-line">
            <span class="start-slot-title">Slot ${slotId} • ${heroDef.name}</span>
            ${lastTag}
            <span class="start-slot-date">${this.formatTimestampPl(slot.updatedAt)}</span>
          </div>
          <div class="start-slot-status">${this.formatSlotStatusText(slot)}</div>
        </div>
        <div class="start-slot-controls">
          ${controlsMarkup}
        </div>
      </article>
    `;
  }
}
