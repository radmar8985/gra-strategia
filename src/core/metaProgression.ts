import {
  ARENA_SCALING_CONSTANTS,
  BARRACKS_BASE_REST_STOP_PURCHASE_LIMIT,
  BARRACKS_PURCHASE_LIMIT_PER_LEVEL,
  BARRACKS_STARTING_ARMY_BY_LEVEL,
  BUILDING_DEFINITIONS,
  ECONOMY_CONSTANTS,
  FORGE_DMG_BONUS_PER_LEVEL,
  FORGE_MAX_HP_BONUS_PER_LEVEL,
  HERO_DEFINITIONS,
  HOSPITAL_POST_BATTLE_HEAL_RATIO_PER_LEVEL,
  HOSPITAL_REST_STOP_HEAL_DISCOUNT_PER_LEVEL,
  MAX_BUILDING_LEVEL,
  TAVERN_HERO_HP_BONUS_PER_LEVEL,
  UNIT_DEFINITIONS,
  UNIT_TYPES_ORDER,
} from '../data';
import {
  ArmyComposition,
  BuildingId,
  BuildingLevels,
  CastleSaveData,
  HeroId,
  RunSummaryData,
  RunUnitStack,
  UnitType,
} from './types';

export const DEFAULT_BUILDING_LEVELS: BuildingLevels = {
  barracks: 0,
  tavern: 0,
  forge: 0,
  hospital: 0,
};

export interface ArenaScalingPreview {
  readonly arenaNumber: number;
  readonly heroStatMultiplier: number;
  readonly heroStatBonusPercent: number;
  readonly enemyStackCountBonus: number;
  readonly goldMultiplier: number;
  readonly goldBonusPercent: number;
}

export function clampBuildingLevel(level: number): number {
  if (!Number.isFinite(level)) {
    return 0;
  }
  return Math.max(0, Math.min(MAX_BUILDING_LEVEL, Math.floor(level)));
}

export function createDefaultCastleSave(): CastleSaveData {
  return {
    vaultGold: 0,
    maxUnlockedArena: 1,
    selectedArena: 1,
    selectedHeroId: 'warlord',
    buildings: { ...DEFAULT_BUILDING_LEVELS },
  };
}

export function isHeroUnlocked(heroId: HeroId, tavernLevel: number): boolean {
  const clampedTavern = clampBuildingLevel(tavernLevel);
  return clampedTavern >= HERO_DEFINITIONS[heroId].unlockTavernLevel;
}

export function normalizeCastleSave(save: CastleSaveData): CastleSaveData {
  const buildings: BuildingLevels = {
    barracks: clampBuildingLevel(save.buildings.barracks),
    tavern: clampBuildingLevel(save.buildings.tavern),
    forge: clampBuildingLevel(save.buildings.forge),
    hospital: clampBuildingLevel(save.buildings.hospital),
  };
  const vaultGold = Number.isFinite(save.vaultGold)
    ? Math.max(0, Math.floor(save.vaultGold))
    : 0;
  const maxUnlockedArena = Number.isFinite(save.maxUnlockedArena)
    ? Math.max(1, Math.floor(save.maxUnlockedArena))
    : 1;
  const selectedArena = Number.isFinite(save.selectedArena)
    ? Math.max(1, Math.min(maxUnlockedArena, Math.floor(save.selectedArena)))
    : 1;
  const selectedHeroId: HeroId = isHeroUnlocked(save.selectedHeroId, buildings.tavern)
    ? save.selectedHeroId
    : 'warlord';

  return {
    vaultGold,
    maxUnlockedArena,
    selectedArena,
    selectedHeroId,
    buildings,
  };
}

export function getBuildingUpgradeCost(
  buildingId: BuildingId,
  currentLevel: number
): number | null {
  const clamped = clampBuildingLevel(currentLevel);
  if (clamped >= MAX_BUILDING_LEVEL) {
    return null;
  }
  return BUILDING_DEFINITIONS[buildingId].levelCosts[clamped] ?? null;
}

export function canUpgradeBuilding(save: CastleSaveData, buildingId: BuildingId): boolean {
  const currentLevel = save.buildings[buildingId];
  const cost = getBuildingUpgradeCost(buildingId, currentLevel);
  return cost !== null && save.vaultGold >= cost;
}

export function upgradeBuildingInSave(
  save: CastleSaveData,
  buildingId: BuildingId
): {
  readonly save: CastleSaveData;
  readonly upgraded: boolean;
} {
  const normalized = normalizeCastleSave(save);
  const currentLevel = normalized.buildings[buildingId];
  const cost = getBuildingUpgradeCost(buildingId, currentLevel);

  if (cost === null || normalized.vaultGold < cost) {
    return { save: normalized, upgraded: false };
  }

  const nextSave = normalizeCastleSave({
    ...normalized,
    vaultGold: normalized.vaultGold - cost,
    buildings: {
      ...normalized.buildings,
      [buildingId]: currentLevel + 1,
    },
  });

  return { save: nextSave, upgraded: true };
}

export function selectHeroInSave(save: CastleSaveData, heroId: HeroId): CastleSaveData {
  const normalized = normalizeCastleSave(save);
  if (!isHeroUnlocked(heroId, normalized.buildings.tavern)) {
    return normalized;
  }
  return {
    ...normalized,
    selectedHeroId: heroId,
  };
}

export function selectArenaInSave(save: CastleSaveData, arenaNumber: number): CastleSaveData {
  const normalized = normalizeCastleSave(save);
  if (!Number.isFinite(arenaNumber)) {
    return normalized;
  }
  const clampedArena = Math.max(
    1,
    Math.min(normalized.maxUnlockedArena, Math.floor(arenaNumber))
  );
  return {
    ...normalized,
    selectedArena: clampedArena,
  };
}

export function addVaultGoldInSave(save: CastleSaveData, amount: number): CastleSaveData {
  const normalized = normalizeCastleSave(save);
  const bonus = Number.isFinite(amount) ? Math.max(0, Math.floor(amount)) : 0;
  return {
    ...normalized,
    vaultGold: normalized.vaultGold + bonus,
  };
}

export function unlockNextArenaInSave(save: CastleSaveData): CastleSaveData {
  const normalized = normalizeCastleSave(save);
  const nextMaxUnlocked = normalized.maxUnlockedArena + 1;
  return {
    ...normalized,
    maxUnlockedArena: nextMaxUnlocked,
    selectedArena: nextMaxUnlocked,
  };
}

export function applyRunSummaryToSave(
  save: CastleSaveData,
  summary: RunSummaryData
): CastleSaveData {
  const normalized = normalizeCastleSave(save);
  const nextMaxUnlockedArena =
    summary.outcome === 'victory' && summary.arenaNumber >= normalized.maxUnlockedArena
      ? normalized.maxUnlockedArena + 1
      : normalized.maxUnlockedArena;

  return normalizeCastleSave({
    ...normalized,
    vaultGold: summary.vaultGoldAfter,
    maxUnlockedArena: nextMaxUnlockedArena,
  });
}

export function getStartingArmyComposition(barracksLevel: number): ArmyComposition {
  const clamped = clampBuildingLevel(barracksLevel);
  return BARRACKS_STARTING_ARMY_BY_LEVEL[clamped] ?? BARRACKS_STARTING_ARMY_BY_LEVEL[0];
}

export function getRestStopPurchaseLimit(barracksLevel: number): number {
  const clamped = clampBuildingLevel(barracksLevel);
  return (
    BARRACKS_BASE_REST_STOP_PURCHASE_LIMIT + clamped * BARRACKS_PURCHASE_LIMIT_PER_LEVEL
  );
}

export function getHeroMaxHp(heroId: HeroId, tavernLevel: number): number {
  const clamped = clampBuildingLevel(tavernLevel);
  return HERO_DEFINITIONS[heroId].baseHp + TAVERN_HERO_HP_BONUS_PER_LEVEL * clamped;
}

export function getHeroAuraValue(heroId: HeroId, tavernLevel: number): number {
  const clamped = clampBuildingLevel(tavernLevel);
  const definition = HERO_DEFINITIONS[heroId];
  return definition.auraBaseValue + definition.auraPerTavernLevel * clamped;
}

export function getHeroAuraPercent(heroId: HeroId, tavernLevel: number): number {
  return Math.round(getHeroAuraValue(heroId, tavernLevel) * 100);
}

export function formatHeroShortAura(heroId: HeroId, tavernLevel: number): string {
  const percent = getHeroAuraPercent(heroId, tavernLevel);
  if (heroId === 'warlord') {
    return `+${percent}% DMG`;
  }
  if (heroId === 'bastion') {
    return `+${percent}% Max HP`;
  }
  return `+${percent}% leczenia`;
}

export function formatHeroFullAuraDescription(heroId: HeroId, tavernLevel: number): string {
  const percent = getHeroAuraPercent(heroId, tavernLevel);
  if (heroId === 'warlord') {
    return `+${percent}% DMG dla sojuszników w aurze 5x5`;
  }
  if (heroId === 'bastion') {
    return `+${percent}% Max HP dla sojuszników w aurze 5x5`;
  }
  return `Sojusznicy w aurze 5x5 leczą ${percent}% Max HP po każdej turze gracza`;
}

export function getForgeBonusPercent(forgeLevel: number): number {
  const clamped = clampBuildingLevel(forgeLevel);
  return Math.round(FORGE_DMG_BONUS_PER_LEVEL * clamped * 100);
}

export function getForgeHpMultiplier(forgeLevel: number): number {
  const clamped = clampBuildingLevel(forgeLevel);
  return 1 + FORGE_MAX_HP_BONUS_PER_LEVEL * clamped;
}

export function getForgeDmgMultiplier(forgeLevel: number): number {
  const clamped = clampBuildingLevel(forgeLevel);
  return 1 + FORGE_DMG_BONUS_PER_LEVEL * clamped;
}

export function getPlayerUnitStackMaxHp(
  unitType: UnitType,
  count: number,
  forgeLevel: number
): number {
  const definition = UNIT_DEFINITIONS[unitType];
  return Math.round(definition.baseHp * count * getForgeHpMultiplier(forgeLevel));
}

export function getPlayerUnitStackDmg(
  unitType: UnitType,
  count: number,
  forgeLevel: number
): number {
  const definition = UNIT_DEFINITIONS[unitType];
  return Math.round(definition.baseDmg * count * getForgeDmgMultiplier(forgeLevel));
}

export function createStartingArmyStacks(
  barracksLevel: number,
  forgeLevel: number
): RunUnitStack[] {
  const composition = getStartingArmyComposition(barracksLevel);
  const stacks: RunUnitStack[] = [];

  for (const unitType of UNIT_TYPES_ORDER) {
    const count = composition[unitType];
    if (count > 0) {
      const maxHp = getPlayerUnitStackMaxHp(unitType, count, forgeLevel);
      stacks.push({
        unitType,
        count,
        currentHp: maxHp,
        maxHp,
      });
    }
  }

  return stacks;
}

export function getHospitalPostBattleHealPercent(hospitalLevel: number): number {
  const clamped = clampBuildingLevel(hospitalLevel);
  return Math.round(HOSPITAL_POST_BATTLE_HEAL_RATIO_PER_LEVEL * clamped * 100);
}

export function getHospitalPostBattleHealAmount(
  maxHp: number,
  hospitalLevel: number
): number {
  const clamped = clampBuildingLevel(hospitalLevel);
  if (clamped <= 0 || maxHp <= 0) {
    return 0;
  }
  return Math.floor(maxHp * HOSPITAL_POST_BATTLE_HEAL_RATIO_PER_LEVEL * clamped);
}

export function getHospitalHealDiscountPercent(hospitalLevel: number): number {
  const clamped = clampBuildingLevel(hospitalLevel);
  return Math.round(HOSPITAL_REST_STOP_HEAL_DISCOUNT_PER_LEVEL * clamped * 100);
}

export function getTotalArmyUnitCount(army: readonly RunUnitStack[]): number {
  let total = 0;
  for (const stack of army) {
    if (stack.count > 0 && stack.currentHp > 0) {
      total += stack.count;
    }
  }
  return total;
}

export function getRestStopHealCost(
  hospitalLevel: number,
  floorNumberCompleted: 1 | 2 = 1,
  totalArmyUnits = 0
): number {
  const clamped = clampBuildingLevel(hospitalLevel);
  const floorStep = Math.max(0, floorNumberCompleted - 1);
  const safeArmyCount = Math.max(0, Math.floor(totalArmyUnits));
  const rawCost =
    ECONOMY_CONSTANTS.baseRestStopHealCost +
    ECONOMY_CONSTANTS.restStopHealPerFloorStepCost * floorStep +
    ECONOMY_CONSTANTS.restStopHealPerArmyUnitCost * safeArmyCount;
  return Math.floor(
    rawCost * (1 - HOSPITAL_REST_STOP_HEAL_DISCOUNT_PER_LEVEL * clamped)
  );
}

export function getArenaScalingPreview(arenaNumber: number): ArenaScalingPreview {
  const normalizedArena = Math.max(1, Math.floor(arenaNumber));
  const arenaStep = normalizedArena - 1;
  const heroStatMultiplier =
    1 + ARENA_SCALING_CONSTANTS.enemyHeroStatMultiplierPerArenaStep * arenaStep;
  const heroStatBonusPercent = Math.round(
    ARENA_SCALING_CONSTANTS.enemyHeroStatMultiplierPerArenaStep * arenaStep * 100
  );
  const enemyStackCountBonus =
    ARENA_SCALING_CONSTANTS.enemyStackCountBonusPerArenaStep * arenaStep;
  const goldMultiplier =
    1 + ARENA_SCALING_CONSTANTS.goldRewardMultiplierPerArenaStep * arenaStep;
  const goldBonusPercent = Math.round(
    ARENA_SCALING_CONSTANTS.goldRewardMultiplierPerArenaStep * arenaStep * 100
  );

  return {
    arenaNumber: normalizedArena,
    heroStatMultiplier,
    heroStatBonusPercent,
    enemyStackCountBonus,
    goldMultiplier,
    goldBonusPercent,
  };
}
