import { BoardPiece, BuildingId, HeroId, UnitType } from '../core/types';
import { HERO_DEFINITIONS, UNIT_DEFINITIONS } from '../data';
import {
  assetManager,
  CastleAssetKey,
  getCastleAssetKeyForBuilding,
  getUnitAssetKeyForEnemyHero,
  getUnitAssetKeyForHero,
  getUnitAssetKeyForPiece,
  getUnitAssetKeyForUnitType,
  UnitAssetKey,
} from '../render/assets';

export type UnitPortraitSize = 'xs' | 'sm' | 'md' | 'lg' | 'shop';

export type UnitPortraitFrameVariant =
  | 'gold'
  | 'dwarf'
  | 'elf'
  | 'assassin'
  | 'enemy'
  | 'archfiend'
  | 'dead';

export interface UnitPortraitOptions {
  readonly assetKey: UnitAssetKey;
  readonly size: UnitPortraitSize;
  readonly frame: UnitPortraitFrameVariant;
  readonly badgeText?: string;
  readonly flipHorizontal?: boolean;
  readonly dimmed?: boolean;
}

function createFallbackPortraitSvg(assetKey: UnitAssetKey): string {
  if (assetKey === 'unit_warlord') {
    return `
      <svg viewBox="0 0 64 64" class="unit-portrait-svg" aria-hidden="true">
        <rect width="64" height="64" rx="7" fill="#231a0d" />
        <path d="M12 46 L16 21 L25 31 L32 15 L39 31 L48 21 L52 46 Z" fill="#d49b35" stroke="#ffe08a" stroke-width="2" stroke-linejoin="round" />
        <rect x="13" y="46" width="38" height="6" rx="2" fill="#9f6d18" stroke="#ffe08a" stroke-width="1.4" />
        <circle cx="32" cy="36" r="3" fill="#e74c3c" />
      </svg>
    `;
  }

  if (assetKey === 'unit_bastion') {
    return `
      <svg viewBox="0 0 64 64" class="unit-portrait-svg" aria-hidden="true">
        <rect width="64" height="64" rx="7" fill="#1d1812" />
        <path d="M16 12 L48 12 L48 32 C48 44, 38 52, 32 55 C26 52, 16 44, 16 32 Z" fill="#5b7087" stroke="#e5b352" stroke-width="2.4" />
        <path d="M32 17 L32 49 M20 29 L44 29" stroke="#e5b352" stroke-width="3.2" stroke-linecap="round" />
      </svg>
    `;
  }

  if (assetKey === 'unit_herbalist') {
    return `
      <svg viewBox="0 0 64 64" class="unit-portrait-svg" aria-hidden="true">
        <rect width="64" height="64" rx="7" fill="#0d2119" />
        <path d="M32 50 L32 18" stroke="#8fd9a8" stroke-width="3" stroke-linecap="round" />
        <path d="M32 22 C32 12, 46 12, 48 22 C46 30, 34 30, 32 22 Z" fill="#2ecc71" stroke="#a3f7bf" stroke-width="1.4" />
        <path d="M32 33 C32 23, 18 23, 16 33 C18 41, 30 41, 32 33 Z" fill="#27ae60" stroke="#a3f7bf" stroke-width="1.4" />
      </svg>
    `;
  }

  if (assetKey === 'unit_dwarf') {
    return `
      <svg viewBox="0 0 64 64" class="unit-portrait-svg" aria-hidden="true">
        <rect width="64" height="64" rx="7" fill="#16202c" />
        <path d="M18 24 C10 19, 9 12, 15 10 C15 16, 18 19, 22 20 Z" fill="#d8dee9" />
        <path d="M46 24 C54 19, 55 12, 49 10 C49 16, 46 19, 42 20 Z" fill="#d8dee9" />
        <path d="M19 36 C17 47, 25 56, 32 57 C39 56, 47 47, 45 36 Z" fill="#b86b2b" />
        <path d="M20 27 C20 18, 44 18, 44 27 L45 33 L19 33 Z" fill="#6f87a6" stroke="#cfd9e6" stroke-width="1.6" />
        <rect x="30" y="21" width="4" height="14" rx="1" fill="#d49b35" />
      </svg>
    `;
  }

  if (assetKey === 'unit_elf') {
    return `
      <svg viewBox="0 0 64 64" class="unit-portrait-svg" aria-hidden="true">
        <rect width="64" height="64" rx="7" fill="#102419" />
        <path d="M18 52 L24 24 L32 13 L40 24 L46 52 Z" fill="#236b43" stroke="#5ad18c" stroke-width="1.5" />
        <circle cx="31" cy="29" r="6.5" fill="#f2cfa8" />
        <path d="M43 13 C52 24, 52 40, 43 51" fill="none" stroke="#d49b35" stroke-width="2.4" stroke-linecap="round" />
        <line x1="25" y1="32" x2="51" y2="32" stroke="#f3c262" stroke-width="2" />
      </svg>
    `;
  }

  if (assetKey === 'unit_assassin') {
    return `
      <svg viewBox="0 0 64 64" class="unit-portrait-svg" aria-hidden="true">
        <rect width="64" height="64" rx="7" fill="#190e26" />
        <path d="M16 52 L21 24 L32 12 L43 24 L48 52 Z" fill="#4b236b" stroke="#b977f5" stroke-width="1.5" />
        <path d="M24 28 L40 28 L37 37 L27 37 Z" fill="#100818" />
        <circle cx="28.5" cy="32" r="1.7" fill="#ff6b5b" />
        <circle cx="35.5" cy="32" r="1.7" fill="#ff6b5b" />
        <line x1="17" y1="49" x2="46" y2="20" stroke="#cfd9e6" stroke-width="2.1" stroke-linecap="round" />
      </svg>
    `;
  }

  if (assetKey === 'unit_boss_archfiend') {
    return `
      <svg viewBox="0 0 64 64" class="unit-portrait-svg" aria-hidden="true">
        <rect width="64" height="64" rx="7" fill="#220912" />
        <path d="M12 11 C10 24, 17 30, 22 30 L19 48 L32 56 L45 48 L42 30 C47 30, 54 24, 52 11 C46 20, 41 23, 38 23 L32 14 L26 23 C23 23, 18 20, 12 11 Z" fill="#7d122b" stroke="#ff5c82" stroke-width="2" />
        <polygon points="23,33 29,36 23,38" fill="#ffd166" />
        <polygon points="41,33 35,36 41,38" fill="#ffd166" />
      </svg>
    `;
  }

  return `
    <svg viewBox="0 0 64 64" class="unit-portrait-svg" aria-hidden="true">
      <rect width="64" height="64" rx="7" fill="#240d13" />
      <path d="M14 15 C11 24, 17 30, 22 30 L20 46 L32 54 L44 46 L42 30 C47 30, 53 24, 50 15 C45 21, 41 23, 38 23 L32 17 L26 23 C23 23, 19 21, 14 15 Z" fill="#a82c24" stroke="#f0786c" stroke-width="1.8" />
      <polygon points="24,33 29,36 24,38" fill="#ffd166" />
      <polygon points="40,33 35,36 40,38" fill="#ffd166" />
    </svg>
  `;
}

export function createUnitPortraitMarkup(options: UnitPortraitOptions): string {
  const resolvedSrc = assetManager.getResolvedSrc(options.assetKey);
  const flipClass = options.flipHorizontal === true ? 'unit-portrait-img-flipped' : '';
  const dimClass = options.dimmed === true ? 'unit-portrait-dimmed' : '';

  const visualContent =
    resolvedSrc !== null
      ? `<img src="${resolvedSrc}" alt="" class="unit-portrait-img ${flipClass}" draggable="false" />`
      : createFallbackPortraitSvg(options.assetKey);

  const badgeMarkup =
    options.badgeText !== undefined && options.badgeText.length > 0
      ? `<span class="unit-portrait-badge">${options.badgeText}</span>`
      : '';

  return `
    <span class="unit-portrait unit-portrait-${options.size} unit-portrait-frame-${options.frame} ${dimClass}">
      <span class="unit-portrait-inner">
        ${visualContent}
      </span>
      ${badgeMarkup}
    </span>
  `;
}

export function resolveUnitFrameVariant(unitType: UnitType): UnitPortraitFrameVariant {
  if (unitType === 'dwarf') {
    return 'dwarf';
  }
  if (unitType === 'elf') {
    return 'elf';
  }
  return 'assassin';
}

export function renderHeroPortraitMarkup(options: {
  readonly heroId: HeroId;
  readonly size: UnitPortraitSize;
  readonly showCodeBadge?: boolean;
  readonly locked?: boolean;
}): string {
  const heroDef = HERO_DEFINITIONS[options.heroId];
  return createUnitPortraitMarkup({
    assetKey: getUnitAssetKeyForHero(options.heroId),
    size: options.size,
    frame: options.locked === true ? 'dead' : 'gold',
    badgeText: options.showCodeBadge === true ? heroDef.code : undefined,
    dimmed: options.locked === true,
  });
}

export function renderUnitStackPortraitMarkup(options: {
  readonly unitType: UnitType;
  readonly count: number;
  readonly size: UnitPortraitSize;
  readonly badgeMode?: 'count' | 'codeCount' | 'none';
  readonly side?: 'player' | 'enemy';
  readonly auraBuffed?: boolean;
}): string {
  const unitDef = UNIT_DEFINITIONS[options.unitType];
  const mode = options.badgeMode ?? 'count';
  const badgeText =
    mode === 'none'
      ? undefined
      : mode === 'codeCount'
        ? `${unitDef.code}${options.count}`
        : `x${options.count}`;

  const frame: UnitPortraitFrameVariant =
    options.side === 'enemy'
      ? 'enemy'
      : options.auraBuffed === true
        ? 'gold'
        : resolveUnitFrameVariant(options.unitType);

  return createUnitPortraitMarkup({
    assetKey: getUnitAssetKeyForUnitType(options.unitType),
    size: options.size,
    frame,
    badgeText,
    flipHorizontal: options.side === 'enemy',
  });
}

export function renderBoardPiecePortraitMarkup(
  piece: BoardPiece,
  size: UnitPortraitSize,
  isDead = false
): string {
  const assetKey = getUnitAssetKeyForPiece(piece);
  let frame: UnitPortraitFrameVariant = 'dwarf';

  if (isDead) {
    frame = 'dead';
  } else if (piece.side === 'enemy') {
    frame =
      piece.kind === 'hero' && piece.enemyAuraDmgBonus > 0 ? 'archfiend' : 'enemy';
  } else if (piece.kind === 'hero' || piece.activeAuraHeroId !== null) {
    frame = 'gold';
  } else if (piece.unitType !== null) {
    frame = resolveUnitFrameVariant(piece.unitType);
  }

  return createUnitPortraitMarkup({
    assetKey,
    size,
    frame,
    badgeText: piece.label,
    flipHorizontal: piece.side === 'enemy',
    dimmed: isDead,
  });
}

export function renderEnemyCommanderPortraitMarkup(options: {
  readonly isFinalBoss: boolean;
  readonly auraDmgBonus: number;
  readonly heroName: string;
  readonly code: string;
  readonly size: UnitPortraitSize;
}): string {
  const assetKey = getUnitAssetKeyForEnemyHero(
    options.isFinalBoss,
    options.auraDmgBonus,
    options.heroName
  );
  return createUnitPortraitMarkup({
    assetKey,
    size: options.size,
    frame: options.isFinalBoss || options.auraDmgBonus > 0 ? 'archfiend' : 'enemy',
    badgeText: options.code,
    flipHorizontal: true,
  });
}

export function createCastleBuildingGraphicMarkup(buildingId: BuildingId): string {
  const key: CastleAssetKey = getCastleAssetKeyForBuilding(buildingId);
  const resolvedSrc = assetManager.getResolvedSrc(key);
  if (resolvedSrc !== null) {
    return `<img src="${resolvedSrc}" alt="" class="castle-panorama-building-img" draggable="false" />`;
  }

  if (buildingId === 'barracks') {
    return `
      <svg viewBox="0 0 96 96" class="castle-panorama-fallback-svg" aria-hidden="true">
        <polygon points="14,72 14,34 26,34 26,42 38,42 38,26 58,14 78,26 78,42 84,42 84,72" fill="#465366" stroke="#d9b468" stroke-width="2.5" />
        <rect x="40" y="50" width="16" height="22" rx="7" fill="#2a1d12" stroke="#d9b468" stroke-width="1.8" />
      </svg>
    `;
  }

  if (buildingId === 'tavern') {
    return `
      <svg viewBox="0 0 96 96" class="castle-panorama-fallback-svg" aria-hidden="true">
        <polygon points="14,46 48,18 82,46" fill="#5e3a22" stroke="#e4b962" stroke-width="2.5" />
        <rect x="22" y="46" width="52" height="30" fill="#6d563b" stroke="#e4b962" stroke-width="2.2" />
        <rect x="32" y="54" width="10" height="10" fill="#ffcf6e" />
        <rect x="54" y="54" width="10" height="10" fill="#ffcf6e" />
      </svg>
    `;
  }

  if (buildingId === 'forge') {
    return `
      <svg viewBox="0 0 96 96" class="castle-panorama-fallback-svg" aria-hidden="true">
        <rect x="20" y="20" width="16" height="54" fill="#4f443d" stroke="#e2a856" stroke-width="2.2" />
        <polygon points="34,42 62,24 84,42 84,74 34,74" fill="#3a4350" stroke="#e2a856" stroke-width="2.2" />
        <circle cx="56" cy="58" r="10" fill="#ff6e3b" />
      </svg>
    `;
  }

  return `
    <svg viewBox="0 0 96 96" class="castle-panorama-fallback-svg" aria-hidden="true">
      <polygon points="16,44 48,16 80,44" fill="#2c4f44" stroke="#8de8b8" stroke-width="2.5" />
      <rect x="22" y="44" width="52" height="32" fill="#465955" stroke="#8de8b8" stroke-width="2.2" />
      <path d="M48 50 L48 68 M39 59 L57 59" stroke="#72f2ad" stroke-width="4" stroke-linecap="round" />
    </svg>
  `;
}
