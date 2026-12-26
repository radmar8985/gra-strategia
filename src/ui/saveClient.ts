import {
  applySlotDeleteToFile,
  applySlotWriteToFile,
  createEmptySaveSlotsFile,
  migrateOrValidateSaveSlotsFile,
} from '../core/saveSlots';
import { SaveSlotId, SaveSlotsFileData, SaveSlotWritePayload } from '../core/types';

let fallbackMemorySlotsFile: SaveSlotsFileData = createEmptySaveSlotsFile();
let pendingOperationChain: Promise<SaveSlotsFileData> = Promise.resolve(
  fallbackMemorySlotsFile
);

export function isDesktopDevMode(): boolean {
  if (window.gameApi !== undefined) {
    return window.gameApi.isDev;
  }
  return import.meta.env.DEV;
}

export async function loadSaveSlotsFile(): Promise<SaveSlotsFileData> {
  await pendingOperationChain.catch(() => undefined);

  if (window.gameApi === undefined) {
    return fallbackMemorySlotsFile;
  }

  const loaded = await window.gameApi.loadSlots();
  const validated = migrateOrValidateSaveSlotsFile(loaded).data;
  fallbackMemorySlotsFile = validated;
  return validated;
}

export function enqueueSaveSlotWrite(
  payload: SaveSlotWritePayload
): Promise<SaveSlotsFileData> {
  fallbackMemorySlotsFile = applySlotWriteToFile(fallbackMemorySlotsFile, payload);

  if (window.gameApi === undefined) {
    return Promise.resolve(fallbackMemorySlotsFile);
  }

  const api = window.gameApi;
  pendingOperationChain = pendingOperationChain
    .catch(() => fallbackMemorySlotsFile)
    .then(async () => {
      const persisted = await api.saveSlot(payload);
      const validated = migrateOrValidateSaveSlotsFile(persisted).data;
      fallbackMemorySlotsFile = validated;
      return validated;
    });

  return pendingOperationChain;
}

export function enqueueSaveSlotDelete(slotId: SaveSlotId): Promise<SaveSlotsFileData> {
  fallbackMemorySlotsFile = applySlotDeleteToFile(fallbackMemorySlotsFile, slotId);

  if (window.gameApi === undefined) {
    return Promise.resolve(fallbackMemorySlotsFile);
  }

  const api = window.gameApi;
  pendingOperationChain = pendingOperationChain
    .catch(() => fallbackMemorySlotsFile)
    .then(async () => {
      const persisted = await api.deleteSlot(slotId);
      const validated = migrateOrValidateSaveSlotsFile(persisted).data;
      fallbackMemorySlotsFile = validated;
      return validated;
    });

  return pendingOperationChain;
}

export function enqueueResetAllSaves(): Promise<SaveSlotsFileData> {
  fallbackMemorySlotsFile = createEmptySaveSlotsFile();

  if (window.gameApi === undefined) {
    return Promise.resolve(fallbackMemorySlotsFile);
  }

  const api = window.gameApi;
  pendingOperationChain = pendingOperationChain
    .catch(() => fallbackMemorySlotsFile)
    .then(async () => {
      const persisted = await api.resetAllSaves();
      const validated = migrateOrValidateSaveSlotsFile(persisted).data;
      fallbackMemorySlotsFile = validated;
      return validated;
    });

  return pendingOperationChain;
}

export async function requestAppQuit(): Promise<void> {
  await pendingOperationChain.catch(() => undefined);
  if (window.gameApi !== undefined) {
    await window.gameApi.quitApp();
  }
}
