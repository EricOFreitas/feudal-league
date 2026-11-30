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
