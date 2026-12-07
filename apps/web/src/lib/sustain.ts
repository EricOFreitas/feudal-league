/**
 * Calculadora de sustentação (docs/TREINO.md §6, item 5): quantos aldeões em cada recurso mantêm os edifícios
 * produzindo sem parar. Puro, só no cliente.
 *
 * Custos e tempos de treino: dados do jogo (tabela pública do aoe2techtree, conferida em 07/12/2026), unidades comuns,
 * sem bônus de civilização. As taxas de coleta são aproximações minhas já com caminhada, por aldeão e por minuto, com
 * as melhorias econômicas típicas de cada idade; o jogador pode trocar pelos números dele.
 */
export const SUSTAIN_AGES = ['feudal', 'castle', 'imperial'] as const;
export type SustainAge = (typeof SUSTAIN_AGES)[number];
export type Cost = { f?: number; w?: number; g?: number };
/** `s`: tempo de treino em segundos de jogo; pode mudar com a idade (a linha melhora). */
export type SustainUnit = { key: string; from: SustainAge; cost: Cost; s: number | Record<SustainAge, number> };

export const SUSTAIN_UNITS: SustainUnit[] = [
  { key: 'villager', from: 'feudal', cost: { f: 50 }, s: 25 },
  { key: 'militia', from: 'feudal', cost: { f: 50, g: 20 }, s: 21 },
  { key: 'spear', from: 'feudal', cost: { f: 35, w: 25 }, s: 22 },
  { key: 'archer', from: 'feudal', cost: { w: 25, g: 45 }, s: { feudal: 35, castle: 27, imperial: 27 } },
  { key: 'skirm', from: 'feudal', cost: { f: 25, w: 35 }, s: { feudal: 26, castle: 22, imperial: 22 } },
  { key: 'scout', from: 'feudal', cost: { f: 80 }, s: 30 },
  { key: 'knight', from: 'castle', cost: { f: 60, g: 75 }, s: 30 },
  { key: 'camel', from: 'castle', cost: { f: 55, g: 60 }, s: 22 },
  { key: 'cavArcher', from: 'castle', cost: { w: 40, g: 60 }, s: { feudal: 37, castle: 37, imperial: 27 } },
  { key: 'monk', from: 'castle', cost: { g: 100 }, s: 51 },
  { key: 'ram', from: 'castle', cost: { w: 160, g: 75 }, s: 36 },
  { key: 'mangonel', from: 'castle', cost: { w: 160, g: 135 }, s: 46 },
  { key: 'scorpion', from: 'castle', cost: { w: 75, g: 75 }, s: 30 },
  { key: 'trebuchet', from: 'imperial', cost: { w: 200, g: 200 }, s: 50 },
];

export type Rates = { f: number; w: number; g: number };
/** Coleta por aldeão por minuto (fazenda, madeira, ouro), já com caminhada. */
export const DEFAULT_RATES: Record<SustainAge, Rates> = {
  feudal: { f: 18, w: 24, g: 23 },
  castle: { f: 20, w: 28, g: 27 },
  imperial: { f: 23, w: 31, g: 27 },
};
/** Comida de uma fazenda (60 de madeira) com a melhoria de moinho da idade: Arreio, Arado Pesado, Rotação de Culturas. */
export const FARM_FOOD: Record<SustainAge, number> = { feudal: 250, castle: 375, imperial: 550 };
export const FARM_WOOD = 60;

const ageIdx = (a: SustainAge) => SUSTAIN_AGES.indexOf(a);
export const unitsOf = (age: SustainAge) => SUSTAIN_UNITS.filter((u) => ageIdx(u.from) <= ageIdx(age));
export const trainS = (u: SustainUnit, age: SustainAge) => (typeof u.s === 'number' ? u.s : u.s[age]);

export type Sustain = {
  /** Gasto por minuto de jogo. `reseed` é a madeira das fazendas, já somada em `w`. */
  need: { f: number; w: number; g: number; reseed: number };
  /** Aldeões necessários (fração; arredonde pra cima). */
  vils: { f: number; w: number; g: number };
  total: number;
};

/** `counts`: edifícios produzindo aquela unidade sem parar (chave da unidade → quantidade). */
export function sustain(age: SustainAge, counts: Record<string, number>, rates: Rates): Sustain {
  const need = { f: 0, w: 0, g: 0, reseed: 0 };
  for (const u of unitsOf(age)) {
    const n = counts[u.key] ?? 0;
    if (n <= 0) continue;
    const perMin = (n * 60) / trainS(u, age);
    need.f += perMin * (u.cost.f ?? 0);
    need.w += perMin * (u.cost.w ?? 0);
    need.g += perMin * (u.cost.g ?? 0);
  }
  need.reseed = (need.f / FARM_FOOD[age]) * FARM_WOOD;
  need.w += need.reseed;
  const per = (x: number, r: number) => (r > 0 ? x / r : 0);
  const vils = { f: per(need.f, rates.f), w: per(need.w, rates.w), g: per(need.g, rates.g) };
  return { need, vils, total: Math.ceil(vils.f) + Math.ceil(vils.w) + Math.ceil(vils.g) };
}
