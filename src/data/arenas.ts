import { FloorBalanceSpec } from '../core/types';

export interface ArenaScalingConstants {
  readonly enemyHeroStatMultiplierPerArenaStep: number;
  readonly enemyStackCountBonusPerArenaStep: number;
  readonly goldRewardMultiplierPerArenaStep: number;
}

export const ARENA_SCALING_CONSTANTS: ArenaScalingConstants = {
  enemyHeroStatMultiplierPerArenaStep: 1.0,
  enemyStackCountBonusPerArenaStep: 1,
  goldRewardMultiplierPerArenaStep: 0.5,
};

export const ARENA_1_FLOORS: readonly [FloorBalanceSpec, FloorBalanceSpec, FloorBalanceSpec] = [
  {
    floorNumber: 1,
    goldPileCount: 2,
    goldPerPile: 16,
    spawnerCount: 2,
    unitsPerSpawner: 1,
    regularEnemies: [
      {
        id: 'enemy_1a',
        label: 'Wróg 1A',
        isBoss: false,
        isFinalBoss: false,
        hero: {
          name: 'Władca',
          code: 'B',
          hp: 48,
          dmg: 5,
          speed: 2,
          range: 1,
          auraDmgBonus: 0,
        },
        units: [{ unitType: 'dwarf', count: 1 }],
        goldReward: 22,
      },
      {
        id: 'enemy_1b',
        label: 'Wróg 1B',
        isBoss: false,
        isFinalBoss: false,
        hero: {
          name: 'Władca',
          code: 'B',
          hp: 54,
          dmg: 6,
          speed: 2,
          range: 1,
          auraDmgBonus: 0,
        },
        units: [
          { unitType: 'elf', count: 1 },
          { unitType: 'dwarf', count: 1 },
        ],
        goldReward: 26,
      },
    ],
    boss: {
      id: 'miniboss_1',
      label: 'Miniboss Piętra 1',
      isBoss: true,
      isFinalBoss: false,
      hero: {
        name: 'Dowódca',
        code: 'B',
        hp: 85,
        dmg: 8,
        speed: 2,
        range: 1,
        auraDmgBonus: 0,
      },
      units: [
        { unitType: 'dwarf', count: 2 },
        { unitType: 'elf', count: 1 },
      ],
      goldReward: 46,
    },
  },
  {
    floorNumber: 2,
    goldPileCount: 2,
    goldPerPile: 18,
    spawnerCount: 2,
    unitsPerSpawner: 1,
    regularEnemies: [
      {
        id: 'enemy_2a',
        label: 'Wróg 2A',
        isBoss: false,
        isFinalBoss: false,
        hero: {
          name: 'Władca',
          code: 'B',
          hp: 70,
          dmg: 7,
          speed: 2,
          range: 1,
          auraDmgBonus: 0,
        },
        units: [
          { unitType: 'dwarf', count: 2 },
          { unitType: 'assassin', count: 1 },
        ],
        goldReward: 28,
      },
      {
        id: 'enemy_2b',
        label: 'Wróg 2B',
        isBoss: false,
        isFinalBoss: false,
        hero: {
          name: 'Władca',
          code: 'B',
          hp: 75,
          dmg: 8,
          speed: 2,
          range: 1,
          auraDmgBonus: 0,
        },
        units: [
          { unitType: 'elf', count: 2 },
          { unitType: 'dwarf', count: 1 },
        ],
        goldReward: 32,
      },
    ],
    boss: {
      id: 'miniboss_2',
      label: 'Miniboss Piętra 2',
      isBoss: true,
      isFinalBoss: false,
      hero: {
        name: 'Generał',
        code: 'B',
        hp: 120,
        dmg: 11,
        speed: 2,
        range: 1,
        auraDmgBonus: 0,
      },
      units: [
        { unitType: 'dwarf', count: 2 },
        { unitType: 'elf', count: 2 },
        { unitType: 'assassin', count: 1 },
      ],
      goldReward: 54,
    },
  },
  {
    floorNumber: 3,
    goldPileCount: 2,
    goldPerPile: 20,
    spawnerCount: 2,
    unitsPerSpawner: 1,
    regularEnemies: [
      {
        id: 'enemy_3a',
        label: 'Wróg 3A',
        isBoss: false,
        isFinalBoss: false,
        hero: {
          name: 'Władca',
          code: 'B',
          hp: 94,
          dmg: 9,
          speed: 2,
          range: 1,
          auraDmgBonus: 0,
        },
        units: [
          { unitType: 'dwarf', count: 2 },
          { unitType: 'elf', count: 1 },
          { unitType: 'assassin', count: 1 },
        ],
        goldReward: 30,
      },
      {
        id: 'enemy_3b',
        label: 'Wróg 3B',
        isBoss: false,
        isFinalBoss: false,
        hero: {
          name: 'Władca',
          code: 'B',
          hp: 98,
          dmg: 10,
          speed: 2,
          range: 1,
          auraDmgBonus: 0,
        },
        units: [
          { unitType: 'dwarf', count: 2 },
          { unitType: 'assassin', count: 2 },
        ],
        goldReward: 32,
      },
    ],
    boss: {
      id: 'final_boss_3',
      label: 'Boss Ostateczny',
      isBoss: true,
      isFinalBoss: true,
      hero: {
        name: 'Arcywróg',
        code: 'B',
        hp: 195,
        dmg: 15,
        speed: 2,
        range: 2,
        auraDmgBonus: 0.15,
      },
      units: [
        { unitType: 'dwarf', count: 3 },
        { unitType: 'elf', count: 2 },
        { unitType: 'assassin', count: 2 },
      ],
      goldReward: 64,
    },
  },
];
