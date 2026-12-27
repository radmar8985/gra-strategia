export interface EconomyConstants {
  readonly baseRestStopHealCost: number;
  readonly restStopHealPerFloorStepCost: number;
  readonly restStopHealPerArmyUnitCost: number;
  readonly restStopPurchaseStepCost: number;
  readonly restStopSameUnitStepCost: number;
  readonly restStopElfExtraStackStepCost: number;
  readonly deathGoldRetentionRatio: number;
  readonly evacuationGoldRetentionRatio: number;
  readonly victoryGoldMultiplier: number;
}

export const ECONOMY_CONSTANTS: EconomyConstants = {
  baseRestStopHealCost: 25,
  restStopHealPerFloorStepCost: 15,
  restStopHealPerArmyUnitCost: 4,
  restStopPurchaseStepCost: 15,
  restStopSameUnitStepCost: 4,
  restStopElfExtraStackStepCost: 8,
  deathGoldRetentionRatio: 0.3,
  evacuationGoldRetentionRatio: 1.0,
  victoryGoldMultiplier: 1.5,
};
