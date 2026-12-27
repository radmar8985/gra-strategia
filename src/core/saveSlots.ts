import { FLOOR_MAP_HEIGHT, FLOOR_MAP_WIDTH, MAX_BUILDING_LEVEL } from '../data';
import {
  clampBuildingLevel,
  createDefaultCastleSave,
  isHeroUnlocked,
  normalizeCastleSave,
} from './metaProgression';
import {
  ActiveRunViewKind,
  BuildingLevels,
  CastleSaveData,
  EnemyEncounterSpec,
  EnemyUnitStackSpec,
  FloorNumber,
  FloorRunState,
  GridPosition,
  HeroId,
  MapTile,
  MapTileKind,
  RestStopState,
  RunHeroState,
  RunUnitStack,
  SavedActiveRunData,
  SavedIntermissionData,
  SaveKind,
  SaveSlotData,
  SaveSlotId,
  SaveSlotsFileData,
  SaveSlotWritePayload,
  UnitType,
} from './types';

export const SAVE_SCHEMA_VERSION = 2 as const;

export const SAVE_SLOT_IDS: readonly [SaveSlotId, SaveSlotId, SaveSlotId] = [1, 2, 3];

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isHeroId(value: unknown): value is HeroId {
  return value === 'warlord' || value === 'bastion' || value === 'herbalist';
}

function isUnitType(value: unknown): value is UnitType {
  return value === 'dwarf' || value === 'elf' || value === 'assassin';
}

function isFloorNumber(value: unknown): value is FloorNumber {
  return value === 1 || value === 2 || value === 3;
}

function isSaveSlotId(value: unknown): value is SaveSlotId {
  return value === 1 || value === 2 || value === 3;
}

function isSaveKind(value: unknown): value is SaveKind {
  return value === 'auto' || value === 'manual';
}

function isMapTileKind(value: unknown): value is MapTileKind {
  return (
    value === 'terrain' ||
    value === 'mountain' ||
    value === 'start' ||
    value === 'gold' ||
    value === 'spawner' ||
    value === 'enemy' ||
    value === 'boss'
  );
}

function isValidBuildingLevelInt(value: unknown): value is number {
  return (
    typeof value === 'number' &&
    Number.isInteger(value) &&
    value >= 0 &&
    value <= MAX_BUILDING_LEVEL
  );
}

export function createEmptySaveSlot(id: SaveSlotId): SaveSlotData {
  return {
    id,
    occupied: false,
    updatedAt: '',
    lastSaveKind: 'auto',
    meta: createDefaultCastleSave(),
    activeRun: null,
  };
}

export function createEmptySaveSlotsFile(): SaveSlotsFileData {
  return {
    version: SAVE_SCHEMA_VERSION,
    lastSlotId: null,
    slots: [
      createEmptySaveSlot(1),
      createEmptySaveSlot(2),
      createEmptySaveSlot(3),
    ],
  };
}

export function serializeActiveRun(
  view: ActiveRunViewKind,
  floorState: FloorRunState,
  restStopState: RestStopState | null
): SavedActiveRunData {
  const sanitizedFloorMap: FloorRunState = {
    arenaNumber: floorState.arenaNumber,
    floorNumber: floorState.floorNumber,
    floorName: floorState.floorName,
    width: floorState.width,
    height: floorState.height,
    tiles: floorState.tiles.map((row) =>
      row.map((tile) => ({
        position: { x: tile.position.x, y: tile.position.y },
        kind: tile.kind,
        goldAmount: tile.goldAmount,
        spawnerUnitType: tile.spawnerUnitType,
        spawnerCount: tile.spawnerCount,
        encounter:
          tile.encounter !== null
            ? {
                id: tile.encounter.id,
                label: tile.encounter.label,
                isBoss: tile.encounter.isBoss,
                isFinalBoss: tile.encounter.isFinalBoss,
                hero: { ...tile.encounter.hero },
                units: tile.encounter.units.map((u) => ({
                  unitType: u.unitType,
                  count: u.count,
                })),
                goldReward: tile.encounter.goldReward,
              }
            : null,
      }))
    ),
    startPosition: {
      x: floorState.startPosition.x,
      y: floorState.startPosition.y,
    },
    heroPosition: {
      x: floorState.heroPosition.x,
      y: floorState.heroPosition.y,
    },
    hero: { ...floorState.hero },
    army: floorState.army.map((stack) => ({ ...stack })),
    buildingLevels: { ...floorState.buildingLevels },
    backpackGold: floorState.backpackGold,
    eventLog: [...floorState.eventLog],
    statusMessage: floorState.statusMessage,
    activeEncounterPosition: null,
    floorCleared: floorState.floorCleared,
    restStopPurchasesMade: floorState.restStopPurchasesMade,
  };

  const effectiveView: ActiveRunViewKind =
    view === 'intermission' && restStopState !== null ? 'intermission' : 'map';

  const intermission: SavedIntermissionData | null =
    effectiveView === 'intermission' && restStopState !== null
      ? {
          floorNumberCompleted: restStopState.floorNumberCompleted,
          nextFloorNumber: restStopState.nextFloorNumber,
          purchasesUsed: restStopState.purchasesUsed,
          purchaseLimit: restStopState.purchaseLimit,
          remainingPurchases: Math.max(
            0,
            restStopState.purchaseLimit - restStopState.purchasesUsed
          ),
          healCost: restStopState.healCost,
          healedAtRestStop: restStopState.healedAtRestStop,
          statusMessage: restStopState.statusMessage,
        }
      : null;

  return {
    view: effectiveView,
    arenaNumber: sanitizedFloorMap.arenaNumber,
    floorNumber: sanitizedFloorMap.floorNumber,
    selectedHeroId: sanitizedFloorMap.hero.heroId,
    backpackGold: sanitizedFloorMap.backpackGold,
    hero: { ...sanitizedFloorMap.hero },
    army: sanitizedFloorMap.army.map((stack) => ({ ...stack })),
    floorMap: sanitizedFloorMap,
    intermission,
  };
}

export function deserializeActiveRun(saved: SavedActiveRunData): {
  readonly view: ActiveRunViewKind;
  readonly floorState: FloorRunState;
  readonly restStopState: RestStopState | null;
} {
  const floorState: FloorRunState = {
    arenaNumber: saved.floorMap.arenaNumber,
    floorNumber: saved.floorMap.floorNumber,
    floorName: saved.floorMap.floorName,
    width: saved.floorMap.width,
    height: saved.floorMap.height,
    tiles: saved.floorMap.tiles.map((row) =>
      row.map((tile) => ({
        position: { x: tile.position.x, y: tile.position.y },
        kind: tile.kind,
        goldAmount: tile.goldAmount,
        spawnerUnitType: tile.spawnerUnitType,
        spawnerCount: tile.spawnerCount,
        encounter:
          tile.encounter !== null
            ? {
                id: tile.encounter.id,
                label: tile.encounter.label,
                isBoss: tile.encounter.isBoss,
                isFinalBoss: tile.encounter.isFinalBoss,
                hero: { ...tile.encounter.hero },
                units: tile.encounter.units.map((u) => ({
                  unitType: u.unitType,
                  count: u.count,
                })),
                goldReward: tile.encounter.goldReward,
              }
            : null,
      }))
    ),
    startPosition: { ...saved.floorMap.startPosition },
    heroPosition: { ...saved.floorMap.heroPosition },
    hero: { ...saved.hero },
    army: saved.army.map((stack) => ({ ...stack })),
    buildingLevels: { ...saved.floorMap.buildingLevels },
    backpackGold: saved.backpackGold,
    eventLog: [...saved.floorMap.eventLog],
    statusMessage: saved.floorMap.statusMessage,
    activeEncounterPosition: null,
    floorCleared: saved.floorMap.floorCleared,
    restStopPurchasesMade:
      typeof saved.floorMap.restStopPurchasesMade === 'number' &&
      Number.isInteger(saved.floorMap.restStopPurchasesMade) &&
      saved.floorMap.restStopPurchasesMade >= 0
        ? saved.floorMap.restStopPurchasesMade
        : 0,
  };

  if (saved.view === 'intermission' && saved.intermission !== null) {
    const restStopState: RestStopState = {
      floorNumberCompleted: saved.intermission.floorNumberCompleted,
      nextFloorNumber: saved.intermission.nextFloorNumber,
      purchasesUsed: saved.intermission.purchasesUsed,
      purchaseLimit: saved.intermission.purchaseLimit,
      healCost: saved.intermission.healCost,
      healedAtRestStop: saved.intermission.healedAtRestStop,
      statusMessage: saved.intermission.statusMessage,
    };

    return {
      view: 'intermission',
      floorState,
      restStopState,
    };
  }

  return {
    view: 'map',
    floorState,
    restStopState: null,
  };
}

export function validateCastleMetaFromUnknown(candidate: unknown): CastleSaveData | null {
  if (!isPlainRecord(candidate)) {
    return null;
  }

  const rawVaultGold = candidate.vaultGold;
  const rawMaxUnlockedArena = candidate.maxUnlockedArena;
  const rawSelectedHeroId = candidate.selectedHeroId;
  const rawBuildings = candidate.buildings;

  if (
    typeof rawVaultGold !== 'number' ||
    !Number.isFinite(rawVaultGold) ||
    rawVaultGold < 0 ||
    typeof rawMaxUnlockedArena !== 'number' ||
    !Number.isFinite(rawMaxUnlockedArena) ||
    rawMaxUnlockedArena < 1 ||
    !isHeroId(rawSelectedHeroId) ||
    !isPlainRecord(rawBuildings)
  ) {
    return null;
  }

  if (
    !isValidBuildingLevelInt(rawBuildings.barracks) ||
    !isValidBuildingLevelInt(rawBuildings.tavern) ||
    !isValidBuildingLevelInt(rawBuildings.forge) ||
    !isValidBuildingLevelInt(rawBuildings.hospital)
  ) {
    return null;
  }

  const maxUnlockedArena = Math.max(1, Math.floor(rawMaxUnlockedArena));
  const rawSelectedArena = candidate.selectedArena;
  const selectedArena =
    typeof rawSelectedArena === 'number' && Number.isFinite(rawSelectedArena)
      ? Math.max(1, Math.min(maxUnlockedArena, Math.floor(rawSelectedArena)))
      : 1;
  const selectedHeroId: HeroId = isHeroUnlocked(rawSelectedHeroId, rawBuildings.tavern)
    ? rawSelectedHeroId
    : 'warlord';

  return normalizeCastleSave({
    vaultGold: Math.floor(rawVaultGold),
    maxUnlockedArena,
    selectedArena,
    selectedHeroId,
    buildings: {
      barracks: rawBuildings.barracks,
      tavern: rawBuildings.tavern,
      forge: rawBuildings.forge,
      hospital: rawBuildings.hospital,
    },
  });
}

function validateGridPosition(
  candidate: unknown,
  maxWidth: number,
  maxHeight: number
): GridPosition | null {
  if (!isPlainRecord(candidate)) {
    return null;
  }
  const x = candidate.x;
  const y = candidate.y;
  if (
    typeof x !== 'number' ||
    typeof y !== 'number' ||
    !Number.isInteger(x) ||
    !Number.isInteger(y) ||
    x < 0 ||
    x >= maxWidth ||
    y < 0 ||
    y >= maxHeight
  ) {
    return null;
  }
  return { x, y };
}

function validateEncounterSpec(candidate: unknown): EnemyEncounterSpec | null {
  if (!isPlainRecord(candidate) || !isPlainRecord(candidate.hero)) {
    return null;
  }
  if (
    typeof candidate.id !== 'string' ||
    typeof candidate.label !== 'string' ||
    typeof candidate.isBoss !== 'boolean' ||
    typeof candidate.isFinalBoss !== 'boolean' ||
    typeof candidate.goldReward !== 'number' ||
    !Number.isFinite(candidate.goldReward) ||
    candidate.goldReward < 0 ||
    !Array.isArray(candidate.units)
  ) {
    return null;
  }

  const hero = candidate.hero;
  if (
    typeof hero.name !== 'string' ||
    typeof hero.code !== 'string' ||
    typeof hero.hp !== 'number' ||
    !Number.isFinite(hero.hp) ||
    hero.hp <= 0 ||
    typeof hero.dmg !== 'number' ||
    !Number.isFinite(hero.dmg) ||
    hero.dmg < 0 ||
    typeof hero.speed !== 'number' ||
    !Number.isInteger(hero.speed) ||
    typeof hero.range !== 'number' ||
    !Number.isInteger(hero.range) ||
    typeof hero.auraDmgBonus !== 'number' ||
    !Number.isFinite(hero.auraDmgBonus)
  ) {
    return null;
  }

  const units: EnemyUnitStackSpec[] = [];
  for (const rawUnit of candidate.units) {
    if (
      !isPlainRecord(rawUnit) ||
      !isUnitType(rawUnit.unitType) ||
      typeof rawUnit.count !== 'number' ||
      !Number.isInteger(rawUnit.count) ||
      rawUnit.count <= 0
    ) {
      return null;
    }
    units.push({
      unitType: rawUnit.unitType,
      count: rawUnit.count,
    });
  }

  return {
    id: candidate.id,
    label: candidate.label,
    isBoss: candidate.isBoss,
    isFinalBoss: candidate.isFinalBoss,
    hero: {
      name: hero.name,
      code: hero.code,
      hp: Math.round(hero.hp),
      dmg: Math.round(hero.dmg),
      speed: hero.speed,
      range: hero.range,
      auraDmgBonus: hero.auraDmgBonus,
    },
    units,
    goldReward: Math.floor(candidate.goldReward),
  };
}

function validateMapTile(
  candidate: unknown,
  expectedX: number,
  expectedY: number
): MapTile | null {
  if (!isPlainRecord(candidate) || !isMapTileKind(candidate.kind)) {
    return null;
  }
  const pos = validateGridPosition(
    candidate.position,
    FLOOR_MAP_WIDTH,
    FLOOR_MAP_HEIGHT
  );
  if (pos === null || pos.x !== expectedX || pos.y !== expectedY) {
    return null;
  }

  const goldAmount =
    typeof candidate.goldAmount === 'number' &&
    Number.isFinite(candidate.goldAmount) &&
    candidate.goldAmount >= 0
      ? Math.floor(candidate.goldAmount)
      : null;

  const spawnerUnitType = isUnitType(candidate.spawnerUnitType)
    ? candidate.spawnerUnitType
    : null;
  const spawnerCount =
    typeof candidate.spawnerCount === 'number' &&
    Number.isInteger(candidate.spawnerCount) &&
    candidate.spawnerCount > 0
      ? candidate.spawnerCount
      : null;

  let encounter: EnemyEncounterSpec | null = null;
  if (candidate.encounter !== null && candidate.encounter !== undefined) {
    encounter = validateEncounterSpec(candidate.encounter);
    if (encounter === null) {
      return null;
    }
  }

  return {
    position: pos,
    kind: candidate.kind,
    goldAmount,
    spawnerUnitType,
    spawnerCount,
    encounter,
  };
}

function validateRunHeroState(candidate: unknown): RunHeroState | null {
  if (!isPlainRecord(candidate) || !isHeroId(candidate.heroId)) {
    return null;
  }
  if (
    typeof candidate.currentHp !== 'number' ||
    !Number.isFinite(candidate.currentHp) ||
    typeof candidate.maxHp !== 'number' ||
    !Number.isFinite(candidate.maxHp) ||
    candidate.maxHp <= 0
  ) {
    return null;
  }
  const maxHp = Math.max(1, Math.round(candidate.maxHp));
  const currentHp = Math.max(1, Math.min(maxHp, Math.round(candidate.currentHp)));
  return {
    heroId: candidate.heroId,
    currentHp,
    maxHp,
  };
}

function validateRunArmyStacks(candidate: unknown): RunUnitStack[] | null {
  if (!Array.isArray(candidate)) {
    return null;
  }
  const stacks: RunUnitStack[] = [];
  for (const item of candidate) {
    if (
      !isPlainRecord(item) ||
      !isUnitType(item.unitType) ||
      typeof item.count !== 'number' ||
      !Number.isInteger(item.count) ||
      item.count <= 0 ||
      typeof item.currentHp !== 'number' ||
      !Number.isFinite(item.currentHp) ||
      typeof item.maxHp !== 'number' ||
      !Number.isFinite(item.maxHp) ||
      item.maxHp <= 0
    ) {
      return null;
    }
    const maxHp = Math.max(1, Math.round(item.maxHp));
    const currentHp = Math.max(1, Math.min(maxHp, Math.round(item.currentHp)));
    stacks.push({
      unitType: item.unitType,
      count: item.count,
      currentHp,
      maxHp,
    });
  }
  return stacks;
}

function validateFloorMapState(candidate: unknown): FloorRunState | null {
  if (!isPlainRecord(candidate)) {
    return null;
  }

  if (
    typeof candidate.arenaNumber !== 'number' ||
    !Number.isFinite(candidate.arenaNumber) ||
    candidate.arenaNumber < 1 ||
    !isFloorNumber(candidate.floorNumber) ||
    typeof candidate.floorName !== 'string' ||
    candidate.width !== FLOOR_MAP_WIDTH ||
    candidate.height !== FLOOR_MAP_HEIGHT ||
    !Array.isArray(candidate.tiles) ||
    candidate.tiles.length !== FLOOR_MAP_HEIGHT ||
    typeof candidate.backpackGold !== 'number' ||
    !Number.isFinite(candidate.backpackGold) ||
    candidate.backpackGold < 0 ||
    typeof candidate.statusMessage !== 'string' ||
    typeof candidate.floorCleared !== 'boolean' ||
    !Array.isArray(candidate.eventLog) ||
    !isPlainRecord(candidate.buildingLevels)
  ) {
    return null;
  }

  const startPosition = validateGridPosition(
    candidate.startPosition,
    FLOOR_MAP_WIDTH,
    FLOOR_MAP_HEIGHT
  );
  const heroPosition = validateGridPosition(
    candidate.heroPosition,
    FLOOR_MAP_WIDTH,
    FLOOR_MAP_HEIGHT
  );
  const hero = validateRunHeroState(candidate.hero);
  const army = validateRunArmyStacks(candidate.army);

  if (
    startPosition === null ||
    heroPosition === null ||
    hero === null ||
    army === null
  ) {
    return null;
  }

  const tiles: MapTile[][] = [];
  for (let y = 0; y < FLOOR_MAP_HEIGHT; y += 1) {
    const rawRow: unknown = candidate.tiles[y];
    if (!Array.isArray(rawRow) || rawRow.length !== FLOOR_MAP_WIDTH) {
      return null;
    }
    const row: MapTile[] = [];
    for (let x = 0; x < FLOOR_MAP_WIDTH; x += 1) {
      const validatedTile = validateMapTile(rawRow[x], x, y);
      if (validatedTile === null) {
        return null;
      }
      row.push(validatedTile);
    }
    tiles.push(row);
  }

  const rawBuildings = candidate.buildingLevels;
  const buildingLevels: BuildingLevels = {
    barracks: clampBuildingLevel(
      typeof rawBuildings.barracks === 'number' ? rawBuildings.barracks : 0
    ),
    tavern: clampBuildingLevel(
      typeof rawBuildings.tavern === 'number' ? rawBuildings.tavern : 0
    ),
    forge: clampBuildingLevel(
      typeof rawBuildings.forge === 'number' ? rawBuildings.forge : 0
    ),
    hospital: clampBuildingLevel(
      typeof rawBuildings.hospital === 'number' ? rawBuildings.hospital : 0
    ),
  };

  const eventLog = candidate.eventLog
    .filter((entry): entry is string => typeof entry === 'string')
    .slice(-5);

  const restStopPurchasesMade =
    typeof candidate.restStopPurchasesMade === 'number' &&
    Number.isInteger(candidate.restStopPurchasesMade) &&
    candidate.restStopPurchasesMade >= 0
      ? candidate.restStopPurchasesMade
      : 0;

  return {
    arenaNumber: Math.max(1, Math.floor(candidate.arenaNumber)),
    floorNumber: candidate.floorNumber,
    floorName: candidate.floorName,
    width: FLOOR_MAP_WIDTH,
    height: FLOOR_MAP_HEIGHT,
    tiles,
    startPosition,
    heroPosition,
    hero,
    army,
    buildingLevels,
    backpackGold: Math.floor(candidate.backpackGold),
    eventLog,
    statusMessage: candidate.statusMessage,
    activeEncounterPosition: null,
    floorCleared: candidate.floorCleared,
    restStopPurchasesMade,
  };
}

function validateIntermissionData(candidate: unknown): SavedIntermissionData | null {
  if (!isPlainRecord(candidate)) {
    return null;
  }

  const completed = candidate.floorNumberCompleted;
  const next = candidate.nextFloorNumber;
  if (
    (completed !== 1 && completed !== 2) ||
    (next !== 2 && next !== 3) ||
    typeof candidate.purchasesUsed !== 'number' ||
    !Number.isInteger(candidate.purchasesUsed) ||
    candidate.purchasesUsed < 0 ||
    typeof candidate.purchaseLimit !== 'number' ||
    !Number.isInteger(candidate.purchaseLimit) ||
    candidate.purchaseLimit < 0 ||
    typeof candidate.healCost !== 'number' ||
    !Number.isFinite(candidate.healCost) ||
    candidate.healCost < 0 ||
    typeof candidate.statusMessage !== 'string'
  ) {
    return null;
  }

  const purchasesUsed = candidate.purchasesUsed;
  const purchaseLimit = candidate.purchaseLimit;
  const remainingPurchases = Math.max(0, purchaseLimit - purchasesUsed);
  const healedAtRestStop = Boolean(candidate.healedAtRestStop);

  return {
    floorNumberCompleted: completed,
    nextFloorNumber: next,
    purchasesUsed,
    purchaseLimit,
    remainingPurchases,
    healCost: Math.floor(candidate.healCost),
    healedAtRestStop,
    statusMessage: candidate.statusMessage,
  };
}

export function validateSavedActiveRun(candidate: unknown): SavedActiveRunData | null {
  if (!isPlainRecord(candidate)) {
    return null;
  }

  const view = candidate.view;
  if (view !== 'map' && view !== 'intermission') {
    return null;
  }

  const floorMap = validateFloorMapState(candidate.floorMap);
  if (floorMap === null) {
    return null;
  }

  const hero = validateRunHeroState(candidate.hero) ?? floorMap.hero;
  const army = validateRunArmyStacks(candidate.army) ?? floorMap.army;
  const backpackGold =
    typeof candidate.backpackGold === 'number' &&
    Number.isFinite(candidate.backpackGold) &&
    candidate.backpackGold >= 0
      ? Math.floor(candidate.backpackGold)
      : floorMap.backpackGold;

  if (view === 'intermission') {
    const intermission = validateIntermissionData(candidate.intermission);
    if (intermission === null) {
      return null;
    }

    return {
      view: 'intermission',
      arenaNumber: floorMap.arenaNumber,
      floorNumber: floorMap.floorNumber,
      selectedHeroId: hero.heroId,
      backpackGold,
      hero,
      army,
      floorMap: {
        ...floorMap,
        hero,
        army,
        backpackGold,
      },
      intermission,
    };
  }

  return {
    view: 'map',
    arenaNumber: floorMap.arenaNumber,
    floorNumber: floorMap.floorNumber,
    selectedHeroId: hero.heroId,
    backpackGold,
    hero,
    army,
    floorMap: {
      ...floorMap,
      hero,
      army,
      backpackGold,
    },
    intermission: null,
  };
}

function validateSingleSaveSlot(
  candidate: unknown,
  expectedId: SaveSlotId,
  fallbackNowIso: string
): SaveSlotData {
  if (!isPlainRecord(candidate) || candidate.occupied !== true) {
    return createEmptySaveSlot(expectedId);
  }

  const meta = validateCastleMetaFromUnknown(candidate.meta);
  if (meta === null) {
    return createEmptySaveSlot(expectedId);
  }

  const updatedAt =
    typeof candidate.updatedAt === 'string' && candidate.updatedAt.trim().length > 0
      ? candidate.updatedAt
      : fallbackNowIso;
  const lastSaveKind: SaveKind = isSaveKind(candidate.lastSaveKind)
    ? candidate.lastSaveKind
    : 'auto';
  const activeRun =
    candidate.activeRun !== null && candidate.activeRun !== undefined
      ? validateSavedActiveRun(candidate.activeRun)
      : null;

  return {
    id: expectedId,
    occupied: true,
    updatedAt,
    lastSaveKind,
    meta,
    activeRun,
  };
}

export function resolveMostRecentOccupiedSlotId(
  slots: readonly [SaveSlotData, SaveSlotData, SaveSlotData]
): SaveSlotId | null {
  let chosenSlot: SaveSlotData | null = null;
  let chosenTime = Number.NEGATIVE_INFINITY;

  for (const slot of slots) {
    if (!slot.occupied) {
      continue;
    }
    const parsedTime = Date.parse(slot.updatedAt);
    const score = Number.isFinite(parsedTime) ? parsedTime : 0;
    if (chosenSlot === null || score > chosenTime) {
      chosenSlot = slot;
      chosenTime = score;
    }
  }

  return chosenSlot !== null ? chosenSlot.id : null;
}

export function migrateOrValidateSaveSlotsFile(
  raw: unknown,
  nowIso: string = new Date().toISOString()
): {
  readonly data: SaveSlotsFileData;
  readonly migratedFromLegacy: boolean;
} {
  if (!isPlainRecord(raw)) {
    return {
      data: createEmptySaveSlotsFile(),
      migratedFromLegacy: false,
    };
  }

  if (Array.isArray(raw.slots)) {
    const rawSlots = raw.slots;
    const findRawById = (slotId: SaveSlotId): unknown => {
      const matched = rawSlots.find(
        (entry) => isPlainRecord(entry) && entry.id === slotId
      );
      return matched ?? rawSlots[slotId - 1];
    };

    const validatedSlots: readonly [SaveSlotData, SaveSlotData, SaveSlotData] = [
      validateSingleSaveSlot(findRawById(1), 1, nowIso),
      validateSingleSaveSlot(findRawById(2), 2, nowIso),
      validateSingleSaveSlot(findRawById(3), 3, nowIso),
    ];

    const requestedLastSlotId = isSaveSlotId(raw.lastSlotId) ? raw.lastSlotId : null;
    const requestedSlot =
      requestedLastSlotId !== null ? validatedSlots[requestedLastSlotId - 1] : null;
    const resolvedLastSlotId =
      requestedSlot !== null && requestedSlot !== undefined && requestedSlot.occupied
        ? requestedSlot.id
        : resolveMostRecentOccupiedSlotId(validatedSlots);

    return {
      data: {
        version: SAVE_SCHEMA_VERSION,
        lastSlotId: resolvedLastSlotId,
        slots: validatedSlots,
      },
      migratedFromLegacy: false,
    };
  }

  const legacyMeta = validateCastleMetaFromUnknown(raw);
  if (legacyMeta !== null) {
    const migratedSlot1: SaveSlotData = {
      id: 1,
      occupied: true,
      updatedAt: nowIso,
      lastSaveKind: 'auto',
      meta: legacyMeta,
      activeRun: null,
    };

    return {
      data: {
        version: SAVE_SCHEMA_VERSION,
        lastSlotId: 1,
        slots: [migratedSlot1, createEmptySaveSlot(2), createEmptySaveSlot(3)],
      },
      migratedFromLegacy: true,
    };
  }

  return {
    data: createEmptySaveSlotsFile(),
    migratedFromLegacy: false,
  };
}

export function applySlotWriteToFile(
  current: SaveSlotsFileData,
  payload: SaveSlotWritePayload,
  nowIso: string = new Date().toISOString()
): SaveSlotsFileData {
  const existingSlot = current.slots[payload.slotId - 1] ?? createEmptySaveSlot(payload.slotId);
  const preserveMeta = payload.preserveMetadata === true && existingSlot.occupied;

  const updatedSlot: SaveSlotData = {
    id: payload.slotId,
    occupied: true,
    updatedAt:
      preserveMeta && existingSlot.updatedAt.trim().length > 0
        ? existingSlot.updatedAt
        : nowIso,
    lastSaveKind: preserveMeta ? existingSlot.lastSaveKind : payload.saveKind,
    meta: normalizeCastleSave(payload.meta),
    activeRun:
      payload.activeRun !== null ? validateSavedActiveRun(payload.activeRun) : null,
  };

  const nextSlots: [SaveSlotData, SaveSlotData, SaveSlotData] = [
    payload.slotId === 1 ? updatedSlot : current.slots[0],
    payload.slotId === 2 ? updatedSlot : current.slots[1],
    payload.slotId === 3 ? updatedSlot : current.slots[2],
  ];

  return {
    version: SAVE_SCHEMA_VERSION,
    lastSlotId: payload.slotId,
    slots: nextSlots,
  };
}

export function applySlotDeleteToFile(
  current: SaveSlotsFileData,
  slotId: SaveSlotId
): SaveSlotsFileData {
  const clearedSlot = createEmptySaveSlot(slotId);
  const nextSlots: [SaveSlotData, SaveSlotData, SaveSlotData] = [
    slotId === 1 ? clearedSlot : current.slots[0],
    slotId === 2 ? clearedSlot : current.slots[1],
    slotId === 3 ? clearedSlot : current.slots[2],
  ];

  let nextLastSlotId: SaveSlotId | null = current.lastSlotId;
  if (nextLastSlotId === slotId) {
    nextLastSlotId = resolveMostRecentOccupiedSlotId(nextSlots);
  } else if (nextLastSlotId !== null && !nextSlots[nextLastSlotId - 1].occupied) {
    nextLastSlotId = resolveMostRecentOccupiedSlotId(nextSlots);
  }

  return {
    version: SAVE_SCHEMA_VERSION,
    lastSlotId: nextLastSlotId,
    slots: nextSlots,
  };
}

export function getSaveSlotById(
  file: SaveSlotsFileData,
  slotId: SaveSlotId
): SaveSlotData {
  return file.slots[slotId - 1] ?? createEmptySaveSlot(slotId);
}

export function getContinueSlotFromFile(file: SaveSlotsFileData): SaveSlotData | null {
  if (file.lastSlotId !== null) {
    const candidate = file.slots[file.lastSlotId - 1];
    if (candidate !== undefined && candidate.occupied) {
      return candidate;
    }
  }
  const fallbackId = resolveMostRecentOccupiedSlotId(file.slots);
  if (fallbackId !== null) {
    const fallback = file.slots[fallbackId - 1];
    return fallback !== undefined && fallback.occupied ? fallback : null;
  }
  return null;
}
