/**
 * Passos das build orders pra página /build-orders e pra janela de treino que fica por cima do jogo.
 *
 * Um passo diz quantos aldeões existem quando fazer (`vils`), o tempo alvo no relógio do jogo (`at`, em segundos)
 * e o que fazer. Sem tempo, ele é estimado pelos aldeões: o TC faz um aldeão a cada 25 s de jogo, então o
 * n-ésimo aldeão (3 iniciais inclusos) sai em (n − 3) × 25 s se o TC nunca parar. A estimativa não sabe de
 * Loom nem de subida de era (o TC para 2:10 na Feudal e 2:40 nos Castelos); depois disso, o passo precisa de tempo.
 *
 * As BOs de referência continuam em build-orders.ts (marcos do conferidor); aqui ficam os passos pra seguir.
 * Puro: sem banco.
 */
import type { BuildOrder } from './build-orders';

export type BoStep = { vils: number | null; at: number | null; text: string };
export type TimelineStep = { at: number; vils: number | null; text: string; estimated: boolean };
export type BoTargets = { feudal: number | null; castle: number | null };

export const VILLAGER_S = 25;
export const estimateAt = (vils: number) => Math.max(0, (vils - 3) * VILLAGER_S);

/** Tempo de cada passo (explícito, estimado pelos aldeões ou herdado do anterior), sem voltar no tempo. */
export function timeline(steps: BoStep[]): TimelineStep[] {
  let prev = 0;
  return steps.map((s) => {
    const raw = s.at ?? (s.vils != null ? estimateAt(s.vils) : prev);
    const at = Math.max(prev, raw);
    prev = at;
    return { at, vils: s.vils, text: s.text, estimated: s.at == null };
  });
}

type Row = [vils: number | null, at: number | null, pt: string, en: string];
type Ref = { steps: Row[]; castle?: number };

const START: Row = [3, 0, 'Começo: aldeões sem parar no TC. 2 aldeões fazem 2 casas e vão pras ovelhas, o 3º já vai nas ovelhas. Batedor procura ovelhas.', 'Start: nonstop villagers from the TC. 2 villagers build 2 houses then go to sheep, the 3rd goes straight to sheep. Scout looks for sheep.'];
const SHEEP: Row = [4, 25, 'Aldeões 4 a 6: ovelhas (6 no total).', 'Villagers 4 to 6: sheep (6 in total).'];
const WOOD: Row = [7, 100, 'Aldeões 7 a 10: madeira. O 7º faz o acampamento de madeira. Mais uma casa.', 'Villagers 7 to 10: wood. The 7th builds the lumber camp. One more house.'];
const BOAR1: Row = [11, 200, 'Aldeão 11: atrai o javali pro TC.', 'Villager 11: lure the boar to the TC.'];
const BERRIES: Row = [12, 225, 'Aldeões 12 a 14: frutas. O 12º faz o moinho.', 'Villagers 12 to 14: berries. The 12th builds the mill.'];
const BOAR2: Row = [15, 300, 'Aldeão 15: atrai o 2º javali.', 'Villager 15: lure the 2nd boar.'];

const REF: Record<string, Ref> = {
  'scouts-22': {
    castle: 1160,
    steps: [
      START, SHEEP, WOOD, BOAR1, BERRIES, BOAR2,
      [16, 325, 'Aldeões 16 e 17: ovelhas/javali.', 'Villagers 16 and 17: sheep/boar.'],
      [18, 375, 'Aldeões 18 a 21: madeira. Casa quando faltar população.', 'Villagers 18 to 21: wood. A house when population runs short.'],
      [21, 500, 'Loom.', 'Loom.'],
      [21, 525, 'Clique pra Feudal com 22 de população (21 aldeões + batedor).', 'Click Feudal at 22 population (21 villagers + scout).'],
      [21, 575, 'Subindo: 2 aldeões da madeira fazem o quartel.', 'While advancing: 2 villagers from wood build the barracks.'],
      [21, 655, 'Feudal! Estábulo, Double-Bit Axe e scouts sem parar. Aldeões de novo no TC.', 'Feudal! Stable, Double-Bit Axe and nonstop scouts. Villagers again from the TC.'],
      [24, 760, 'Horse Collar. Aldeões novos vão pra fazendas.', 'Horse Collar. New villagers go to farms.'],
      [27, 900, 'Aldeões novos: fazendas e ouro (3 a 4 no ouro). TC nunca parado.', 'New villagers: farms and gold (3 to 4 on gold). Never let the TC idle.'],
      [32, 1000, 'Clique pra Castelos (30+ aldeões). Wheelbarrow depois.', 'Click Castle Age (30+ villagers). Wheelbarrow afterwards.'],
      [32, 1160, 'Castelos! Aldeões sem parar e o próximo plano.', 'Castle Age! Nonstop villagers and the next plan.'],
    ],
  },
  'archers-23': {
    castle: 1190,
    steps: [
      START, SHEEP, WOOD, BOAR1, BERRIES, BOAR2,
      [16, 325, 'Aldeões 16 e 17: ovelhas/javali.', 'Villagers 16 and 17: sheep/boar.'],
      [18, 375, 'Aldeões 18 e 19: madeira.', 'Villagers 18 and 19: wood.'],
      [20, 455, 'Aldeões 20 a 22: ouro. O 20º faz o acampamento de mineração.', 'Villagers 20 to 22: gold. The 20th builds the mining camp.'],
      [22, 530, 'Loom.', 'Loom.'],
      [22, 555, 'Clique pra Feudal com 23 de população.', 'Click Feudal at 23 population.'],
      [22, 605, 'Subindo: quartel.', 'While advancing: barracks.'],
      [22, 685, 'Feudal! 2 arquearias, Double-Bit Axe e arqueiros sem parar. Aldeões de novo no TC.', 'Feudal! 2 archery ranges, Double-Bit Axe and nonstop archers. Villagers again from the TC.'],
      [26, 840, 'Fletching. Aldeões novos: fazendas.', 'Fletching. New villagers: farms.'],
      [28, 920, 'Horse Collar. Mais aldeões no ouro e nas fazendas.', 'Horse Collar. More villagers on gold and farms.'],
      [32, 1030, 'Clique pra Castelos (30+ aldeões). Wheelbarrow depois.', 'Click Castle Age (30+ villagers). Wheelbarrow afterwards.'],
      [32, 1190, 'Castelos! Aldeões sem parar e o próximo plano.', 'Castle Age! Nonstop villagers and the next plan.'],
    ],
  },
  'maa-21': {
    steps: [
      START, SHEEP, WOOD, BOAR1, BERRIES,
      [15, 300, 'Aldeão 15: atrai o 2º javali. Um aldeão da madeira faz o quartel.', 'Villager 15: lure the 2nd boar. A villager from wood builds the barracks.'],
      [16, 330, 'Aldeões 16 a 19: ovelhas/javali e madeira.', 'Villagers 16 to 19: sheep/boar and wood.'],
      [19, 400, '3 milícias no quartel antes de subir.', '3 militia from the barracks before advancing.'],
      [20, 480, 'Loom.', 'Loom.'],
      [20, 505, 'Clique pra Feudal com 21 de população.', 'Click Feudal at 21 population.'],
      [20, 635, 'Feudal! Man-at-Arms. Aldeões de novo no TC.', 'Feudal! Man-at-Arms. Villagers again from the TC.'],
      [21, 660, 'Arquearia e acampamento de mineração.', 'Archery range and mining camp.'],
      [22, 690, 'Double-Bit Axe.', 'Double-Bit Axe.'],
      [23, 720, '2ª arquearia e arqueiros sem parar.', '2nd archery range and nonstop archers.'],
    ],
  },
  'fc-28': {
    steps: [
      START, SHEEP, WOOD, BOAR1, BERRIES, BOAR2,
      [16, 325, 'Aldeões 16 a 19: ovelhas/javali e depois fazendas.', 'Villagers 16 to 19: sheep/boar, then farms.'],
      [20, 425, 'Aldeões 20 a 24: madeira.', 'Villagers 20 to 24: wood.'],
      [25, 550, 'Aldeões 25 a 27: ouro. O 25º faz o acampamento de mineração.', 'Villagers 25 to 27: gold. The 25th builds the mining camp.'],
      [27, 660, 'Loom.', 'Loom.'],
      [27, 690, 'Clique pra Feudal com 28 de população.', 'Click Feudal at 28 population.'],
      [27, 820, 'Feudal! Mercado e ferreiro com aldeões da madeira.', 'Feudal! Market and blacksmith with villagers from wood.'],
      [28, 860, 'Double-Bit Axe e Horse Collar.', 'Double-Bit Axe and Horse Collar.'],
      [28, 920, 'Clique pra Castelos assim que tiver os recursos.', 'Click Castle Age as soon as you have the resources.'],
      [28, 1080, 'Castelos! 2 TCs novos e Wheelbarrow.', 'Castle Age! 2 new TCs and Wheelbarrow.'],
    ],
  },
  'drush-fc': {
    steps: [
      START, SHEEP, WOOD,
      [10, 175, 'Um aldeão da madeira faz o quartel.', 'A villager from wood builds the barracks.'],
      BOAR1, BERRIES,
      [13, 300, '3 milícias e vá atrapalhar o adversário.', '3 militia, go disrupt the opponent.'],
      BOAR2,
      [16, 325, 'Resto: madeira, fazendas e 3 no ouro.', 'The rest: wood, farms and 3 on gold.'],
      [27, 680, 'Loom.', 'Loom.'],
      [27, 710, 'Clique pra Feudal com 28 de população.', 'Click Feudal at 28 population.'],
      [27, 840, 'Feudal! Mercado e ferreiro.', 'Feudal! Market and blacksmith.'],
      [28, 940, 'Clique pra Castelos.', 'Click Castle Age.'],
      [28, 1100, 'Castelos! TCs novos e Wheelbarrow.', 'Castle Age! New TCs and Wheelbarrow.'],
    ],
  },
};

export function referenceSteps(id: string, lang: 'pt' | 'en'): BoStep[] {
  return (REF[id]?.steps ?? []).map(([vils, at, pt, en]) => ({ vils, at, text: lang === 'en' ? en : pt }));
}

/** Chegada à Feudal e aos Castelos: dos marcos do conferidor, ou do fim dos passos quando a BO segue até os Castelos. */
export function referenceTargets(bo: BuildOrder): BoTargets {
  const age = (name: string) => bo.checkpoints.find((c) => c.kind === 'age' && c.name === name)?.targetS ?? null;
  return { feudal: age('feudal'), castle: age('castle') ?? REF[bo.id]?.castle ?? null };
}
