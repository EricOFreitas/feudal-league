/**
 * Números do jogo usados pelo simulador de economia da Idade das Trevas (docs/TREINO.md §6, item 4): custos, tempos e
 * tipos. O mundo (aldeões, recursos, construções) fica em eco-world.ts.
 */
export const TASKS = ['sheep', 'boar', 'berries', 'farm', 'wood', 'gold', 'stone'] as const;
export type Task = (typeof TASKS)[number];
export const BUILDINGS = ['house', 'lumberCamp', 'mill', 'miningCamp', 'barracks', 'farm'] as const;
export type Building = (typeof BUILDINGS)[number];
export type QueueItem = 'vil' | 'loom' | 'feudal';

export const VIL_COST = 50;
export const VIL_S = 25;
export const LOOM_COST = 50;
export const LOOM_S = 25;
export const FEUDAL_COST = 500;
export const BOAR_FOOD = 340;
export const QUEUE_MAX = 15;
export const HOUSE_POP = 5;
/** Madeira e tempo de construção (um aldeão). */
export const BUILD: Record<Building, { wood: number; s: number }> = {
  house: { wood: 25, s: 25 },
  lumberCamp: { wood: 100, s: 35 },
  mill: { wood: 100, s: 35 },
  miningCamp: { wood: 100, s: 35 },
  barracks: { wood: 175, s: 50 },
  farm: { wood: 60, s: 15 },
};

/** Clique mais cedo possível com `vils` aldeões: Centro sem parar um segundo, com ou sem Tear. */
export const idealClick = (vils: number, loom: boolean) => Math.max(0, vils - 3) * VIL_S + (loom ? LOOM_S : 0);
