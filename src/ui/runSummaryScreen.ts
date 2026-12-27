import { RunSummaryData } from '../core/types';
import { HERO_DEFINITIONS } from '../data';
import { assetManager } from '../render/assets';
import { renderHeroPortraitMarkup } from './portrait';

export interface RunSummaryScreenCallbacks {
  readonly onReturnToCastle: () => void;
}

export class RunSummaryScreenController {
  private readonly rootContainer: HTMLElement;
  private readonly summary: RunSummaryData;
  private readonly callbacks: RunSummaryScreenCallbacks;
  private readonly unsubscribeAssets: () => void;

  public constructor(
    rootContainer: HTMLElement,
    summary: RunSummaryData,
    callbacks: RunSummaryScreenCallbacks
  ) {
    this.rootContainer = rootContainer;
    this.summary = summary;
    this.callbacks = callbacks;

    assetManager.preloadAll();
    this.render();
    this.unsubscribeAssets = assetManager.subscribe(() => {
      this.render();
    });
  }

  public destroy(): void {
    this.unsubscribeAssets();
  }

  private render(): void {
    this.rootContainer.innerHTML = this.createLayoutMarkup();
    const returnButton = this.rootContainer.querySelector<HTMLButtonElement>(
      '#summary-return-castle-btn'
    );
    if (returnButton === null) {
      throw new Error('Brak wymaganego elementu ekranu podsumowania: #summary-return-castle-btn');
    }
    returnButton.addEventListener('click', () => {
      this.callbacks.onReturnToCastle();
    });
  }

  private createLayoutMarkup(): string {
    const heroDef = HERO_DEFINITIONS[this.summary.heroId];
    const isVictory = this.summary.outcome === 'victory';
    const isEvacuation = this.summary.outcome === 'evacuation';

    const cardVariantClass = isVictory
      ? 'run-summary-card-victory'
      : isEvacuation
        ? 'run-summary-card-evacuation'
        : 'run-summary-card-defeat';

    const eyebrowText = isVictory
      ? `ARENA ${this.summary.arenaNumber} UKOŃCZONA`
      : isEvacuation
        ? 'BEZPIECZNA EWAKUACJA'
        : 'KONIEC WYPRAWY — ŚMIERĆ BOHATERA';

    const titleText = isVictory
      ? `🏆 Zwycięstwo na Arenie ${this.summary.arenaNumber}!`
      : isEvacuation
        ? '🏰 Ewakuacja do Zamku'
        : '💀 Porażka w boju';

    const leadText = isVictory
      ? `${heroDef.name} pokonał Arcywroga na Piętrze 3! Całe Złoto w plecaku zostało pomnożone przez x${this.summary.goldMultiplier.toFixed(1)} i zapisane w Skarbcu Zamku.`
      : isEvacuation
        ? `${heroDef.name} bezpiecznie wycofał armię po Piętrze ${this.summary.reachedFloor}. 100% Złota w plecaku trafiło do Skarbca Zamku.`
        : `${heroDef.name} poległ na Piętrze ${this.summary.reachedFloor}${this.summary.defeatEncounterLabel !== null ? ` (${this.summary.defeatEncounterLabel})` : ''}. Zgodnie z zasadami 30% Złota w plecaku zostało uratowane do Skarbca, a 70% przepadło.`;

    const breakdownRows = this.buildBreakdownRowsMarkup();

    const unlockBannerMarkup =
      this.summary.unlockedNextArenaNumber !== null
        ? `
          <div class="run-summary-unlock-banner">
            ✨ Odblokowano <strong>Arenę ${this.summary.unlockedNextArenaNumber}</strong>! Możesz ją wybrać przed kolejną wyprawą w Zamku.
          </div>
        `
        : '';

    const primaryButtonClass = isVictory
      ? 'game-btn game-btn-emerald'
      : isEvacuation
        ? 'game-btn game-btn-blue'
        : 'game-btn game-btn-gold';

    return `
      <div class="run-summary-screen">
        <div class="run-summary-card fantasy-ornate-panel ${cardVariantClass}">
          <div class="run-summary-hero-crest">
            ${renderHeroPortraitMarkup({
              heroId: this.summary.heroId,
              size: 'lg',
              showCodeBadge: true,
              locked: !isVictory && !isEvacuation,
            })}
          </div>
          <div class="result-eyebrow">${eyebrowText}</div>
          <h1 class="run-summary-title">${titleText}</h1>
          <p class="run-summary-lead">${leadText}</p>

          <div class="run-summary-breakdown">
            ${breakdownRows}
          </div>

          ${unlockBannerMarkup}

          <div class="run-summary-actions">
            <button id="summary-return-castle-btn" type="button" class="${primaryButtonClass}">
              <span class="btn-icon">🏰</span>
              <span>Wróć do Zamku</span>
            </button>
          </div>
        </div>
      </div>
    `;
  }

  private buildBreakdownRowsMarkup(): string {
    const rows: string[] = [];

    if (this.summary.outcome === 'victory') {
      if (this.summary.finalBossRewardGold !== null) {
        rows.push(`
          <div class="summary-row">
            <span>Nagroda za Arcywroga (wliczona w plecak)</span>
            <strong>+${this.summary.finalBossRewardGold} zł</strong>
          </div>
        `);
      }
      rows.push(`
        <div class="summary-row">
          <span>Złoto bazowe w plecaku</span>
          <strong>${this.summary.baseBackpackGold} zł</strong>
        </div>
        <div class="summary-row summary-row-highlight-gold">
          <span>Premia zwycięstwa (x${this.summary.goldMultiplier.toFixed(1)})</span>
          <strong>+${this.summary.bonusGold} zł</strong>
        </div>
        <div class="summary-row summary-row-total">
          <span>Suma przelana do Skarbca</span>
          <strong>+${this.summary.transferredGold} zł</strong>
        </div>
      `);
    } else if (this.summary.outcome === 'evacuation') {
      rows.push(`
        <div class="summary-row">
          <span>Złoto w plecaku</span>
          <strong>${this.summary.baseBackpackGold} zł</strong>
        </div>
        <div class="summary-row summary-row-total">
          <span>Przelano do Skarbca (100%)</span>
          <strong>+${this.summary.transferredGold} zł</strong>
        </div>
      `);
    } else {
      rows.push(`
        <div class="summary-row">
          <span>Złoto w plecaku przed śmiercią</span>
          <strong>${this.summary.baseBackpackGold} zł</strong>
        </div>
        <div class="summary-row summary-row-loss">
          <span>Utracone złoto (70%)</span>
          <strong>-${this.summary.lostGold} zł</strong>
        </div>
        <div class="summary-row summary-row-total">
          <span>Uratowane złoto do Skarbca (30%)</span>
          <strong>+${this.summary.transferredGold} zł</strong>
        </div>
      `);
    }

    rows.push(`
      <div class="summary-row summary-row-vault">
        <span>🏰 Skarbiec w Zamku (zapisano)</span>
        <strong>${this.summary.vaultGoldBefore} zł → ${this.summary.vaultGoldAfter} zł</strong>
      </div>
    `);

    return rows.join('');
  }
}
