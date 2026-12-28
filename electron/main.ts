import { app, BrowserWindow, ipcMain, Menu, shell } from 'electron';
import { autoUpdater } from 'electron-updater';
import fs from 'fs';
import https from 'https';
import os from 'os';
import path from 'path';

const SMOKE_TEST_FLAG = '--smoke-test';
const SMOKE_TEST_TIMEOUT_MS = 15000;
const SAVE_FILE_NAME = 'save.json';
const MAX_BUILDING_LEVEL = 5;
const FLOOR_MAP_WIDTH = 12;
const FLOOR_MAP_HEIGHT = 8;
const GITHUB_RELEASES_URL =
  'https://github.com/radmar8985/gra-bohaterowie-mrocznej-krainy/releases/latest';
const GITHUB_LATEST_RELEASE_API_URL =
  'https://api.github.com/repos/radmar8985/gra-bohaterowie-mrocznej-krainy/releases/latest';
const UPDATE_INITIAL_CHECK_DELAY_MS = 2000;
const UPDATE_HTTP_TIMEOUT_MS = 8000;

const isSmokeTestMode = process.argv.includes(SMOKE_TEST_FLAG);
const smokeTempUserDataDir = isSmokeTestMode
  ? fs.mkdtempSync(path.join(os.tmpdir(), 'bmk-smoke-'))
  : null;

if (smokeTempUserDataDir !== null) {
  app.setPath('userData', smokeTempUserDataDir);
}

type SaveHeroId = 'warlord' | 'bastion' | 'herbalist';
type SaveUnitType = 'dwarf' | 'elf' | 'assassin';
type SaveFloorNumber = 1 | 2 | 3;
type SaveSlotId = 1 | 2 | 3;
type SaveKind = 'auto' | 'manual';
type ActiveRunViewKind = 'map' | 'intermission';
type SavedMapTileKind =
  | 'terrain'
  | 'mountain'
  | 'start'
  | 'gold'
  | 'spawner'
  | 'enemy'
  | 'boss';

interface BuildingLevels {
  readonly barracks: number;
  readonly tavern: number;
  readonly forge: number;
  readonly hospital: number;
}

interface CastleSaveData {
  readonly vaultGold: number;
  readonly maxUnlockedArena: number;
  readonly selectedArena: number;
  readonly selectedHeroId: SaveHeroId;
  readonly buildings: BuildingLevels;
}

interface SavedGridPosition {
  readonly x: number;
  readonly y: number;
}

interface SavedEnemyUnitStackSpec {
  readonly unitType: SaveUnitType;
  readonly count: number;
}

interface SavedEnemyHeroSpec {
  readonly name: string;
  readonly code: string;
  readonly hp: number;
  readonly dmg: number;
  readonly speed: number;
  readonly range: number;
  readonly auraDmgBonus: number;
}

interface SavedEnemyEncounterSpec {
  readonly id: string;
  readonly label: string;
  readonly isBoss: boolean;
  readonly isFinalBoss: boolean;
  readonly hero: SavedEnemyHeroSpec;
  readonly units: readonly SavedEnemyUnitStackSpec[];
  readonly goldReward: number;
}

interface SavedMapTile {
  readonly position: SavedGridPosition;
  readonly kind: SavedMapTileKind;
  readonly goldAmount: number | null;
  readonly spawnerUnitType: SaveUnitType | null;
  readonly spawnerCount: number | null;
  readonly encounter: SavedEnemyEncounterSpec | null;
}

interface SavedRunUnitStack {
  readonly unitType: SaveUnitType;
  readonly count: number;
  readonly currentHp: number;
  readonly maxHp: number;
}

interface SavedRunHeroState {
  readonly heroId: SaveHeroId;
  readonly currentHp: number;
  readonly maxHp: number;
}

interface SavedFloorMapState {
  readonly arenaNumber: number;
  readonly floorNumber: SaveFloorNumber;
  readonly floorName: string;
  readonly width: number;
  readonly height: number;
  readonly tiles: readonly (readonly SavedMapTile[])[];
  readonly startPosition: SavedGridPosition;
  readonly heroPosition: SavedGridPosition;
  readonly hero: SavedRunHeroState;
  readonly army: readonly SavedRunUnitStack[];
  readonly buildingLevels: BuildingLevels;
  readonly backpackGold: number;
  readonly eventLog: readonly string[];
  readonly statusMessage: string;
  readonly activeEncounterPosition: SavedGridPosition | null;
  readonly floorCleared: boolean;
  readonly restStopPurchasesMade?: number;
}

interface SavedIntermissionData {
  readonly floorNumberCompleted: 1 | 2;
  readonly nextFloorNumber: 2 | 3;
  readonly purchasesUsed: number;
  readonly purchaseLimit: number;
  readonly remainingPurchases: number;
  readonly healCost: number;
  readonly healedAtRestStop: boolean;
  readonly statusMessage: string;
}

interface SavedActiveRunData {
  readonly view: ActiveRunViewKind;
  readonly arenaNumber: number;
  readonly floorNumber: SaveFloorNumber;
  readonly selectedHeroId: SaveHeroId;
  readonly backpackGold: number;
  readonly hero: SavedRunHeroState;
  readonly army: readonly SavedRunUnitStack[];
  readonly floorMap: SavedFloorMapState;
  readonly intermission: SavedIntermissionData | null;
}

interface SaveSlotData {
  readonly id: SaveSlotId;
  readonly occupied: boolean;
  readonly updatedAt: string;
  readonly lastSaveKind: SaveKind;
  readonly meta: CastleSaveData;
  readonly activeRun: SavedActiveRunData | null;
}

interface SaveSlotsFileData {
  readonly version: 2;
  readonly lastSlotId: SaveSlotId | null;
  readonly slots: readonly [SaveSlotData, SaveSlotData, SaveSlotData];
}

type UpdateStatusKind =
  | 'idle'
  | 'checking'
  | 'available'
  | 'not-available'
  | 'downloading'
  | 'downloaded'
  | 'error';

type UpdateModeKind = 'setup' | 'portable';

interface AppUpdateStatus {
  readonly status: UpdateStatusKind;
  readonly mode: UpdateModeKind;
  readonly currentVersion: string;
  readonly latestVersion: string | null;
  readonly percent: number | null;
}

interface SmokeDomInspectionResult {
  readonly appExists: boolean;
  readonly appVisible: boolean;
  readonly appHeight: number;
  readonly appWidth: number;
  readonly appChildCount: number;
  readonly hasNewGameButton: boolean;
  readonly newGameButtonVisible: boolean;
  readonly newGameButtonLabel: string;
  readonly hasLoadGameButton: boolean;
  readonly loadGameButtonVisible: boolean;
  readonly loadGameButtonLabel: string;
  readonly fatalOverlayText: string | null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isSaveHeroId(value: unknown): value is SaveHeroId {
  return value === 'warlord' || value === 'bastion' || value === 'herbalist';
}

function isSaveUnitType(value: unknown): value is SaveUnitType {
  return value === 'dwarf' || value === 'elf' || value === 'assassin';
}

function isSaveFloorNumber(value: unknown): value is SaveFloorNumber {
  return value === 1 || value === 2 || value === 3;
}

function isSaveSlotId(value: unknown): value is SaveSlotId {
  return value === 1 || value === 2 || value === 3;
}

function isSaveKind(value: unknown): value is SaveKind {
  return value === 'auto' || value === 'manual';
}

function isSavedMapTileKind(value: unknown): value is SavedMapTileKind {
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

function clampBuildingLevel(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return 0;
  }
  return Math.max(0, Math.min(MAX_BUILDING_LEVEL, Math.floor(value)));
}

function isValidBuildingLevel(value: unknown): value is number {
  return (
    typeof value === 'number' &&
    Number.isInteger(value) &&
    value >= 0 &&
    value <= MAX_BUILDING_LEVEL
  );
}

function isHeroUnlockedAtTavernLevel(heroId: SaveHeroId, tavernLevel: number): boolean {
  if (heroId === 'warlord') {
    return true;
  }
  if (heroId === 'bastion') {
    return tavernLevel >= 1;
  }
  return tavernLevel >= 2;
}

function createDefaultCastleSaveData(): CastleSaveData {
  return {
    vaultGold: 0,
    maxUnlockedArena: 1,
    selectedArena: 1,
    selectedHeroId: 'warlord',
    buildings: {
      barracks: 0,
      tavern: 0,
      forge: 0,
      hospital: 0,
    },
  };
}

function createEmptySaveSlot(id: SaveSlotId): SaveSlotData {
  return {
    id,
    occupied: false,
    updatedAt: '',
    lastSaveKind: 'auto',
    meta: createDefaultCastleSaveData(),
    activeRun: null,
  };
}

function createEmptySaveSlotsFile(): SaveSlotsFileData {
  return {
    version: 2,
    lastSlotId: null,
    slots: [createEmptySaveSlot(1), createEmptySaveSlot(2), createEmptySaveSlot(3)],
  };
}

function validateCastleSaveData(candidate: unknown): CastleSaveData | null {
  if (!isRecord(candidate)) {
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
    !isSaveHeroId(rawSelectedHeroId) ||
    !isRecord(rawBuildings)
  ) {
    return null;
  }

  const barracks = rawBuildings.barracks;
  const tavern = rawBuildings.tavern;
  const forge = rawBuildings.forge;
  const hospital = rawBuildings.hospital;

  if (
    !isValidBuildingLevel(barracks) ||
    !isValidBuildingLevel(tavern) ||
    !isValidBuildingLevel(forge) ||
    !isValidBuildingLevel(hospital)
  ) {
    return null;
  }

  const vaultGold = Math.floor(rawVaultGold);
  const maxUnlockedArena = Math.max(1, Math.floor(rawMaxUnlockedArena));
  const rawSelectedArena = candidate.selectedArena;
  const selectedArena =
    typeof rawSelectedArena === 'number' && Number.isFinite(rawSelectedArena)
      ? Math.max(1, Math.min(maxUnlockedArena, Math.floor(rawSelectedArena)))
      : 1;
  const selectedHeroId: SaveHeroId = isHeroUnlockedAtTavernLevel(rawSelectedHeroId, tavern)
    ? rawSelectedHeroId
    : 'warlord';

  return {
    vaultGold,
    maxUnlockedArena,
    selectedArena,
    selectedHeroId,
    buildings: {
      barracks,
      tavern,
      forge,
      hospital,
    },
  };
}

function validateGridPosition(
  candidate: unknown,
  maxWidth: number,
  maxHeight: number
): SavedGridPosition | null {
  if (!isRecord(candidate)) {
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

function validateEncounterSpec(candidate: unknown): SavedEnemyEncounterSpec | null {
  if (!isRecord(candidate) || !isRecord(candidate.hero)) {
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

  const units: SavedEnemyUnitStackSpec[] = [];
  for (const rawUnit of candidate.units) {
    if (
      !isRecord(rawUnit) ||
      !isSaveUnitType(rawUnit.unitType) ||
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
): SavedMapTile | null {
  if (!isRecord(candidate) || !isSavedMapTileKind(candidate.kind)) {
    return null;
  }
  const pos = validateGridPosition(candidate.position, FLOOR_MAP_WIDTH, FLOOR_MAP_HEIGHT);
  if (pos === null || pos.x !== expectedX || pos.y !== expectedY) {
    return null;
  }

  const goldAmount =
    typeof candidate.goldAmount === 'number' &&
    Number.isFinite(candidate.goldAmount) &&
    candidate.goldAmount >= 0
      ? Math.floor(candidate.goldAmount)
      : null;

  const spawnerUnitType = isSaveUnitType(candidate.spawnerUnitType)
    ? candidate.spawnerUnitType
    : null;
  const spawnerCount =
    typeof candidate.spawnerCount === 'number' &&
    Number.isInteger(candidate.spawnerCount) &&
    candidate.spawnerCount > 0
      ? candidate.spawnerCount
      : null;

  let encounter: SavedEnemyEncounterSpec | null = null;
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

function validateRunHeroState(candidate: unknown): SavedRunHeroState | null {
  if (!isRecord(candidate) || !isSaveHeroId(candidate.heroId)) {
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

function validateRunArmyStacks(candidate: unknown): SavedRunUnitStack[] | null {
  if (!Array.isArray(candidate)) {
    return null;
  }
  const stacks: SavedRunUnitStack[] = [];
  for (const item of candidate) {
    if (
      !isRecord(item) ||
      !isSaveUnitType(item.unitType) ||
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

function validateFloorMapState(candidate: unknown): SavedFloorMapState | null {
  if (!isRecord(candidate)) {
    return null;
  }

  if (
    typeof candidate.arenaNumber !== 'number' ||
    !Number.isFinite(candidate.arenaNumber) ||
    candidate.arenaNumber < 1 ||
    !isSaveFloorNumber(candidate.floorNumber) ||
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
    !isRecord(candidate.buildingLevels)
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

  const tiles: SavedMapTile[][] = [];
  for (let y = 0; y < FLOOR_MAP_HEIGHT; y += 1) {
    const rawRow: unknown = candidate.tiles[y];
    if (!Array.isArray(rawRow) || rawRow.length !== FLOOR_MAP_WIDTH) {
      return null;
    }
    const row: SavedMapTile[] = [];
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
    barracks: clampBuildingLevel(rawBuildings.barracks),
    tavern: clampBuildingLevel(rawBuildings.tavern),
    forge: clampBuildingLevel(rawBuildings.forge),
    hospital: clampBuildingLevel(rawBuildings.hospital),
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
  if (!isRecord(candidate)) {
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

  return {
    floorNumberCompleted: completed,
    nextFloorNumber: next,
    purchasesUsed: candidate.purchasesUsed,
    purchaseLimit: candidate.purchaseLimit,
    remainingPurchases: Math.max(0, candidate.purchaseLimit - candidate.purchasesUsed),
    healCost: Math.floor(candidate.healCost),
    healedAtRestStop: Boolean(candidate.healedAtRestStop),
    statusMessage: candidate.statusMessage,
  };
}

function validateSavedActiveRun(candidate: unknown): SavedActiveRunData | null {
  if (!isRecord(candidate)) {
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
  nowIso: string
): SaveSlotData {
  if (!isRecord(candidate) || candidate.occupied !== true) {
    return createEmptySaveSlot(expectedId);
  }

  const meta = validateCastleSaveData(candidate.meta);
  if (meta === null) {
    return createEmptySaveSlot(expectedId);
  }

  const updatedAt =
    typeof candidate.updatedAt === 'string' && candidate.updatedAt.trim().length > 0
      ? candidate.updatedAt
      : nowIso;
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

function resolveMostRecentOccupiedSlotId(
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

function getSaveFilePath(): string {
  return path.join(app.getPath('userData'), SAVE_FILE_NAME);
}

function persistSaveSlotsFile(fileData: SaveSlotsFileData): SaveSlotsFileData {
  const saveFilePath = getSaveFilePath();
  fs.mkdirSync(path.dirname(saveFilePath), { recursive: true });
  fs.writeFileSync(saveFilePath, JSON.stringify(fileData, null, 2), 'utf-8');
  return fileData;
}

function loadSaveSlotsFromDisk(): SaveSlotsFileData {
  const saveFilePath = getSaveFilePath();
  try {
    if (!fs.existsSync(saveFilePath)) {
      return createEmptySaveSlotsFile();
    }

    const rawContent = fs.readFileSync(saveFilePath, 'utf-8');
    const parsed: unknown = JSON.parse(rawContent);
    const nowIso = new Date().toISOString();

    if (!isRecord(parsed)) {
      return createEmptySaveSlotsFile();
    }

    if (Array.isArray(parsed.slots)) {
      const rawSlots = parsed.slots;
      const findById = (slotId: SaveSlotId): unknown => {
        const matched = rawSlots.find(
          (entry) => isRecord(entry) && entry.id === slotId
        );
        return matched ?? rawSlots[slotId - 1];
      };

      const validatedSlots: readonly [SaveSlotData, SaveSlotData, SaveSlotData] = [
        validateSingleSaveSlot(findById(1), 1, nowIso),
        validateSingleSaveSlot(findById(2), 2, nowIso),
        validateSingleSaveSlot(findById(3), 3, nowIso),
      ];

      const requestedLastId = isSaveSlotId(parsed.lastSlotId) ? parsed.lastSlotId : null;
      const requestedSlot =
        requestedLastId !== null ? validatedSlots[requestedLastId - 1] : null;
      const resolvedLastSlotId =
        requestedSlot !== null && requestedSlot !== undefined && requestedSlot.occupied
          ? requestedSlot.id
          : resolveMostRecentOccupiedSlotId(validatedSlots);

      return {
        version: 2,
        lastSlotId: resolvedLastSlotId,
        slots: validatedSlots,
      };
    }

    const legacyMeta = validateCastleSaveData(parsed);
    if (legacyMeta !== null) {
      const migratedFile: SaveSlotsFileData = {
        version: 2,
        lastSlotId: 1,
        slots: [
          {
            id: 1,
            occupied: true,
            updatedAt: nowIso,
            lastSaveKind: 'auto',
            meta: legacyMeta,
            activeRun: null,
          },
          createEmptySaveSlot(2),
          createEmptySaveSlot(3),
        ],
      };
      return persistSaveSlotsFile(migratedFile);
    }

    return createEmptySaveSlotsFile();
  } catch {
    return createEmptySaveSlotsFile();
  }
}

function writeSaveSlotToDisk(payload: unknown): SaveSlotsFileData {
  const current = loadSaveSlotsFromDisk();
  if (!isRecord(payload) || !isSaveSlotId(payload.slotId)) {
    return current;
  }

  const slotId = payload.slotId;
  const saveKind: SaveKind = isSaveKind(payload.saveKind) ? payload.saveKind : 'auto';
  const meta = validateCastleSaveData(payload.meta) ?? createDefaultCastleSaveData();
  const activeRun =
    payload.activeRun !== null && payload.activeRun !== undefined
      ? validateSavedActiveRun(payload.activeRun)
      : null;

  const existingSlot = current.slots[slotId - 1];
  const preserveMetadata =
    payload.preserveMetadata === true && existingSlot.occupied;

  const updatedSlot: SaveSlotData = {
    id: slotId,
    occupied: true,
    updatedAt:
      preserveMetadata && existingSlot.updatedAt.trim().length > 0
        ? existingSlot.updatedAt
        : new Date().toISOString(),
    lastSaveKind: preserveMetadata ? existingSlot.lastSaveKind : saveKind,
    meta,
    activeRun,
  };

  const nextSlots: readonly [SaveSlotData, SaveSlotData, SaveSlotData] = [
    slotId === 1 ? updatedSlot : current.slots[0],
    slotId === 2 ? updatedSlot : current.slots[1],
    slotId === 3 ? updatedSlot : current.slots[2],
  ];

  return persistSaveSlotsFile({
    version: 2,
    lastSlotId: slotId,
    slots: nextSlots,
  });
}

function deleteSaveSlotOnDisk(rawSlotId: unknown): SaveSlotsFileData {
  const current = loadSaveSlotsFromDisk();
  if (!isSaveSlotId(rawSlotId)) {
    return current;
  }

  const clearedSlot = createEmptySaveSlot(rawSlotId);
  const nextSlots: readonly [SaveSlotData, SaveSlotData, SaveSlotData] = [
    rawSlotId === 1 ? clearedSlot : current.slots[0],
    rawSlotId === 2 ? clearedSlot : current.slots[1],
    rawSlotId === 3 ? clearedSlot : current.slots[2],
  ];

  let nextLastSlotId: SaveSlotId | null = current.lastSlotId;
  if (nextLastSlotId === rawSlotId) {
    nextLastSlotId = resolveMostRecentOccupiedSlotId(nextSlots);
  } else if (nextLastSlotId !== null && !nextSlots[nextLastSlotId - 1].occupied) {
    nextLastSlotId = resolveMostRecentOccupiedSlotId(nextSlots);
  }

  return persistSaveSlotsFile({
    version: 2,
    lastSlotId: nextLastSlotId,
    slots: nextSlots,
  });
}

function resetAllSavesOnDisk(): SaveSlotsFileData {
  return persistSaveSlotsFile(createEmptySaveSlotsFile());
}

function isPortableRuntime(): boolean {
  return (
    typeof process.env.PORTABLE_EXECUTABLE_DIR === 'string' &&
    process.env.PORTABLE_EXECUTABLE_DIR.trim().length > 0
  );
}

function getUpdateMode(): UpdateModeKind {
  return isPortableRuntime() ? 'portable' : 'setup';
}

function normalizeSemverParts(version: string): readonly [number, number, number] {
  const cleaned = version.trim().replace(/^v/i, '').split('-')[0] ?? '0.0.0';
  const rawParts = cleaned.split('.');
  const parsePart = (value: string | undefined): number => {
    const parsed = Number.parseInt(value ?? '0', 10);
    return Number.isFinite(parsed) && parsed >= 0 ? parsed : 0;
  };
  return [parsePart(rawParts[0]), parsePart(rawParts[1]), parsePart(rawParts[2])];
}

function compareSemver(first: string, second: string): number {
  const a = normalizeSemverParts(first);
  const b = normalizeSemverParts(second);
  for (let i = 0; i < 3; i += 1) {
    const diff = (a[i] ?? 0) - (b[i] ?? 0);
    if (diff !== 0) {
      return diff;
    }
  }
  return 0;
}

function fetchLatestGitHubReleaseVersion(): Promise<string | null> {
  return new Promise((resolve) => {
    let settled = false;
    const finish = (value: string | null): void => {
      if (!settled) {
        settled = true;
        resolve(value);
      }
    };

    try {
      const request = https.get(
        GITHUB_LATEST_RELEASE_API_URL,
        {
          headers: {
            'User-Agent': 'Bohaterzy-Mrocznej-Krainy-Updater',
            Accept: 'application/vnd.github+json',
          },
          timeout: UPDATE_HTTP_TIMEOUT_MS,
        },
        (response) => {
          if (response.statusCode !== 200) {
            response.resume();
            finish(null);
            return;
          }

          let rawBody = '';
          response.setEncoding('utf8');
          response.on('data', (chunk: string) => {
            rawBody += chunk;
            if (rawBody.length > 256 * 1024) {
              request.destroy();
              finish(null);
            }
          });
          response.on('end', () => {
            try {
              const parsed: unknown = JSON.parse(rawBody);
              if (
                isRecord(parsed) &&
                typeof parsed.tag_name === 'string' &&
                parsed.tag_name.trim().length > 0
              ) {
                finish(parsed.tag_name.trim().replace(/^v/i, ''));
                return;
              }
              finish(null);
            } catch {
              finish(null);
            }
          });
          response.on('error', () => {
            finish(null);
          });
        }
      );

      request.on('timeout', () => {
        request.destroy();
        finish(null);
      });

      request.on('error', () => {
        finish(null);
      });
    } catch {
      finish(null);
    }
  });
}

let currentUpdateStatus: AppUpdateStatus = {
  status: 'idle',
  mode: getUpdateMode(),
  currentVersion: app.getVersion(),
  latestVersion: null,
  percent: null,
};
let autoUpdaterInitialized = false;
let updateCheckInFlight = false;

function broadcastUpdateStatus(nextStatus: AppUpdateStatus): void {
  currentUpdateStatus = nextStatus;
  for (const win of BrowserWindow.getAllWindows()) {
    if (!win.isDestroyed()) {
      win.webContents.send('update:status', nextStatus);
    }
  }
}

function initializeAutoUpdaterIfPackaged(): void {
  if (
    !app.isPackaged ||
    isSmokeTestMode ||
    isPortableRuntime() ||
    autoUpdaterInitialized
  ) {
    return;
  }

  autoUpdaterInitialized = true;
  autoUpdater.autoDownload = false;
  autoUpdater.autoInstallOnAppQuit = true;

  autoUpdater.on('checking-for-update', () => {
    broadcastUpdateStatus({
      status: 'checking',
      mode: 'setup',
      currentVersion: app.getVersion(),
      latestVersion: currentUpdateStatus.latestVersion,
      percent: null,
    });
  });

  autoUpdater.on('update-available', (info) => {
    broadcastUpdateStatus({
      status: 'available',
      mode: 'setup',
      currentVersion: app.getVersion(),
      latestVersion: info.version,
      percent: null,
    });
  });

  autoUpdater.on('update-not-available', (info) => {
    broadcastUpdateStatus({
      status: 'not-available',
      mode: 'setup',
      currentVersion: app.getVersion(),
      latestVersion: info.version ?? null,
      percent: null,
    });
  });

  autoUpdater.on('download-progress', (progress) => {
    const percent = Math.max(0, Math.min(100, Math.round(progress.percent)));
    broadcastUpdateStatus({
      status: 'downloading',
      mode: 'setup',
      currentVersion: app.getVersion(),
      latestVersion: currentUpdateStatus.latestVersion,
      percent,
    });
  });

  autoUpdater.on('update-downloaded', (info) => {
    broadcastUpdateStatus({
      status: 'downloaded',
      mode: 'setup',
      currentVersion: app.getVersion(),
      latestVersion: info.version,
      percent: 100,
    });
  });

  autoUpdater.on('error', () => {
    broadcastUpdateStatus({
      status: 'error',
      mode: 'setup',
      currentVersion: app.getVersion(),
      latestVersion: currentUpdateStatus.latestVersion,
      percent: null,
    });
  });
}

async function triggerUpdateCheck(): Promise<void> {
  if (!app.isPackaged || isSmokeTestMode || updateCheckInFlight) {
    return;
  }

  updateCheckInFlight = true;

  try {
    if (isPortableRuntime()) {
      broadcastUpdateStatus({
        status: 'checking',
        mode: 'portable',
        currentVersion: app.getVersion(),
        latestVersion: currentUpdateStatus.latestVersion,
        percent: null,
      });

      const latestVersion = await fetchLatestGitHubReleaseVersion();
      if (latestVersion === null) {
        broadcastUpdateStatus({
          status: 'error',
          mode: 'portable',
          currentVersion: app.getVersion(),
          latestVersion: null,
          percent: null,
        });
        return;
      }

      if (compareSemver(latestVersion, app.getVersion()) > 0) {
        broadcastUpdateStatus({
          status: 'available',
          mode: 'portable',
          currentVersion: app.getVersion(),
          latestVersion,
          percent: null,
        });
      } else {
        broadcastUpdateStatus({
          status: 'not-available',
          mode: 'portable',
          currentVersion: app.getVersion(),
          latestVersion,
          percent: null,
        });
      }
      return;
    }

    initializeAutoUpdaterIfPackaged();
    await autoUpdater.checkForUpdates();
  } catch {
    broadcastUpdateStatus({
      status: 'error',
      mode: getUpdateMode(),
      currentVersion: app.getVersion(),
      latestVersion: currentUpdateStatus.latestVersion,
      percent: null,
    });
  } finally {
    updateCheckInFlight = false;
  }
}

function registerIpcHandlers(): void {
  ipcMain.on('app:is-dev', (event) => {
    event.returnValue = !app.isPackaged;
  });

  ipcMain.handle('app:get-version', () => {
    return app.getVersion();
  });

  ipcMain.handle('update:get-status', () => {
    return currentUpdateStatus;
  });

  ipcMain.handle('update:check', async () => {
    await triggerUpdateCheck();
  });

  ipcMain.handle('update:download', async () => {
    if (!app.isPackaged || isSmokeTestMode || isPortableRuntime()) {
      return;
    }
    initializeAutoUpdaterIfPackaged();
    try {
      await autoUpdater.downloadUpdate();
    } catch {
      broadcastUpdateStatus({
        status: 'error',
        mode: 'setup',
        currentVersion: app.getVersion(),
        latestVersion: currentUpdateStatus.latestVersion,
        percent: null,
      });
    }
  });

  ipcMain.handle('update:install', () => {
    if (!app.isPackaged || isSmokeTestMode || isPortableRuntime()) {
      return;
    }
    autoUpdater.quitAndInstall();
  });

  ipcMain.handle('update:open-releases', async () => {
    await shell.openExternal(GITHUB_RELEASES_URL);
  });

  ipcMain.handle('save:load-slots', () => {
    return loadSaveSlotsFromDisk();
  });

  ipcMain.handle('save:write-slot', (_event, payload: unknown) => {
    return writeSaveSlotToDisk(payload);
  });

  ipcMain.handle('save:delete-slot', (_event, slotId: unknown) => {
    return deleteSaveSlotOnDisk(slotId);
  });

  ipcMain.handle('save:reset-all', () => {
    return resetAllSavesOnDisk();
  });

  ipcMain.handle('app:quit', () => {
    app.quit();
  });
}

function formatCdpPageError(params: unknown): string {
  if (!isRecord(params)) {
    return 'pageerror: nieznany wyjątek strony.';
  }

  const details = isRecord(params.exceptionDetails) ? params.exceptionDetails : null;
  if (details === null) {
    return 'pageerror: Runtime.exceptionThrown.';
  }

  const text = typeof details.text === 'string' ? details.text : 'Wyjątek JS';
  const url = typeof details.url === 'string' && details.url.length > 0 ? details.url : '';
  const lineNumber = typeof details.lineNumber === 'number' ? details.lineNumber : 0;
  const exceptionObj = isRecord(details.exception) ? details.exception : null;
  const description =
    exceptionObj !== null && typeof exceptionObj.description === 'string'
      ? exceptionObj.description
      : '';

  const locationSuffix = url.length > 0 ? ` (${url}:${lineNumber})` : '';
  if (description.length > 0) {
    return `pageerror: ${description}${locationSuffix}`;
  }
  return `pageerror: ${text}${locationSuffix}`;
}

function buildBrowserWindow(smokeMode: boolean): BrowserWindow {
  Menu.setApplicationMenu(null);

  const mainWindow = new BrowserWindow({
    width: 1280,
    height: 720,
    useContentSize: true,
    minWidth: 1024,
    minHeight: 640,
    show: !smokeMode,
    autoHideMenuBar: true,
    title: 'Bohaterzy Mrocznej Krainy',
    backgroundColor: '#12141a',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      devTools: !app.isPackaged,
      backgroundThrottling: !smokeMode,
    },
  });

  mainWindow.setMenuBarVisibility(false);

  if (app.isPackaged) {
    mainWindow.webContents.on('devtools-opened', () => {
      mainWindow.webContents.closeDevTools();
    });

    mainWindow.webContents.on('before-input-event', (event, input) => {
      if (input.type !== 'keyDown') {
        return;
      }

      const lowerKey = input.key.toLowerCase();
      const isF12 = input.key === 'F12';
      const isF9 = input.key === 'F9';
      const isCtrlShiftDevTools =
        input.control && input.shift && (lowerKey === 'i' || lowerKey === 'j');

      if (isF12 || isF9 || isCtrlShiftDevTools) {
        event.preventDefault();
      }
    });
  } else if (!smokeMode) {
    mainWindow.webContents.on('before-input-event', (event, input) => {
      if (input.type !== 'keyDown' || input.isAutoRepeat) {
        return;
      }

      const isF12 =
        input.key === 'F12' && !input.control && !input.shift && !input.alt && !input.meta;
      const isCtrlShiftI =
        input.control &&
        input.shift &&
        !input.alt &&
        !input.meta &&
        input.key.toLowerCase() === 'i';

      if (isF12 || isCtrlShiftI) {
        event.preventDefault();
        mainWindow.webContents.toggleDevTools();
      }
    });
  }

  return mainWindow;
}

function createMainWindow(): BrowserWindow {
  const mainWindow = buildBrowserWindow(false);
  const devServerUrl = process.env.VITE_DEV_SERVER_URL;

  if (app.isPackaged && !isSmokeTestMode) {
    initializeAutoUpdaterIfPackaged();
    mainWindow.webContents.once('did-finish-load', () => {
      setTimeout(() => {
        void triggerUpdateCheck();
      }, UPDATE_INITIAL_CHECK_DELAY_MS);
    });
  }

  if (devServerUrl) {
    void mainWindow.loadURL(devServerUrl);
  } else {
    void mainWindow.loadFile(path.join(__dirname, '../dist/index.html'));
  }

  return mainWindow;
}

async function runSmokeTest(): Promise<void> {
  const collectedErrors: string[] = [];
  let finished = false;

  const finalize = (exitCode: 0 | 1, summaryMessage: string): void => {
    if (finished) {
      return;
    }
    finished = true;

    if (exitCode === 0) {
      console.log(summaryMessage);
    } else {
      console.error(summaryMessage);
      for (const err of collectedErrors) {
        console.error(`  - ${err}`);
      }
    }

    if (smokeTempUserDataDir !== null) {
      try {
        fs.rmSync(smokeTempUserDataDir, { recursive: true, force: true });
      } catch {
        void 0;
      }
    }

    app.exit(exitCode);
  };

  const timeoutHandle = setTimeout(() => {
    collectedErrors.push(
      `Przekroczono limit czasu (${SMOKE_TEST_TIMEOUT_MS} ms) podczas uruchamiania smoke-testu.`
    );
    finalize(1, '[SMOKE-TEST BŁĄD] Przekroczono limit czasu ładowania okna.');
  }, SMOKE_TEST_TIMEOUT_MS);

  try {
    const smokeWindow = buildBrowserWindow(true);
    const { webContents } = smokeWindow;

    webContents.on('render-process-gone', (_event, details) => {
      collectedErrors.push(
        `render-process-gone: reason=${details.reason}, exitCode=${details.exitCode}`
      );
      clearTimeout(timeoutHandle);
      finalize(1, '[SMOKE-TEST BŁĄD] Proces renderera uległ awarii.');
    });

    webContents.on(
      'did-fail-load',
      (_event, errorCode, errorDescription, validatedURL, isMainFrame) => {
        if (isMainFrame) {
          collectedErrors.push(
            `did-fail-load: [${errorCode}] ${errorDescription} (${validatedURL})`
          );
        }
      }
    );

    webContents.on('preload-error', (_event, preloadPath, error) => {
      collectedErrors.push(
        `preload-error (${preloadPath}): ${error.stack ?? error.message}`
      );
    });

    webContents.on('console-message', (details) => {
      if (details.level === 'error') {
        collectedErrors.push(
          `console-error: ${details.message} (${details.sourceId}:${details.lineNumber})`
        );
      }
    });

    try {
      webContents.debugger.attach('1.3');
      webContents.debugger.on('message', (_event, method: string, params: unknown) => {
        if (method === 'Runtime.exceptionThrown') {
          collectedErrors.push(formatCdpPageError(params));
        }
      });
      void webContents.debugger.sendCommand('Runtime.enable').catch(() => undefined);
    } catch (debuggerError: unknown) {
      const msg =
        debuggerError instanceof Error ? debuggerError.message : String(debuggerError);
      collectedErrors.push(`Nie udało się podłączyć inspektora pageerror: ${msg}`);
    }

    const builtHtmlPath = path.join(__dirname, '../dist/index.html');
    await smokeWindow.loadFile(builtHtmlPath);

    const inspectionScript = `
      (async () => {
        const deadline = Date.now() + 3500;
        while (Date.now() < deadline) {
          const fatal = document.getElementById('fatal-error-overlay');
          if (fatal !== null) {
            break;
          }
          const appEl = document.getElementById('app');
          const newGameBtn = appEl ? appEl.querySelector('#start-menu-new-game-btn') : null;
          const loadGameBtn = appEl ? appEl.querySelector('#start-menu-load-game-btn') : null;
          if (appEl && appEl.children.length > 0 && newGameBtn && loadGameBtn) {
            const appRect = appEl.getBoundingClientRect();
            const newRect = newGameBtn.getBoundingClientRect();
            const loadRect = loadGameBtn.getBoundingClientRect();
            if (
              appRect.height > 100 &&
              newRect.width > 0 &&
              newRect.height > 0 &&
              loadRect.width > 0 &&
              loadRect.height > 0
            ) {
              break;
            }
          }
          await new Promise((resolve) => setTimeout(resolve, 40));
        }

        const fatalOverlay = document.getElementById('fatal-error-overlay');
        const appElement = document.getElementById('app');
        if (!appElement) {
          return {
            appExists: false,
            appVisible: false,
            appHeight: 0,
            appWidth: 0,
            appChildCount: 0,
            hasNewGameButton: false,
            newGameButtonVisible: false,
            newGameButtonLabel: '',
            hasLoadGameButton: false,
            loadGameButtonVisible: false,
            loadGameButtonLabel: '',
            fatalOverlayText: fatalOverlay ? fatalOverlay.innerText : null,
          };
        }

        const appStyle = window.getComputedStyle(appElement);
        const appRect = appElement.getBoundingClientRect();
        const appVisible =
          appStyle.display !== 'none' &&
          appStyle.visibility !== 'hidden' &&
          Number(appStyle.opacity) > 0 &&
          appElement.children.length > 0;

        const inspectBtn = (selector) => {
          const el = appElement.querySelector(selector);
          if (!(el instanceof HTMLElement)) {
            return { exists: false, visible: false, label: '' };
          }
          const style = window.getComputedStyle(el);
          const rect = el.getBoundingClientRect();
          const visible =
            style.display !== 'none' &&
            style.visibility !== 'hidden' &&
            Number(style.opacity) > 0 &&
            rect.width > 0 &&
            rect.height > 0;
          const label = (el.innerText || el.textContent || '').replace(/\\s+/g, ' ').trim();
          return { exists: true, visible, label };
        };

        const newBtnInfo = inspectBtn('#start-menu-new-game-btn');
        const loadBtnInfo = inspectBtn('#start-menu-load-game-btn');

        return {
          appExists: true,
          appVisible,
          appHeight: Math.round(appRect.height),
          appWidth: Math.round(appRect.width),
          appChildCount: appElement.children.length,
          hasNewGameButton: newBtnInfo.exists,
          newGameButtonVisible: newBtnInfo.visible,
          newGameButtonLabel: newBtnInfo.label,
          hasLoadGameButton: loadBtnInfo.exists,
          loadGameButtonVisible: loadBtnInfo.visible,
          loadGameButtonLabel: loadBtnInfo.label,
          fatalOverlayText: fatalOverlay ? fatalOverlay.innerText : null,
        };
      })();
    `;

    const rawResult: unknown = await webContents.executeJavaScript(inspectionScript, true);
    clearTimeout(timeoutHandle);

    if (webContents.debugger.isAttached()) {
      webContents.debugger.detach();
    }

    if (!isRecord(rawResult)) {
      collectedErrors.push('Nieprawidłowy wynik inspekcji DOM z executeJavaScript.');
      finalize(1, '[SMOKE-TEST BŁĄD] Nie udało się odczytać stanu DOM.');
      return;
    }

    const inspection: SmokeDomInspectionResult = {
      appExists: Boolean(rawResult.appExists),
      appVisible: Boolean(rawResult.appVisible),
      appHeight: typeof rawResult.appHeight === 'number' ? rawResult.appHeight : 0,
      appWidth: typeof rawResult.appWidth === 'number' ? rawResult.appWidth : 0,
      appChildCount:
        typeof rawResult.appChildCount === 'number' ? rawResult.appChildCount : 0,
      hasNewGameButton: Boolean(rawResult.hasNewGameButton),
      newGameButtonVisible: Boolean(rawResult.newGameButtonVisible),
      newGameButtonLabel:
        typeof rawResult.newGameButtonLabel === 'string'
          ? rawResult.newGameButtonLabel
          : '',
      hasLoadGameButton: Boolean(rawResult.hasLoadGameButton),
      loadGameButtonVisible: Boolean(rawResult.loadGameButtonVisible),
      loadGameButtonLabel:
        typeof rawResult.loadGameButtonLabel === 'string'
          ? rawResult.loadGameButtonLabel
          : '',
      fatalOverlayText:
        typeof rawResult.fatalOverlayText === 'string' ? rawResult.fatalOverlayText : null,
    };

    if (inspection.fatalOverlayText !== null) {
      collectedErrors.push(`Wyświetlono panel błędu krytycznego: ${inspection.fatalOverlayText}`);
    }

    if (!inspection.appExists || !inspection.appVisible || inspection.appHeight <= 100) {
      collectedErrors.push(
        `Kontener #app nie ma wymaganej widocznej zawartości (exists=${inspection.appExists}, visible=${inspection.appVisible}, height=${inspection.appHeight}px, children=${inspection.appChildCount}).`
      );
    }

    const hasNewGameText = inspection.newGameButtonLabel.toLowerCase().includes('nowa gra');
    if (
      !inspection.hasNewGameButton ||
      !inspection.newGameButtonVisible ||
      !hasNewGameText
    ) {
      collectedErrors.push(
        `Brak widocznego przycisku „Nowa gra” w Menu startowym (exists=${inspection.hasNewGameButton}, visible=${inspection.newGameButtonVisible}, label="${inspection.newGameButtonLabel}").`
      );
    }

    const normalizedLoadLabel = inspection.loadGameButtonLabel.toLowerCase();
    const hasLoadGameText =
      normalizedLoadLabel.includes('wczytaj grę') ||
      normalizedLoadLabel.includes('wczytaj zapis');
    if (
      !inspection.hasLoadGameButton ||
      !inspection.loadGameButtonVisible ||
      !hasLoadGameText
    ) {
      collectedErrors.push(
        `Brak widocznego przycisku „Wczytaj grę” w Menu startowym (exists=${inspection.hasLoadGameButton}, visible=${inspection.loadGameButtonVisible}, label="${inspection.loadGameButtonLabel}").`
      );
    }

    smokeWindow.destroy();

    if (collectedErrors.length > 0) {
      finalize(
        1,
        `[SMOKE-TEST BŁĄD] Wykryto błędy uruchomieniowe (${collectedErrors.length}):`
      );
      return;
    }

    finalize(
      0,
      `[SMOKE-TEST OK] #app=${inspection.appWidth}x${inspection.appHeight}px (dzieci: ${inspection.appChildCount}), menuBtns=["${inspection.newGameButtonLabel}", "${inspection.loadGameButtonLabel}"], błędy=0.`
    );
  } catch (error: unknown) {
    clearTimeout(timeoutHandle);
    const message = error instanceof Error ? error.stack ?? error.message : String(error);
    collectedErrors.push(`Wyjątek procesu głównego podczas smoke-testu: ${message}`);
    finalize(1, '[SMOKE-TEST BŁĄD] Niepowodzenie ładowania zbudowanej aplikacji.');
  }
}

void app.whenReady().then(() => {
  registerIpcHandlers();

  if (isSmokeTestMode) {
    void runSmokeTest();
    return;
  }

  createMainWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createMainWindow();
    }
  });
});

app.on('window-all-closed', () => {
  if (isSmokeTestMode) {
    return;
  }
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
