/**
 * Replays (decisão do Eric, 30/11/2026). O servidor oficial (aoe.ms) guarda o replay que cada jogador sobe, e nem
 * todos sobem, por uns 2 meses (medido em 30/11/2026: baixou até 64 dias, nenhum com 77). O site mostra o link que
 * leva direto pra lá, sem passar o arquivo pelo nosso servidor, e só guarda cópia dos jogos de torneio, em
 * REPLAY_DIR/<partida>.zip (volume `replays` no compose de produção).
 */
import { mkdir, rename, unlink, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { and, asc, eq, inArray, isNotNull, sql } from 'drizzle-orm';
import { db, matchMembers, matches, storedReplays } from '@aoe2/db';

/** Até quantos dias depois da partida o link aparece. */
export const REPLAY_LINK_DAYS = 60;
/** Até quantos dias a rota ainda pergunta ao servidor oficial (folga sobre o link). */
export const REPLAY_PROBE_DAYS = 80;
const DAY_MS = 24 * 60 * 60 * 1000;
const MAX_BYTES = 60 * 1024 * 1024;
/** Tentativas de guardar antes de desistir (a espera cresce 1 h por tentativa). */
const MAX_ATTEMPTS = 10;
const UA = 'aoe2-ligas/0.1 (+portal de ligas; contato no site)';

export const officialReplayUrl = (matchId: number, profileId: number) => `https://aoe.ms/replay/?gameId=${matchId}&profileId=${profileId}`;
/** Pasta das cópias. Sem REPLAY_DIR (dev), a pasta temporária do sistema, que o web e o worker enxergam igual. */
export const replayDir = () => process.env.REPLAY_DIR || path.join(os.tmpdir(), 'feudal-league-replays');
export const replayFile = (matchId: number) => path.join(replayDir(), `${matchId}.zip`);
/** Caminho da rota que entrega o replay (cópia do site ou redirecionamento pro oficial). */
export const replayPath = (matchId: number) => `/replay/${matchId}`;

/** O link oficial ainda deve funcionar: partida terminada há menos de REPLAY_LINK_DAYS dias. */
export const replayLinkFresh = (completedAt: Date, now = Date.now()) => now - completedAt.getTime() < REPLAY_LINK_DAYS * DAY_MS;

/** Partidas com cópia do replay no site, dentre `matchIds`. */
export async function storedReplayIds(matchIds: number[]): Promise<Set<number>> {
  const ids = [...new Set(matchIds)];
  if (ids.length === 0) return new Set();
  const rows = await db.select({ id: storedReplays.matchId }).from(storedReplays)
    .where(and(inArray(storedReplays.matchId, ids), isNotNull(storedReplays.storedAt)));
  return new Set(rows.map((r) => r.id));
}

/** Fim da partida e participantes (na ordem do time), pra achar quem subiu o replay. */
export async function replayCandidates(matchId: number): Promise<{ completedAt: Date; profileIds: number[] } | null> {
  const m = await db.query.matches.findFirst({ where: eq(matches.id, matchId), columns: { completedAt: true } });
  if (!m) return null;
  const rows = await db.select({ p: matchMembers.profileId }).from(matchMembers)
    .where(eq(matchMembers.matchId, matchId)).orderBy(asc(matchMembers.team), asc(matchMembers.profileId));
  return { completedAt: m.completedAt, profileIds: rows.map((r) => r.p) };
}

/** Pede o replay de um participante; devolve a resposta só se for o arquivo (o servidor não aceita HEAD). */
async function request(matchId: number, profileId: number, timeoutMs: number): Promise<Response | null> {
  try {
    const res = await fetch(officialReplayUrl(matchId, profileId), { redirect: 'follow', signal: AbortSignal.timeout(timeoutMs), headers: { 'user-agent': UA } });
    if (res.ok && /zip|octet-stream/i.test(res.headers.get('content-type') ?? '')) return res;
    await res.body?.cancel().catch(() => undefined);
  } catch { /* rede ou tempo esgotado: conta como sem replay */ }
  return null;
}

/** Primeiro participante (na ordem dada) com replay no servidor oficial. Lê só o começo da resposta. */
export async function findOfficialReplay(matchId: number, profileIds: number[]): Promise<number | null> {
  const found = await Promise.all(profileIds.slice(0, 8).map(async (p) => {
    const res = await request(matchId, p, 15_000);
    if (!res) return null;
    await res.body?.cancel().catch(() => undefined);
    return p;
  }));
  return found.find((p) => p != null) ?? null;
}

/**
 * Guarda no site o replay dos jogos de torneio detectados (no máximo `limit` partidas por vez). Partida sem replay
 * no servidor oficial ganha nova tentativa depois de 1 h × tentativas, até MAX_ATTEMPTS.
 */
export async function archiveTournamentReplays(limit = 10): Promise<{ stored: number; missing: number }> {
  const due = await db.execute<{ match_id: string | number }>(sql`
    select distinct g.match_id, m.completed_at
    from tournament_games g
    join matches m on m.id = g.match_id
    left join stored_replays s on s.match_id = g.match_id
    where m.completed_at > now() - make_interval(days => ${REPLAY_PROBE_DAYS})
      and (s.match_id is null
        or (s.stored_at is null and s.attempts < ${MAX_ATTEMPTS} and s.last_try_at < now() - s.attempts * interval '1 hour'))
    order by m.completed_at desc
    limit ${limit}`);
  let stored = 0, missing = 0;
  for (const row of Array.from(due)) {
    const id = Number(row.match_id);
    const cand = await replayCandidates(id);
    let error = 'nenhum participante tem replay no servidor oficial';
    let saved = false;
    for (const p of cand?.profileIds ?? []) {
      const res = await request(id, p, 60_000);
      if (!res) continue;
      const tmp = `${replayFile(id)}.${process.pid}.tmp`;
      try {
        const declared = Number(res.headers.get('content-length') ?? 0);
        if (declared > MAX_BYTES) { await res.body?.cancel().catch(() => undefined); error = `arquivo grande demais (${declared} bytes)`; continue; }
        const buf = Buffer.from(await res.arrayBuffer());
        if (buf.length === 0 || buf.length > MAX_BYTES) { error = `tamanho inesperado (${buf.length} bytes)`; continue; }
        await mkdir(replayDir(), { recursive: true });
        await writeFile(tmp, buf);
        await rename(tmp, replayFile(id));
        const now = new Date();
        await db.insert(storedReplays).values({ matchId: id, profileId: p, bytes: buf.length, storedAt: now, attempts: 1, lastTryAt: now })
          .onConflictDoUpdate({ target: storedReplays.matchId, set: { profileId: p, bytes: buf.length, storedAt: now, lastTryAt: now, error: null, attempts: sql`${storedReplays.attempts} + 1` } });
        saved = true;
        break;
      } catch (e) {
        error = (e as Error).message.slice(0, 300);
        await unlink(tmp).catch(() => undefined);
      }
    }
    if (saved) { stored++; continue; }
    missing++;
    const now = new Date();
    await db.insert(storedReplays).values({ matchId: id, attempts: 1, lastTryAt: now, error })
      .onConflictDoUpdate({ target: storedReplays.matchId, set: { attempts: sql`${storedReplays.attempts} + 1`, lastTryAt: now, error } });
  }
  return { stored, missing };
}
