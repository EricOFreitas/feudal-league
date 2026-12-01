/**
 * Clãs (decisão do Eric, 30/11/2026). O elenco vem do clã do jogo (API getClanInfoFull) e o líder ou um oficial de lá
 * inclui membros extras no site. Ranking por modo (team game e 1v1): entra quem jogou aquele modo dentro da janela de
 * atividade do clã (padrão 90 dias); os outros ficam em "inativos". Fechamento semanal na segunda 00:00 de Brasília
 * (o mesmo corte do desafio da semana): a foto das posições serve de base pro movimento (▲/▼) da semana seguinte.
 * O worker relê o elenco a cada 6 h e os ratings a cada 1 h (só getPersonalStat; sem histórico de partidas).
 */
import { RM_1V1, RM_TEAM, getClanInfo, getPersonalStatByAliases, joinStats, parsePlayerInput, resolveSteamVanity, type ClanInfo } from '@aoe2/aoe-api';
import { clanMembers, clanWeeklyRanks, clans, db, playerRatings, players, type Clan } from '@aoe2/db';
import { and, asc, desc, eq, inArray, isNull, lt, notInArray, or, sql } from 'drizzle-orm';
import { weekStartOf } from './challenges';
import { importPlayerByProfileId, importPlayerBySteamId, syncRatingsByProfileIds, upsertPlayerFromApi } from './players';

export type ClanMode = 'team' | '1v1';
export const CLAN_MODES: ClanMode[] = ['team', '1v1'];
export const CLAN_ACTIVITY_OPTIONS = [30, 60, 90] as const;
const LEADERBOARD_OF: Record<ClanMode, number> = { team: RM_TEAM, '1v1': RM_1V1 };
const DAY_MS = 24 * 60 * 60 * 1000;
const WEEK_MS = 7 * DAY_MS;
const ROSTER_EVERY_MS = 6 * 60 * 60 * 1000;
const RATINGS_EVERY_MS = 60 * 60 * 1000;
/** Clãs adicionados por rede (IP) por hora: cada um importa dezenas de jogadores. */
export const CLAN_ADDS_PER_HOUR = 3;

/* ───────────────────────────── semana ───────────────────────────── */

/** Segunda (YYYY-MM-DD, Brasília) da semana que já fechou antes de `at`. */
export function closedWeekKey(at = new Date()): string {
  return new Date(weekStartOf(at).getTime() - WEEK_MS).toISOString().slice(0, 10);
}

/** Número da semana ISO de uma segunda YYYY-MM-DD (23/11/2026 → 48) e o ano dela. */
export function isoWeek(key: string): { week: number; year: number } {
  const d = new Date(`${key}T00:00:00Z`);
  const thursday = new Date(d.getTime() + (3 - ((d.getUTCDay() + 6) % 7)) * DAY_MS);
  const jan1 = Date.UTC(thursday.getUTCFullYear(), 0, 1);
  return { week: Math.floor((thursday.getTime() - jan1) / WEEK_MS) + 1, year: thursday.getUTCFullYear() };
}

/** Segunda (YYYY-MM-DD) da semana em andamento. */
export const currentWeekKey = (at = new Date()) => weekStartOf(at).toISOString().slice(0, 10);

/* ───────────────────────────── elenco ───────────────────────────── */

/** Descrição do jogo vem com \r como quebra de linha. */
const cleanText = (s: string) => s.replace(/\r\n?/g, '\n').trim() || null;

function slugBase(name: string) {
  const s = name.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 32);
  return s || 'cla';
}

async function uniqueSlug(name: string) {
  const base = slugBase(name);
  for (let i = 1; ; i++) {
    const slug = i === 1 ? base : `${base}-${i}`;
    if (!(await db.query.clans.findFirst({ where: eq(clans.slug, slug), columns: { id: true } }))) return slug;
  }
}

/**
 * Grava o elenco lido do jogo: cria/atualiza os jogadores (ratings incluídos), põe quem entrou, tira quem saiu
 * (só os que vieram do jogo; manual fica) e promove a "game" o manual que entrou no clã do jogo.
 */
async function applyRoster(clan: Clan, info: ClanInfo) {
  const ranks = new Map(info.members.map((m) => [m.avatar.profile_id, m.playerlistpermission_rank]));
  const ids = [...ranks.keys()];
  await syncRatingsByProfileIds(ids);
  const rows = ids.length ? await db.select({ id: players.id, profileId: players.profileId }).from(players).where(inArray(players.profileId, ids)) : [];
  const now = new Date();
  await db.transaction(async (tx) => {
    for (const r of rows) {
      const rank = ranks.get(r.profileId) ?? 3;
      await tx.insert(clanMembers).values({ clanId: clan.id, playerId: r.id, source: 'game', gameRank: rank })
        .onConflictDoUpdate({ target: [clanMembers.clanId, clanMembers.playerId], set: { source: 'game', gameRank: rank } });
    }
    const keep = rows.map((r) => r.id);
    await tx.delete(clanMembers).where(and(eq(clanMembers.clanId, clan.id), eq(clanMembers.source, 'game'), keep.length ? notInArray(clanMembers.playerId, keep) : undefined));
    await tx.update(clans).set({
      name: info.name, fullName: info.fullname || null, description: cleanText(info.description), gameMemberCount: info.members.length,
      rosterSyncedAt: now, ratingsSyncedAt: now, missingSince: null, lastSyncError: null,
    }).where(eq(clans.id, clan.id));
  });
  return rows.length;
}

export type AddClanResult = { ok: true; slug: string; created: boolean } | { ok: false; reason: 'not_found' | 'invalid' };

/** Adiciona (ou acha, se já existe) o clã do jogo com esse nome curto e grava o elenco. */
export async function addClanByName(rawName: string, opts: { ipHash?: string } = {}): Promise<AddClanResult> {
  const name = rawName.trim().replace(/^\[|\]$/g, '').trim();
  if (!name || name.length > 40) return { ok: false, reason: 'invalid' };
  const info = await getClanInfo(name);
  if (!info) return { ok: false, reason: 'not_found' };
  const existing = await db.query.clans.findFirst({ where: eq(clans.gameClanId, info.id) });
  if (existing) return { ok: true, slug: existing.slug, created: false };
  const [clan] = await db.insert(clans).values({
    gameClanId: info.id, slug: await uniqueSlug(info.name), name: info.name, fullName: info.fullname || null,
    description: cleanText(info.description), gameMemberCount: info.members.length, addedByIpHash: opts.ipHash ?? null,
  }).onConflictDoNothing().returning();
  if (!clan) {
    const again = await db.query.clans.findFirst({ where: eq(clans.gameClanId, info.id) });
    return again ? { ok: true, slug: again.slug, created: false } : { ok: false, reason: 'not_found' };
  }
  await applyRoster(clan, info);
  return { ok: true, slug: clan.slug, created: true };
}

/** Clãs adicionados por esta rede na última hora (limite CLAN_ADDS_PER_HOUR). */
export async function clanAddsByIp(ipHash: string): Promise<number> {
  const [r] = await db.select({ n: sql<number>`count(*)::int` }).from(clans)
    .where(and(eq(clans.addedByIpHash, ipHash), sql`${clans.createdAt} > now() - interval '1 hour'`));
  return r?.n ?? 0;
}

/** Relê o elenco no jogo. Clã que sumiu fica marcado (`missing_since`) e mantém o elenco. */
export async function syncClanRoster(clan: Clan): Promise<number> {
  const info = await getClanInfo(clan.name);
  if (!info || info.id !== clan.gameClanId) {
    await db.update(clans).set({ missingSince: clan.missingSince ?? new Date(), rosterSyncedAt: new Date() }).where(eq(clans.id, clan.id));
    return 0;
  }
  return applyRoster(clan, info);
}

/** Atualiza os ratings de todos os membros (do jogo e manuais). */
export async function syncClanRatings(clan: Clan): Promise<number> {
  const ids = (await db.select({ p: players.profileId }).from(clanMembers).innerJoin(players, eq(players.id, clanMembers.playerId))
    .where(eq(clanMembers.clanId, clan.id))).map((r) => r.p);
  const n = await syncRatingsByProfileIds(ids);
  await db.update(clans).set({ ratingsSyncedAt: new Date() }).where(eq(clans.id, clan.id));
  return n;
}

/** Ciclo do worker: elenco a cada 6 h, ratings a cada 1 h, foto semanal. Devolve jogadores atualizados. */
export async function syncClans(): Promise<{ clans: number; players: number; snapshots: number }> {
  const now = Date.now();
  const due = await db.query.clans.findMany({
    where: or(isNull(clans.ratingsSyncedAt), lt(clans.ratingsSyncedAt, new Date(now - RATINGS_EVERY_MS)), isNull(clans.rosterSyncedAt), lt(clans.rosterSyncedAt, new Date(now - ROSTER_EVERY_MS))),
    orderBy: [asc(clans.ratingsSyncedAt)],
  });
  let n = 0;
  for (const clan of due) {
    try {
      const rosterDue = !clan.rosterSyncedAt || now - clan.rosterSyncedAt.getTime() >= ROSTER_EVERY_MS;
      // clã sumido do jogo: tenta o elenco a cada 6 h (pode voltar) e atualiza os ratings de quem ficou
      const fromRoster = rosterDue ? await syncClanRoster(clan) : 0;
      n += fromRoster || await syncClanRatings(clan);
    } catch (e) {
      await db.update(clans).set({ lastSyncError: (e as Error).message.slice(0, 300) }).where(eq(clans.id, clan.id));
      throw e;
    }
  }
  const snapshots = await takeClanWeeklySnapshots();
  return { clans: due.length, players: n, snapshots };
}

/* ───────────────────────────── ranking ───────────────────────────── */

export type ClanRankRow = {
  playerId: number; profileId: number; alias: string; country: string | null;
  source: string; gameRank: number | null;
  rating: number | null; highestRating: number | null; lastMatchAt: Date | null;
  /** Marcado como inativo à mão pelo líder/oficial. */
  markedInactive: boolean;
  pos: number | null;
  /** Posições ganhas desde o último fechamento (positivo = subiu); 'new' = não estava no fechamento; null = sem fechamento. */
  move: number | 'new' | null;
};

async function membersWithRating(clanId: number, mode: ClanMode) {
  return db.select({
    playerId: players.id, profileId: players.profileId, alias: players.alias, country: players.country,
    source: clanMembers.source, gameRank: clanMembers.gameRank, markedInactiveAt: clanMembers.markedInactiveAt,
    rating: playerRatings.rating, highestRating: playerRatings.highestRating, lastMatchAt: playerRatings.lastMatchAt,
  }).from(clanMembers)
    .innerJoin(players, eq(players.id, clanMembers.playerId))
    .leftJoin(playerRatings, and(eq(playerRatings.playerId, players.id), eq(playerRatings.leaderboardId, LEADERBOARD_OF[mode])))
    .where(eq(clanMembers.clanId, clanId));
}

/** Ativo: não marcado como inativo à mão, tem Elo no modo e jogou dentro da janela (null = qualquer data). */
const isActive = (r: { lastMatchAt: Date | null; rating: number | null; markedInactiveAt: Date | null }, activityDays: number | null, at: number) =>
  r.markedInactiveAt == null && r.rating != null && r.rating > 0
  && (activityDays == null || (r.lastMatchAt != null && at - r.lastMatchAt.getTime() <= activityDays * DAY_MS));

const byRating = (a: { rating: number | null; highestRating: number | null; alias: string }, b: typeof a) =>
  (b.rating ?? 0) - (a.rating ?? 0) || (b.highestRating ?? 0) - (a.highestRating ?? 0) || a.alias.localeCompare(b.alias);

/** Ranking ao vivo do clã num modo, com o movimento desde o último fechamento. */
export async function clanRanking(clan: Pick<Clan, 'id' | 'activityDays'>, mode: ClanMode, at = Date.now()): Promise<{ active: ClanRankRow[]; inactive: ClanRankRow[]; baseWeek: string | null }> {
  const rows = (await membersWithRating(clan.id, mode)).map(({ markedInactiveAt, ...r }) => ({ ...r, markedInactiveAt, markedInactive: markedInactiveAt != null }));
  const activeRows = rows.filter((r) => isActive(r, clan.activityDays, at)).sort(byRating);
  const inactiveRows = rows.filter((r) => !isActive(r, clan.activityDays, at)).sort(byRating);
  const last = await db.select({ week: clanWeeklyRanks.weekStart }).from(clanWeeklyRanks)
    .where(and(eq(clanWeeklyRanks.clanId, clan.id), eq(clanWeeklyRanks.mode, mode))).orderBy(desc(clanWeeklyRanks.weekStart)).limit(1);
  const baseWeek = last[0]?.week ?? null;
  const prev = baseWeek ? await previousPositions(clan.id, mode, baseWeek) : null;
  return {
    active: activeRows.map(({ markedInactiveAt: _m, ...r }, i) => ({ ...r, pos: i + 1, move: movement(prev, r.playerId, i + 1) })),
    inactive: inactiveRows.map(({ markedInactiveAt: _m, ...r }) => ({ ...r, pos: null, move: null })),
    baseWeek,
  };
}

async function previousPositions(clanId: number, mode: ClanMode, week: string) {
  const rows = await db.select({ playerId: clanWeeklyRanks.playerId, position: clanWeeklyRanks.position }).from(clanWeeklyRanks)
    .where(and(eq(clanWeeklyRanks.clanId, clanId), eq(clanWeeklyRanks.mode, mode), eq(clanWeeklyRanks.weekStart, week)));
  return new Map(rows.map((r) => [r.playerId, r.position]));
}

function movement(prev: Map<number, number> | null, playerId: number, pos: number): number | 'new' | null {
  if (!prev) return null;
  const before = prev.get(playerId);
  return before == null ? 'new' : before - pos;
}

/** Semanas já fechadas do clã (mais recente primeiro). */
export async function clanClosedWeeks(clanId: number): Promise<string[]> {
  const rows = await db.selectDistinct({ week: clanWeeklyRanks.weekStart }).from(clanWeeklyRanks)
    .where(eq(clanWeeklyRanks.clanId, clanId)).orderBy(desc(clanWeeklyRanks.weekStart));
  return rows.map((r) => r.week);
}

/** Ranking de um fechamento, com o movimento em relação ao fechamento anterior. */
export async function clanWeekRanking(clanId: number, mode: ClanMode, week: string): Promise<ClanRankRow[]> {
  const rows = await db.select({
    playerId: players.id, profileId: players.profileId, alias: players.alias, country: players.country,
    position: clanWeeklyRanks.position, rating: clanWeeklyRanks.rating, highestRating: clanWeeklyRanks.highestRating,
  }).from(clanWeeklyRanks).innerJoin(players, eq(players.id, clanWeeklyRanks.playerId))
    .where(and(eq(clanWeeklyRanks.clanId, clanId), eq(clanWeeklyRanks.mode, mode), eq(clanWeeklyRanks.weekStart, week)))
    .orderBy(asc(clanWeeklyRanks.position));
  const before = await db.select({ week: clanWeeklyRanks.weekStart }).from(clanWeeklyRanks)
    .where(and(eq(clanWeeklyRanks.clanId, clanId), eq(clanWeeklyRanks.mode, mode), lt(clanWeeklyRanks.weekStart, week)))
    .orderBy(desc(clanWeeklyRanks.weekStart)).limit(1);
  const prev = before[0] ? await previousPositions(clanId, mode, before[0].week) : null;
  return rows.map((r) => ({
    playerId: r.playerId, profileId: r.profileId, alias: r.alias, country: r.country, source: 'game', gameRank: null,
    rating: r.rating, highestRating: r.highestRating, lastMatchAt: null, markedInactive: false, pos: r.position, move: movement(prev, r.playerId, r.position),
  }));
}

/**
 * Foto do fechamento: na primeira passada depois da segunda 00:00 (Brasília), grava o ranking de cada modo pra semana
 * que acabou. Clã adicionado depois do fechamento espera o próximo. Idempotente.
 */
export async function takeClanWeeklySnapshots(at = new Date()): Promise<number> {
  const week = closedWeekKey(at);
  const weekEnd = weekStartOf(at);
  const list = await db.query.clans.findMany({ where: lt(clans.createdAt, weekEnd) });
  let n = 0;
  for (const clan of list) {
    for (const mode of CLAN_MODES) {
      const done = await db.query.clanWeeklyRanks.findFirst({ where: and(eq(clanWeeklyRanks.clanId, clan.id), eq(clanWeeklyRanks.mode, mode), eq(clanWeeklyRanks.weekStart, week)), columns: { playerId: true } });
      if (done) continue;
      const { active } = await clanRanking(clan, mode, at.getTime());
      if (active.length === 0) continue;
      await db.insert(clanWeeklyRanks).values(active.map((r) => ({
        clanId: clan.id, weekStart: week, mode, playerId: r.playerId, position: r.pos!, rating: r.rating ?? 0, highestRating: r.highestRating ?? r.rating ?? 0, capturedAt: at,
      }))).onConflictDoNothing();
      n += active.length;
    }
  }
  return n;
}

/* ───────────────────────────── consultas ───────────────────────────── */

export async function clanBySlug(slug: string) {
  return db.query.clans.findFirst({ where: eq(clans.slug, slug) });
}

/** Lista de clãs com quantos membros cada um tem no site. */
export async function listClans() {
  const rows = await db.select({
    id: clans.id, slug: clans.slug, name: clans.name, fullName: clans.fullName, missingSince: clans.missingSince,
    members: sql<number>`(select count(*)::int from ${clanMembers} where ${clanMembers.clanId} = ${clans.id})`,
  }).from(clans).orderBy(asc(clans.name));
  return rows;
}

/** Clãs do site em que o jogador está (perfil). */
export async function clansOfPlayer(playerId: number) {
  return db.select({ slug: clans.slug, name: clans.name, fullName: clans.fullName, gameRank: clanMembers.gameRank, source: clanMembers.source })
    .from(clanMembers).innerJoin(clans, eq(clans.id, clanMembers.clanId)).where(eq(clanMembers.playerId, playerId)).orderBy(asc(clans.name));
}

/** Membros incluídos à mão (painel do líder). */
export async function manualClanMembers(clanId: number) {
  return db.select({ playerId: players.id, profileId: players.profileId, alias: players.alias, country: players.country })
    .from(clanMembers).innerJoin(players, eq(players.id, clanMembers.playerId))
    .where(and(eq(clanMembers.clanId, clanId), eq(clanMembers.source, 'manual'))).orderBy(asc(players.alias));
}

/** Líderes e oficiais do clã no jogo (pra mostrar quem administra). */
export async function clanOfficers(clanId: number) {
  return db.select({ profileId: players.profileId, alias: players.alias, gameRank: clanMembers.gameRank })
    .from(clanMembers).innerJoin(players, eq(players.id, clanMembers.playerId))
    .where(and(eq(clanMembers.clanId, clanId), eq(clanMembers.source, 'game'), inArray(clanMembers.gameRank, [1, 2])))
    .orderBy(asc(clanMembers.gameRank), asc(players.alias));
}

/** Pode administrar: o jogador reivindicado pela conta é líder ou oficial do clã no jogo. */
export async function canManageClan(clanId: number, userId: number | null | undefined): Promise<boolean> {
  if (!userId) return false;
  const row = await db.select({ rank: clanMembers.gameRank }).from(clanMembers).innerJoin(players, eq(players.id, clanMembers.playerId))
    .where(and(eq(clanMembers.clanId, clanId), eq(players.claimedByUserId, userId), eq(clanMembers.source, 'game'), inArray(clanMembers.gameRank, [1, 2])))
    .limit(1);
  return row.length > 0;
}

/* ───────────────────────────── administração ───────────────────────────── */

export type ManualAddResult = { ok: true; alias: string } | { ok: false; reason: 'invalid' | 'not_found' | 'ambiguous' | 'already' };

/** Inclui um membro à mão: nick exato, profile_id ou link/SteamID. Nick com homônimos pede o profile_id. */
export async function addManualClanMember(clanId: number, raw: string, userId: number): Promise<ManualAddResult & { profileId?: number }> {
  const input = parsePlayerInput(raw);
  if (!input) return { ok: false, reason: 'invalid' };
  let playerId: number | null = null;
  let profileId: number | null = null;
  if (input.kind === 'profile_id') {
    const r = await importPlayerByProfileId(input.value);
    if (r) { playerId = r.id; profileId = r.profileId; }
  } else if (input.kind === 'steam_id64' || input.kind === 'steam_vanity') {
    const id64 = input.kind === 'steam_id64' ? input.value : await resolveSteamVanity(input.value);
    const r = id64 ? await importPlayerBySteamId(id64) : null;
    if (r) { playerId = r.id; profileId = r.profileId; }
  } else {
    const found = [...joinStats(await getPersonalStatByAliases([String(input.value)])).values()];
    if (found.length > 1) return { ok: false, reason: 'ambiguous' };
    if (found[0]) { playerId = await upsertPlayerFromApi(found[0].member, found[0].stats); profileId = found[0].member.profile_id; }
  }
  if (!playerId || !profileId) return { ok: false, reason: 'not_found' };
  const inserted = await db.insert(clanMembers).values({ clanId, playerId, source: 'manual', addedByUserId: userId }).onConflictDoNothing().returning({ playerId: clanMembers.playerId });
  if (inserted.length === 0) return { ok: false, reason: 'already' };
  const p = await db.query.players.findFirst({ where: eq(players.id, playerId), columns: { alias: true } });
  return { ok: true, alias: p?.alias ?? String(profileId), profileId };
}

/** Tira um membro incluído à mão (quem veio do jogo só sai pelo jogo). */
export async function removeManualClanMember(clanId: number, playerId: number): Promise<boolean> {
  const r = await db.delete(clanMembers).where(and(eq(clanMembers.clanId, clanId), eq(clanMembers.playerId, playerId), eq(clanMembers.source, 'manual'))).returning({ p: clanMembers.playerId });
  return r.length > 0;
}

/** Marca ou desmarca um membro como inativo à mão. A marca sobrevive à releitura do elenco do jogo. */
export async function setClanMemberInactive(clanId: number, playerId: number, inactive: boolean, userId: number): Promise<boolean> {
  const r = await db.update(clanMembers)
    .set(inactive ? { markedInactiveAt: new Date(), markedInactiveByUserId: userId } : { markedInactiveAt: null, markedInactiveByUserId: null })
    .where(and(eq(clanMembers.clanId, clanId), eq(clanMembers.playerId, playerId))).returning({ p: clanMembers.playerId });
  return r.length > 0;
}

export async function setClanActivity(clanId: number, days: number | null) {
  const value = days == null || (CLAN_ACTIVITY_OPTIONS as readonly number[]).includes(days) ? days : 90;
  await db.update(clans).set({ activityDays: value }).where(eq(clans.id, clanId));
}

/** Convite do Discord na forma canônica (https://discord.gg/<código>); null = vazio; false = não é convite do Discord. */
export function normalizeDiscordInvite(raw: string): string | null | false {
  const s = raw.trim();
  if (!s) return null;
  const m = /^(?:https?:\/\/)?(?:www\.)?(?:discord\.gg|discord(?:app)?\.com\/invite)\/([A-Za-z0-9-]{2,40})\/?$/i.exec(s);
  return m ? `https://discord.gg/${m[1]}` : false;
}

export async function setClanDiscord(clanId: number, url: string | null) {
  await db.update(clans).set({ discordUrl: url }).where(eq(clans.id, clanId));
}

/* ───────────────────────────── duplas ───────────────────────────── */

/** Janela das duplas: partidas de perfil não reivindicado saem do banco com 45 dias (retention.ts). */
export const CLAN_DUO_DAYS = 45;
/** Mínimo de jogos juntos pra entrar na ordem por aproveitamento. */
export const CLAN_DUO_MIN_GAMES = 10;

export type ClanDuo = {
  a: { profileId: number; alias: string; country: string | null };
  b: { profileId: number; alias: string; country: string | null };
  games: number; wins: number; ranked: number; lobby: number; lastAt: Date;
};

/**
 * Duplas do clã: pares de membros no mesmo time em partidas de 2v2 pra cima (ranqueadas e lobbies) nos últimos
 * CLAN_DUO_DAYS dias. `sort`: 'rate' = aproveitamento (só com CLAN_DUO_MIN_GAMES jogos ou mais), 'games' = mais jogos juntos.
 */
export async function clanDuos(clanId: number, sort: 'rate' | 'games' = 'rate', limit = 30): Promise<ClanDuo[]> {
  // 10 min em memória: as partidas entram a cada ciclo do worker e a consulta varre 45 dias (~1 s com cache frio)
  const key = `${clanId}:${sort}:${limit}`;
  const hit = duoCache.get(key);
  if (hit && Date.now() - hit.at < DUO_CACHE_MS) return hit.value;
  const value = await queryClanDuos(clanId, sort, limit);
  duoCache.set(key, { at: Date.now(), value });
  return value;
}

const DUO_CACHE_MS = 10 * 60 * 1000;
const duoCache = new Map<string, { at: number; value: ClanDuo[] }>();

async function queryClanDuos(clanId: number, sort: 'rate' | 'games', limit: number): Promise<ClanDuo[]> {
  const rows = await db.execute<{ a: number; b: number; games: number; wins: number; ranked: number; lobby: number; last_at: Date }>(sql`
    with members as (
      select p.profile_id from ${clanMembers} cm join ${players} p on p.id = cm.player_id where cm.clan_id = ${clanId}
    ), mm as (
      select m.id, m.matchtype_id, m.completed_at, x.profile_id, x.team, x.outcome
      from matches m join match_members x on x.match_id = m.id
      where m.completed_at > now() - make_interval(days => ${CLAN_DUO_DAYS})
        and x.profile_id in (select profile_id from members)
        and (select count(*) from match_members c where c.match_id = m.id) >= 4
    )
    select a.profile_id as a, b.profile_id as b, count(*)::int as games, count(*) filter (where a.outcome = 1)::int as wins,
      count(*) filter (where a.matchtype_id <> 0)::int as ranked, count(*) filter (where a.matchtype_id = 0)::int as lobby,
      max(a.completed_at) as last_at
    from mm a join mm b on a.id = b.id and a.team = b.team and a.profile_id < b.profile_id
    group by 1, 2
    having ${sort === 'rate' ? sql`count(*) >= ${CLAN_DUO_MIN_GAMES}` : sql`true`}
    order by ${sort === 'rate' ? sql`count(*) filter (where a.outcome = 1)::float / count(*) desc, count(*) desc` : sql`count(*) desc, count(*) filter (where a.outcome = 1) desc`}
    limit ${limit}`);
  const list = Array.from(rows);
  const ids = [...new Set(list.flatMap((r) => [Number(r.a), Number(r.b)]))];
  const info = ids.length ? await db.select({ profileId: players.profileId, alias: players.alias, country: players.country }).from(players).where(inArray(players.profileId, ids)) : [];
  const byId = new Map(info.map((p) => [p.profileId, p]));
  const who = (id: number) => byId.get(id) ?? { profileId: id, alias: `#${id}`, country: null };
  return list.map((r) => ({ a: who(Number(r.a)), b: who(Number(r.b)), games: r.games, wins: r.wins, ranked: r.ranked, lobby: r.lobby, lastAt: new Date(r.last_at) }));
}
