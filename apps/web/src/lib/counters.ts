/**
 * Quiz de counter (docs/TREINO.md §6, item 3): o adversário aparece com uma composição e o jogador escolhe, contra o
 * relógio, a melhor resposta entre quatro. Tabela escrita à mão, só com confrontos de consenso; em cada pergunta as três
 * erradas foram escolhidas pra não haver outra resposta boa entre elas. Civilização e melhorias mudam o resultado na
 * partida: a página avisa. Nomes e explicações em messages/parts/counters.*.json.
 */
export const UNITS = [
  'scouts', 'spearmen', 'archers', 'skirms', 'maa',
  'knights', 'pikemen', 'crossbows', 'camels', 'lightCav', 'longswords', 'mangonels', 'monks', 'eagles', 'cavArchers', 'rams',
  'scorpions', 'elephants',
  'paladins', 'halbs', 'arbs', 'champions', 'hussars', 'eliteSkirms', 'handCannons', 'trebs', 'onagers', 'huskarls',
] as const;
export type Unit = (typeof UNITS)[number];
export const AGES = ['feudal', 'castle', 'imperial'] as const;
export type Age = (typeof AGES)[number];
export type CounterQuestion = { id: string; age: Age; enemy: Unit[]; answer: Unit; wrong: [Unit, Unit, Unit] };

const q = (id: string, age: Age, enemy: Unit[], answer: Unit, wrong: [Unit, Unit, Unit]): CounterQuestion => ({ id, age, enemy, answer, wrong });

export const COUNTER_QUESTIONS: CounterQuestion[] = [
  q('f1', 'feudal', ['scouts'], 'spearmen', ['archers', 'skirms', 'maa']),
  q('f2', 'feudal', ['archers'], 'skirms', ['spearmen', 'maa', 'archers']),
  q('f3', 'feudal', ['maa'], 'archers', ['spearmen', 'skirms', 'scouts']),
  q('f4', 'feudal', ['skirms'], 'scouts', ['archers', 'spearmen', 'skirms']),
  q('f5', 'feudal', ['skirms', 'spearmen'], 'maa', ['scouts', 'archers', 'skirms']),
  q('f6', 'feudal', ['archers', 'spearmen'], 'skirms', ['scouts', 'maa', 'archers']),
  q('c1', 'castle', ['knights'], 'pikemen', ['crossbows', 'skirms', 'lightCav']),
  q('c2', 'castle', ['knights'], 'camels', ['crossbows', 'longswords', 'lightCav']),
  q('c3', 'castle', ['crossbows'], 'skirms', ['pikemen', 'longswords', 'monks']),
  q('c4', 'castle', ['crossbows'], 'mangonels', ['pikemen', 'monks', 'camels']),
  q('c5', 'castle', ['camels'], 'crossbows', ['knights', 'lightCav', 'skirms']),
  q('c6', 'castle', ['pikemen'], 'crossbows', ['knights', 'camels', 'lightCav']),
  q('c7', 'castle', ['longswords'], 'crossbows', ['pikemen', 'skirms', 'lightCav']),
  q('c8', 'castle', ['mangonels'], 'knights', ['crossbows', 'pikemen', 'skirms']),
  q('c9', 'castle', ['monks'], 'lightCav', ['knights', 'pikemen', 'mangonels']),
  q('c10', 'castle', ['eagles'], 'longswords', ['crossbows', 'skirms', 'pikemen']),
  q('c11', 'castle', ['cavArchers'], 'skirms', ['pikemen', 'longswords', 'knights']),
  q('c12', 'castle', ['rams'], 'knights', ['crossbows', 'skirms', 'monks']),
  q('c13', 'castle', ['scorpions'], 'knights', ['pikemen', 'crossbows', 'skirms']),
  q('c14', 'castle', ['elephants'], 'pikemen', ['knights', 'skirms', 'lightCav']),
  q('c15', 'castle', ['lightCav'], 'pikemen', ['skirms', 'mangonels', 'monks']),
  q('i1', 'imperial', ['paladins'], 'halbs', ['arbs', 'champions', 'hussars']),
  q('i2', 'imperial', ['arbs'], 'eliteSkirms', ['halbs', 'champions', 'handCannons']),
  q('i3', 'imperial', ['champions'], 'handCannons', ['halbs', 'eliteSkirms', 'hussars']),
  q('i4', 'imperial', ['trebs'], 'hussars', ['arbs', 'halbs', 'eliteSkirms']),
  q('i5', 'imperial', ['hussars'], 'halbs', ['eliteSkirms', 'monks', 'trebs']),
  q('i6', 'imperial', ['eliteSkirms'], 'hussars', ['arbs', 'halbs', 'handCannons']),
  q('i7', 'imperial', ['halbs'], 'champions', ['paladins', 'hussars', 'camels']),
  q('i8', 'imperial', ['onagers'], 'paladins', ['arbs', 'halbs', 'eliteSkirms']),
  q('i9', 'imperial', ['huskarls'], 'champions', ['arbs', 'eliteSkirms', 'halbs']),
  q('i10', 'imperial', ['handCannons'], 'eliteSkirms', ['champions', 'halbs', 'monks']),
];
