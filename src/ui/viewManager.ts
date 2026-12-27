import { createRunEncounterBattleState } from '../core/battle';
import {
  addGoldToFloorRun,
  addOneOfEachUnitToFloorRun,
  applyBattleVictoryToFloorRun,
  createFloorRunState,
  createNextFloorRunState,
  healFloorRunArmy,
} from '../core/floorMap';
import {
  addVaultGoldInSave,
  applyRunSummaryToSave,
  createDefaultCastleSave,
  getTotalArmyUnitCount,
  normalizeCastleSave,
  selectArenaInSave,
  selectHeroInSave,
  unlockNextArenaInSave,
  upgradeBuildingInSave,
} from '../core/metaProgression';
import { buildRunSummary, createRestStopState } from '../core/runLoop';
import {
  applySlotDeleteToFile,
  applySlotWriteToFile,
  deserializeActiveRun,
  getSaveSlotById,
  serializeActiveRun,
} from '../core/saveSlots';
import {
  ActiveRunViewKind,
  BattleState,
  BuildingId,
  CastleSaveData,
  EnemyEncounterSpec,
  FloorRunState,
  HeroId,
  RestStopState,
  RunSummaryData,
  SaveKind,
  SaveSlotId,
  SaveSlotsFileData,
  SaveSlotWritePayload,
} from '../core/types';
import { BattleScreenController } from './battleHud';
import { CastleScreenController } from './castleScreen';
import { DevToolbarController } from './devToolbar';
import { MapScreenController } from './mapHud';
import { RestStopScreenController } from './restStopScreen';
import { RunSummaryScreenController } from './runSummaryScreen';
import {
  enqueueSaveSlotDelete,
  enqueueSaveSlotWrite,
  isDesktopDevMode,
  loadSaveSlotsFile,
  requestAppQuit,
} from './saveClient';
import { SaveToastController } from './saveToast';
import { StartMenuScreenController } from './startMenuScreen';

export interface ManagedScreenView {
  destroy(): void;
}

type ActiveScreenKind =
  | 'startMenu'
  | 'castle'
  | 'map'
  | 'battle'
  | 'restStop'
  | 'summary';

const DEV_RUN_GOLD_BONUS = 100;
const DEV_VAULT_GOLD_BONUS = 500;

export class GameViewManager {
  private readonly appRoot: HTMLElement;
  private readonly saveToast: SaveToastController;
  private readonly devToolbar: DevToolbarController | null = null;
  private activeView: ManagedScreenView | null = null;
  private activeScreenKind: ActiveScreenKind = 'startMenu';
  private slotsFile: SaveSlotsFileData;
  private activeSlotId: SaveSlotId = 1;
  private castleSave: CastleSaveData = createDefaultCastleSave();
  private floorRunState: FloorRunState | null = null;
  private restStopState: RestStopState | null = null;

  public constructor(appRoot: HTMLElement, initialSlotsFile: SaveSlotsFileData) {
    this.appRoot = appRoot;
    this.slotsFile = initialSlotsFile;
    this.saveToast = new SaveToastController(document.body);

    if (isDesktopDevMode()) {
      this.devToolbar = new DevToolbarController(document.body, {
        onWinBattle: () => {
          this.handleDevWinBattle();
        },
        onLoseBattle: () => {
          this.handleDevLoseBattle();
        },
        onHealArmy: () => {
          this.handleDevHealArmy();
        },
        onAddGold: () => {
          this.handleDevAddGold();
        },
        onAddUnits: () => {
          this.handleDevAddUnits();
        },
        onAddVaultGold: () => {
          this.handleDevAddVaultGold();
        },
        onUnlockNextArena: () => {
          this.handleDevUnlockNextArena();
        },
      });
    }

    this.mountStartMenuScreen();
  }

  private mountView(
    screenKind: ActiveScreenKind,
    factory: (container: HTMLElement) => ManagedScreenView
  ): void {
    if (this.activeView !== null) {
      this.activeView.destroy();
      this.activeView = null;
    }
    this.activeScreenKind = screenKind;
    this.appRoot.replaceChildren();
    this.activeView = factory(this.appRoot);
    this.syncDevToolbarContext();
  }

  private saveActiveSlot(
    saveKind: SaveKind,
    activeRunView: ActiveRunViewKind | null,
    showToast = true
  ): void {
    const activeRun =
      activeRunView !== null && this.floorRunState !== null
        ? serializeActiveRun(activeRunView, this.floorRunState, this.restStopState)
        : null;

    const payload: SaveSlotWritePayload = {
      slotId: this.activeSlotId,
      saveKind,
      meta: this.castleSave,
      activeRun,
    };

    this.slotsFile = applySlotWriteToFile(this.slotsFile, payload);
    void enqueueSaveSlotWrite(payload).then((persisted) => {
      this.slotsFile = persisted;
    });

    if (showToast) {
      this.saveToast.show(saveKind);
    }
  }

  private markSlotAsLastOpened(slotId: SaveSlotId): void {
    const slot = getSaveSlotById(this.slotsFile, slotId);
    if (!slot.occupied) {
      return;
    }

    const payload: SaveSlotWritePayload = {
      slotId,
      saveKind: slot.lastSaveKind,
      meta: slot.meta,
      activeRun: slot.activeRun,
      preserveMetadata: true,
    };

    this.slotsFile = applySlotWriteToFile(this.slotsFile, payload);
    void enqueueSaveSlotWrite(payload).then((persisted) => {
      this.slotsFile = persisted;
    });
  }

  private syncDevToolbarContext(): void {
    if (this.devToolbar === null) {
      return;
    }

    const isBattleActive =
      this.activeScreenKind === 'battle' &&
      this.activeView instanceof BattleScreenController &&
      this.activeView.isBattleActive();

    const canModifyRunState =
      this.floorRunState !== null &&
      (this.activeScreenKind === 'map' ||
        this.activeScreenKind === 'restStop' ||
        isBattleActive);

    const canModifyCastleState = this.activeScreenKind === 'castle';

    const floorLabel =
      this.floorRunState !== null
        ? `Slot ${this.activeSlotId} · Mapa (P${this.floorRunState.floorNumber})`
        : 'Mapa';

    const screenLabelByKind: Readonly<Record<ActiveScreenKind, string>> = {
      startMenu: 'Menu startowe',
      castle: `Slot ${this.activeSlotId} · Zamek`,
      map: floorLabel,
      battle: isBattleActive ? 'Walka' : 'Walka (koniec)',
      restStop: `Slot ${this.activeSlotId} · Przystanek`,
      summary: 'Podsumowanie',
    };

    this.devToolbar.updateContext({
      screenLabel: screenLabelByKind[this.activeScreenKind],
      canResolveBattle: isBattleActive,
      canModifyRunState,
      canModifyCastleState,
    });
  }

  private handleDevAddVaultGold(): void {
    if (this.activeScreenKind !== 'castle') {
      return;
    }
    this.castleSave = addVaultGoldInSave(this.castleSave, DEV_VAULT_GOLD_BONUS);
    this.saveActiveSlot('auto', null);
    if (this.activeView instanceof CastleScreenController) {
      this.activeView.setSaveData(this.castleSave);
    }
  }

  private handleDevUnlockNextArena(): void {
    if (this.activeScreenKind !== 'castle') {
      return;
    }
    this.castleSave = unlockNextArenaInSave(this.castleSave);
    this.saveActiveSlot('auto', null);
    if (this.activeView instanceof CastleScreenController) {
      this.activeView.setSaveData(this.castleSave);
    }
  }

  private handleDevWinBattle(): void {
    if (this.activeView instanceof BattleScreenController && this.activeView.isBattleActive()) {
      this.activeView.forceDevVictory();
    }
  }

  private handleDevLoseBattle(): void {
    if (this.activeView instanceof BattleScreenController && this.activeView.isBattleActive()) {
      this.activeView.forceDevDefeat();
    }
  }

  private handleDevHealArmy(): void {
    if (
      this.floorRunState === null ||
      this.activeScreenKind === 'startMenu' ||
      this.activeScreenKind === 'castle' ||
      this.activeScreenKind === 'summary'
    ) {
      return;
    }

    if (this.activeView instanceof BattleScreenController) {
      if (!this.activeView.isBattleActive()) {
        return;
      }
      this.floorRunState = healFloorRunArmy(this.floorRunState);
      this.activeView.healPlayerArmyInBattle();
      return;
    }

    this.floorRunState = healFloorRunArmy(this.floorRunState);

    if (this.activeView instanceof MapScreenController) {
      this.activeView.setFloorRunState(this.floorRunState);
      return;
    }

    if (this.activeView instanceof RestStopScreenController) {
      this.activeView.setFloorRunState(this.floorRunState);
    }
  }

  private handleDevAddGold(): void {
    if (
      this.floorRunState === null ||
      this.activeScreenKind === 'startMenu' ||
      this.activeScreenKind === 'castle' ||
      this.activeScreenKind === 'summary'
    ) {
      return;
    }

    if (this.activeView instanceof BattleScreenController && !this.activeView.isBattleActive()) {
      return;
    }

    this.floorRunState = addGoldToFloorRun(this.floorRunState, DEV_RUN_GOLD_BONUS);

    if (this.activeView instanceof MapScreenController) {
      this.activeView.setFloorRunState(this.floorRunState);
      return;
    }

    if (this.activeView instanceof RestStopScreenController) {
      this.activeView.setFloorRunState(this.floorRunState);
    }
  }

  private handleDevAddUnits(): void {
    if (
      this.floorRunState === null ||
      this.activeScreenKind === 'startMenu' ||
      this.activeScreenKind === 'castle' ||
      this.activeScreenKind === 'summary'
    ) {
      return;
    }

    if (this.activeView instanceof BattleScreenController) {
      if (!this.activeView.isBattleActive()) {
        return;
      }
      this.floorRunState = addOneOfEachUnitToFloorRun(this.floorRunState);
      this.activeView.reinforcePlayerArmyInBattle();
      return;
    }

    this.floorRunState = addOneOfEachUnitToFloorRun(this.floorRunState);

    if (this.activeView instanceof MapScreenController) {
      this.activeView.setFloorRunState(this.floorRunState);
      return;
    }

    if (this.activeView instanceof RestStopScreenController) {
      this.activeView.setFloorRunState(this.floorRunState);
    }
  }

  private mountStartMenuScreen(): void {
    this.floorRunState = null;
    this.restStopState = null;

    this.mountView(
      'startMenu',
      (container) =>
        new StartMenuScreenController(container, this.slotsFile, {
          onContinueSlot: (slotId: SaveSlotId) => {
            this.openOccupiedSlot(slotId);
          },
          onLoadSlot: (slotId: SaveSlotId) => {
            this.openOccupiedSlot(slotId);
          },
          onStartNewGameInSlot: (slotId: SaveSlotId) => {
            this.startFreshCampaignInSlot(slotId);
          },
          onDeleteSlot: (slotId: SaveSlotId) => {
            this.slotsFile = applySlotDeleteToFile(this.slotsFile, slotId);
            if (this.activeView instanceof StartMenuScreenController) {
              this.activeView.setSlotsFile(this.slotsFile);
            }
            void enqueueSaveSlotDelete(slotId).then((persisted) => {
              this.slotsFile = persisted;
              if (this.activeView instanceof StartMenuScreenController) {
                this.activeView.setSlotsFile(this.slotsFile);
              }
            });
          },
          onQuitApp: () => {
            void requestAppQuit();
          },
        })
    );

    void loadSaveSlotsFile().then((freshFile) => {
      this.slotsFile = freshFile;
      if (this.activeView instanceof StartMenuScreenController) {
        this.activeView.setSlotsFile(this.slotsFile);
      }
    });
  }

  private startFreshCampaignInSlot(slotId: SaveSlotId): void {
    this.activeSlotId = slotId;
    this.castleSave = createDefaultCastleSave();
    this.floorRunState = null;
    this.restStopState = null;
    this.saveActiveSlot('auto', null);
    this.mountCastleScreen();
  }

  private openOccupiedSlot(slotId: SaveSlotId): void {
    const slot = getSaveSlotById(this.slotsFile, slotId);
    if (!slot.occupied) {
      return;
    }

    this.activeSlotId = slotId;
    this.castleSave = normalizeCastleSave(slot.meta);
    this.markSlotAsLastOpened(slotId);

    if (slot.activeRun === null) {
      this.floorRunState = null;
      this.restStopState = null;
      this.mountCastleScreen();
      return;
    }

    const restored = deserializeActiveRun(slot.activeRun);
    this.floorRunState = restored.floorState;
    this.restStopState = restored.restStopState;

    if (restored.view === 'intermission' && restored.restStopState !== null) {
      this.mountRestStopScreenWithState(restored.restStopState);
      return;
    }

    this.mountMapScreen();
  }

  private mountCastleScreen(): void {
    this.floorRunState = null;
    this.restStopState = null;

    this.mountView(
      'castle',
      (container) =>
        new CastleScreenController(
          container,
          this.activeSlotId,
          this.castleSave,
          {
            onUpgradeBuilding: (buildingId: BuildingId) => {
              const result = upgradeBuildingInSave(this.castleSave, buildingId);
              if (!result.upgraded) {
                return;
              }
              this.castleSave = result.save;
              this.saveActiveSlot('auto', null);
              if (this.activeView instanceof CastleScreenController) {
                this.activeView.setSaveData(this.castleSave);
              }
            },
            onSelectHero: (heroId: HeroId) => {
              if (heroId === this.castleSave.selectedHeroId) {
                return;
              }
              const nextSave = selectHeroInSave(this.castleSave, heroId);
              if (nextSave.selectedHeroId === this.castleSave.selectedHeroId) {
                return;
              }
              this.castleSave = nextSave;
              this.saveActiveSlot('auto', null);
              if (this.activeView instanceof CastleScreenController) {
                this.activeView.setSaveData(this.castleSave);
              }
            },
            onSelectArena: (arenaNumber: number) => {
              const nextSave = selectArenaInSave(this.castleSave, arenaNumber);
              if (nextSave.selectedArena === this.castleSave.selectedArena) {
                return;
              }
              this.castleSave = nextSave;
              this.saveActiveSlot('auto', null);
              if (this.activeView instanceof CastleScreenController) {
                this.activeView.setSaveData(this.castleSave);
              }
            },
            onStartExpedition: () => {
              this.startExpeditionFromCastle();
            },
            onManualSave: () => {
              this.saveActiveSlot('manual', null);
            },
            onReturnToMainMenu: () => {
              this.mountStartMenuScreen();
            },
            onResetSaveConfirmed: () => {
              this.castleSave = createDefaultCastleSave();
              this.floorRunState = null;
              this.restStopState = null;
              this.saveActiveSlot('manual', null);
              if (this.activeView instanceof CastleScreenController) {
                this.activeView.setSaveData(this.castleSave);
              }
            },
            onQuitApp: () => {
              void requestAppQuit();
            },
          }
        )
    );
  }

  private startExpeditionFromCastle(): void {
    this.restStopState = null;
    this.floorRunState = createFloorRunState({
      arenaNumber: this.castleSave.selectedArena,
      floorNumber: 1,
      heroId: this.castleSave.selectedHeroId,
      buildingLevels: this.castleSave.buildings,
    });
    this.saveActiveSlot('auto', 'map');
    this.mountMapScreen();
  }

  private mountMapScreen(): void {
    const activeFloorState = this.floorRunState;
    if (activeFloorState === null) {
      this.mountCastleScreen();
      return;
    }

    this.mountView(
      'map',
      (container) =>
        new MapScreenController(container, this.activeSlotId, activeFloorState, {
          onStateChanged: (nextState: FloorRunState) => {
            this.floorRunState = nextState;
          },
          onEncounterTriggered: (
            nextState: FloorRunState,
            encounter: EnemyEncounterSpec
          ) => {
            this.floorRunState = nextState;
            this.mountBattleScreen(encounter);
          },
          onManualSave: (currentState: FloorRunState) => {
            this.floorRunState = currentState;
            this.saveActiveSlot('manual', 'map');
          },
          onReturnToMainMenu: () => {
            this.mountStartMenuScreen();
          },
        })
    );
  }

  private mountBattleScreen(encounter: EnemyEncounterSpec): void {
    const activeFloorState = this.floorRunState;
    if (activeFloorState === null) {
      this.mountCastleScreen();
      return;
    }

    const initialBattleState = createRunEncounterBattleState({
      hero: activeFloorState.hero,
      army: activeFloorState.army,
      encounter,
      arenaNumber: activeFloorState.arenaNumber,
      floorNumber: activeFloorState.floorNumber,
      tavernLevel: activeFloorState.buildingLevels.tavern,
      forgeLevel: activeFloorState.buildingLevels.forge,
    });

    this.mountView(
      'battle',
      (container) =>
        new BattleScreenController(container, {
          slotId: this.activeSlotId,
          initialBattleState,
          encounter,
          floorNumber: activeFloorState.floorNumber,
          onVictoryResolved: (finalBattleState: BattleState) => {
            if (this.floorRunState === null) {
              return null;
            }
            const resolution = applyBattleVictoryToFloorRun(
              this.floorRunState,
              finalBattleState,
              encounter
            );
            this.floorRunState = resolution.state;
            return resolution.hospitalReport;
          },
          onContinueAfterVictory: () => {
            if (this.floorRunState === null) {
              this.mountCastleScreen();
              return;
            }

            if (encounter.isFinalBoss) {
              this.finishRunAndShowSummary('victory', encounter.goldReward, null);
              return;
            }

            if (
              encounter.isBoss &&
              (this.floorRunState.floorNumber === 1 ||
                this.floorRunState.floorNumber === 2)
            ) {
              this.enterFreshRestStopAfterMiniboss(this.floorRunState.floorNumber);
              return;
            }

            this.saveActiveSlot('auto', 'map');
            this.mountMapScreen();
          },
          onDefeatConfirmed: () => {
            this.finishRunAndShowSummary('defeat', null, encounter.label);
          },
          onReturnToMainMenuConfirmed: () => {
            this.mountStartMenuScreen();
          },
          onBattleStateChanged: () => {
            this.syncDevToolbarContext();
          },
        })
    );
  }

  private enterFreshRestStopAfterMiniboss(completedFloor: 1 | 2): void {
    const activeFloorState = this.floorRunState;
    if (activeFloorState === null) {
      this.mountCastleScreen();
      return;
    }

    const freshRestStop = createRestStopState(
      completedFloor,
      activeFloorState.buildingLevels.barracks,
      activeFloorState.buildingLevels.hospital,
      getTotalArmyUnitCount(activeFloorState.army)
    );
    this.restStopState = freshRestStop;
    this.saveActiveSlot('auto', 'intermission');
    this.mountRestStopScreenWithState(freshRestStop);
  }

  private mountRestStopScreenWithState(activeRestStop: RestStopState): void {
    const activeFloorState = this.floorRunState;
    if (activeFloorState === null) {
      this.mountCastleScreen();
      return;
    }

    this.restStopState = activeRestStop;

    this.mountView(
      'restStop',
      (container) =>
        new RestStopScreenController(
          container,
          this.activeSlotId,
          activeFloorState,
          activeRestStop,
          this.castleSave.vaultGold,
          {
            onStateChanged: (nextFloorState: FloorRunState, nextRestStop: RestStopState) => {
              this.floorRunState = nextFloorState;
              this.restStopState = nextRestStop;
            },
            onProceedToNextFloor: (nextFloorNumber: 2 | 3) => {
              if (this.floorRunState === null) {
                this.mountCastleScreen();
                return;
              }
              this.restStopState = null;
              this.floorRunState = createNextFloorRunState(
                this.floorRunState,
                nextFloorNumber
              );
              this.saveActiveSlot('auto', 'map');
              this.mountMapScreen();
            },
            onEvacuateToCastle: () => {
              this.restStopState = null;
              this.finishRunAndShowSummary('evacuation', null, null);
            },
            onManualSave: () => {
              this.saveActiveSlot('manual', 'intermission');
            },
            onReturnToMainMenu: () => {
              this.mountStartMenuScreen();
            },
          }
        )
    );
  }

  private finishRunAndShowSummary(
    outcome: 'victory' | 'evacuation' | 'defeat',
    finalBossRewardGold: number | null,
    defeatEncounterLabel: string | null
  ): void {
    if (this.floorRunState === null) {
      this.mountCastleScreen();
      return;
    }

    const summary = buildRunSummary({
      outcome,
      floorState: this.floorRunState,
      vaultGoldBefore: this.castleSave.vaultGold,
      maxUnlockedArenaBefore: this.castleSave.maxUnlockedArena,
      finalBossRewardGold,
      defeatEncounterLabel,
    });

    this.castleSave = applyRunSummaryToSave(this.castleSave, summary);
    this.floorRunState = null;
    this.restStopState = null;
    this.saveActiveSlot('auto', null);
    this.mountRunSummaryScreen(summary);
  }

  private mountRunSummaryScreen(summary: RunSummaryData): void {
    this.mountView(
      'summary',
      (container) =>
        new RunSummaryScreenController(container, summary, {
          onReturnToCastle: () => {
            this.mountCastleScreen();
          },
        })
    );
  }
}
