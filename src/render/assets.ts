import { BoardPiece, BuildingId, HeroId, UnitType } from '../core/types';

export type AssetCategory = 'background' | 'castle' | 'unit' | 'map';

export type BackgroundAssetKey =
  | 'bg_menu'
  | 'bg_castle'
  | 'bg_intermission'
  | 'bg_battle_floor';

export type CastleAssetKey =
  | 'castle_barracks'
  | 'castle_tavern'
  | 'castle_forge'
  | 'castle_hospital';

export type UnitAssetKey =
  | 'unit_warlord'
  | 'unit_bastion'
  | 'unit_herbalist'
  | 'unit_dwarf'
  | 'unit_elf'
  | 'unit_assassin'
  | 'unit_enemy_hero'
  | 'unit_boss_archfiend';

export type MapAssetKey =
  | 'map_terrain'
  | 'map_mountain'
  | 'map_gold'
  | 'map_spawner'
  | 'map_enemy_camp'
  | 'map_boss_gate';

export type AssetKey =
  | BackgroundAssetKey
  | CastleAssetKey
  | UnitAssetKey
  | MapAssetKey;

export type SpriteAnimationClipKind = 'idle' | 'walk' | 'attack';

export interface SpriteSheetConfig {
  readonly src: string;
  readonly frameWidth: number;
  readonly frameHeight: number;
  readonly frames: number;
  readonly fps: number;
}

export type UnitSpriteAnimationSet = Readonly<
  Record<SpriteAnimationClipKind, SpriteSheetConfig>
>;

export interface AssetManifestEntry {
  readonly key: AssetKey;
  readonly category: AssetCategory;
  readonly src: string;
  readonly fallbackSrc?: string;
  readonly priorityCandidates?: readonly string[];
  readonly spriteSheet: SpriteSheetConfig;
  readonly animations?: UnitSpriteAnimationSet;
}

function createSingleFrameSheet(src: string, size: number, fps: number): SpriteSheetConfig {
  return {
    src,
    frameWidth: size,
    frameHeight: size,
    frames: 1,
    fps,
  };
}

function createUnitAnimations(src: string): UnitSpriteAnimationSet {
  return {
    idle: createSingleFrameSheet(src, 2048, 6),
    walk: createSingleFrameSheet(src, 2048, 10),
    attack: createSingleFrameSheet(src, 2048, 12),
  };
}

export const ASSET_MANIFEST: Readonly<Record<AssetKey, AssetManifestEntry>> = {
  bg_menu: {
    key: 'bg_menu',
    category: 'background',
    src: './assets/backgrounds/menu.jpeg',
    fallbackSrc: './assets/backgrounds/menu-bg.png',
    priorityCandidates: [
      './assets/backgrounds/menu-bg.gif',
      './assets/backgrounds/menu.gif',
      './assets/backgrounds/menu.jpeg',
      './assets/backgrounds/menu-bg.jpg',
      './assets/backgrounds/menu-bg.jpeg',
      './assets/backgrounds/menu-bg.png',
    ],
    spriteSheet: {
      src: './assets/backgrounds/menu.jpeg',
      frameWidth: 2688,
      frameHeight: 1512,
      frames: 1,
      fps: 1,
    },
  },
  bg_castle: {
    key: 'bg_castle',
    category: 'background',
    src: './assets/backgrounds/zamek.jpeg',
    fallbackSrc: './assets/backgrounds/castle-bg.png',
    spriteSheet: {
      src: './assets/backgrounds/zamek.jpeg',
      frameWidth: 2688,
      frameHeight: 1512,
      frames: 1,
      fps: 1,
    },
  },
  bg_intermission: {
    key: 'bg_intermission',
    category: 'background',
    src: './assets/backgrounds/przystanek.jpeg',
    fallbackSrc: './assets/backgrounds/intermission-bg.png',
    spriteSheet: {
      src: './assets/backgrounds/przystanek.jpeg',
      frameWidth: 2688,
      frameHeight: 1512,
      frames: 1,
      fps: 1,
    },
  },
  bg_battle_floor: {
    key: 'bg_battle_floor',
    category: 'background',
    src: './assets/backgrounds/battle-floor.jpeg',
    fallbackSrc: './assets/backgrounds/battle-floor.png',
    spriteSheet: createSingleFrameSheet('./assets/backgrounds/battle-floor.jpeg', 2048, 1),
  },
  castle_barracks: {
    key: 'castle_barracks',
    category: 'castle',
    src: './assets/castle/koszary.png',
    spriteSheet: createSingleFrameSheet('./assets/castle/koszary.png', 2048, 1),
  },
  castle_tavern: {
    key: 'castle_tavern',
    category: 'castle',
    src: './assets/castle/tawerna.png',
    spriteSheet: createSingleFrameSheet('./assets/castle/tawerna.png', 2048, 1),
  },
  castle_forge: {
    key: 'castle_forge',
    category: 'castle',
    src: './assets/castle/kuznia.png',
    spriteSheet: createSingleFrameSheet('./assets/castle/kuznia.png', 2048, 1),
  },
  castle_hospital: {
    key: 'castle_hospital',
    category: 'castle',
    src: './assets/castle/szpital.png',
    spriteSheet: createSingleFrameSheet('./assets/castle/szpital.png', 2048, 1),
  },
  unit_warlord: {
    key: 'unit_warlord',
    category: 'unit',
    src: './assets/units/wodz.png',
    spriteSheet: createSingleFrameSheet('./assets/units/wodz.png', 2048, 6),
    animations: createUnitAnimations('./assets/units/wodz.png'),
  },
  unit_bastion: {
    key: 'unit_bastion',
    category: 'unit',
    src: './assets/units/bastion.png',
    spriteSheet: createSingleFrameSheet('./assets/units/bastion.png', 2048, 6),
    animations: createUnitAnimations('./assets/units/bastion.png'),
  },
  unit_herbalist: {
    key: 'unit_herbalist',
    category: 'unit',
    src: './assets/units/zielarz.png',
    spriteSheet: createSingleFrameSheet('./assets/units/zielarz.png', 2048, 6),
    animations: createUnitAnimations('./assets/units/zielarz.png'),
  },
  unit_dwarf: {
    key: 'unit_dwarf',
    category: 'unit',
    src: './assets/units/krasnolud.png',
    spriteSheet: createSingleFrameSheet('./assets/units/krasnolud.png', 2048, 6),
    animations: createUnitAnimations('./assets/units/krasnolud.png'),
  },
  unit_elf: {
    key: 'unit_elf',
    category: 'unit',
    src: './assets/units/elf.png',
    spriteSheet: createSingleFrameSheet('./assets/units/elf.png', 2048, 6),
    animations: createUnitAnimations('./assets/units/elf.png'),
  },
  unit_assassin: {
    key: 'unit_assassin',
    category: 'unit',
    src: './assets/units/asasyn.png',
    spriteSheet: createSingleFrameSheet('./assets/units/asasyn.png', 2048, 6),
    animations: createUnitAnimations('./assets/units/asasyn.png'),
  },
  unit_enemy_hero: {
    key: 'unit_enemy_hero',
    category: 'unit',
    src: './assets/units/enemy-hero.png',
    spriteSheet: createSingleFrameSheet('./assets/units/enemy-hero.png', 2048, 6),
    animations: createUnitAnimations('./assets/units/enemy-hero.png'),
  },
  unit_boss_archfiend: {
    key: 'unit_boss_archfiend',
    category: 'unit',
    src: './assets/units/boss-arcywrog.png',
    spriteSheet: createSingleFrameSheet('./assets/units/boss-arcywrog.png', 2048, 6),
    animations: createUnitAnimations('./assets/units/boss-arcywrog.png'),
  },
  map_terrain: {
    key: 'map_terrain',
    category: 'map',
    src: './assets/map/teren.jpeg',
    fallbackSrc: './assets/map/teren.png',
    spriteSheet: createSingleFrameSheet('./assets/map/teren.jpeg', 2048, 1),
  },
  map_mountain: {
    key: 'map_mountain',
    category: 'map',
    src: './assets/map/gory.png',
    spriteSheet: createSingleFrameSheet('./assets/map/gory.png', 2048, 1),
  },
  map_gold: {
    key: 'map_gold',
    category: 'map',
    src: './assets/map/zloto.png',
    spriteSheet: createSingleFrameSheet('./assets/map/zloto.png', 2048, 1),
  },
  map_spawner: {
    key: 'map_spawner',
    category: 'map',
    src: './assets/map/spawner.png',
    spriteSheet: createSingleFrameSheet('./assets/map/spawner.png', 2048, 1),
  },
  map_enemy_camp: {
    key: 'map_enemy_camp',
    category: 'map',
    src: './assets/map/oboz-wroga.png',
    spriteSheet: createSingleFrameSheet('./assets/map/oboz-wroga.png', 2048, 1),
  },
  map_boss_gate: {
    key: 'map_boss_gate',
    category: 'map',
    src: './assets/map/wrota-bossa.png',
    spriteSheet: createSingleFrameSheet('./assets/map/wrota-bossa.png', 2048, 1),
  },
};

export const ALL_ASSET_KEYS: readonly AssetKey[] = Object.keys(
  ASSET_MANIFEST
) as AssetKey[];

const EXTENSION_FALLBACK_ORDER: readonly string[] = ['.png', '.jpeg', '.jpg', '.gif'];

function expandExtensionCandidates(src: string): string[] {
  const dotIndex = src.lastIndexOf('.');
  if (dotIndex <= 0) {
    return [src];
  }
  const stem = src.slice(0, dotIndex);
  const currentExt = src.slice(dotIndex).toLowerCase();
  const ordered: string[] = [src];
  for (const ext of EXTENSION_FALLBACK_ORDER) {
    if (ext !== currentExt) {
      ordered.push(`${stem}${ext}`);
    }
  }
  return ordered;
}

function resolveAssetUrl(relativeSrc: string): string {
  if (typeof window !== 'undefined' && typeof window.location?.href === 'string') {
    try {
      return new URL(relativeSrc, window.location.href).href;
    } catch {
      return relativeSrc;
    }
  }
  return relativeSrc;
}

function buildCandidateUrls(entry: AssetManifestEntry): string[] {
  const result: string[] = [];
  const seen = new Set<string>();

  const appendUnique = (url: string): void => {
    if (!seen.has(url)) {
      seen.add(url);
      result.push(url);
    }
  };

  if (entry.priorityCandidates !== undefined) {
    for (const candidate of entry.priorityCandidates) {
      appendUnique(candidate);
    }
  }

  for (const candidate of expandExtensionCandidates(entry.src)) {
    appendUnique(candidate);
  }

  if (entry.fallbackSrc !== undefined) {
    for (const candidate of expandExtensionCandidates(entry.fallbackSrc)) {
      appendUnique(candidate);
    }
  }

  return result;
}

type AssetLoadState = 'idle' | 'loading' | 'loaded' | 'missing';

interface LoadedAssetRecord {
  status: AssetLoadState;
  image: HTMLImageElement | null;
  width: number;
  height: number;
  resolvedSrc: string | null;
  lastAttemptMs: number;
}

export type AssetChangeListener = () => void;

const MISSING_RETRY_COOLDOWN_MS = 6000;

export class AssetManager {
  private readonly records = new Map<AssetKey, LoadedAssetRecord>();
  private readonly listeners = new Set<AssetChangeListener>();
  private notifyScheduled = false;
  private started = false;

  public constructor() {
    for (const key of ALL_ASSET_KEYS) {
      this.records.set(key, {
        status: 'idle',
        image: null,
        width: 0,
        height: 0,
        resolvedSrc: null,
        lastAttemptMs: 0,
      });
    }
  }

  public preloadAll(): void {
    if (this.started) {
      this.retryMissingIfCooledDown();
      return;
    }
    this.started = true;
    const nowMs = performance.now();
    for (const key of ALL_ASSET_KEYS) {
      this.loadSingleEntry(ASSET_MANIFEST[key], nowMs);
    }
  }

  public retryMissingIfCooledDown(): void {
    const nowMs = performance.now();
    for (const key of ALL_ASSET_KEYS) {
      const record = this.records.get(key);
      if (
        record !== undefined &&
        record.status === 'missing' &&
        nowMs - record.lastAttemptMs >= MISSING_RETRY_COOLDOWN_MS
      ) {
        this.loadSingleEntry(ASSET_MANIFEST[key], nowMs);
      }
    }
  }

  public subscribe(listener: AssetChangeListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  public isLoaded(key: AssetKey): boolean {
    const record = this.records.get(key);
    return (
      record !== undefined &&
      record.status === 'loaded' &&
      record.image !== null &&
      record.image.complete &&
      record.image.naturalWidth > 0
    );
  }

  public getResolvedSrc(key: AssetKey): string | null {
    const record = this.records.get(key);
    if (record === undefined || record.status !== 'loaded') {
      return null;
    }
    return record.resolvedSrc;
  }

  public getDrawable(key: AssetKey): {
    readonly source: HTMLImageElement;
    readonly width: number;
    readonly height: number;
  } | null {
    const record = this.records.get(key);
    if (
      record === undefined ||
      record.status !== 'loaded' ||
      record.image === null ||
      !record.image.complete ||
      record.image.naturalWidth <= 0 ||
      record.image.naturalHeight <= 0
    ) {
      return null;
    }
    return {
      source: record.image,
      width: record.width,
      height: record.height,
    };
  }

  public getUnitAnimationConfig(
    key: UnitAssetKey,
    clip: SpriteAnimationClipKind
  ): SpriteSheetConfig {
    const entry = ASSET_MANIFEST[key];
    return entry.animations !== undefined ? entry.animations[clip] : entry.spriteSheet;
  }

  private loadSingleEntry(entry: AssetManifestEntry, nowMs: number): void {
    const record = this.records.get(entry.key);
    if (record === undefined || record.status === 'loading' || record.status === 'loaded') {
      return;
    }

    record.status = 'loading';
    record.lastAttemptMs = nowMs;

    const candidates = buildCandidateUrls(entry);
    this.tryLoadCandidate(entry, record, candidates, 0);
  }

  private tryLoadCandidate(
    entry: AssetManifestEntry,
    record: LoadedAssetRecord,
    candidates: readonly string[],
    index: number
  ): void {
    const candidateSrc = candidates[index];
    if (candidateSrc === undefined) {
      record.status = 'missing';
      record.image = null;
      record.width = 0;
      record.height = 0;
      record.resolvedSrc = null;
      return;
    }

    const img = new Image();
    const resolvedCandidateUrl = resolveAssetUrl(candidateSrc);

    const finalizeLoaded = (): void => {
      if (img.naturalWidth <= 0 || img.naturalHeight <= 0) {
        this.tryLoadCandidate(entry, record, candidates, index + 1);
        return;
      }

      record.status = 'loaded';
      record.image = img;
      record.width = img.naturalWidth;
      record.height = img.naturalHeight;
      record.resolvedSrc = img.currentSrc.length > 0 ? img.currentSrc : resolvedCandidateUrl;

      this.scheduleNotify();
    };

    img.onload = () => {
      if (typeof img.decode === 'function') {
        void img
          .decode()
          .then(() => {
            finalizeLoaded();
          })
          .catch(() => {
            finalizeLoaded();
          });
      } else {
        finalizeLoaded();
      }
    };

    img.onerror = () => {
      this.tryLoadCandidate(entry, record, candidates, index + 1);
    };

    img.src = resolvedCandidateUrl;
  }

  private scheduleNotify(): void {
    if (this.notifyScheduled) {
      return;
    }
    this.notifyScheduled = true;

    const dispatch = (): void => {
      this.notifyScheduled = false;
      for (const listener of this.listeners) {
        listener();
      }
    };

    if (typeof window !== 'undefined' && typeof window.requestAnimationFrame === 'function') {
      window.requestAnimationFrame(() => {
        dispatch();
      });
    } else {
      setTimeout(dispatch, 0);
    }
  }
}

export const assetManager = new AssetManager();

export function getUnitAssetKeyForHero(heroId: HeroId): UnitAssetKey {
  if (heroId === 'bastion') {
    return 'unit_bastion';
  }
  if (heroId === 'herbalist') {
    return 'unit_herbalist';
  }
  return 'unit_warlord';
}

export function getUnitAssetKeyForUnitType(unitType: UnitType): UnitAssetKey {
  if (unitType === 'dwarf') {
    return 'unit_dwarf';
  }
  if (unitType === 'elf') {
    return 'unit_elf';
  }
  return 'unit_assassin';
}

export function getUnitAssetKeyForEnemyHero(
  isFinalBoss: boolean,
  auraDmgBonus = 0,
  heroName = ''
): UnitAssetKey {
  if (
    isFinalBoss ||
    auraDmgBonus > 0 ||
    heroName.toLowerCase().includes('arcywr')
  ) {
    return 'unit_boss_archfiend';
  }
  return 'unit_enemy_hero';
}

export function getUnitAssetKeyForPiece(piece: BoardPiece): UnitAssetKey {
  if (piece.kind === 'hero') {
    if (piece.side === 'player' && piece.heroId !== null) {
      return getUnitAssetKeyForHero(piece.heroId);
    }
    return getUnitAssetKeyForEnemyHero(false, piece.enemyAuraDmgBonus, piece.name);
  }
  if (piece.unitType !== null) {
    return getUnitAssetKeyForUnitType(piece.unitType);
  }
  return 'unit_dwarf';
}

export function getCastleAssetKeyForBuilding(buildingId: BuildingId): CastleAssetKey {
  if (buildingId === 'barracks') {
    return 'castle_barracks';
  }
  if (buildingId === 'tavern') {
    return 'castle_tavern';
  }
  if (buildingId === 'forge') {
    return 'castle_forge';
  }
  return 'castle_hospital';
}

export function drawStylizedUnitFallback(
  ctx: CanvasRenderingContext2D,
  unitKey: UnitAssetKey,
  centerX: number,
  centerY: number,
  size: number
): void {
  const half = size * 0.44;
  ctx.save();
  ctx.translate(centerX, centerY);

  if (unitKey === 'unit_warlord') {
    ctx.fillStyle = '#3b2c14';
    ctx.strokeStyle = '#f0c465';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 2, half * 0.92, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#d49b35';
    ctx.beginPath();
    ctx.moveTo(-half * 0.58, half * 0.35);
    ctx.lineTo(-half * 0.46, -half * 0.38);
    ctx.lineTo(-half * 0.16, -half * 0.05);
    ctx.lineTo(0, -half * 0.55);
    ctx.lineTo(half * 0.16, -half * 0.05);
    ctx.lineTo(half * 0.46, -half * 0.38);
    ctx.lineTo(half * 0.58, half * 0.35);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  } else if (unitKey === 'unit_bastion') {
    ctx.fillStyle = '#47596e';
    ctx.strokeStyle = '#e5b352';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(-half * 0.62, -half * 0.62);
    ctx.lineTo(half * 0.62, -half * 0.62);
    ctx.lineTo(half * 0.62, half * 0.08);
    ctx.quadraticCurveTo(half * 0.55, half * 0.62, 0, half * 0.82);
    ctx.quadraticCurveTo(-half * 0.55, half * 0.62, -half * 0.62, half * 0.08);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.strokeStyle = '#f5cf7b';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(0, -half * 0.42);
    ctx.lineTo(0, half * 0.52);
    ctx.moveTo(-half * 0.38, -half * 0.02);
    ctx.lineTo(half * 0.38, -half * 0.02);
    ctx.stroke();
  } else if (unitKey === 'unit_herbalist') {
    ctx.fillStyle = '#194533';
    ctx.strokeStyle = '#7be6a8';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 2, half * 0.9, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#31c477';
    ctx.beginPath();
    ctx.moveTo(0, -half * 0.58);
    ctx.quadraticCurveTo(half * 0.55, -half * 0.25, 0, half * 0.56);
    ctx.quadraticCurveTo(-half * 0.55, -half * 0.25, 0, -half * 0.58);
    ctx.fill();
  } else if (unitKey === 'unit_dwarf') {
    ctx.fillStyle = '#2d5c8f';
    ctx.strokeStyle = '#b9dcff';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(-half * 0.72, -half * 0.64, half * 1.44, half * 1.32, 6);
    ctx.fill();
    ctx.stroke();

    ctx.strokeStyle = '#f0c465';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(0, -half * 0.46);
    ctx.lineTo(0, half * 0.46);
    ctx.moveTo(-half * 0.38, -half * 0.16);
    ctx.lineTo(half * 0.38, -half * 0.16);
    ctx.stroke();
  } else if (unitKey === 'unit_elf') {
    ctx.fillStyle = '#1f5737';
    ctx.strokeStyle = '#8ef0b2';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, half * 0.86, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.strokeStyle = '#e5b655';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.arc(-half * 0.12, 0, half * 0.55, -Math.PI * 0.42, Math.PI * 0.42);
    ctx.stroke();
    ctx.strokeStyle = '#eef6ff';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(-half * 0.42, 0);
    ctx.lineTo(half * 0.52, 0);
    ctx.stroke();
  } else if (unitKey === 'unit_assassin') {
    ctx.fillStyle = '#472268';
    ctx.strokeStyle = '#cfa2ff';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, -half * 0.76);
    ctx.lineTo(half * 0.72, half * 0.62);
    ctx.lineTo(-half * 0.72, half * 0.62);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#ff6b5b';
    ctx.beginPath();
    ctx.arc(-half * 0.16, 2, 1.8, 0, Math.PI * 2);
    ctx.arc(half * 0.16, 2, 1.8, 0, Math.PI * 2);
    ctx.fill();
  } else if (unitKey === 'unit_boss_archfiend') {
    ctx.fillStyle = '#5c0f1d';
    ctx.strokeStyle = '#ff5978';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(-half * 0.65, -half * 0.76);
    ctx.lineTo(-half * 0.34, -half * 0.25);
    ctx.lineTo(0, -half * 0.66);
    ctx.lineTo(half * 0.34, -half * 0.25);
    ctx.lineTo(half * 0.65, -half * 0.76);
    ctx.lineTo(half * 0.56, half * 0.55);
    ctx.lineTo(0, half * 0.82);
    ctx.lineTo(-half * 0.56, half * 0.55);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#ffd166';
    ctx.beginPath();
    ctx.arc(-half * 0.2, 0, 2.2, 0, Math.PI * 2);
    ctx.arc(half * 0.2, 0, 2.2, 0, Math.PI * 2);
    ctx.fill();
  } else {
    ctx.fillStyle = '#6e1b1b';
    ctx.strokeStyle = '#ff8a80';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.arc(0, 0, half * 0.88, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#ffd166';
    ctx.beginPath();
    ctx.arc(-half * 0.22, -2, 2, 0, Math.PI * 2);
    ctx.arc(half * 0.22, -2, 2, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();
}
