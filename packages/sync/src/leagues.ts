/**
 * Regras de liga: divisões padrão, inscrição com checagem anti-smurf,
 * detecção de partidas entre membros e tabela de classificação.
 *
 * Pontuação por liga (points_win/points_loss; padrão 3/1, Global 3/0). Desempate: vitórias, confronto direto,
 * menos partidas, quem chegou primeiro à pontuação, rating de colocação, quem entrou antes. Ligas com
 * count_non_members contam ranqueada 1v1 de um membro contra não-membro com rating na faixa; com
 * auto_join_opponents o adversário é trazido pra liga. A Global é mensal: ver podium.ts.
 */
import { RM_1V1 } from '@aoe2/aoe-api';
import {
  db, divisions, leagueMatches, leagueMembers, leagues, leagueWebhooks, matchMembers, matches, playerRatings, players, seasons, tournaments,
  type Division, type League, type PlayerRating, type Season,
} from '@aoe2/db';
import { and, asc, desc, eq, gt, ilike, inArray, isNotNull, isNull, ne, or, sql } from 'drizzle-orm';
import { syncRatingsByProfileIds } from './players';

/** Padrão das ligas próprias; a Global usa 3/0. Use `leaguePoints(league)` em vez destas constantes. */
export const POINTS_WIN = 3;
export const POINTS_LOSS = 1;
export const leaguePoints = (l: Pick<League, 'pointsWin' | 'pointsLoss'> | null | undefined) => ({ win: l?.pointsWin ?? POINTS_WIN, loss: l?.pointsLoss ?? POINTS_LOSS });

/** Faixas padrão, medidas na ladder RM 1v1 em 29/10/2026 (46.882 ativos). */
export const DEFAULT_DIVISIONS: { nameKey: string; ratingMin: number; ratingMax: number | null }[] = [
  { nameKey: 'shield', ratingMin: 0, ratingMax: 899 },
  { nameKey: 'lance', ratingMin: 900, ratingMax: 1099 },
  { nameKey: 'banner', ratingMin: 1100, ratingMax: 1299 },
  { nameKey: 'tower', ratingMin: 1300, ratingMax: 1499 },
  { nameKey: 'castle', ratingMin: 1500, ratingMax: 1799 },
  { nameKey: 'crown', ratingMin: 1800, ratingMax: null },
];
export const DIVISION_KEYS = DEFAULT_DIVISIONS.map((d) => d.nameKey);

export const GLOBAL_SLUG = 'global';

/** Teto do auto-join: com a liga nesse tamanho, só entra quem pedir (botão Entrar ou reivindicar o perfil). */
export const AUTO_JOIN_MAX_MEMBERS = 5000;

/** Mínimo de partidas contadas no mês pra entrar no pódio da liga mensal. */
export const PODIUM_MIN_GAMES = 10;

const BRT_OFFSET_MS = 3 * 60 * 60 * 1000;

/** 1º do mês seguinte ao de `d`, 00:00 em Brasília (UTC-3, sem horário de verão). */
export function monthBoundaryAfter(d: Date): Date {
  const local = new Date(d.getTime() - BRT_OFFSET_MS);
  return new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth() + 1, 1) + BRT_OFFSET_MS);
}

/** Mês de uma temporada da liga mensal (o que termina em ends_at); null nas temporadas fechadas à mão. */
export function seasonMonth(s: Pick<Season, 'endsAt'>): { year: number; month: number } | null {
  if (!s.endsAt) return null;
  const local = new Date(s.endsAt.getTime() - BRT_OFFSET_MS - 1);
  return { year: local.getUTCFullYear(), month: local.getUTCMonth() + 1 };
}

/** Em que dia do mês estamos em Brasília, pra contagem da liga mensal. */
export function monthProgress(now = new Date()): { day: number; total: number } {
  const local = new Date(now.getTime() - BRT_OFFSET_MS);
  return { day: local.getUTCDate(), total: new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth() + 1, 0)).getUTCDate() };
}

/** Quais 1v1 contam numa liga. Contra não-membro vale sempre só ranqueada 1v1. */
export const MATCH_SCOPES = ['all', 'ranked', 'ranked_lobby', 'lobby'] as const;
export type MatchScope = (typeof MATCH_SCOPES)[number];

export type NewLeagueInput = {
  slug: string; name: string; description?: string | null; ownerUserId: number; matchScope: MatchScope; minGames: number;
  pointsWin?: number; pointsLoss?: number; countNonMembers?: boolean; autoJoinOpponents?: boolean;
  divisions: { nameKey?: string | null; name?: string | null; ratingMin: number; ratingMax: number | null }[];
};

export async function createLeague(input: NewLeagueInput) {
  return db.transaction(async (tx) => {
    const [l] = await tx.insert(leagues).values({
      slug: input.slug, name: input.name, description: input.description ?? null, ownerUserId: input.ownerUserId,
      matchScope: input.matchScope, minGames: input.minGames,
      pointsWin: input.pointsWin ?? POINTS_WIN, pointsLoss: input.pointsLoss ?? POINTS_LOSS,
      countNonMembers: input.countNonMembers ?? false, autoJoinOpponents: input.autoJoinOpponents ?? false,
    }).returning({ id: leagues.id });
    await tx.insert(seasons).values({ leagueId: l!.id, number: 1 });
    await tx.insert(divisions).values(input.divisions.map((d, i) => ({
      leagueId: l!.id, sort: i, nameKey: d.nameKey ?? null, name: d.name ?? null, ratingMin: d.ratingMin, ratingMax: d.ratingMax,
    })));
    return l!.id;
  });
}

export async function activeSeason(leagueId: number): Promise<Season | undefined> {
  return db.query.seasons.findFirst({ where: and(eq(seasons.leagueId, leagueId), isNull(seasons.endedAt)), orderBy: [desc(seasons.number)] });
}

/**
 * Fecha a temporada atual e abre a próxima, com os membros ativos recolocados (ver placementFor).
 * `at` fixa o instante da virada (liga mensal: a meia-noite do dia 1º, não a hora em que o worker passou).
 */
export async function startNewSeason(leagueId: number, opts: { at?: Date } = {}) {
  const current = await activeSeason(leagueId);
  const divs = await db.query.divisions.findMany({ where: eq(divisions.leagueId, leagueId), orderBy: [asc(divisions.sort)] });
  const league = await db.query.leagues.findFirst({ where: eq(leagues.id, leagueId) });
  if (!league) throw new Error('liga não existe');
  return db.transaction(async (tx) => {
    const now = opts.at ?? new Date();
    let nextNumber = 1;
    let active: { playerId: number }[] = [];
    if (current) {
      await tx.update(seasons).set({ endedAt: now }).where(eq(seasons.id, current.id));
      nextNumber = current.number + 1;
      active = await tx.select({ playerId: leagueMembers.playerId }).from(leagueMembers)
        .where(and(eq(leagueMembers.seasonId, current.id), isNull(leagueMembers.leftAt)));
    }
    const [s] = await tx.insert(seasons).values({ leagueId, number: nextNumber, startedAt: now, endsAt: league.isGlobal ? monthBoundaryAfter(now) : null }).returning({ id: seasons.id });
    if (active.length) {
      const ids = active.map((a) => a.playerId);
      const ratings = await tx.select().from(playerRatings).where(and(inArray(playerRatings.playerId, ids), eq(playerRatings.leaderboardId, RM_1V1)));
      const byPlayer = new Map(ratings.map((r) => [r.playerId, r]));
      const rows = [];
      for (const pid of ids) {
        const r = byPlayer.get(pid);
        const placement = placementFor(league, divs, r);
        if (!placement.ok) continue; // perdeu a faixa (ex.: sem partidas); fica de fora até reentrar
        rows.push({ leagueId, seasonId: s!.id, divisionId: placement.division.id, playerId: pid, placementRating: placement.rating, joinedAt: now });
      }
      if (rows.length) await tx.insert(leagueMembers).values(rows);
    }
    return s!.id;
  });
}

export type Placement =
  | { ok: true; division: Division; rating: number }
  | { ok: false; reason: 'no_rating' | 'few_games' | 'no_division'; rating: number; games: number };

/**
 * Escolhe a divisão na RM 1v1 e exige mínimo de partidas.
 * Global: rating atual, no máximo uma divisão abaixo da do pico (anti-smurf sem prender quem caiu de rating:
 * com a divisão pelo pico, só 15% das ranqueadas de quem caiu ficavam na faixa; medido em 02/11/2026).
 * Ligas próprias: rating MÁXIMO histórico. Se a API não informa pico (0), usa o rating atual.
 */
export function placementFor(league: Pick<League, 'minGames' | 'isGlobal'>, divs: Division[], r: Pick<PlayerRating, 'rating' | 'highestRating' | 'wins' | 'losses'> | undefined): Placement {
  if (!r) return { ok: false, reason: 'no_rating', rating: 0, games: 0 };
  const games = r.wins + r.losses;
  const peak = Math.max(r.rating, r.highestRating);
  const rating = league.isGlobal ? r.rating : peak;
  if (games < league.minGames) return { ok: false, reason: 'few_games', rating, games };
  const sorted = [...divs].sort((a, b) => a.sort - b.sort);
  const inBand = (v: number) => sorted.find((d) => v >= d.ratingMin && (d.ratingMax == null || v <= d.ratingMax));
  let division = inBand(rating);
  if (league.isGlobal) {
    const top = inBand(peak);
    const floor = top && sorted[Math.max(0, sorted.indexOf(top) - 1)];
    if (floor && (!division || division.sort < floor.sort)) division = floor;
  }
  if (!division) return { ok: false, reason: 'no_division', rating, games };
  return { ok: true, division, rating };
}

export type JoinResult =
  | { ok: true; memberId: number; division: Division }
  | { ok: false; reason: 'closed' | 'already' | 'no_rating' | 'few_games' | 'no_division' | 'no_season' };

export type MemberSource = 'join' | 'claim' | 'auto';

export async function joinLeague(leagueId: number, playerId: number, opts: { source?: MemberSource } = {}): Promise<JoinResult> {
  const league = await db.query.leagues.findFirst({ where: eq(leagues.id, leagueId) });
  if (!league || league.status !== 'open') return { ok: false, reason: 'closed' };
  const season = await activeSeason(leagueId);
  if (!season) return { ok: false, reason: 'no_season' };
  const existing = await db.query.leagueMembers.findFirst({ where: and(eq(leagueMembers.seasonId, season.id), eq(leagueMembers.playerId, playerId)) });
  if (existing && !existing.leftAt) return { ok: false, reason: 'already' };

  const divs = await db.query.divisions.findMany({ where: eq(divisions.leagueId, leagueId), orderBy: [asc(divisions.sort)] });
  const r = await db.query.playerRatings.findFirst({ where: and(eq(playerRatings.playerId, playerId), eq(playerRatings.leaderboardId, RM_1V1)) });
  const p = placementFor(league, divs, r);
  if (!p.ok) return { ok: false, reason: p.reason };

  if (existing) {
    // voltou: reativa na divisão atual
    await db.update(leagueMembers).set({ leftAt: null, divisionId: p.division.id, placementRating: p.rating, joinedAt: new Date(), source: opts.source ?? 'join' }).where(eq(leagueMembers.id, existing.id));
    return { ok: true, memberId: existing.id, division: p.division };
  }
  const [m] = await db.insert(leagueMembers).values({
    leagueId, seasonId: season.id, divisionId: p.division.id, playerId, placementRating: p.rating, source: opts.source ?? 'join',
  }).returning({ id: leagueMembers.id });
  return { ok: true, memberId: m!.id, division: p.division };
}

/** Entra na Liga Global ao reivindicar o perfil (ignora se não elegível ou já membro). */
export async function joinGlobalLeague(playerId: number): Promise<JoinResult | null> {
  const g = await db.query.leagues.findFirst({ where: eq(leagues.slug, GLOBAL_SLUG) });
  if (!g) return null;
  return joinLeague(g.id, playerId, { source: 'claim' });
}

export async function leaveLeague(leagueId: number, playerId: number) {
  const season = await activeSeason(leagueId);
  if (!season) return;
  await db.update(leagueMembers).set({ leftAt: new Date() })
    .where(and(eq(leagueMembers.seasonId, season.id), eq(leagueMembers.playerId, playerId), isNull(leagueMembers.leftAt)));
}

/** profile_ids dos membros ativos em ligas abertas que entraram por vontade própria ou reivindicaram o perfil (sync a cada 15 min). */
export async function activeLeagueProfileIds(): Promise<number[]> {
  const rows = await db
    .selectDistinct({ profileId: players.profileId })
    .from(leagueMembers)
    .innerJoin(players, eq(players.id, leagueMembers.playerId))
    .innerJoin(seasons, eq(seasons.id, leagueMembers.seasonId))
    .where(and(isNull(leagueMembers.leftAt), isNull(seasons.endedAt), or(ne(leagueMembers.source, 'auto'), isNotNull(players.claimedByUserId))));
  return rows.map((r) => r.profileId);
}

/** Membros trazidos automaticamente e ainda não reivindicados: sync de baixa prioridade (6 h). */
export async function autoLeagueProfileIds(): Promise<number[]> {
  const rows = await db
    .selectDistinct({ profileId: players.profileId })
    .from(leagueMembers)
    .innerJoin(players, eq(players.id, leagueMembers.playerId))
    .innerJoin(seasons, eq(seasons.id, leagueMembers.seasonId))
    .where(and(isNull(leagueMembers.leftAt), isNull(seasons.endedAt), eq(leagueMembers.source, 'auto'), isNull(players.claimedByUserId)));
  return rows.map((r) => r.profileId);
}

export const RM_1V1_MATCHTYPE = 6;
/** Partidas que entraram no banco há até esse tempo entram na detecção (folga pra ciclos que falharem). */
const DETECT_WINDOW = '2 days';
const LOBBY_MATCHTYPE = 0;

/** Tipos de partida que contam em cada escopo; null = qualquer 1v1. */
function matchTypesOf(scope: string): number[] | null {
  if (scope === 'all') return null;
  if (scope === 'ranked') return [RM_1V1_MATCHTYPE];
  if (scope === 'lobby') return [LOBBY_MATCHTYPE];
  return [LOBBY_MATCHTYPE, RM_1V1_MATCHTYPE];
}

/** Garante uma linha em players pro adversário vindo do histórico (sem rating ainda; o worker completa depois). */
async function ensurePlayer(profileId: number, alias: string | null): Promise<number> {
  const found = await db.query.players.findFirst({ where: eq(players.profileId, profileId), columns: { id: true } });
  if (found) return found.id;
  const [row] = await db.insert(players).values({ profileId, alias: alias ?? `#${profileId}` }).onConflictDoNothing().returning({ id: players.id });
  if (row) return row.id;
  return (await db.query.players.findFirst({ where: eq(players.profileId, profileId), columns: { id: true } }))!.id;
}

type Candidate = { match_id: number; completed_at: Date; matchtype_id: number; profiles: number[]; outcomes: number[]; old_ratings: number[]; aliases: (string | null)[] };

/**
 * Varre o histórico já gravado e registra partidas de liga. Para cada temporada aberta, e para o mês que acabou
 * enquanto o pódio não é apurado (quem sincroniza a cada 6 h ainda traz partidas jogadas antes da virada):
 *  - 1v1 (exatamente 2 participantes) de um tipo aceito pelo match_scope da liga, entre dois membros ativos
 *    da mesma divisão, depois da inscrição dos dois;
 *  - se a liga tem count_non_members: ranqueada 1v1 de um membro contra não-membro cujo rating na partida
 *    estava dentro da faixa da divisão do membro. O adversário ganha uma linha em players; se a liga tem
 *    auto_join_opponents, autoJoinOpponents() o traz pra liga no ciclo seguinte.
 * Idempotente: (season, match) é único.
 */
export async function detectLeagueMatches(): Promise<number> {
  const openSeasons = await db.select({ season: seasons, league: leagues }).from(seasons)
    .innerJoin(leagues, eq(leagues.id, seasons.leagueId))
    .where(and(or(isNull(seasons.endedAt), and(isNotNull(seasons.endsAt), isNull(seasons.podiumAt))), inArray(leagues.status, ['open', 'closed'])));
  let created = 0;

  for (const { season, league } of openSeasons) {
    const members = await db
      .select({ id: leagueMembers.id, playerId: leagueMembers.playerId, divisionId: leagueMembers.divisionId, joinedAt: leagueMembers.joinedAt, profileId: players.profileId })
      .from(leagueMembers).innerJoin(players, eq(players.id, leagueMembers.playerId))
      .where(and(eq(leagueMembers.seasonId, season.id), isNull(leagueMembers.leftAt)));
    if (members.length === 0) continue;
    if (members.length < 2 && !league.countNonMembers) continue;
    const byProfile = new Map(members.map((m) => [m.profileId, m]));
    const divs = await db.query.divisions.findMany({ where: eq(divisions.leagueId, league.id) });
    const divById = new Map(divs.map((d) => [d.id, d]));
    const types = matchTypesOf(league.matchScope);

    // partidas 1v1 terminadas depois do início da temporada em que pelo menos um membro jogou, ainda não registradas,
    // e que entraram no banco nos últimos DETECT_WINDOW (a detecção roda a cada ciclo logo depois do sync). Sem essa
    // janela, cada ciclo reprocessava o mês inteiro: ~99 mil partidas que nunca contam (membro × não membro), 13 s
    // no fim de novembro de 2026.
    const candidates = await db.execute<Candidate>(sql`
      select mm.match_id, m.completed_at, m.matchtype_id,
             array_agg(mm.profile_id order by mm.profile_id) as profiles,
             array_agg(mm.outcome order by mm.profile_id) as outcomes,
             array_agg(mm.old_rating order by mm.profile_id) as old_ratings,
             array_agg(mm.alias order by mm.profile_id) as aliases
      from match_members mm
      join matches m on m.id = mm.match_id
      where ${types ? sql`m.matchtype_id in ${types} and` : sql``} m.completed_at > ${season.startedAt.toISOString()}::timestamptz
        ${season.endsAt ? sql`and m.completed_at <= ${season.endsAt.toISOString()}::timestamptz` : sql``}
        and m.created_at > now() - ${sql.raw(`interval '${DETECT_WINDOW}'`)}
        and exists (select 1 from match_members y join players p on p.profile_id = y.profile_id
                    join league_members lm on lm.player_id = p.id
                    where y.match_id = mm.match_id and lm.season_id = ${season.id} and lm.left_at is null)
        and not exists (select 1 from league_matches x where x.season_id = ${season.id} and x.match_id = mm.match_id)
      group by mm.match_id, m.completed_at, m.matchtype_id
      having count(*) = 2
      order by m.completed_at asc
    `);

    for (const c of candidates) {
      const matchId = Number(c.match_id);
      const completedAt = new Date(c.completed_at);
      const [pa, pb] = [Number(c.profiles[0]), Number(c.profiles[1])];
      const [oa, ob] = [Number(c.outcomes[0]), Number(c.outcomes[1])];
      if (!((oa === 1 && ob === 0) || (oa === 0 && ob === 1))) continue; // sem vencedor claro (drop, empate)
      const [a, b] = [byProfile.get(pa), byProfile.get(pb)];

      let divisionId: number; let winnerPlayerId: number; let loserPlayerId: number;
      if (a && b) {
        if (a.divisionId !== b.divisionId) continue;
        if (completedAt < a.joinedAt || completedAt < b.joinedAt) continue;
        divisionId = a.divisionId;
        winnerPlayerId = oa === 1 ? a.playerId : b.playerId;
        loserPlayerId = oa === 1 ? b.playerId : a.playerId;
      } else if ((a || b) && league.countNonMembers && Number(c.matchtype_id) === RM_1V1_MATCHTYPE) {
        const me = (a ?? b)!;
        const meIdx = a ? 0 : 1;
        const oppIdx = 1 - meIdx;
        if (completedAt < me.joinedAt) continue;
        const div = divById.get(me.divisionId);
        const oppRating = Number(c.old_ratings[oppIdx]);
        if (!div || oppRating < div.ratingMin || (div.ratingMax != null && oppRating > div.ratingMax)) continue;
        const oppPlayerId = await ensurePlayer(Number(c.profiles[oppIdx]), c.aliases[oppIdx] ?? null);
        const meWon = Number(c.outcomes[meIdx]) === 1;
        divisionId = me.divisionId;
        winnerPlayerId = meWon ? me.playerId : oppPlayerId;
        loserPlayerId = meWon ? oppPlayerId : me.playerId;
      } else continue;

      await db.insert(leagueMatches).values({
        leagueId: league.id, seasonId: season.id, divisionId, matchId, winnerPlayerId, loserPlayerId, playedAt: completedAt,
      }).onConflictDoNothing();
      created++;
    }
  }
  return created;
}

/**
 * Traz pra liga, aos poucos, os adversários de partidas que contaram (ligas com auto_join_opponents).
 * Por ciclo: até `limit` jogadores, sem passar de `maxMembers` na liga. Busca o rating deles na API e coloca
 * pela regra da liga; quem não é elegível (poucas partidas, sem rating) fica marcado e não é tentado de novo
 * por 30 dias.
 */
export async function autoJoinOpponents(limit = 40, maxMembers = AUTO_JOIN_MAX_MEMBERS): Promise<number> {
  const targets = await db.select({ league: leagues, season: seasons }).from(leagues)
    .innerJoin(seasons, and(eq(seasons.leagueId, leagues.id), isNull(seasons.endedAt)))
    .where(and(eq(leagues.autoJoinOpponents, true), eq(leagues.status, 'open')));
  let joined = 0;
  for (const { league, season } of targets) {
    if (limit <= 0) break;
    const [count] = await db.select({ n: sql<number>`count(*)::int` }).from(leagueMembers)
      .where(and(eq(leagueMembers.seasonId, season.id), isNull(leagueMembers.leftAt)));
    const room = Math.min(limit, maxMembers - (count?.n ?? 0));
    if (room <= 0) continue;
    const rows = await db.execute<{ id: number; profile_id: number }>(sql`
      select distinct p.id, p.profile_id
      from league_matches x
      join players p on p.id in (x.winner_player_id, x.loser_player_id)
      where x.season_id = ${season.id}
        and (p.auto_join_checked_at is null or p.auto_join_checked_at < now() - interval '30 days')
        and not exists (select 1 from league_members lm where lm.season_id = ${season.id} and lm.player_id = p.id and lm.left_at is null)
      limit ${room}
    `);
    const list = [...rows].map((r) => ({ id: Number(r.id), profileId: Number(r.profile_id) }));
    if (list.length === 0) continue;
    limit -= list.length;
    try { await syncRatingsByProfileIds(list.map((r) => r.profileId)); } catch { /* API fora: tenta no próximo ciclo */ continue; }
    for (const r of list) {
      const res = await joinLeague(league.id, r.id, { source: 'auto' });
      if (res.ok) joined++;
      await db.update(players).set({ autoJoinCheckedAt: new Date() }).where(eq(players.id, r.id));
    }
  }
  return joined;
}

export type StandingRow = {
  playerId: number; profileId: number; alias: string; country: string | null;
  placementRating: number; wins: number; losses: number; points: number; joinedAt: Date;
};

/** Classificação de uma divisão numa temporada, com os pontos da liga. */
export async function standings(seasonId: number, divisionId: number): Promise<StandingRow[]> {
  const season = await db.query.seasons.findFirst({ where: eq(seasons.id, seasonId), with: { league: { columns: { pointsWin: true, pointsLoss: true } } } });
  const pts = leaguePoints(season?.league);
  const members = await db
    .select({
      playerId: leagueMembers.playerId, profileId: players.profileId, alias: players.alias, country: players.country,
      placementRating: leagueMembers.placementRating, joinedAt: leagueMembers.joinedAt,
    })
    .from(leagueMembers)
    .innerJoin(players, eq(players.id, leagueMembers.playerId))
    .where(and(eq(leagueMembers.seasonId, seasonId), eq(leagueMembers.divisionId, divisionId), isNull(leagueMembers.leftAt)));
  const ids = members.map((m) => m.playerId);
  // partidas da temporada em que algum membro da divisão jogou: vitórias, derrotas, confronto direto e momento da pontuação
  // saem todos daqui, em memória (uma subconsulta de contagem por membro levava segundos com a liga cheia)
  const played = ids.length === 0 ? [] : await db
    .select({ winner: leagueMatches.winnerPlayerId, loser: leagueMatches.loserPlayerId, at: leagueMatches.playedAt })
    .from(leagueMatches)
    .where(and(eq(leagueMatches.seasonId, seasonId), eq(leagueMatches.status, 'counted'), or(inArray(leagueMatches.winnerPlayerId, ids), inArray(leagueMatches.loserPlayerId, ids))));
  const wins = new Map<number, number>();
  const losses = new Map<number, number>();
  for (const m of played) {
    wins.set(m.winner, (wins.get(m.winner) ?? 0) + 1);
    losses.set(m.loser, (losses.get(m.loser) ?? 0) + 1);
  }
  const rows = members.map((r) => ({ ...r, wins: wins.get(r.playerId) ?? 0, losses: losses.get(r.playerId) ?? 0 }));
  const table = rows.map((r) => ({ ...r, points: r.wins * pts.win + r.losses * pts.loss }));

  // confronto direto entre empatados em pontos e vitórias; momento em que cada um chegou à pontuação final
  const tieKey = new Map(table.map((r) => [r.playerId, `${r.points}:${r.wins}`]));
  const headToHead = new Map<number, number>();
  const scoredAt = new Map<number, number>();
  const bump = (id: number, n: number) => headToHead.set(id, (headToHead.get(id) ?? 0) + n);
  const touch = (id: number, at: Date) => scoredAt.set(id, Math.max(scoredAt.get(id) ?? 0, at.getTime()));
  for (const m of played) {
    if (tieKey.has(m.winner) && tieKey.get(m.winner) === tieKey.get(m.loser)) { bump(m.winner, 1); bump(m.loser, -1); }
    touch(m.winner, m.at);
    if (pts.loss > 0) touch(m.loser, m.at);
  }
  return table.sort((a, b) =>
    b.points - a.points || b.wins - a.wins
    || (headToHead.get(b.playerId) ?? 0) - (headToHead.get(a.playerId) ?? 0)
    || a.wins + a.losses - (b.wins + b.losses)
    || (scoredAt.get(a.playerId) ?? 0) - (scoredAt.get(b.playerId) ?? 0)
    || b.placementRating - a.placementRating
    || a.joinedAt.getTime() - b.joinedAt.getTime());
}

/** Últimas partidas da liga (ou de uma divisão), com os dois jogadores e a partida do jogo. */
export async function recentLeagueMatches(seasonId: number, divisionId?: number, limit = 20) {
  return db.query.leagueMatches.findMany({
    where: divisionId ? and(eq(leagueMatches.seasonId, seasonId), eq(leagueMatches.divisionId, divisionId)) : eq(leagueMatches.seasonId, seasonId),
    with: { winner: true, loser: true, match: { with: { members: true } }, division: true },
    orderBy: [desc(leagueMatches.playedAt)],
    limit,
  });
}

export async function voidLeagueMatch(leagueMatchId: number, reason: string | null) {
  await db.update(leagueMatches).set({ status: 'voided', voidReason: reason, updatedAt: new Date() }).where(eq(leagueMatches.id, leagueMatchId));
}
export async function restoreLeagueMatch(leagueMatchId: number) {
  await db.update(leagueMatches).set({ status: 'counted', voidReason: null, updatedAt: new Date() }).where(eq(leagueMatches.id, leagueMatchId));
}

/** Ligas visíveis na lista: global primeiro, depois abertas por data. Com contagem de membros ativos. */
export async function listLeagues() {
  const memberCount = sql<number>`(select count(*) from ${leagueMembers} m join ${seasons} s on s.id = m.season_id where m.league_id = "leagues"."id" and m.left_at is null and s.ended_at is null)::int`;
  return db
    .select({ league: leagues, members: memberCount })
    .from(leagues)
    .where(inArray(leagues.status, ['open', 'closed']))
    .orderBy(desc(leagues.isGlobal), desc(sql`${memberCount}`), asc(leagues.createdAt));
}

/** Inscrições ativas de um jogador, com liga, divisão e posição. */
export async function membershipsOf(playerId: number) {
  const rows = await db.query.leagueMembers.findMany({
    where: and(eq(leagueMembers.playerId, playerId), isNull(leagueMembers.leftAt)),
    with: { league: true, division: true, season: true },
  });
  const out = [];
  for (const m of rows) {
    if (m.season.endedAt) continue;
    const table = await standings(m.seasonId, m.divisionId);
    const idx = table.findIndex((r) => r.playerId === playerId);
    out.push({ ...m, position: idx + 1, total: table.length, row: table[idx] });
  }
  return out;
}

/* ───────────── Página da liga: contagens, tabela paginada, busca, cartões ───────────── */

/** Membros ativos por divisão numa temporada (divisionId → total). */
export async function divisionCounts(seasonId: number): Promise<Map<number, number>> {
  const rows = await db
    .select({ divisionId: leagueMembers.divisionId, n: sql<number>`count(*)::int` })
    .from(leagueMembers)
    .where(and(eq(leagueMembers.seasonId, seasonId), isNull(leagueMembers.leftAt)))
    .groupBy(leagueMembers.divisionId);
  return new Map(rows.map((r) => [r.divisionId, r.n]));
}

export type RankedRow = StandingRow & { pos: number };
export type StandingsPage = { rows: RankedRow[]; total: number; page: number; pages: number; me: RankedRow | null };

/**
 * Uma página da classificação de uma divisão (página começa em 1).
 * page = null: abre na página do `playerId`, se ele estiver na divisão; senão na primeira.
 * `me` traz a linha do `playerId` (com posição), esteja ele na página ou não.
 * Fatia em memória: a tabela inteira da divisão é pequena hoje.
 */
export async function standingsPage(seasonId: number, divisionId: number, page: number | null, size = 25, playerId?: number): Promise<StandingsPage> {
  const all = (await standings(seasonId, divisionId)).map((r, i) => ({ ...r, pos: i + 1 }));
  const me = playerId != null ? all.find((r) => r.playerId === playerId) ?? null : null;
  const pages = Math.max(1, Math.ceil(all.length / size));
  const wanted = page ?? (me ? Math.ceil(me.pos / size) : 1);
  const p = Math.min(Math.max(1, Math.floor(wanted) || 1), pages);
  return { rows: all.slice((p - 1) * size, p * size), total: all.length, page: p, pages, me };
}

export type SearchRow = RankedRow & { divisionId: number };

/**
 * Busca por parte do nick (sem diferenciar maiúscula) em todas as divisões da temporada.
 * A posição é a da divisão do jogador. Ordem: divisão (sort), depois posição.
 */
export async function searchStandings(seasonId: number, q: string, limit = 500): Promise<SearchRow[]> {
  const term = q.trim().slice(0, 40);
  if (!term) return [];
  const pattern = `%${term.replace(/[\\%_]/g, '\\$&')}%`;
  const hits = await db
    .select({ playerId: leagueMembers.playerId, divisionId: leagueMembers.divisionId, sort: divisions.sort })
    .from(leagueMembers)
    .innerJoin(players, eq(players.id, leagueMembers.playerId))
    .innerJoin(divisions, eq(divisions.id, leagueMembers.divisionId))
    .where(and(eq(leagueMembers.seasonId, seasonId), isNull(leagueMembers.leftAt), ilike(players.alias, pattern)))
    .limit(limit);
  if (hits.length === 0) return [];
  const wanted = new Set(hits.map((h) => h.playerId));
  const divOrder = new Map(hits.map((h) => [h.divisionId, h.sort]));
  const out: SearchRow[] = [];
  for (const divisionId of [...divOrder.keys()].sort((a, b) => divOrder.get(a)! - divOrder.get(b)!)) {
    const table = await standings(seasonId, divisionId);
    table.forEach((r, i) => { if (wanted.has(r.playerId)) out.push({ ...r, pos: i + 1, divisionId }); });
  }
  return out;
}

/**
 * Partidas da temporada, mais recentes primeiro, com filtro opcional por divisão e/ou jogador
 * (vencedor ou perdedor). Mesmo formato de `recentLeagueMatches`.
 */
export async function leagueMatchList(seasonId: number, opts: { divisionId?: number; playerId?: number; limit?: number } = {}) {
  const conds = [eq(leagueMatches.seasonId, seasonId)];
  if (opts.divisionId != null) conds.push(eq(leagueMatches.divisionId, opts.divisionId));
  if (opts.playerId != null) conds.push(or(eq(leagueMatches.winnerPlayerId, opts.playerId), eq(leagueMatches.loserPlayerId, opts.playerId))!);
  return db.query.leagueMatches.findMany({
    where: and(...conds),
    with: { winner: true, loser: true, match: { with: { members: true } }, division: true },
    orderBy: [desc(leagueMatches.playedAt)],
    limit: opts.limit ?? 10,
  });
}
export type LeagueMatchItem = Awaited<ReturnType<typeof leagueMatchList>>[number];

/** Última temporada encerrada da liga, com o total de membros que terminaram nela. null se nunca encerrou. */
export async function lastEndedSeason(leagueId: number) {
  const s = await db.query.seasons.findFirst({
    where: and(eq(seasons.leagueId, leagueId), isNotNull(seasons.endedAt)),
    orderBy: [desc(seasons.number)],
  });
  if (!s) return null;
  const [c] = await db.select({ n: sql<number>`count(*)::int` }).from(leagueMembers)
    .where(and(eq(leagueMembers.seasonId, s.id), isNull(leagueMembers.leftAt)));
  return { season: s, members: c?.n ?? 0 };
}

/** Torneios ligados à liga (sem os cancelados): em andamento primeiro, depois os mais novos. */
export async function leagueTournaments(leagueId: number, limit = 3) {
  return db
    .select({ id: tournaments.id, slug: tournaments.slug, name: tournaments.name, format: tournaments.format, teamSize: tournaments.teamSize, status: tournaments.status })
    .from(tournaments)
    .where(and(eq(tournaments.leagueId, leagueId), ne(tournaments.status, 'cancelled')))
    .orderBy(sql`case when ${tournaments.status} = 'finished' then 1 else 0 end`, desc(tournaments.createdAt))
    .limit(limit);
}

/** A liga tem webhook do Discord ligado? (só o estado; a URL nunca sai do servidor) */
export async function leagueWebhookActive(leagueId: number): Promise<boolean> {
  const w = await db.query.leagueWebhooks.findFirst({ where: and(eq(leagueWebhooks.leagueId, leagueId), eq(leagueWebhooks.enabled, true)), columns: { id: true } });
  return w != null;
}

/* ── Temporadas (histórico) ── */

export type SeasonListItem = { season: Season; members: number; matches: number };

/** Temporadas da liga, da mais recente à mais antiga, com jogadores (ativos) e partidas contadas. */
export async function seasonsOf(leagueId: number): Promise<SeasonListItem[]> {
  const list = await db.query.seasons.findMany({ where: eq(seasons.leagueId, leagueId), orderBy: [desc(seasons.number)] });
  if (!list.length) return [];
  const ids = list.map((s) => s.id);
  const [mem, mat] = await Promise.all([
    db.select({ seasonId: leagueMembers.seasonId, n: sql<number>`count(*)::int` }).from(leagueMembers)
      .where(and(inArray(leagueMembers.seasonId, ids), isNull(leagueMembers.leftAt))).groupBy(leagueMembers.seasonId),
    db.select({ seasonId: leagueMatches.seasonId, n: sql<number>`count(*)::int` }).from(leagueMatches)
      .where(and(inArray(leagueMatches.seasonId, ids), eq(leagueMatches.status, 'counted'))).groupBy(leagueMatches.seasonId),
  ]);
  const m1 = new Map(mem.map((r) => [r.seasonId, r.n]));
  const m2 = new Map(mat.map((r) => [r.seasonId, r.n]));
  return list.map((season) => ({ season, members: m1.get(season.id) ?? 0, matches: m2.get(season.id) ?? 0 }));
}

export type SeasonSummary = {
  divisions: { division: Division; rows: RankedRow[] }[];
  totals: { members: number; matches: number; divisions: number };
  /** Liga mensal: o pódio exige PODIUM_MIN_GAMES partidas no mês. */
  monthly: boolean;
};

/** Resumo de uma temporada: classificação completa de cada divisão da liga e totais. */
export async function seasonSummary(seasonId: number): Promise<SeasonSummary | null> {
  const season = await db.query.seasons.findFirst({ where: eq(seasons.id, seasonId) });
  if (!season) return null;
  const divs = await db.query.divisions.findMany({ where: eq(divisions.leagueId, season.leagueId), orderBy: [asc(divisions.sort)] });
  const lists = await Promise.all(divs.map(async (division) => ({
    division,
    rows: (await standings(seasonId, division.id)).map((r, i): RankedRow => ({ ...r, pos: i + 1 })),
  })));
  const [m] = await db.select({ n: sql<number>`count(*)::int` }).from(leagueMatches)
    .where(and(eq(leagueMatches.seasonId, seasonId), eq(leagueMatches.status, 'counted')));
  return {
    divisions: lists,
    totals: { members: lists.reduce((n, d) => n + d.rows.length, 0), matches: m?.n ?? 0, divisions: divs.length },
    monthly: season.endsAt != null,
  };
}

/** Campeão (1º) de cada divisão com membros numa temporada: divisionId → alias. Usado na lista de temporadas. */
export async function seasonChampions(seasonId: number): Promise<Map<number, string>> {
  const s = await seasonSummary(seasonId);
  const out = new Map<number, string>();
  for (const d of s?.divisions ?? []) {
    const first = s!.monthly ? d.rows.find((r) => r.wins + r.losses >= PODIUM_MIN_GAMES) : d.rows[0];
    if (first) out.set(d.division.id, first.alias);
  }
  return out;
}
