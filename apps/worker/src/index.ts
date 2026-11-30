/**
 * Worker de sincronização. Roda em loop; cada ciclo escolhe quem sincronizar por prioridade:
 *   - inscrito em liga com temporada aberta ou em torneio em andamento: a cada 15 min
 *   - trazido automaticamente pra liga (adversário) e não reivindicado: a cada 6 h
 *   - reivindicado (tem dono) ou seguido por alguém: a cada 60 min
 *   - só adicionado, visto nos últimos 30 dias: a cada 6 h
 * Jogador sem dono e sem visita recente não entra no ciclo; a página dele sincroniza sob demanda.
 * Antes de detectar, vira o mês da Liga Global. Depois de gravar partidas, detecta as de liga e de torneio,
 * apura o pódio do mês que acabou, tira o retrato semanal das posições, envia os avisos pendentes ao Discord
 * e registra cada etapa em sync_runs (página de status).
 * Depois lê a gravação das partidas de liga novas, guarda os números de treino (sem IA; docs/TREINO.md) e concede
 * o desafio da semana a quem cumpriu. Guarda no site o replay dos jogos de torneio detectados (replays.ts: o oficial
 * some depois de uns 2 meses). Relê os clãs (elenco a cada 6 h, ratings a cada 1 h) e tira a foto semanal deles (clans.ts).
 * Uma vez por dia apaga as partidas vencidas (retention.ts: 45 dias pra quem não reivindicou o perfil).
 * Em paralelo, a cada 10 s, processa a fila de análises de partida (replay → IA) e, a cada 30 s, lê os lobbies
 * abertos por quem está disponível pra treinar (só chama a API se alguém estiver).
 */
import { db, playerFollows, players } from '@aoe2/db';
import {
  activeLeagueProfileIds, activeTournamentProfileIds, archiveTournamentReplays, syncClans, autoJoinOpponents, autoLeagueProfileIds, awardChallenges, awardMonthlyPodiums, closeIncident, collectLeagueMetrics, detectLeagueMatches, detectTournamentGames, openIncident,
  processNotifications, processQueuedAnalyses, purgeExpiredSparring, purgeOldMatches, recordSyncRun, retentionDue, rollMonthlySeasons, syncMatchHistory, syncOpenLobbies, syncRatingsByProfileIds, takeWeeklySnapshots,
} from '@aoe2/sync';
import { and, gt, inArray, isNotNull, isNull, lt, notInArray, or, sql } from 'drizzle-orm';

const ONCE = process.argv.includes('--once');
const CYCLE_MS = 5 * 60 * 1000;
const ANALYSIS_MS = 10 * 1000;
const LOBBY_MS = 30 * 1000;
const log = (...a: unknown[]) => console.log(new Date().toISOString(), ...a);

const PICK_LIMIT = 500;

/**
 * Até PICK_LIMIT jogadores vencidos, preenchendo por faixa de prioridade (liga/torneio → reivindicado ou seguido →
 * trazido pra liga → visto) e, dentro da faixa, pelo sync mais antigo. Antes era uma consulta só, sem ordem: com
 * ~150 mil "vistos" vencidos, jogador de torneio passava dias sem sincronizar (medido em 30/11/2026).
 */
async function pickDue(): Promise<number[]> {
  const now = new Date();
  const m15 = new Date(now.getTime() - 15 * 60 * 1000);
  const h1 = new Date(now.getTime() - 60 * 60 * 1000);
  const h6 = new Date(now.getTime() - 6 * 60 * 60 * 1000);
  const d30 = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
  const staleBefore = (d: Date) => or(isNull(players.lastSyncedAt), lt(players.lastSyncedAt, d));
  const inLeague = [...new Set([...(await activeLeagueProfileIds()), ...(await activeTournamentProfileIds())])];
  const autoIds = await autoLeagueProfileIds();
  const tiers = [
    inLeague.length ? and(inArray(players.profileId, inLeague), staleBefore(m15)) : undefined,
    and(or(isNotNull(players.claimedByUserId), inArray(players.id, db.select({ id: playerFollows.playerId }).from(playerFollows))), staleBefore(h1)),
    autoIds.length ? and(inArray(players.profileId, autoIds), staleBefore(h6)) : undefined,
    and(isNull(players.claimedByUserId), gt(players.lastViewedAt, d30), staleBefore(h6)),
  ];
  const picked: number[] = [];
  for (const where of tiers) {
    if (!where || picked.length >= PICK_LIMIT) continue;
    const rows = await db.select({ profileId: players.profileId }).from(players)
      .where(picked.length ? and(where, notInArray(players.profileId, picked)) : where)
      .orderBy(sql`${players.lastSyncedAt} asc nulls first`)
      .limit(PICK_LIMIT - picked.length);
    picked.push(...rows.map((r) => r.profileId));
  }
  return picked;
}

const API_INCIDENT = 'Servidor do jogo sem resposta';

async function cycle() {
  const t0 = new Date();
  const due = await pickDue();
  if (due.length === 0) { log('nada a sincronizar'); await recordSyncRun('league', t0, { players: 0 }); }
  else {
    log(`sincronizando ${due.length} jogadores`);
    try {
      const n = await syncRatingsByProfileIds(due);
      const { matches } = await syncMatchHistory(due);
      log(`ok: ${n} ratings, ${matches} partidas novas`);
      await recordSyncRun('league', t0, { players: due.length, matches });
      await closeIncident(API_INCIDENT);
    } catch (e) {
      const msg = (e as Error).message;
      await recordSyncRun('league', t0, { players: due.length, ok: false, error: msg });
      if (/HTTP 5\d\d|falha de rede|timeout/i.test(msg)) await openIncident(API_INCIDENT, msg.slice(0, 300), 'major');
      throw e;
    }
  }
  const t1 = new Date();
  if (await rollMonthlySeasons()) log('virada do mês: nova temporada da Liga Global');
  const league = await detectLeagueMatches();
  if (league) log(`${league} partidas de liga detectadas`);
  const games = await detectTournamentGames();
  if (games) log(`${games} jogos de torneio detectados`);
  await recordSyncRun('detect', t1, { matches: league + games });
  const medals = await awardMonthlyPodiums();
  if (medals) log(`${medals} medalhas do pódio do mês`);
  try {
    const auto = await autoJoinOpponents();
    if (auto) log(`${auto} adversários trazidos pra liga`);
  } catch (e) { log('erro no auto-join:', (e as Error).message); }
  const tm = new Date();
  try {
    const m = await collectLeagueMetrics();
    if (m.parsed || m.unavailable || m.failed) {
      log(`métricas de treino: ${m.parsed} gravações lidas, ${m.unavailable} indisponíveis, ${m.failed} falhas`);
      await recordSyncRun('metrics', tm, { matches: m.parsed });
    }
    const awards = await awardChallenges();
    if (awards) log(`${awards} desafios da semana cumpridos`);
  } catch (e) {
    log('erro nas métricas de treino:', (e as Error).message);
    await recordSyncRun('metrics', tm, { ok: false, error: (e as Error).message });
  }
  const trp = new Date();
  try {
    const r = await archiveTournamentReplays();
    if (r.stored || r.missing) {
      log(`replays de torneio: ${r.stored} guardados, ${r.missing} sem arquivo no servidor oficial`);
      await recordSyncRun('replays', trp, { matches: r.stored });
    }
  } catch (e) {
    log('erro nos replays de torneio:', (e as Error).message);
    await recordSyncRun('replays', trp, { ok: false, error: (e as Error).message }).catch(() => undefined);
  }
  const tcl = new Date();
  try {
    const c = await syncClans();
    if (c.clans || c.snapshots) {
      log(`clãs: ${c.clans} atualizados, ${c.players} jogadores, ${c.snapshots} posições no fechamento da semana`);
      await recordSyncRun('clans', tcl, { players: c.players, matches: c.snapshots });
    }
  } catch (e) {
    log('erro nos clãs:', (e as Error).message);
    await recordSyncRun('clans', tcl, { ok: false, error: (e as Error).message }).catch(() => undefined);
  }
  const t2 = new Date();
  const snaps = await takeWeeklySnapshots();
  if (snaps) { log(`${snaps} posições fotografadas (semana)`); await recordSyncRun('snapshot', t2, { players: snaps }); }
  try { const purged = await purgeExpiredSparring(); if (purged) log(`${purged} disponibilidades de treino vencidas apagadas`); } catch (e) { log('erro na limpeza do treino:', (e as Error).message); }
  const tr = new Date();
  try {
    if (await retentionDue()) {
      const gone = await purgeOldMatches();
      log(`retenção: ${gone} partidas antigas apagadas`);
      await recordSyncRun('retention', tr, { matches: gone });
    }
  } catch (e) {
    log('erro na retenção:', (e as Error).message);
    await recordSyncRun('retention', tr, { ok: false, error: (e as Error).message }).catch(() => undefined);
  }
  const t3 = new Date();
  try {
    const sent = await processNotifications();
    if (sent) log(`${sent} avisos enviados ao Discord`);
    await recordSyncRun('notify', t3, { matches: sent });
  } catch (e) {
    log('erro nos avisos:', (e as Error).message);
    await recordSyncRun('notify', t3, { ok: false, error: (e as Error).message });
  }
}

async function analysisLoop() {
  for (;;) {
    const t0 = new Date();
    try {
      const n = await processQueuedAnalyses();
      if (n) { log(`${n} análises processadas`); await recordSyncRun('analysis', t0, { matches: n }); }
    } catch (e) { log('erro nas análises:', (e as Error).message); await recordSyncRun('analysis', t0, { ok: false, error: (e as Error).message }).catch(() => undefined); }
    if (ONCE) return;
    await new Promise((r) => setTimeout(r, ANALYSIS_MS));
  }
}

async function lobbyLoop() {
  let last = -1;
  for (;;) {
    try {
      const n = await syncOpenLobbies();
      if (n !== last) { if (n || last > 0) log(`lobbies de treino abertos: ${n}`); last = n; }
    } catch (e) { log('erro nos lobbies:', (e as Error).message); }
    if (ONCE) return;
    await new Promise((r) => setTimeout(r, LOBBY_MS));
  }
}

const analyses = analysisLoop();
const lobbies = lobbyLoop();
for (;;) {
  try { await cycle(); } catch (e) { log('erro no ciclo:', (e as Error).message); }
  if (ONCE) break;
  await new Promise((r) => setTimeout(r, CYCLE_MS));
}
await analyses;
await lobbies;
process.exit(0);
