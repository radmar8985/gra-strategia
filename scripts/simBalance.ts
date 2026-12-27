import { executeEnemyAiTurn, executePlayerAiTurn } from '../src/core/ai';
import {
  createRunEncounterBattleState,
  startCombatPhase,
} from '../src/core/battle';
import {
  advanceHeroStepOnMap,
  applyBattleVictoryToFloorRun,
  createFloorRunState,
  createNextFloorRunState,
  findFloorMapPathBfs,
} from '../src/core/floorMap';
import {
  getTotalArmyUnitCount,
  isHeroUnlocked,
} from '../src/core/metaProgression';
import {
  buildRunSummary,
  buyUnitAtRestStop,
  canHealPartyAtRestStop,
  createRestStopState,
  getRemainingRestStopPurchases,
  getRestStopCurrentHealCost,
  getRestStopUnitPurchaseCost,
  healPartyAtRestStop,
} from '../src/core/runLoop';
import {
  BattleState,
  BuildingLevels,
  EnemyEncounterSpec,
  FloorRunState,
  GridPosition,
  HeroId,
  MapTile,
  RestStopState,
  UnitType,
} from '../src/core/types';
import { HERO_IDS_ORDER, UNIT_TYPES_ORDER } from '../src/data';

type SimStrategyKind = 'balanced' | 'elf_spam';

interface ScenarioSpec {
  readonly id: string;
  readonly label: string;
  readonly arenaNumber: number;
  readonly buildings: BuildingLevels;
  readonly strategy: SimStrategyKind;
  readonly seedBase: number;
}

interface SingleRunSimResult {
  readonly won: boolean;
  readonly reachedFinalBoss: boolean;
  readonly armySizeBeforeFinalBoss: number | null;
  readonly transferredGold: number;
}

interface ScenarioSummaryMetrics {
  readonly label: string;
  readonly runs: number;
  readonly winRatePercent: number;
  readonly bossReachPercent: number;
  readonly avgArmyBeforeBoss: number | null;
  readonly avgGoldOnWin: number | null;
  readonly avgGoldOnDefeat: number | null;
}

const RUNS_PER_SCENARIO = 100;
const MAX_BATTLE_TURNS = 160;
const MAX_MAP_ACTIONS_PER_FLOOR = 40;

const SCENARIOS: readonly ScenarioSpec[] = [
  {
    id: 'a1_c0_balanced',
    label: 'Arena 1 / Zamek poz. 0 (zbalansowana)',
    arenaNumber: 1,
    buildings: { barracks: 0, tavern: 0, forge: 0, hospital: 0 },
    strategy: 'balanced',
    seedBase: 101000,
  },
  {
    id: 'a1_c0_elf_spam',
    label: 'Arena 1 / Zamek poz. 0 (elf-spam)',
    arenaNumber: 1,
    buildings: { barracks: 0, tavern: 0, forge: 0, hospital: 0 },
    strategy: 'elf_spam',
    seedBase: 202000,
  },
  {
    id: 'a1_c2_balanced',
    label: 'Arena 1 / Zamek poz. 2 (zbalansowana)',
    arenaNumber: 1,
    buildings: { barracks: 2, tavern: 2, forge: 2, hospital: 2 },
    strategy: 'balanced',
    seedBase: 303000,
  },
  {
    id: 'a2_c3_balanced',
    label: 'Arena 2 / Zamek poz. 3 (zbalansowana)',
    arenaNumber: 2,
    buildings: { barracks: 3, tavern: 3, forge: 3, hospital: 3 },
    strategy: 'balanced',
    seedBase: 404000,
  },
];

function createSeededRng(seed: number): () => number {
  let state = seed >>> 0;
  return (): number => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function chooseHeroForRun(
  buildings: BuildingLevels,
  strategy: SimStrategyKind,
  runIndex: number
): HeroId {
  if (strategy === 'elf_spam') {
    return 'warlord';
  }
  const unlocked = HERO_IDS_ORDER.filter((heroId) =>
    isHeroUnlocked(heroId, buildings.tavern)
  );
  return unlocked[runIndex % unlocked.length] ?? 'warlord';
}

function getTilePriorityCategory(tile: MapTile): number {
  if (tile.kind === 'spawner') {
    return 0;
  }
  if (tile.kind === 'gold') {
    return 1;
  }
  if (tile.kind === 'enemy') {
    return 2;
  }
  if (tile.kind === 'boss') {
    return 3;
  }
  return 99;
}

function findNextTargetPathOnMap(state: FloorRunState): readonly GridPosition[] | null {
  let bestPath: readonly GridPosition[] | null = null;
  let bestCategory = 99;
  let bestEnemyGoldReward = Number.POSITIVE_INFINITY;

  for (let y = 0; y < state.height; y += 1) {
    const row = state.tiles[y];
    if (row === undefined) {
      continue;
    }
    for (let x = 0; x < state.width; x += 1) {
      const tile = row[x];
      if (tile === undefined) {
        continue;
      }
      const category = getTilePriorityCategory(tile);
      if (category >= 99) {
        continue;
      }

      const path = findFloorMapPathBfs(state, tile.position);
      if (path === null || path.length === 0) {
        continue;
      }

      const enemyReward = tile.encounter?.goldReward ?? 0;
      const isBetterCategory = category < bestCategory;
      const isSameCategoryBetterEnemy =
        category === bestCategory &&
        category === 2 &&
        (enemyReward < bestEnemyGoldReward ||
          (enemyReward === bestEnemyGoldReward &&
            bestPath !== null &&
            path.length < bestPath.length));
      const isSameCategoryShorterPath =
        category === bestCategory &&
        category !== 2 &&
        (bestPath === null || path.length < bestPath.length);

      if (isBetterCategory || isSameCategoryBetterEnemy || isSameCategoryShorterPath) {
        bestCategory = category;
        bestPath = path;
        bestEnemyGoldReward = enemyReward;
      }
    }
  }

  return bestPath;
}

function simulateBattleWithUtilityAi(
  floorState: FloorRunState,
  encounter: EnemyEncounterSpec,
  rng: () => number
): BattleState {
  let battleState = createRunEncounterBattleState({
    hero: floorState.hero,
    army: floorState.army,
    encounter,
    arenaNumber: floorState.arenaNumber,
    floorNumber: floorState.floorNumber,
    tavernLevel: floorState.buildingLevels.tavern,
    forgeLevel: floorState.buildingLevels.forge,
  });

  battleState = startCombatPhase(battleState);

  let safetySteps = 0;
  while (battleState.phase === 'combat' && battleState.turnNumber <= MAX_BATTLE_TURNS) {
    safetySteps += 1;
    if (safetySteps > MAX_BATTLE_TURNS * 3) {
      break;
    }

    if (battleState.activeSide === 'player') {
      battleState = executePlayerAiTurn(battleState, rng);
    } else {
      battleState = executeEnemyAiTurn(battleState, rng);
    }
  }

  if (battleState.phase !== 'finished') {
    return {
      ...battleState,
      phase: 'finished',
      result: 'defeat',
    };
  }

  return battleState;
}

function computePartyHealthRatios(floorState: FloorRunState): {
  readonly heroRatio: number;
  readonly totalRatio: number;
} {
  const heroRatio =
    floorState.hero.maxHp > 0 ? floorState.hero.currentHp / floorState.hero.maxHp : 1;
  let currentTotal = floorState.hero.currentHp;
  let maxTotal = floorState.hero.maxHp;

  for (const stack of floorState.army) {
    currentTotal += stack.currentHp;
    maxTotal += stack.maxHp;
  }

  const totalRatio = maxTotal > 0 ? currentTotal / maxTotal : 1;
  return { heroRatio, totalRatio };
}

function chooseBalancedUnitToBuy(floorState: FloorRunState): UnitType | null {
  const affordable = UNIT_TYPES_ORDER.filter(
    (unitType) =>
      floorState.backpackGold >= getRestStopUnitPurchaseCost(floorState, unitType)
  );
  if (affordable.length === 0) {
    return null;
  }

  const countOf = (unitType: UnitType): number =>
    floorState.army.find((stack) => stack.unitType === unitType)?.count ?? 0;

  const dwarfCount = countOf('dwarf');
  const elfCount = countOf('elf');
  const assassinCount = countOf('assassin');

  const effectiveScore = (unitType: UnitType): number => {
    const cost = getRestStopUnitPurchaseCost(floorState, unitType);
    if (unitType === 'assassin' && assassinCount === 0 && (dwarfCount < 3 || elfCount < 2)) {
      return 100 + cost;
    }
    return countOf(unitType) * 18 + cost;
  };

  const sorted = [...affordable].sort(
    (first, second) => effectiveScore(first) - effectiveScore(second)
  );

  return sorted[0] ?? null;
}

function runRestStopStrategy(
  initialFloorState: FloorRunState,
  initialRestStop: RestStopState,
  strategy: SimStrategyKind
): FloorRunState {
  let floorState = initialFloorState;
  let restStop = initialRestStop;

  if (strategy === 'elf_spam') {
    while (getRemainingRestStopPurchases(restStop) > 0) {
      const elfCost = getRestStopUnitPurchaseCost(floorState, 'elf');
      if (floorState.backpackGold < elfCost) {
        break;
      }
      const bought = buyUnitAtRestStop(floorState, restStop, 'elf');
      if (!bought.succeeded) {
        break;
      }
      floorState = bought.floorState;
      restStop = bought.restStop;
    }

    if (
      canHealPartyAtRestStop(floorState) &&
      floorState.backpackGold >=
        getRestStopCurrentHealCost(floorState, restStop.floorNumberCompleted)
    ) {
      const healed = healPartyAtRestStop(floorState, restStop);
      floorState = healed.floorState;
      restStop = healed.restStop;
    }

    return floorState;
  }

  const initialRatios = computePartyHealthRatios(floorState);
  if (
    (initialRatios.heroRatio < 0.62 || initialRatios.totalRatio < 0.6) &&
    canHealPartyAtRestStop(floorState) &&
    floorState.backpackGold >=
      getRestStopCurrentHealCost(floorState, restStop.floorNumberCompleted)
  ) {
    const healed = healPartyAtRestStop(floorState, restStop);
    floorState = healed.floorState;
    restStop = healed.restStop;
  }

  while (getRemainingRestStopPurchases(restStop) > 0) {
    const chosenUnit = chooseBalancedUnitToBuy(floorState);
    if (chosenUnit === null) {
      break;
    }
    const ratiosNow = computePartyHealthRatios(floorState);
    const needsHealReserve =
      !restStop.healedAtRestStop &&
      canHealPartyAtRestStop(floorState) &&
      (ratiosNow.heroRatio < 0.84 || ratiosNow.totalRatio < 0.8);
    if (needsHealReserve && restStop.purchasesUsed >= 1) {
      const unitCost = getRestStopUnitPurchaseCost(floorState, chosenUnit);
      const projectedHealCost =
        getRestStopCurrentHealCost(floorState, restStop.floorNumberCompleted) + 4;
      if (floorState.backpackGold - unitCost < projectedHealCost) {
        break;
      }
    }
    const bought = buyUnitAtRestStop(floorState, restStop, chosenUnit);
    if (!bought.succeeded) {
      break;
    }
    floorState = bought.floorState;
    restStop = bought.restStop;
  }

  const postRatios = computePartyHealthRatios(floorState);
  if (
    (postRatios.heroRatio < 0.92 || postRatios.totalRatio < 0.88) &&
    canHealPartyAtRestStop(floorState) &&
    floorState.backpackGold >=
      getRestStopCurrentHealCost(floorState, restStop.floorNumberCompleted)
  ) {
    const healed = healPartyAtRestStop(floorState, restStop);
    floorState = healed.floorState;
    restStop = healed.restStop;
  }

  return floorState;
}

function simulateSingleExpedition(
  scenario: ScenarioSpec,
  runIndex: number
): SingleRunSimResult {
  const rng = createSeededRng(scenario.seedBase + runIndex * 7919);
  const heroId = chooseHeroForRun(scenario.buildings, scenario.strategy, runIndex);

  let floorState = createFloorRunState({
    arenaNumber: scenario.arenaNumber,
    floorNumber: 1,
    heroId,
    buildingLevels: scenario.buildings,
    randomSource: rng,
  });

  let reachedFinalBoss = false;
  let armySizeBeforeFinalBoss: number | null = null;

  for (const currentFloor of [1, 2, 3] as const) {
    if (currentFloor === 2 || currentFloor === 3) {
      floorState = createNextFloorRunState(floorState, currentFloor, rng);
    }

    let mapActionCount = 0;
    while (!floorState.floorCleared && mapActionCount < MAX_MAP_ACTIONS_PER_FLOOR) {
      mapActionCount += 1;
      const path = findNextTargetPathOnMap(floorState);
      if (path === null || path.length === 0) {
        break;
      }

      for (const stepPos of path) {
        const stepOutcome = advanceHeroStepOnMap(floorState, stepPos);
        floorState = stepOutcome.state;

        if (stepOutcome.triggeredEncounter !== null) {
          const encounter = stepOutcome.triggeredEncounter;
          if (encounter.isFinalBoss) {
            reachedFinalBoss = true;
            armySizeBeforeFinalBoss = getTotalArmyUnitCount(floorState.army);
          }

          const finalBattle = simulateBattleWithUtilityAi(floorState, encounter, rng);
          if (finalBattle.result !== 'victory') {
            const defeatSummary = buildRunSummary({
              outcome: 'defeat',
              floorState,
              vaultGoldBefore: 0,
              maxUnlockedArenaBefore: scenario.arenaNumber,
              defeatEncounterLabel: encounter.label,
            });
            return {
              won: false,
              reachedFinalBoss,
              armySizeBeforeFinalBoss,
              transferredGold: defeatSummary.transferredGold,
            };
          }

          const victoryResolution = applyBattleVictoryToFloorRun(
            floorState,
            finalBattle,
            encounter
          );
          floorState = victoryResolution.state;
          break;
        }
      }
    }

    if (!floorState.floorCleared) {
      const stuckDefeat = buildRunSummary({
        outcome: 'defeat',
        floorState,
        vaultGoldBefore: 0,
        maxUnlockedArenaBefore: scenario.arenaNumber,
      });
      return {
        won: false,
        reachedFinalBoss,
        armySizeBeforeFinalBoss,
        transferredGold: stuckDefeat.transferredGold,
      };
    }

    if (currentFloor === 1 || currentFloor === 2) {
      const restStop = createRestStopState(
        currentFloor,
        floorState.buildingLevels.barracks,
        floorState.buildingLevels.hospital,
        getTotalArmyUnitCount(floorState.army)
      );
      floorState = runRestStopStrategy(floorState, restStop, scenario.strategy);
    }
  }

  const victorySummary = buildRunSummary({
    outcome: 'victory',
    floorState,
    vaultGoldBefore: 0,
    maxUnlockedArenaBefore: scenario.arenaNumber,
  });

  return {
    won: true,
    reachedFinalBoss,
    armySizeBeforeFinalBoss,
    transferredGold: victorySummary.transferredGold,
  };
}

function evaluateScenario(scenario: ScenarioSpec): ScenarioSummaryMetrics {
  let wins = 0;
  let reachedBossCount = 0;
  let totalArmyBeforeBoss = 0;
  let armySampleCount = 0;
  let winGoldTotal = 0;
  let defeatGoldTotal = 0;
  let defeats = 0;

  for (let i = 0; i < RUNS_PER_SCENARIO; i += 1) {
    const result = simulateSingleExpedition(scenario, i);
    if (result.reachedFinalBoss) {
      reachedBossCount += 1;
      if (result.armySizeBeforeFinalBoss !== null) {
        totalArmyBeforeBoss += result.armySizeBeforeFinalBoss;
        armySampleCount += 1;
      }
    }

    if (result.won) {
      wins += 1;
      winGoldTotal += result.transferredGold;
    } else {
      defeats += 1;
      defeatGoldTotal += result.transferredGold;
    }
  }

  return {
    label: scenario.label,
    runs: RUNS_PER_SCENARIO,
    winRatePercent: (wins / RUNS_PER_SCENARIO) * 100,
    bossReachPercent: (reachedBossCount / RUNS_PER_SCENARIO) * 100,
    avgArmyBeforeBoss:
      armySampleCount > 0 ? totalArmyBeforeBoss / armySampleCount : null,
    avgGoldOnWin: wins > 0 ? winGoldTotal / wins : null,
    avgGoldOnDefeat: defeats > 0 ? defeatGoldTotal / defeats : null,
  };
}

function padCell(text: string, width: number, alignRight = false): string {
  if (text.length >= width) {
    return text;
  }
  const spaces = ' '.repeat(width - text.length);
  return alignRight ? `${spaces}${text}` : `${text}${spaces}`;
}

function formatMetric(value: number | null, suffix = ''): string {
  if (value === null) {
    return '—';
  }
  return `${value.toFixed(1)}${suffix}`;
}

function printSummaryTable(results: readonly ScenarioSummaryMetrics[]): void {
  const headers = [
    'Scenariusz (100 wypraw)',
    'Win Rate',
    'Dotarcie do Bossa',
    'Śr. armia przed Bossem',
    'Śr. złoto (wygrana)',
    'Śr. złoto (porażka)',
  ] as const;

  const rows = results.map((item) => [
    item.label,
    formatMetric(item.winRatePercent, '%'),
    formatMetric(item.bossReachPercent, '%'),
    formatMetric(item.avgArmyBeforeBoss, ' jedn.'),
    formatMetric(item.avgGoldOnWin, ' zł'),
    formatMetric(item.avgGoldOnDefeat, ' zł'),
  ]);

  const colWidths = headers.map((header, colIndex) => {
    let maxLen = header.length;
    for (const row of rows) {
      const cell = row[colIndex] ?? '';
      if (cell.length > maxLen) {
        maxLen = cell.length;
      }
    }
    return maxLen;
  });

  const divider = `+-${colWidths.map((w) => '-'.repeat(w)).join('-+-')}-+`;
  const headerLine = `| ${headers
    .map((h, idx) => padCell(h, colWidths[idx] ?? h.length, idx > 0))
    .join(' | ')} |`;

  console.log('');
  console.log('=== SYMULATOR BALANSU AI — WYNIKI (4 x 100 WYPRAW) ===');
  console.log(divider);
  console.log(headerLine);
  console.log(divider);
  for (const row of rows) {
    const line = `| ${row
      .map((cell, idx) => padCell(cell, colWidths[idx] ?? cell.length, idx > 0))
      .join(' | ')} |`;
    console.log(line);
  }
  console.log(divider);
  console.log('');
}

const summaries = SCENARIOS.map((scenario) => evaluateScenario(scenario));
printSummaryTable(summaries);
