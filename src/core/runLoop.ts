import { ECONOMY_CONSTANTS, UNIT_DEFINITIONS } from '../data';
import { addUnitsFromSpawnerToArmy } from './floorMap';
import {
  getRestStopHealCost,
  getRestStopPurchaseLimit,
  getTotalArmyUnitCount,
} from './metaProgression';
import {
  FloorRunState,
  RestStopState,
  RunOutcomeKind,
  RunSummaryData,
  UnitType,
} from './types';

export function createRestStopState(
  floorNumberCompleted: 1 | 2,
  barracksLevel = 0,
  hospitalLevel = 0,
  totalArmyUnits = 0
): RestStopState {
  const nextFloorNumber: 2 | 3 = floorNumberCompleted === 1 ? 2 : 3;
  const purchaseLimit = getRestStopPurchaseLimit(barracksLevel);
  const healCost = getRestStopHealCost(
    hospitalLevel,
    floorNumberCompleted,
    totalArmyUnits
  );

  return {
    floorNumberCompleted,
    nextFloorNumber,
    purchasesUsed: 0,
    purchaseLimit,
    healCost,
    healedAtRestStop: false,
    statusMessage: `Miniboss Piętra ${floorNumberCompleted} pokonany! Przygotuj armię przed Piętrem ${nextFloorNumber} lub ewakuuj się ze 100% złota.`,
  };
}

export function getRestStopUnitPurchaseCost(
  floorState: FloorRunState,
  unitType: UnitType
): number {
  const unitDef = UNIT_DEFINITIONS[unitType];
  const existingCount =
    floorState.army.find((stack) => stack.unitType === unitType)?.count ?? 0;
  const perCopyStep =
    ECONOMY_CONSTANTS.restStopSameUnitStepCost +
    (unitType === 'elf' ? ECONOMY_CONSTANTS.restStopElfExtraStackStepCost : 0);

  return (
    unitDef.restStopCost +
    floorState.restStopPurchasesMade * ECONOMY_CONSTANTS.restStopPurchaseStepCost +
    existingCount * perCopyStep
  );
}

export function getRestStopCurrentHealCost(
  floorState: FloorRunState,
  floorNumberCompleted: 1 | 2
): number {
  return getRestStopHealCost(
    floorState.buildingLevels.hospital,
    floorNumberCompleted,
    getTotalArmyUnitCount(floorState.army)
  );
}

export function getRemainingRestStopPurchases(restStop: RestStopState): number {
  return Math.max(0, restStop.purchaseLimit - restStop.purchasesUsed);
}

export function canHealPartyAtRestStop(floorState: FloorRunState): boolean {
  if (floorState.hero.currentHp < floorState.hero.maxHp) {
    return true;
  }
  return floorState.army.some((stack) => stack.currentHp < stack.maxHp);
}

export interface RestStopActionResult {
  readonly floorState: FloorRunState;
  readonly restStop: RestStopState;
  readonly succeeded: boolean;
}

export function buyUnitAtRestStop(
  floorState: FloorRunState,
  restStop: RestStopState,
  unitType: UnitType
): RestStopActionResult {
  const unitDef = UNIT_DEFINITIONS[unitType];
  const remainingPurchases = getRemainingRestStopPurchases(restStop);
  const purchaseCost = getRestStopUnitPurchaseCost(floorState, unitType);

  if (remainingPurchases <= 0) {
    return {
      floorState,
      restStop: {
        ...restStop,
        statusMessage: 'Wykorzystano cały limit zakupów na tym Przystanku.',
      },
      succeeded: false,
    };
  }

  if (floorState.backpackGold < purchaseCost) {
    return {
      floorState,
      restStop: {
        ...restStop,
        statusMessage: `Za mało złota w plecaku na zakup: ${unitDef.name} (${purchaseCost} złota).`,
      },
      succeeded: false,
    };
  }

  const previousStack = floorState.army.find((stack) => stack.unitType === unitType);
  const nextArmy = addUnitsFromSpawnerToArmy(
    floorState.army,
    unitType,
    1,
    floorState.buildingLevels.forge
  );
  const updatedStack = nextArmy.find((stack) => stack.unitType === unitType);
  const addedHp =
    updatedStack !== undefined
      ? updatedStack.maxHp - (previousStack?.maxHp ?? 0)
      : unitDef.baseHp;
  const nextBackpackGold = floorState.backpackGold - purchaseCost;
  const nextPurchasesUsed = restStop.purchasesUsed + 1;
  const nextRemaining = Math.max(0, restStop.purchaseLimit - nextPurchasesUsed);
  const nextFloorState: FloorRunState = {
    ...floorState,
    army: nextArmy,
    backpackGold: nextBackpackGold,
    restStopPurchasesMade: floorState.restStopPurchasesMade + 1,
  };
  const nextHealCost = getRestStopCurrentHealCost(
    nextFloorState,
    restStop.floorNumberCompleted
  );

  return {
    floorState: nextFloorState,
    restStop: {
      ...restStop,
      purchasesUsed: nextPurchasesUsed,
      healCost: nextHealCost,
      statusMessage: `Zwerbowano +1 ${unitDef.name} (+${addedHp} HP) za ${purchaseCost} złota. Pozostały limit zakupów: ${nextRemaining}.`,
    },
    succeeded: true,
  };
}

export function healPartyAtRestStop(
  floorState: FloorRunState,
  restStop: RestStopState
): RestStopActionResult {
  const effectiveHealCost = getRestStopCurrentHealCost(
    floorState,
    restStop.floorNumberCompleted
  );

  if (!canHealPartyAtRestStop(floorState)) {
    return {
      floorState,
      restStop: {
        ...restStop,
        healCost: effectiveHealCost,
        statusMessage: 'Bohater i wszystkie oddziały mają już pełne HP.',
      },
      succeeded: false,
    };
  }

  if (floorState.backpackGold < effectiveHealCost) {
    return {
      floorState,
      restStop: {
        ...restStop,
        healCost: effectiveHealCost,
        statusMessage: `Za mało złota w plecaku na leczenie armii (${effectiveHealCost} złota).`,
      },
      succeeded: false,
    };
  }

  const healedArmy = floorState.army.map((stack) => ({
    ...stack,
    currentHp: stack.maxHp,
  }));

  return {
    floorState: {
      ...floorState,
      hero: {
        ...floorState.hero,
        currentHp: floorState.hero.maxHp,
      },
      army: healedArmy,
      backpackGold: floorState.backpackGold - effectiveHealCost,
    },
    restStop: {
      ...restStop,
      healCost: effectiveHealCost,
      healedAtRestStop: true,
      statusMessage: `Uleczono całą armię i bohatera do pełnego HP za ${effectiveHealCost} złota.`,
    },
    succeeded: true,
  };
}

export interface BuildRunSummaryOptions {
  readonly outcome: RunOutcomeKind;
  readonly floorState: FloorRunState;
  readonly vaultGoldBefore: number;
  readonly maxUnlockedArenaBefore: number;
  readonly finalBossRewardGold?: number | null;
  readonly defeatEncounterLabel?: string | null;
}

export function buildRunSummary(options: BuildRunSummaryOptions): RunSummaryData {
  const baseBackpackGold = options.floorState.backpackGold;

  if (options.outcome === 'victory') {
    const goldMultiplier = ECONOMY_CONSTANTS.victoryGoldMultiplier;
    const transferredGold = Math.round(baseBackpackGold * goldMultiplier);
    const bonusGold = transferredGold - baseBackpackGold;
    const unlockedNextArenaNumber =
      options.floorState.arenaNumber >= options.maxUnlockedArenaBefore
        ? options.maxUnlockedArenaBefore + 1
        : null;

    return {
      outcome: 'victory',
      arenaNumber: options.floorState.arenaNumber,
      reachedFloor: options.floorState.floorNumber,
      heroId: options.floorState.hero.heroId,
      baseBackpackGold,
      goldMultiplier,
      bonusGold,
      transferredGold,
      lostGold: 0,
      vaultGoldBefore: options.vaultGoldBefore,
      vaultGoldAfter: options.vaultGoldBefore + transferredGold,
      unlockedNextArenaNumber,
      finalBossRewardGold: options.finalBossRewardGold ?? null,
      defeatEncounterLabel: null,
    };
  }

  if (options.outcome === 'evacuation') {
    const goldMultiplier = ECONOMY_CONSTANTS.evacuationGoldRetentionRatio;
    const transferredGold = Math.round(baseBackpackGold * goldMultiplier);

    return {
      outcome: 'evacuation',
      arenaNumber: options.floorState.arenaNumber,
      reachedFloor: options.floorState.floorNumber,
      heroId: options.floorState.hero.heroId,
      baseBackpackGold,
      goldMultiplier,
      bonusGold: 0,
      transferredGold,
      lostGold: 0,
      vaultGoldBefore: options.vaultGoldBefore,
      vaultGoldAfter: options.vaultGoldBefore + transferredGold,
      unlockedNextArenaNumber: null,
      finalBossRewardGold: null,
      defeatEncounterLabel: null,
    };
  }

  const goldMultiplier = ECONOMY_CONSTANTS.deathGoldRetentionRatio;
  const transferredGold = Math.floor(baseBackpackGold * goldMultiplier);
  const lostGold = Math.max(0, baseBackpackGold - transferredGold);

  return {
    outcome: 'defeat',
    arenaNumber: options.floorState.arenaNumber,
    reachedFloor: options.floorState.floorNumber,
    heroId: options.floorState.hero.heroId,
    baseBackpackGold,
    goldMultiplier,
    bonusGold: 0,
    transferredGold,
    lostGold,
    vaultGoldBefore: options.vaultGoldBefore,
    vaultGoldAfter: options.vaultGoldBefore + transferredGold,
    unlockedNextArenaNumber: null,
    finalBossRewardGold: null,
    defeatEncounterLabel: options.defeatEncounterLabel ?? null,
  };
}
