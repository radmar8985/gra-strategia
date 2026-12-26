export interface SharedTopBarOptions {
  readonly titleId: string;
  readonly initialTitle: string;
  readonly goldValueId: string;
  readonly initialGold: number;
  readonly goldTooltip: string;
  readonly saveButtonId: string;
  readonly menuButtonId: string;
}

export function createCrestShieldSvg(className: string): string {
  return `
    <svg viewBox="0 0 64 64" class="${className}" aria-hidden="true">
      <defs>
        <linearGradient id="crestGoldGrad" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stop-color="#ffe7a6" />
          <stop offset="50%" stop-color="#cfa044" />
          <stop offset="100%" stop-color="#7c5616" />
        </linearGradient>
        <linearGradient id="crestBodyGrad" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stop-color="#5c3d1e" />
          <stop offset="55%" stop-color="#332010" />
          <stop offset="100%" stop-color="#1b1108" />
        </linearGradient>
      </defs>
      <g stroke="url(#crestGoldGrad)" stroke-width="2.4" stroke-linecap="round">
        <line x1="11" y1="11" x2="53" y2="53" />
        <line x1="8" y1="16" x2="16" y2="8" />
        <line x1="53" y1="11" x2="11" y2="53" />
        <line x1="48" y1="8" x2="56" y2="16" />
      </g>
      <path
        d="M16 12 L32 8 L48 12 L48 31 C48 44 39 53 32 57 C25 53 16 44 16 31 Z"
        fill="url(#crestBodyGrad)"
        stroke="url(#crestGoldGrad)"
        stroke-width="2.6"
        stroke-linejoin="round"
      />
      <path
        d="M21 16 L32 13 L43 16 L43 30 C43 40 37 47 32 50 C27 47 21 40 21 30 Z"
        fill="none"
        stroke="rgba(255, 228, 158, 0.35)"
        stroke-width="1.2"
      />
      <path
        d="M32 18 L36 28 L43 26 L37 35 L32 46 L27 35 L21 26 L28 28 Z"
        fill="url(#crestGoldGrad)"
      />
      <polygon points="32,23 35,28 32,33 29,28" fill="#63b7ff" />
    </svg>
  `;
}

export function createGoldCoinSvg(className: string): string {
  return `
    <svg viewBox="0 0 32 32" class="${className}" aria-hidden="true">
      <defs>
        <radialGradient id="goldCoinFill" cx="38%" cy="32%" r="68%">
          <stop offset="0%" stop-color="#fff3b8" />
          <stop offset="48%" stop-color="#e5ae3e" />
          <stop offset="100%" stop-color="#946212" />
        </radialGradient>
      </defs>
      <circle cx="16" cy="16" r="13.5" fill="url(#goldCoinFill)" stroke="#fbe29b" stroke-width="1.6" />
      <circle cx="16" cy="16" r="9.8" fill="none" stroke="#8c5a0e" stroke-width="1.3" stroke-dasharray="3 1.6" />
      <path d="M16 9.5 L18.3 13.8 L23 14.4 L19.5 17.7 L20.4 22.3 L16 20 L11.6 22.3 L12.5 17.7 L9 14.4 L13.7 13.8 Z" fill="#fff0b3" opacity="0.88" />
    </svg>
  `;
}

export function createSaveIconSvg(): string {
  return `
    <svg viewBox="0 0 20 20" class="topbar-btn-svg" aria-hidden="true">
      <path d="M4 3 H13.5 L16.5 6 V16.5 C16.5 17.05 16.05 17.5 15.5 17.5 H4 C3.45 17.5 3 17.05 3 16.5 V4 C3 3.45 3.45 3 4 3 Z" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" />
      <rect x="6" y="3.2" width="6.2" height="4.4" rx="0.7" fill="none" stroke="currentColor" stroke-width="1.4" />
      <rect x="5.6" y="11" width="8.8" height="6.2" rx="0.8" fill="none" stroke="currentColor" stroke-width="1.4" />
    </svg>
  `;
}

export function createMenuGearSvg(): string {
  return `
    <svg viewBox="0 0 20 20" class="topbar-btn-svg" aria-hidden="true">
      <circle cx="10" cy="10" r="2.8" fill="none" stroke="currentColor" stroke-width="1.6" />
      <path d="M10 2.3 L11.1 4.2 L13.2 3.6 L13.3 5.8 L15.5 6.3 L14.5 8.2 L16.2 9.8 L14.5 11.4 L15.5 13.3 L13.3 13.8 L13.2 16 L11.1 15.4 L10 17.3 L8.9 15.4 L6.8 16 L6.7 13.8 L4.5 13.3 L5.5 11.4 L3.8 9.8 L5.5 8.2 L4.5 6.3 L6.7 5.8 L6.8 3.6 L8.9 4.2 Z" fill="none" stroke="currentColor" stroke-width="1.35" stroke-linejoin="round" />
    </svg>
  `;
}

export function createEmeraldHeartSvg(className: string): string {
  return `
    <svg viewBox="0 0 40 36" class="${className}" aria-hidden="true">
      <defs>
        <radialGradient id="emeraldHeartGrad" cx="38%" cy="30%" r="70%">
          <stop offset="0%" stop-color="#a6ffcb" />
          <stop offset="45%" stop-color="#3cd87b" />
          <stop offset="100%" stop-color="#17783f" />
        </radialGradient>
      </defs>
      <path
        d="M20 33 C20 33 4 22.8 4 11.8 C4 6.4 8.2 2.5 13.2 2.5 C16.4 2.5 18.8 4.2 20 6.6 C21.2 4.2 23.6 2.5 26.8 2.5 C31.8 2.5 36 6.4 36 11.8 C36 22.8 20 33 20 33 Z"
        fill="url(#emeraldHeartGrad)"
        stroke="#9ef7c2"
        stroke-width="1.6"
      />
    </svg>
  `;
}

export function renderSharedTopBarMarkup(options: SharedTopBarOptions): string {
  return `
    <header class="fantasy-topbar">
      <div class="fantasy-topbar-left">
        <span class="fantasy-topbar-crest">
          ${createCrestShieldSvg('topbar-crest-svg')}
        </span>
        <h1 id="${options.titleId}" class="fantasy-topbar-title">${options.initialTitle}</h1>
      </div>

      <div class="fantasy-topbar-center">
        <div class="topbar-gold-medallion" title="${options.goldTooltip}">
          <span class="topbar-medallion-wing topbar-medallion-wing-left" aria-hidden="true"></span>
          <div class="topbar-medallion-core">
            ${createGoldCoinSvg('topbar-coin-svg')}
            <strong id="${options.goldValueId}" class="topbar-gold-value">${options.initialGold}</strong>
          </div>
          <span class="topbar-medallion-wing topbar-medallion-wing-right" aria-hidden="true"></span>
        </div>
      </div>

      <div class="fantasy-topbar-right">
        <button id="${options.saveButtonId}" type="button" class="topbar-action-btn">
          ${createSaveIconSvg()}
          <span>ZAPISZ</span>
        </button>
        <button id="${options.menuButtonId}" type="button" class="topbar-action-btn">
          ${createMenuGearSvg()}
          <span>MENU</span>
        </button>
      </div>
    </header>
  `;
}
