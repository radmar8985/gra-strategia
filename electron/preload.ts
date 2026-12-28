import { contextBridge, ipcRenderer, IpcRendererEvent } from 'electron';

export type SaveHeroId = 'warlord' | 'bastion' | 'herbalist';
export type SaveUnitType = 'dwarf' | 'elf' | 'assassin';
export type SaveFloorNumber = 1 | 2 | 3;
export type SaveSlotId = 1 | 2 | 3;
export type SaveKind = 'auto' | 'manual';
export type ActiveRunViewKind = 'map' | 'intermission';
export type SavedMapTileKind =
  | 'terrain'
  | 'mountain'
  | 'start'
  | 'gold'
  | 'spawner'
  | 'enemy'
  | 'boss';

export interface BuildingLevels {
  readonly barracks: number;
  readonly tavern: number;
  readonly forge: number;
  readonly hospital: number;
}

export interface CastleSaveData {
  readonly vaultGold: number;
  readonly maxUnlockedArena: number;
  readonly selectedArena: number;
  readonly selectedHeroId: SaveHeroId;
  readonly buildings: BuildingLevels;
}

export interface SavedGridPosition {
  readonly x: number;
  readonly y: number;
}

export interface SavedEnemyUnitStackSpec {
  readonly unitType: SaveUnitType;
  readonly count: number;
}

export interface SavedEnemyHeroSpec {
  readonly name: string;
  readonly code: string;
  readonly hp: number;
  readonly dmg: number;
  readonly speed: number;
  readonly range: number;
  readonly auraDmgBonus: number;
}

export interface SavedEnemyEncounterSpec {
  readonly id: string;
  readonly label: string;
  readonly isBoss: boolean;
  readonly isFinalBoss: boolean;
  readonly hero: SavedEnemyHeroSpec;
  readonly units: readonly SavedEnemyUnitStackSpec[];
  readonly goldReward: number;
}

export interface SavedMapTile {
  readonly position: SavedGridPosition;
  readonly kind: SavedMapTileKind;
  readonly goldAmount: number | null;
  readonly spawnerUnitType: SaveUnitType | null;
  readonly spawnerCount: number | null;
  readonly encounter: SavedEnemyEncounterSpec | null;
}

export interface SavedRunUnitStack {
  readonly unitType: SaveUnitType;
  readonly count: number;
  readonly currentHp: number;
  readonly maxHp: number;
}

export interface SavedRunHeroState {
  readonly heroId: SaveHeroId;
  readonly currentHp: number;
  readonly maxHp: number;
}

export interface SavedFloorMapState {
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
}

export interface SavedIntermissionData {
  readonly floorNumberCompleted: 1 | 2;
  readonly nextFloorNumber: 2 | 3;
  readonly purchasesUsed: number;
  readonly purchaseLimit: number;
  readonly remainingPurchases: number;
  readonly healCost: number;
  readonly healedAtRestStop: boolean;
  readonly statusMessage: string;
}

export interface SavedActiveRunData {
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

export interface SaveSlotData {
  readonly id: SaveSlotId;
  readonly occupied: boolean;
  readonly updatedAt: string;
  readonly lastSaveKind: SaveKind;
  readonly meta: CastleSaveData;
  readonly activeRun: SavedActiveRunData | null;
}

export interface SaveSlotsFileData {
  readonly version: 2;
  readonly lastSlotId: SaveSlotId | null;
  readonly slots: readonly [SaveSlotData, SaveSlotData, SaveSlotData];
}

export interface SaveSlotWritePayload {
  readonly slotId: SaveSlotId;
  readonly saveKind: SaveKind;
  readonly meta: CastleSaveData;
  readonly activeRun: SavedActiveRunData | null;
  readonly preserveMetadata?: boolean;
}

export type UpdateStatusKind =
  | 'idle'
  | 'checking'
  | 'available'
  | 'not-available'
  | 'downloading'
  | 'downloaded'
  | 'error';

export type UpdateModeKind = 'setup' | 'portable';

export interface AppUpdateStatus {
  readonly status: UpdateStatusKind;
  readonly mode: UpdateModeKind;
  readonly currentVersion: string;
  readonly latestVersion: string | null;
  readonly percent: number | null;
}

export interface DesktopGameApi {
  readonly platform: string;
  readonly isDev: boolean;
  loadSlots(): Promise<SaveSlotsFileData>;
  saveSlot(payload: SaveSlotWritePayload): Promise<SaveSlotsFileData>;
  deleteSlot(slotId: SaveSlotId): Promise<SaveSlotsFileData>;
  resetAllSaves(): Promise<SaveSlotsFileData>;
  quitApp(): Promise<void>;
  getAppVersion(): Promise<string>;
  checkForUpdates(): Promise<void>;
  downloadUpdate(): Promise<void>;
  installUpdate(): Promise<void>;
  onUpdateStatus(callback: (status: AppUpdateStatus) => void): () => void;
  openReleasesPage(): Promise<void>;
}

const isDevFlag = ipcRenderer.sendSync('app:is-dev') === true;

const desktopGameApi: DesktopGameApi = {
  platform: process.platform,
  isDev: isDevFlag,
  loadSlots: (): Promise<SaveSlotsFileData> =>
    ipcRenderer.invoke('save:load-slots') as Promise<SaveSlotsFileData>,
  saveSlot: (payload: SaveSlotWritePayload): Promise<SaveSlotsFileData> =>
    ipcRenderer.invoke('save:write-slot', payload) as Promise<SaveSlotsFileData>,
  deleteSlot: (slotId: SaveSlotId): Promise<SaveSlotsFileData> =>
    ipcRenderer.invoke('save:delete-slot', slotId) as Promise<SaveSlotsFileData>,
  resetAllSaves: (): Promise<SaveSlotsFileData> =>
    ipcRenderer.invoke('save:reset-all') as Promise<SaveSlotsFileData>,
  quitApp: (): Promise<void> => ipcRenderer.invoke('app:quit') as Promise<void>,
  getAppVersion: (): Promise<string> =>
    ipcRenderer.invoke('app:get-version') as Promise<string>,
  checkForUpdates: (): Promise<void> =>
    ipcRenderer.invoke('update:check') as Promise<void>,
  downloadUpdate: (): Promise<void> =>
    ipcRenderer.invoke('update:download') as Promise<void>,
  installUpdate: (): Promise<void> =>
    ipcRenderer.invoke('update:install') as Promise<void>,
  onUpdateStatus: (callback: (status: AppUpdateStatus) => void): (() => void) => {
    const listener = (_event: IpcRendererEvent, status: AppUpdateStatus): void => {
      callback(status);
    };
    ipcRenderer.on('update:status', listener);
    void (ipcRenderer.invoke('update:get-status') as Promise<AppUpdateStatus>)
      .then((currentStatus) => {
        callback(currentStatus);
      })
      .catch(() => undefined);
    return () => {
      ipcRenderer.removeListener('update:status', listener);
    };
  },
  openReleasesPage: (): Promise<void> =>
    ipcRenderer.invoke('update:open-releases') as Promise<void>,
};

contextBridge.exposeInMainWorld('gameApi', desktopGameApi);
