/**
 * Teste local do suíço com saída (regulamento da Pertupituh Cup): 16 jogadores 1v1, 3 vitórias classificam e 3 derrotas
 * eliminam, MD1 nas séries comuns e MD3 nas que valem vaga ou eliminação, desempate Median-Buchholz antes do confronto
 * direto, mata-mata com 8. Resultados manuais. Passe `--keep` pra deixar o torneio no banco (ver as telas) e
 * `--until=N` pra parar com a rodada N criada e ainda sem resultado (sem as conferências do fim).
 */
import { db, players, tournaments } from '@aoe2/db';
import { addTeam, createSwissRound, createTournament, recordGame, setTeamSeed, startBracket, suggestSwissRound, swissOptionsOf, swissStandings, tournamentBySlug } from '@aoe2/sync';
import { eq } from 'drizzle-orm';

const keep = process.argv.includes('--keep');
const until = Number(process.argv.find((a) => a.startsWith('--until='))?.slice(8) ?? 0);
const user = await db.query.users.findFirst();
if (!user) throw new Error('sem usuário local');
const slug = `teste-suico-saida-${Date.now().toString(36)}`;
const id = (await createTournament({
  slug, name: 'Teste suíço com saída', description: null, organizerName: null, organizerUrl: null, registrationClosed: true, ownerUserId: user.id,
  teamSize: 1, bestOf: 3, finalBestOf: 5, format: 'swiss_elim', groupCount: 0, advancePerGroup: 2, groupBestOf: 1, groupPlayAll: false,
  swissRounds: 5, swissAdvance: 8, swissExitAt: 3, swissDecisiveBestOf: 3, swissTiebreak: 'mb_h2h',
  maxTeams: 16, startsAt: null, maxPeakRating: 1150, minGames: 40, minRecentGames: null, prize: null,
}))!;
const some = await db.select({ profileId: players.profileId }).from(players).limit(16);
if (some.length < 16) throw new Error('banco local com menos de 16 jogadores');
const seedOf = new Map<number, number>();
for (const [i, p] of some.entries()) {
  const r = await addTeam(id, { profileIds: [p.profileId], status: 'confirmed', skipEligibility: true, name: `Jogador ${String(i + 1).padStart(2, '0')}` });
  if (!r.ok) throw new Error(`addTeam: ${JSON.stringify(r)}`);
  await setTeamSeed(r.teamId, i + 1); seedOf.set(r.teamId, i + 1);
}
const fail = (msg: string) => { console.error(`FALHOU: ${msg}`); process.exitCode = 1; };
const expectRounds: Record<number, { matches: number; bo3: number }> = { 1: { matches: 8, bo3: 0 }, 2: { matches: 8, bo3: 0 }, 3: { matches: 8, bo3: 4 }, 4: { matches: 6, bo3: 6 }, 5: { matches: 3, bo3: 3 } };
for (let round = 1; round <= 5; round++) {
  let t = (await tournamentBySlug(slug))!;
  const plan = suggestSwissRound(t);
  if (!plan) { fail(`sem sugestão na rodada ${round}`); break; }
  const res = await createSwissRound(id, plan);
  if (!res.ok) { fail(`createSwissRound ${round}: ${res.reason}`); break; }
  t = (await tournamentBySlug(slug))!;
  const ms = t.matches.filter((m) => m.stage === 'swiss' && m.round === round);
  const bo3 = ms.filter((m) => m.bestOf === 3).length;
  const name = (x: number | null) => t.teams.find((y) => y.id === x)?.name ?? '—';
  console.log(`\n== Rodada ${round}: ${ms.length} confrontos, ${bo3} em MD3`);
  const exp = expectRounds[round]!;
  if (ms.length !== exp.matches || bo3 !== exp.bo3) fail(`rodada ${round}: esperado ${exp.matches} confrontos e ${exp.bo3} em MD3`);
  if (round === until) break;
  for (const m of ms) {
    // o melhor seed vence, menos quando (seedA + seedB + rodada) é múltiplo de 4; MD3 fecha em 2–1
    const a = seedOf.get(m.teamAId!)!, b = seedOf.get(m.teamBId!)!;
    const best = a < b ? m.teamAId! : m.teamBId!, worst = a < b ? m.teamBId! : m.teamAId!;
    const winner = (a + b + round) % 4 === 0 ? worst : best, loser = winner === best ? worst : best;
    const order = m.bestOf === 3 ? [winner, loser, winner] : [winner];
    for (const w of order) await recordGame(m.id, w, { source: 'manual' });
    console.log(`  ${name(m.teamAId)} × ${name(m.teamBId)} (MD${m.bestOf}) → ${name(winner)}`);
  }
}
if (until > 0) { console.log(`\nmantido: /pt/tournaments/${slug}`); process.exit(process.exitCode ?? 0); }
let t = (await tournamentBySlug(slug))!;
const rows = swissStandings(t.teams, t.matches, swissOptionsOf(t));
console.log('\n== Classificação final');
for (const [i, r] of rows.entries()) console.log(`  ${String(i + 1).padStart(2)} ${t.teams.find((x) => x.id === r.teamId)!.name}  ${r.wins}-${r.losses}  MB ${r.buchholz}  h2h ${r.h2h}  saldo ${r.gamesWon - r.gamesLost}  ${r.state}`);
const q = rows.filter((r) => r.state === 'qualified').length, e = rows.filter((r) => r.state === 'eliminated').length;
if (q !== 8 || e !== 8) fail(`esperado 8 classificados e 8 eliminados, veio ${q} e ${e}`);
if (rows.slice(0, 8).some((r) => r.state !== 'qualified')) fail('classificados fora do topo');
if (rows.slice(0, 8).some((r, i) => i > 0 && r.losses < rows[i - 1]!.losses)) fail('3-0 deveria vir antes de 3-1 e de 3-2');
if (suggestSwissRound(t) != null) fail('ainda sugere rodada depois da 5ª');
console.log('\nchave:', JSON.stringify(await startBracket(id)));
t = (await tournamentBySlug(slug))!;
const pos = new Map(rows.map((r, i) => [r.teamId, i + 1]));
const qf = t.matches.filter((m) => m.stage === 'bracket' && m.round === 1).sort((x, y) => x.position - y.position);
console.log('quartas:', qf.map((m) => `${pos.get(m.teamAId!)}º×${pos.get(m.teamBId!)}º MD${m.bestOf}`).join('  '));
if (qf.length !== 4 || qf.some((m) => pos.get(m.teamAId!)! + pos.get(m.teamBId!)! !== 9 || m.bestOf !== 3)) fail('quartas deveriam ser 1×8, 2×7, 3×6, 4×5 em MD3');
const final = t.matches.find((m) => m.stage === 'bracket' && m.nextMatchId == null);
if (final?.bestOf !== 5) fail('final deveria ser MD5');
if (keep) console.log(`\nmantido: /pt/tournaments/${slug}`);
else { await db.delete(tournaments).where(eq(tournaments.id, id)); console.log('\nlimpo'); }
console.log(process.exitCode ? '\nRESULTADO: FALHOU' : '\nRESULTADO: OK');
process.exit(process.exitCode ?? 0);
