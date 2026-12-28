export interface EconomyConstants {
  readonly baseRestStopHealCost: number;
  readonly restStopHealPerFloorStepCost: number;
  readonly restStopHealPerArmyUnitCost: number;
  readonly restStopPurchaseStepCost: number;
  readonly restStopSameUnitStepCost: number;
  readonly deathGoldRetentionRatio: number;
  readonly evacuationGoldRetentionRatio: number;
  readonly victoryGoldMultiplier: number;
}

export const ECONOMY_CONSTANTS: EconomyConstants = {
  baseRestStopHealCost: 25,
  restStopHealPerFloorStepCost: 15,
  restStopHealPerArmyUnitCost: 4,
  restStopPurchaseStepCost: 10,
  restStopSameUnitStepCost: 4,
  deathGoldRetentionRatio: 0.3,
  evacuationGoldRetentionRatio: 1.0,
  victoryGoldMultiplier: 1.5,
};
