/**
 * Quiz de leitura de jogo (docs/TREINO.md §6, item 2): cada pergunta sai de uma partida real já lida pelo analyzer
 * (match_metrics.events). Mostra o que o jogador fez até 1 min depois de chegar à Feudal e pergunta o que ele fez nos
 * 5 min seguintes (até o clique da subida pra Castelos, quando ele vem sem exército em até 8 min). A resposta vem da própria gravação, sem IA. A pergunta não leva nick nem id da partida.
 *
 * Medido em 07/12/2026 com 31 partidas RM 1v1 (62 linhas do tempo): 11 subidas rápidas, 9 batedores, 6 lanceiros,
 * 6 arqueiros, 5 milícia, 3 escaramuçadores; Mercado + Ferraria na chegada à Feudal quase sempre é subida rápida.
 */
import { civName } from '@aoe2/aoe-api';
import { db, matchMembers, matchMetrics, matches } from '@aoe2/db';
import { and, eq, gt, isNotNull, sql } from 'drizzle-orm';
import type { ParseEvent } from './analyzer';

export const READ_ANSWERS = ['scouts', 'archers', 'skirms', 'militia', 'spears', 'towers', 'fc', 'eco'] as const;
export type ReadAnswer = (typeof READ_ANSWERS)[number];

/** Linha da lista: construção ou pesquisa com a hora, ou unidade somada (hora da primeira). */
export type ReadItem = { t: number; k: 'b' | 'r' | 'q'; n: string; a: number };
export type ReadQuestion = {
  id: string;
  mapName: string;
  civ: string;
  /** Chegada à Feudal (s de jogo) e aldeões no clique da subida. */
  feudalS: number;
  feudalVils: number | null;
  /** A pergunta mostra até `cutS` e pergunta sobre (cutS, endS]. */
  cutS: number;
  endS: number;
  seen: ReadItem[];
  after: ReadItem[];
  castleClickS: number | null;
  answer: ReadAnswer;
};

/** Segundos de jogo depois da chegada à Feudal em que a pergunta para, e tamanho da janela da resposta. */
export const READ_CUT_AFTER_FEUDAL_S = 60;
export const READ_WINDOW_S = 300;
/** Subida pra Castelos clicada até este tempo depois do corte, sem exército antes, conta como subida sem exército. */
const FC_MAX_S = 480;
/** Até quantas unidades militares na janela ainda conta como "sem exército" (lanceiro avulso, batedor inicial). */
const FEW_UNITS = 3;
const MIN_TOP = 3;
const TOP_RATIO = 1.5;
/** Limite de eventos do analyzer (apps/analyzer/main.py): linha do tempo cheia pode ter sido cortada. */
const EVENTS_MAX = 200;
const SAME_BUILDING_S = 45;

const SHOWN_BUILDINGS = new Set([
  'Barracks', 'Archery Range', 'Stable', 'Siege Workshop', 'Blacksmith', 'Market', 'Watch Tower', 'Monastery', 'Dock',
  'Town Center', 'Castle', 'University', 'Outpost', 'Donjon',
]);
const HIDDEN_RESEARCH = new Set(['Feudal Age', 'Loom']);
const FAMILY: Record<string, ReadAnswer> = {
  'Scout Cavalry': 'scouts', Archer: 'archers', Skirmisher: 'skirms', Militia: 'militia', 'Man-at-Arms': 'militia', Spearman: 'spears',
};

function listOf(events: ParseEvent[], from: number, to: number): ReadItem[] {
  const units = new Map<string, ReadItem>();
  const out: ReadItem[] = [];
  for (const e of events) {
    if (e.t <= from || e.t > to) continue;
    if (e.k === 'q') {
      const u = units.get(e.n);
      if (u) u.a += e.a; else { const it = { t: e.t, k: e.k, n: e.n, a: e.a }; units.set(e.n, it); out.push(it); }
    } else if (e.k === 'b' ? SHOWN_BUILDINGS.has(e.n) : !HIDDEN_RESEARCH.has(e.n)) {
      // mesma construção colocada de novo em seguida = fundação reposicionada: fica só a última
      let prev: ReadItem | undefined;
      for (const x of out) if (x.k === 'b' && x.n === e.n) prev = x;
      if (e.k === 'b' && prev && e.t - prev.t <= SAME_BUILDING_S) prev.t = e.t; else out.push({ t: e.t, k: e.k, n: e.n, a: 1 });
    }
  }
  return out.sort((a, b) => a.t - b.t);
}

/**
 * Monta a pergunta de uma linha do tempo, ou null quando ela não serve: sem Feudal, partida que acabou antes da janela,
 * mapa nômade (Centro da Cidade construído no começo), linha do tempo cortada, subida pra Castelos já clicada antes do
 * corte (a lista entregaria a resposta) ou exército sem um tipo dominante.
 */
export function readQuestion(row: { id: string; mapName: string; civ: string; feudalS: number | null; durationS: number | null; events: ParseEvent[] | null }): ReadQuestion | null {
  if (row.feudalS == null || !row.events || row.events.length === 0) return null;
  const events = [...row.events].sort((a, b) => a.t - b.t);
  const cutS = row.feudalS + READ_CUT_AFTER_FEUDAL_S;
  const lastT = events[events.length - 1]!.t;
  const click = events.find((e) => e.k === 'r' && e.n === 'Castle Age')?.t ?? null;
  const unitsUntil = (to: number) => events.reduce((n, e) => (e.k === 'q' && e.t > cutS && e.t <= to ? n + e.a : n), 0);
  // subida sem exército: o clique pode vir depois dos 5 min (Mercado e Ferraria cedo, clique aos 6 ou 7 min); a janela estica até ele
  const fc = click != null && click <= cutS + FC_MAX_S && unitsUntil(click) <= FEW_UNITS;
  const endS = fc ? Math.max(cutS + READ_WINDOW_S, click) : cutS + READ_WINDOW_S;
  const castleClickS = click != null && click <= endS ? click : null;
  if (events.some((e) => e.k === 'b' && e.n === 'Town Center' && e.t < 180)) return null;
  if (row.durationS != null && row.durationS < endS) return null;
  if (castleClickS != null && castleClickS <= cutS) return null;
  if (lastT < cutS && castleClickS == null) return null;
  if (events.length >= EVENTS_MAX && lastT < endS) return null;

  const fam = new Map<ReadAnswer, number>();
  let total = 0;
  let other = 0;
  let towers = 0;
  for (const e of events) {
    if (e.t <= cutS || e.t > endS) continue;
    if (e.k === 'b' && e.n === 'Watch Tower') towers++;
    if (e.k !== 'q') continue;
    total += e.a;
    const f = FAMILY[e.n];
    if (f) fam.set(f, (fam.get(f) ?? 0) + e.a); else other += e.a;
  }
  const ranked = [...fam.entries()].sort((a, b) => b[1] - a[1]);
  const [top, second] = [ranked[0], ranked[1]];
  let answer: ReadAnswer | null = null;
  if (fc) answer = towers >= 2 ? null : 'fc'; // torres e subida juntas: sem resposta única, a linha não vira pergunta
  else if (towers >= 2 && total <= FEW_UNITS) answer = 'towers';
  else if (total <= 1 && towers <= 1) answer = 'eco';
  else if (top && top[1] >= MIN_TOP && top[1] >= TOP_RATIO * Math.max(second?.[1] ?? 0, other)) answer = top[0];
  if (!answer) return null;

  const feudalClick = events.find((e) => e.k === 'r' && e.n === 'Feudal Age');
  return {
    id: row.id, mapName: row.mapName, civ: row.civ,
    feudalS: row.feudalS, feudalVils: feudalClick?.v ?? null, cutS, endS,
    seen: listOf(events, -1, cutS),
    after: listOf(events, cutS, endS),
    castleClickS, answer,
  };
}

const POOL_DAYS = 90;
const POOL_SAMPLE = 300;
const POOL_SIZE = 60;
const POOL_TTL_MS = 10 * 60 * 1000;
let pool: { at: number; value: Promise<ReadQuestion[]> } | null = null;

/**
 * Banco de perguntas da vez: sorteia linhas do tempo dos últimos 90 dias, monta as perguntas e limita cada resposta a
 * um quarto do total, pra uma resposta comum não dominar. Cache de 10 min: a página não consulta o banco a cada visita.
 */
export function readingQuizPool(): Promise<ReadQuestion[]> {
  if (pool && Date.now() - pool.at < POOL_TTL_MS) return pool.value;
  const value = queryPool();
  pool = { at: Date.now(), value };
  value.catch(() => { pool = null; });
  return value;
}

async function queryPool(): Promise<ReadQuestion[]> {
  const since = new Date(Date.now() - POOL_DAYS * 24 * 60 * 60 * 1000);
  const rows = await db
    .select({ mapName: matches.mapName, civId: matchMembers.civId, feudalS: matchMetrics.feudalS, durationS: matchMetrics.durationS, events: matchMetrics.events })
    .from(matchMetrics)
    .innerJoin(matches, eq(matches.id, matchMetrics.matchId))
    .innerJoin(matchMembers, and(eq(matchMembers.matchId, matchMetrics.matchId), eq(matchMembers.profileId, matchMetrics.profileId)))
    .where(and(eq(matchMetrics.status, 'ok'), isNotNull(matchMetrics.events), isNotNull(matchMetrics.feudalS), gt(matchMetrics.playedAt, since)))
    .orderBy(sql`random()`)
    .limit(POOL_SAMPLE);
  const cap = Math.ceil(POOL_SIZE / 4);
  const count = new Map<ReadAnswer, number>();
  const out: ReadQuestion[] = [];
  for (const r of rows) {
    if (out.length >= POOL_SIZE) break;
    const q = readQuestion({ id: `q${out.length + 1}`, mapName: r.mapName, civ: civName(r.civId), feudalS: r.feudalS, durationS: r.durationS, events: r.events });
    if (!q) continue;
    const n = count.get(q.answer) ?? 0;
    if (n >= cap) continue;
    count.set(q.answer, n + 1);
    out.push(q);
  }
  return out;
}
