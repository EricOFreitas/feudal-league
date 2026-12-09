/**
 * Tipo de mapa pros números de treino (decisão do Eric, 30/11/2026). Medido na divisão Lança (90 dias): em Arena e
 * Esconderijo a Idade dos Castelos sai 4 a 5 min antes e a primeira unidade militar 3 a 4 min depois que na Arábia;
 * misturar os dois tipos distorcia a comparação. Fora da separação (null): Nômade, Megarandom, água/híbridos, mapa
 * personalizado e qualquer nome desconhecido. Função pura; o SQL equivalente fica em mapKindIs.
 */
import { sql, type SQL } from 'drizzle-orm';
import type { PgColumn } from 'drizzle-orm/pg-core';

export type MapKind = 'open' | 'closed';
export const MAP_KINDS: MapKind[] = ['open', 'closed'];

/** Nomes normalizados (sem .rms/.rms2, minúsculas, só letras e números) como aparecem em matches.map_name. */
export const MAP_NAMES: Record<MapKind, readonly string[]> = {
  closed: ['arena', 'hideout', 'fortress', 'blackforest'],
  open: [
    'arabia', 'arabiandesert', 'goldenpit', 'atacama', 'socotra', 'steppe', 'cliffbound', 'enclosed', 'glade', 'goldrush',
    'kawasan', 'acclivity', 'lowland', 'highland', 'meadow', 'haboob', 'sandrift', 'eruption', 'karsts', 'africanclearing',
    'oasis', 'frigidlake', 'ghostlake', 'glacis', 'kilimanjaro', 'vulpine', 'pilgrims', 'serengeti', 'mongolia', 'valley',
    'runestones', 'dunesprings', 'goldenstream', 'sacredsprings', 'lombardia',
  ],
};

export const normalizeMapName = (name: string) => name.toLowerCase().replace(/\.rms2?$/, '').replace(/[^a-z0-9]/g, '');

const KIND_OF = new Map<string, MapKind>(MAP_KINDS.flatMap((k) => MAP_NAMES[k].map((n) => [n, k] as const)));

/** Aberto, fechado ou fora da comparação (null). */
export function mapKind(mapName: string | null | undefined): MapKind | null {
  return mapName ? KIND_OF.get(normalizeMapName(mapName)) ?? null : null;
}

/** Condição SQL "o mapa desta coluna é do tipo `kind`", com a mesma normalização de normalizeMapName. */
export function mapKindIs(column: PgColumn, kind: MapKind): SQL {
  return sql`regexp_replace(regexp_replace(lower(${column}), '\\.rms2?$', ''), '[^a-z0-9]', '', 'g') in ${[...MAP_NAMES[kind]]}`;
}

/**
 * O que é normal em cada mapa, pro prompt da análise com IA (em inglês, como o resto do prompt). Sem isso o modelo
 * cobra de um jogo de Migração o que vale na Arábia (2 ou 3 TCs logo na Castelo, exército terrestre cedo).
 */
const WATER_NOTE = 'water map: players are separated by sea. Docks, Fishing Ships and navy are a core part of the economy and of the fight, land armies need Transport Ships, and an early land rush is not possible. Fishing Ships replace part of the villager count, so fewer villagers than on a land map is expected.';
const MAP_NOTES: { maps: readonly string[]; note: string }[] = [
  { maps: ['migration'], note: 'water map where each player starts on a small island with few resources and the large central island holds most of them. Normal play is Docks and Fishing Ships early, then moving villagers by Transport Ship to the central island. Staying on a single Town Center for a long time is normal here: extra Town Centers usually come only after landing on the central island, so do NOT treat a late second TC as a mistake by itself. Judge instead when the player reached the central island and how the navy and the fishing economy went. An early land rush is not possible.' },
  { maps: ['islands', 'teamislands', 'northernisles', 'archipelago', 'pacificislands'], note: WATER_NOTE },
  { maps: ['nomad', 'landnomad'], note: 'nomad start: nobody has a Town Center at 0:00, villagers start scattered and each player builds the first TC wherever they choose. The first minutes are slower than on a standard map, so Dark Age and Feudal timings run later, and Docks with Fishing Ships are common.' },
  { maps: ['mediterranean', 'baltic', 'continental', 'fourlakes', 'scandinavia', 'niledelta'], note: 'hybrid map: land fight plus water worth contesting. Docks and Fishing Ships are a normal part of the economy and losing the water usually costs the game.' },
  { maps: ['michi'], note: 'teams are fully separated by forest until Imperial Age (Onagers or trebuchets cut through). No early aggression is possible: a pure boom with many Town Centers and a late first military unit is correct play.' },
  { maps: ['megarandom'], note: 'random layout that changes every game; resources, water and walls vary. Do not assume an Arabia-like start.' },
  { maps: MAP_NAMES.closed, note: 'closed map: bases start walled or easy to wall. Fast Castle and booming are standard, and a late first military unit is not a mistake by itself.' },
  { maps: MAP_NAMES.open, note: 'open land map: early aggression in Feudal Age is standard and walls are not given.' },
];
const NOTE_OF = new Map<string, string>(MAP_NOTES.flatMap((m) => m.maps.map((n) => [n, m.note] as const)));

/** Nota do mapa pro prompt; mapa sem nota devolve o aviso pra não assumir Arábia. */
export function mapNote(mapName: string | null | undefined): string {
  return (mapName && NOTE_OF.get(normalizeMapName(mapName)))
    || 'no notes for this map (custom or uncommon). Do not assume an Arabia-like layout; when a judgment depends on the map layout, say it is an inference.';
}
