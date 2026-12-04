import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { ExternalLink, ShieldCheck, Trophy } from 'lucide-react';
import { db, leagues, players } from '@aoe2/db';
import { canManageTournament, crossGroupsOrder, eligibilityOf, groupStandings, replayLinkFresh, rm1v1RatingsOf, seedOrder, storedReplayIds, suggestSwissRound, teamIdsOfSession, swissOptionsOf, swissProgress, swissStandings, tournamentBySlug, tournamentImageVersion, tournamentStatusKey, type GroupRow, type MatchFull, type TeamFull, type TournamentStatusKey } from '@aoe2/sync';
import { eq } from 'drizzle-orm';
import { Breadcrumbs } from '@/components/breadcrumbs';
import { Bracket } from '@/components/bracket';
import { Flag } from '@/components/flag';
import { GroupStage } from '@/components/group-stage';
import { Linkified } from '@/components/linkified';
import { MatchAgenda, type AgendaItem } from '@/components/match-agenda';
import { PageTabs } from '@/components/page-tabs';
import type { StageReplays } from '@/components/stage-match-row';
import { SwissStage } from '@/components/swiss-stage';
import { BracketEmpty, type PreviewSlot } from '@/components/tournament/bracket-empty';
import { NextMatchCard, type PathRow } from '@/components/tournament/next-match';
import { ReportGameForm, type ReportOption } from '@/components/tournament/report-game-form';
import { RulesCards } from '@/components/tournament/rules-cards';
import { leadOf, rulesFromDescription } from '@/components/tournament/rules-text';
import { SectionHead } from '@/components/tournament/section-head';
import { StandingsTop, type TopItem } from '@/components/tournament/standings-top';
import { SwissPlanForm } from '@/components/tournament/swiss-plan-form';
import { TeamSearch } from '@/components/tournament/team-search';
import { TeamsTable } from '@/components/tournament/teams-table';
import { CARD, CARD_BTN, CARD_TITLE, LOSS_TEXT, WIN_TEXT } from '@/components/tournament/ui';
import { Link } from '@/i18n/navigation';
import { sessionPlayer } from '@/lib/leagues';
import { SITE_TZ } from '@/lib/format';
import { addTeamAction, cancelAction, redrawGroupsAction, registerTeamAction, startBracketAction, startGroupsAction, undoGameAction, undoSwissRoundAction } from '../actions';

type Props = { params: Promise<{ locale: string; slug: string }>; searchParams: Promise<{ ok?: string; err?: string; id?: string; rules?: string; tab?: string; round?: string }> };
type Status = TournamentStatusKey;
const ERRS = ['closed', 'full', 'size', 'player_taken', 'player_missing', 'duplicate', 'ineligible', 'few_teams', 'groups_open', 'status', 'no_groups', 'has_games', 'round_open', 'rounds_done', 'pairs', 'when'] as const;
type Err = (typeof ERRS)[number];
const RULES = ['peak', 'games', 'recent', 'no_rating'] as const;
type Rule = (typeof RULES)[number];
/** Abas da página (`?tab=`), na ordem da barra. A que não se aplica ao torneio cai em overview. */
const TABS = ['overview', 'swiss', 'groups', 'bracket', 'teams', 'rules', 'admin'] as const;
type Tab = (typeof TABS)[number];

const closed = (m: MatchFull) => m.status === 'done' || m.status === 'walkover';
const bothTeams = (m: MatchFull) => m.teamAId != null && m.teamBId != null;
const signed = (n: number) => (n > 0 ? `+${n}` : String(n));
const isPow2 = (n: number) => n >= 4 && (n & (n - 1)) === 0;
/** Cartão da fase na aba Organização: borda verde, como no protótipo. */
const PHASE_CARD = 'flex flex-col gap-3 rounded border border-moss-500 bg-stone-800 px-[1.1rem] py-4';
const HINT = 'text-[0.8rem] text-parchment-400';
const CARD_TEXT = 'text-sm leading-5 text-parchment-300';

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const t = await tournamentBySlug(slug);
  return { title: t?.name ?? slug };
}

export default async function TournamentPage({ params, searchParams }: Props) {
  const { locale, slug } = await params;
  setRequestLocale(locale);
  const flash = await searchParams;
  const t = await getTranslations('tournaments');
  const tn = await getTranslations('nav');

  const tour = await tournamentBySlug(slug);
  if (!tour || tour.status === 'cancelled') notFound();
  const { session, player } = await sessionPlayer();
  // isOwner = pode gerenciar (dono ou co-organizador); cancelar é só do dono
  const isOwner = await canManageTournament(tour, session);
  const isMainOwner = session != null && tour.ownerUserId === session.uid;
  const owner = tour.ownerUserId ? await db.query.players.findFirst({ where: eq(players.claimedByUserId, tour.ownerUserId) }) : null;
  const teams = new Map<number, TeamFull>(tour.teams.map((x) => [x.id, x]));
  const visibleTeams = tour.teams.filter((x) => x.status !== 'withdrawn' || isOwner);
  const myTeam = player ? tour.teams.find((x) => x.status !== 'withdrawn' && x.members.some((m) => m.playerId === player.id)) ?? null : null;
  const eligibility = player && tour.status === 'open' && !myTeam ? await eligibilityOf(tour, player.id) : null;
  const hasReqs = tour.maxPeakRating != null || tour.minGames != null || tour.minRecentGames != null;
  const isSwiss = tour.format === 'swiss_elim';
  const hasGroups = tour.groupCount > 0;
  const groupMatches = tour.matches.filter((m) => m.stage === 'group');
  const bracketMatches = tour.matches.filter((m) => m.stage === 'bracket');
  const swissMatches = tour.matches.filter((m) => m.stage === 'swiss');
  const standings: Map<number, GroupRow[]> = hasGroups ? groupStandings(tour) : new Map();
  const finalMatch = bracketMatches.find((m) => m.nextMatchId == null) ?? null;
  const champion = tour.status === 'finished' ? finalMatch?.winnerTeamId ?? null : null;
  const anyGame = tour.matches.some((m) => m.games.length > 0);
  const groupsDone = groupMatches.filter(closed).length;
  const swiss = swissProgress(tour);
  const swissDone = isSwiss && swiss.round >= tour.swissRounds && swiss.open === 0;
  const lastSwissRound = swissMatches.filter((m) => m.round === swiss.round);
  const registrationOpen = tour.status === 'open' && !tour.registrationClosed;
  const ratingOf = await rm1v1RatingsOf(tour.teams.flatMap((x) => x.members.map((m) => m.playerId)));
  const teamRatings = new Map<number, number>();
  for (const x of tour.teams) {
    const rs = x.members.map((m) => ratingOf.get(m.playerId)).filter((r): r is number => r != null);
    if (rs.length > 0) teamRatings.set(x.id, Math.round(rs.reduce((a, b) => a + b, 0) / rs.length));
  }
  const bracketRounds = Math.max(0, ...bracketMatches.map((m) => m.round));
  // replay por jogo: cópia guardada pelo site ou, dentro do prazo, o servidor oficial (playedAt = fim da partida)
  const gameMatches = tour.matches.flatMap((m) => m.games.flatMap((g) => (g.matchId != null ? [{ id: g.matchId, at: g.playedAt }] : [])));
  const storedReplays = await storedReplayIds(gameMatches.map((g) => g.id));
  const trp = await getTranslations('replay');
  const replays: StageReplays = {
    available: new Set(gameMatches.filter((g) => storedReplays.has(g.id) || replayLinkFresh(g.at)).map((g) => g.id)),
    label: trp('games'), gameTitle: (n) => trp('game', { n }),
  };
  const swissRows = isSwiss ? swissStandings(tour.teams, tour.matches, swissOptionsOf(tour)) : [];
  /** Suíço com saída: N vitórias classificam, N derrotas eliminam (null = todos jogam todas as rodadas). */
  const swissExit = isSwiss ? tour.swissExitAt : null;
  const swissDecisive = swissExit && tour.swissDecisiveBestOf && tour.swissDecisiveBestOf !== tour.groupBestOf ? tour.swissDecisiveBestOf : null;
  const swissFormatText = swissExit ? t('swiss.formatExit', { n: swissExit, adv: tour.swissAdvance }) : t('swiss.format', { rounds: tour.swissRounds, adv: tour.swissAdvance });
  const swissBestOfText = swissDecisive ? t('swiss.bestOfLineExit', { n: tour.groupBestOf, d: swissDecisive }) : tour.groupPlayAll ? t('swiss.playAllLine', { n: tour.groupBestOf }) : t('swiss.bestOfLine', { n: tour.groupBestOf });
  const swissPlayed = swissRows.some((r) => r.played > 0);
  const groupsPlayed = [...standings.values()].some((rows) => rows.some((r) => r.played > 0));
  const swissPlan = isSwiss && isOwner ? suggestSwissRound(tour, teamRatings) : null;
  const undoableRound = isSwiss && tour.status === 'groups' && swiss.round > 0 && lastSwissRound.every((m) => m.games.length === 0) ? swiss.round : null;
  const myMatch = myTeam && (tour.status === 'groups' || tour.status === 'running') ? tour.matches.find((m) => m.status === 'ready' && (m.teamAId === myTeam.id || m.teamBId === myTeam.id)) ?? null : null;
  const oppTeam = myMatch && myTeam ? teams.get((myMatch.teamAId === myTeam.id ? myMatch.teamBId : myMatch.teamAId) ?? -1) ?? null : null;
  const currentBracketRound = Math.min(Infinity, ...bracketMatches.filter((m) => !closed(m)).map((m) => m.round));
  const leagueOf = tour.leagueId ? await db.query.leagues.findFirst({ where: eq(leagues.id, tour.leagueId), columns: { slug: true, name: true } }) : null;
  const activeTeamCount = visibleTeams.filter((x) => x.status !== 'withdrawn').length;
  const imageV = await tournamentImageVersion(tour.id);
  const { topics, maps } = rulesFromDescription(tour.description);
  const lead = leadOf(topics);
  const hasRules = Boolean(tour.description?.trim() || tour.prize);

  // abas: a da URL, se existir neste torneio; senão a visão geral
  const avail: Tab[] = ['overview', ...(isSwiss ? ['swiss' as const] : hasGroups ? ['groups' as const] : []), 'bracket', 'teams', ...(hasRules ? ['rules' as const] : []), ...(isOwner ? ['admin' as const] : [])];
  const tab: Tab = (avail as string[]).includes(flash.tab ?? '') ? (flash.tab as Tab) : 'overview';
  const base = `/tournaments/${tour.slug}`;
  const tabHref = (k: Tab) => (k === 'overview' ? base : `${base}?tab=${k}`);
  // rodada dos confrontos (chips `?round=`): padrão = a atual
  const reqRound = Number(flash.round);
  const swissRoundList = [...new Set(swissMatches.map((m) => m.round))];
  const swissSel = swissRoundList.includes(reqRound) ? reqRound : swiss.round;
  const groupRoundList = [...new Set(groupMatches.map((m) => m.round))].sort((a, b) => a - b);
  const openGroupRounds = groupMatches.filter((m) => !closed(m)).map((m) => m.round);
  const groupCurrent = tour.status === 'groups' && openGroupRounds.length > 0 ? Math.min(...openGroupRounds) : null;
  const groupSel = groupRoundList.includes(reqRound) ? reqRound : groupCurrent ?? groupRoundList.at(-1) ?? 1;
  const formRound = (tab === 'swiss' && swissRoundList.includes(reqRound)) || (tab === 'groups' && groupRoundList.includes(reqRound)) ? reqRound : null;

  // datas sempre em Brasília. Agenda: dia da semana + data (ou hoje/amanhã) e hora
  const dts = new Intl.DateTimeFormat(locale, { dateStyle: 'short', timeStyle: 'short', timeZone: SITE_TZ });
  const startFmt = new Intl.DateTimeFormat(locale, { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', timeZone: SITE_TZ });
  const ymd = new Intl.DateTimeFormat('en-CA', { year: 'numeric', month: '2-digit', day: '2-digit', timeZone: SITE_TZ });
  const dayFmt = new Intl.DateTimeFormat(locale, { weekday: 'short', day: '2-digit', month: '2-digit', timeZone: SITE_TZ });
  const timeFmt = new Intl.DateTimeFormat(locale, { hour: '2-digit', minute: '2-digit', timeZone: SITE_TZ });
  const now = new Date();
  const today = ymd.format(now), tomorrow = ymd.format(new Date(now.getTime() + 86_400_000));
  // "sex., 04/12" → "sex 04/12", como no protótipo
  const agendaDay = (d: Date) => { const k = ymd.format(d); return k === today ? t('agenda.today') : k === tomorrow ? t('agenda.tomorrow') : dayFmt.format(d).replace(/[.,]/g, ''); };
  const whenShort = (d: Date) => `${agendaDay(d)} · ${timeFmt.format(d)}`;

  const ruleNames = (rules?: string) => (rules ?? '').split(',').filter((r): r is Rule => (RULES as readonly string[]).includes(r)).map((r) => t(`requirements.rule.${r}`)).join(', ');
  const errText = (e: string) => {
    const k = (ERRS as readonly string[]).includes(e) ? (e as Err) : 'status';
    return t(`err.${k}`, { n: tour.teamSize, id: flash.id ?? '', rules: ruleNames(flash.rules) });
  };
  const roundName = (round: number, rounds: number) => (round === rounds ? t('final') : round === rounds - 1 ? t('semis') : round === rounds - 2 ? t('quarters') : t('round', { n: round }));
  const statusKey = tournamentStatusKey(tour);
  const currentLabel = tour.status === 'open' ? t(`status.${statusKey as 'open' | 'closed'}`) : tour.status === 'finished' ? t('status.finished')
    : tour.status === 'groups' && isSwiss ? t('swiss.roundOf', { n: swiss.round, total: tour.swissRounds })
    : tour.status === 'groups' || !Number.isFinite(currentBracketRound) ? t('status.groups') : roundName(currentBracketRound, bracketRounds);
  const teamName = (id: number | null) => (id == null ? t('tbd') : teams.get(id)?.name ?? '?');
  const stageLabel = (m: MatchFull) => (m.stage === 'group' ? t('group', { n: m.groupNo ?? 0 }) : m.stage === 'swiss' ? t('swiss.roundOf', { n: m.round, total: tour.swissRounds }) : roundName(m.round, bracketRounds));

  // confrontos jogados da fase atual (rodada do suíço, fase de grupos inteira ou rodada da chave, sem as folgas)
  let played: { done: number; total: number } | null = null;
  if (tour.status === 'groups' || (tour.status === 'running' && Number.isFinite(currentBracketRound))) {
    const ms = (tour.status === 'running' ? bracketMatches.filter((m) => m.round === currentBracketRound) : isSwiss ? lastSwissRound : groupMatches).filter(bothTeams);
    if (ms.length > 0) played = { done: ms.filter(closed).length, total: ms.length };
  }

  // agenda: confrontos abertos com os dois times; marca a organização ou um jogador de um dos times
  const sessionTeams = await teamIdsOfSession(tour.id, session);
  const stageRank = { group: 0, swiss: 1, bracket: 2 } as Record<string, number>;
  const agenda: AgendaItem[] = (tour.status === 'groups' || tour.status === 'running' ? tour.matches : [])
    .filter((m) => m.status === 'ready' && bothTeams(m))
    .sort((a, b) => (a.scheduledAt?.getTime() ?? Infinity) - (b.scheduledAt?.getTime() ?? Infinity) || (stageRank[a.stage] ?? 9) - (stageRank[b.stage] ?? 9) || a.round - b.round || a.position - b.position)
    .map((m) => ({
      m, round: stageLabel(m),
      canEdit: isOwner || sessionTeams.has(m.teamAId!) || sessionTeams.has(m.teamBId!),
      mine: myTeam != null && (m.teamAId === myTeam.id || m.teamBId === myTeam.id),
    }));

  const hidden = (
    <>
      <input type="hidden" name="locale" value={locale} />
      <input type="hidden" name="tournamentId" value={tour.id} />
      <input type="hidden" name="slug" value={tour.slug} />
      <input type="hidden" name="tab" value={tab} />
      {formRound != null && <input type="hidden" name="round" value={formRound} />}
    </>
  );
  const field = 'w-full rounded border border-gold-700/60 bg-stone-950/60 px-3 py-2 text-parchment-50';

  /* ─────────── visão geral ─────────── */

  // seu caminho: no suíço e nos grupos, o resultado de cada rodada + a classificação; na chave, o caminho até a final
  const myPath: PathRow[] = [];
  if (myMatch && myTeam) {
    const me = myTeam.id;
    const involves = (m: MatchFull) => m.teamAId === me || m.teamBId === me;
    const phase1Cell = (m: MatchFull): Omit<PathRow, 'label'> => {
      if (m.teamBId == null) return { value: t('path.bye'), tone: 'win' };
      if (closed(m)) {
        const won = m.winnerTeamId === me;
        if (m.status === 'walkover') return { value: t('walkover'), tone: won ? 'win' : 'loss' };
        const mine = m.teamAId === me ? m.scoreA : m.scoreB, theirs = m.teamAId === me ? m.scoreB : m.scoreA;
        return { value: t(won ? 'path.wonScore' : 'path.lostScore', { score: `${mine}–${theirs}` }), tone: won ? 'win' : 'loss' };
      }
      if (m.status === 'ready') return { value: m.scheduledAt ? agendaDay(m.scheduledAt) : t('matchTbd'), tone: 'next' };
      return { value: t('path.pending'), tone: 'muted' };
    };
    if (myMatch.stage === 'swiss') {
      for (let r = 1; r <= swiss.round; r++) {
        const m = swissMatches.find((x) => x.round === r && involves(x));
        if (m) myPath.push({ label: t('round', { n: r }), ...phase1Cell(m) });
      }
      const pos = swissRows.findIndex((r) => r.teamId === me);
      if (pos >= 0 && swissPlayed) myPath.push({ label: t('path.standingLabel'), value: t('path.standing', { pos: pos + 1, adv: tour.swissAdvance }), tone: 'plain' });
    } else if (myMatch.stage === 'group') {
      for (const m of groupMatches.filter(involves).sort((a, b) => a.round - b.round)) myPath.push({ label: t('round', { n: m.round }), ...phase1Cell(m) });
      const rows = standings.get(myTeam.groupNo ?? -1) ?? [];
      const pos = rows.findIndex((r) => r.teamId === me);
      if (pos >= 0 && rows.some((r) => r.played > 0)) myPath.push({ label: t('path.standingLabel'), value: t('path.groupStanding', { pos: pos + 1, g: myTeam.groupNo ?? 0, adv: tour.advancePerGroup }), tone: 'plain' });
    } else {
      for (let round = 1; round <= bracketRounds; round++) {
        const m = bracketMatches.find((x) => x.round === round && involves(x));
        let value: string; let tone: PathRow['tone'] = 'muted';
        if (m && closed(m)) {
          const opp = m.teamAId === me ? m.teamBId : m.teamAId;
          const won = m.winnerTeamId === me;
          value = won ? (opp ? t('path.won', { name: teamName(opp) }) : t('walkover')) : t('path.lost', { name: teamName(opp) });
          tone = won ? 'win' : 'loss';
        } else if (m && m.status === 'ready') {
          value = m.scheduledAt ? agendaDay(m.scheduledAt) : t('matchStatus.searching'); tone = 'next';
        } else {
          // rodada futura: quem pode vir do outro lado da chave
          const feeder = m ? bracketMatches.filter((x) => x.nextMatchId === m.id && !involves(x))[0] : undefined;
          value = feeder && feeder.teamAId && feeder.teamBId ? t('path.or', { a: teamName(feeder.teamAId), b: teamName(feeder.teamBId) }) : t('path.pending');
        }
        myPath.push({ label: roundName(round, bracketRounds), value, tone });
      }
    }
  }
  const sideOf = (tm: TeamFull) => ({
    name: tm.name,
    sub: [tm.seed != null ? `${t('seed')} ${tm.seed}` : null, tm.captainName ? t('agenda.captain', { name: tm.captainName }) : null].filter(Boolean).join(' · '),
  });

  // resumo da classificação (só na fase 1): top 3 do suíço ou o líder de cada grupo
  let top: { title: string; href: string; items: TopItem[] } | null = null;
  if (tour.status === 'groups' && isSwiss && swissPlayed) {
    top = {
      title: t('standingsTop', { n: 3 }), href: tabHref('swiss'),
      items: swissRows.slice(0, 3).map((r, i) => ({ key: r.teamId, pos: String(i + 1), name: teamName(r.teamId), meta: t('standingsMeta', { w: r.wins, l: r.losses, diff: signed(r.gamesWon - r.gamesLost) }) })),
    };
  } else if (tour.status === 'groups' && hasGroups && groupsPlayed) {
    top = {
      title: t('standingsLeaders'), href: tabHref('groups'),
      items: [...standings.entries()].sort((a, b) => a[0] - b[0]).flatMap(([g, rows]) => (rows[0]
        ? [{ key: rows[0].teamId, pos: `G${g}`, name: teamName(rows[0].teamId), meta: t('leaderMeta', { pts: rows[0].points, w: rows[0].wins, l: rows[0].losses }) }] : [])),
    };
  }
  const overviewHasContent = registrationOpen || champion != null || (myMatch != null && oppTeam != null) || agenda.length > 0 || top != null;

  /* ─────────── chave: prévia "Se acabasse hoje" (mesma ordem que startBracket usa) ─────────── */

  let previewOrdered: TeamFull[] = [];
  if (tour.status === 'groups' && bracketMatches.length === 0) {
    if (isSwiss && swissPlayed) {
      previewOrdered = swissRows.slice(0, tour.swissAdvance).flatMap((r) => teams.get(r.teamId) ?? []);
    } else if (hasGroups && groupsPlayed) {
      const byPlace: TeamFull[][] = [];
      for (const [, rows] of [...standings.entries()].sort((a, b) => a[0] - b[0])) {
        rows.slice(0, tour.advancePerGroup).forEach((r, place) => { const tm = teams.get(r.teamId); if (tm) (byPlace[place] ??= []).push(tm); });
      }
      previewOrdered = crossGroupsOrder(byPlace).flatMap((x) => teams.get(x.id) ?? []);
    }
  }
  let preview: { label: string; pairs: [PreviewSlot, PreviewSlot][] } | null = null;
  if (previewOrdered.length >= 2) {
    const size = 2 ** Math.ceil(Math.log2(previewOrdered.length));
    const order = seedOrder(size);
    const slot = (seed: number): PreviewSlot => { const tm = previewOrdered[seed - 1]; return tm ? { seed, name: tm.name } : null; };
    const pairs: [PreviewSlot, PreviewSlot][] = [];
    for (let p = 0; p < size; p += 2) pairs.push([slot(order[p]!), slot(order[p + 1]!)]);
    preview = { label: t('bracketPreview', { round: roundName(1, Math.log2(size)) }), pairs };
  }

  /* ─────────── times, regras, organização ─────────── */

  const teamRows = [...visibleTeams].sort((a, b) => (a.seed ?? 1e9) - (b.seed ?? 1e9));
  const pendingN = tour.teams.filter((x) => x.status === 'pending').length;
  const teamsInfo = [t('teamsInfo', { n: tour.teams.filter((x) => x.status === 'confirmed').length }), pendingN > 0 ? t('teamsPending', { n: pendingN }) : null].filter(Boolean).join(' · ');

  const formatRows: [string, string][] = [];
  if (isSwiss) formatRows.push([t('rulesTab.swiss'), swissExit
    ? `${t('rulesTab.swissExit', { n: swissExit })} · ${swissDecisive ? t('swiss.bestOfLineExit', { n: tour.groupBestOf, d: swissDecisive }) : t('format.bestOf', { n: tour.groupBestOf })}`
    : t(tour.groupPlayAll ? 'rulesTab.swissPlayAll' : 'rulesTab.swissBestOf', { rounds: tour.swissRounds, n: tour.groupBestOf })]);
  if (hasGroups) formatRows.push([t('rulesTab.groups'), `${t('format.groups', { n: tour.groupCount, adv: tour.advancePerGroup })} · ${tour.groupPlayAll ? t('rulesTab.groupsPlayAll', { n: tour.groupBestOf }) : t('format.bestOf', { n: tour.groupBestOf })}`]);
  const koTeams = isSwiss ? tour.swissAdvance : hasGroups ? tour.groupCount * tour.advancePerGroup : null;
  formatRows.push([t('rulesTab.knockout'), koTeams ? t('rulesTab.knockoutTeams', { n: koTeams, bo: tour.bestOf }) : t('format.bestOf', { n: tour.bestOf })]);
  if (tour.finalBestOf && tour.finalBestOf !== tour.bestOf) formatRows.push([t('final'), t('format.bestOf', { n: tour.finalBestOf })]);
  if (tour.prize) formatRows.push([t('prize'), tour.prize]);

  // registrar jogo: confrontos abertos de todas as fases num select só
  const reportOptions: ReportOption[] = tour.matches
    .filter((m) => m.status === 'ready' && bothTeams(m))
    .sort((a, b) => (stageRank[a.stage] ?? 9) - (stageRank[b.stage] ?? 9) || a.round - b.round || (a.groupNo ?? 0) - (b.groupNo ?? 0) || a.position - b.position)
    .map((m) => {
      const prefix = m.stage === 'group' ? `G${m.groupNo ?? 0} · ` : m.stage === 'bracket' ? `${roundName(m.round, bracketRounds)} · ` : '';
      const score = m.games.length > 0 ? ` (${m.scoreA}–${m.scoreB})` : '';
      return { id: m.id, label: `${prefix}${teamName(m.teamAId)} × ${teamName(m.teamBId)}${score}`, a: { id: m.teamAId!, name: teamName(m.teamAId) }, b: { id: m.teamBId!, name: teamName(m.teamBId) } };
    });
  // desfazer jogo: confrontos da fase atual com jogo registrado (as linhas do suíço e dos grupos também têm o ↶)
  const undoList = (tour.status === 'running' || tour.status === 'finished' ? bracketMatches : isSwiss ? lastSwissRound : groupMatches).filter((m) => m.games.length > 0 && bothTeams(m));

  const startBracketForm = (
    <form action={startBracketAction} className="flex flex-col gap-2">
      {hidden}
      <button type="submit" className="btn btn-primary self-start px-[0.85rem] py-2 text-[0.75rem]">{t('admin.startBracket')}</button>
      <p className={HINT}>{t('admin.startBracketHint')}</p>
    </form>
  );
  let phaseCard: { title: string; wide: boolean; body: ReactNode } | null = null;
  if (isSwiss && (tour.status === 'open' || tour.status === 'groups')) {
    phaseCard = {
      title: swiss.round > 0 ? t('swiss.roundOf', { n: swiss.round, total: tour.swissRounds }) : t('swiss.title'),
      wide: swissPlan != null,
      body: (
        <>
          {played && <p className={CARD_TEXT}>{t('roundsPlayed', played)}.{swiss.open > 0 && swiss.round < tour.swissRounds ? ` ${t('admin.nextRound', { n: swiss.round + 1 })}` : ''}</p>}
          {tour.status === 'open' && <p className={CARD_TEXT}>{t('swiss.startHint')}</p>}
          {undoableRound != null && (
            <form action={undoSwissRoundAction} className="flex flex-col gap-2">
              {hidden}
              <button type="submit" className={CARD_BTN}>{t('swiss.undoRound', { n: undoableRound })}</button>
              <p className={HINT}>{t('swiss.undoRoundHint')}</p>
            </form>
          )}
          {swissPlan && (
            <SwissPlanForm plan={swissPlan} activeTeams={tour.teams.filter((x) => x.status === 'confirmed' && (!swissExit || swissRows.find((r) => r.teamId === x.id)?.state === 'in'))} hidden={hidden}
              labels={{ title: (n) => t('swiss.plan.title', { n }), hint: swissExit ? `${t('swiss.plan.hint')} ${t('swiss.plan.exitNote')}` : t('swiss.plan.hint'), vs: t('next.vs'), bye: t('swiss.plan.bye'), submit: (n) => t('swiss.plan.submit', { n }) }} />
          )}
          {tour.status === 'groups' && swissDone && startBracketForm}
        </>
      ),
    };
  } else if (hasGroups && (tour.status === 'open' || tour.status === 'groups')) {
    phaseCard = {
      title: t('groupsTitle'), wide: false,
      body: tour.status === 'open' ? (
        <form action={startGroupsAction} className="flex flex-col gap-2">
          {hidden}
          <button type="submit" className="btn btn-primary self-start px-[0.85rem] py-2 text-[0.75rem]">{t('admin.startGroups')}</button>
          <p className={HINT}>{t('admin.startGroupsHint')}</p>
        </form>
      ) : (
        <>
          {groupsDone === groupMatches.length ? startBracketForm : <p className={CARD_TEXT}>{t('groupStage.bracketLater', { done: groupsDone, total: groupMatches.length })}</p>}
          {!anyGame && (
            <form action={redrawGroupsAction} className="flex flex-col gap-2">
              {hidden}
              <button type="submit" className={CARD_BTN}>{t('admin.redraw')}</button>
              <p className={HINT}>{t('admin.redrawHint')}</p>
            </form>
          )}
        </>
      ),
    };
  } else if (tour.status === 'open') {
    phaseCard = {
      title: t('bracketTitle'), wide: false,
      body: (
        <form action={startBracketAction} className="flex flex-col gap-2">
          {hidden}
          <button type="submit" className="btn btn-primary self-start px-[0.85rem] py-2 text-[0.75rem]">{t('admin.startBracket')}</button>
          <p className={HINT}>{t('admin.startBracketHint')}</p>
        </form>
      ),
    };
  } else if (tour.status === 'running') {
    phaseCard = { title: currentLabel, wide: false, body: played ? <p className={CARD_TEXT}>{t('roundsPlayed', played)}.</p> : null };
  }

  const bracketEmptyTitle = isSwiss ? t('bracketEmpty.swissTitle', { total: tour.swissRounds }) : hasGroups ? t('bracketEmpty.groupsTitle') : t('bracketEmpty.title');
  const bracketEmptyText = isSwiss
    ? (isPow2(tour.swissAdvance) ? t('bracketEmpty.swissText', { adv: tour.swissAdvance, adv2: tour.swissAdvance - 1 }) : t('bracketEmpty.swissTextShort', { adv: tour.swissAdvance }))
    : hasGroups ? t('bracketEmpty.groupsText', { adv: tour.advancePerGroup }) : t('bracketEmpty.text');

  return (
    <div>
      <Breadcrumbs items={[{ label: tn('tournaments'), href: '/tournaments' }, { label: tour.name }]} />
      <div className="flex flex-col gap-5">
        {flash.ok === 'registered' && <div className="panel border-moss-500 p-4 text-parchment-50">{t('register.done')}</div>}
        {flash.ok === 'added' && isOwner && <div className="panel border-moss-500 p-4 text-parchment-50">{t('admin.added')}</div>}
        {flash.ok === 'edited' && isOwner && <div className="panel border-moss-500 p-4 text-parchment-50">{t('admin.edited')}</div>}
        {flash.ok === 'redrawn' && isOwner && <div className="panel border-moss-500 p-4 text-parchment-50">{t('admin.redrawn')}</div>}
        {(flash.ok === 'round' || flash.ok === 'round_undone') && isOwner && <div className="panel border-moss-500 p-4 text-parchment-50">{t(flash.ok === 'round' ? 'swiss.created' : 'swiss.undone')}</div>}
        {(flash.ok === 'scheduled' || flash.ok === 'unscheduled') && <div className="panel border-moss-500 p-4 text-parchment-50">{t(`agenda.${flash.ok}`)}</div>}
        {flash.err && <div className="panel border-crimson-500 p-4 text-parchment-50">{errText(flash.err)}</div>}

        {/* cabeçalho compacto: a descrição inteira fica na aba Regras */}
        <header className="panel px-6 py-5">
          <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-4">
            <div className="min-w-0 flex-[1_1_360px]">
              <p className="kicker">{leagueOf ? <><Link href={`/leagues/${leagueOf.slug}`} className="text-gold-500">{leagueOf.name}</Link> · {t('kickerPlain')}</> : t('kickerPlain')}</p>
              <h1 className="text-[clamp(1.75rem,4.5vw,2.125rem)] font-semibold leading-[1.15] text-gold-300">{tour.name}</h1>
              {(lead || (tour.description && hasRules)) && (
                <p className="mt-[0.35rem] max-w-[42rem] text-pretty text-parchment-200">
                  {lead && <Linkified text={lead} />}{lead && ' '}
                  {tour.description && (
                    <Link href={tabHref('rules')} scroll={false} className="whitespace-nowrap text-gold-300 underline decoration-gold-600 hover:text-gold-400">{maps.length > 0 ? t('rulesLink') : t('rulesLinkPlain')}</Link>
                  )}
                </p>
              )}
              <p className="mt-[0.6rem] flex flex-wrap items-center gap-x-[0.6rem] gap-y-[0.4rem] text-sm text-parchment-300">
                <span className="tag border-gold-500 text-gold-300"><span className="h-[7px] w-[7px] rounded-full bg-gold-400" aria-hidden />{t(`status.${statusKey as Status}`)}</span>
                <span className="tag">{t('format.size', { n: tour.teamSize })}</span>
                <span>{t('formatLine', {
                  format: isSwiss ? swissFormatText : hasGroups ? t('formatGroups') : t('formatKnockout'),
                  teams: tour.maxTeams ? t('teamsOf', { count: activeTeamCount, max: tour.maxTeams }) : t('teams', { count: activeTeamCount }),
                  bestOf: [t('bestOfLine', { n: tour.bestOf }), tour.finalBestOf && tour.finalBestOf !== tour.bestOf ? t('finalBestOfLine', { n: tour.finalBestOf }) : null, isSwiss ? swissBestOfText : hasGroups && tour.groupPlayAll ? t('format.groupPlayAll', { n: tour.groupBestOf }) : hasGroups && tour.groupBestOf !== tour.bestOf ? t('format.groupBestOf', { n: tour.groupBestOf }) : null].filter(Boolean).join(', '),
                })}</span>
              </p>
              <p className="mt-[0.35rem] flex flex-wrap gap-x-4 gap-y-1 text-sm text-parchment-400">
                {tour.startsAt && <span>{t('startsAt', { date: startFmt.format(tour.startsAt) })}</span>}
                {(tour.organizerName || owner) && (
                  <span>{t.rich('byRich', {
                    name: tour.organizerName ?? owner!.alias,
                    who: (chunks) => tour.organizerUrl
                      ? <a href={tour.organizerUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-gold-300">{chunks}<ExternalLink className="h-3 w-3" /></a>
                      : !tour.organizerName && owner ? <Link href={`/players/${owner.profileId}`} className="text-gold-300">{chunks}</Link>
                      : <span className="text-parchment-200">{chunks}</span>,
                  })}</span>
                )}
                {tour.prize && <span><span className="text-gold-500">{t('prize')}</span> {tour.prize}</span>}
              </p>
            </div>
            <div className="flex flex-none flex-col items-end gap-2 text-right">
              {/* eslint-disable-next-line @next/next/no-img-element -- imagem servida pela própria rota, já pequena */}
              {imageV && <img src={`/api/tournaments/${tour.id}/image?v=${imageV}`} alt={tour.name} width={96} height={96} className="h-20 w-20 object-contain mix-blend-lighten sm:h-24 sm:w-24" />}
              {isOwner && <span className="tag border-moss-500 text-parchment-200"><ShieldCheck className="h-3.5 w-3.5 text-moss-500" aria-hidden />{t('admin.youOwn')}</span>}
              <div className="text-sm text-parchment-300">
                {t('currentRound')}<br />
                <span className="font-display text-2xl text-gold-300">{currentLabel}</span>
                {played && <><br /><span className="text-[0.8rem] text-parchment-400">{t('roundsPlayed', played)}</span></>}
              </div>
            </div>
          </div>
        </header>

        <PageTabs label={t('tabs.label')} active={tab}
          tabs={avail.map((k) => ({ key: k, label: t(`tabs.${k}`), href: tabHref(k), count: k === 'teams' ? activeTeamCount : null }))} />

        {tab === 'overview' && (
          <div className="flex flex-col gap-8">
            {registrationOpen && (
              <section className="grid items-start gap-4 md:grid-cols-2">
                <div className={CARD}>
                  <h3 className={CARD_TITLE}>{t('requirements.title')}</h3>
                  {hasReqs ? (
                    <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-parchment-200">
                      {tour.maxPeakRating != null && <li>{t('requirements.peak', { n: tour.maxPeakRating })}</li>}
                      {tour.minGames != null && <li>{t('requirements.games', { n: tour.minGames })}</li>}
                      {tour.minRecentGames != null && <li>{t('requirements.recent', { n: tour.minRecentGames })}</li>}
                    </ul>
                  ) : <p className="mt-2 text-sm text-parchment-300">{t('requirements.none')}</p>}
                  {eligibility && hasReqs && (
                    <p className={`mt-3 text-sm ${eligibility.ok ? WIN_TEXT : LOSS_TEXT}`}>
                      {t('requirements.you', { peak: eligibility.peak ?? '–', games: eligibility.games, recent: eligibility.recent })} {eligibility.ok ? t('requirements.youOk') : t('requirements.youFail', { rules: eligibility.fails.map((r) => t(`requirements.rule.${r}`)).join(', ') })}
                    </p>
                  )}
                </div>
                <div className={CARD}>
                  <h3 className={CARD_TITLE}>{t('register.title')}</h3>
                  {!session ? <a href={`/auth/steam?next=/${locale}/tournaments/${tour.slug}`} className="btn btn-ghost mt-3">{t('register.login')}</a>
                    : !player ? <p className="mt-2 text-sm text-parchment-300">{t('register.claim')} <Link href="/me">→</Link></p>
                    : myTeam ? <p className="mt-2 text-sm text-parchment-200">{t('register.already', { name: myTeam.name })}</p>
                    : (
                      <form action={registerTeamAction} className="mt-3 space-y-3 text-sm">
                        {hidden}
                        <p className="text-parchment-300">{tour.teamSize > 1 ? t('register.hint') : t('register.solo')}</p>
                        {Array.from({ length: tour.teamSize - 1 }, (_, i) => (
                          <label key={i} className="block"><span className="text-parchment-300">{t('register.partner', { n: i + 1 })}</span><input name={`partner.${i}`} type="number" min={1} required className={field} /></label>
                        ))}
                        {tour.teamSize > 1 && <label className="block"><span className="text-parchment-300">{t('register.name')}</span><input name="name" maxLength={60} className={field} /></label>}
                        <button type="submit" className="btn btn-primary" disabled={eligibility != null && !eligibility.ok}>{t('register.button')}</button>
                      </form>
                    )}
                </div>
              </section>
            )}

            {champion != null && (
              <section className="panel border-gold-500 p-5">
                <p className="kicker">{t('championTitle')}</p>
                <p className="mt-2 flex items-center gap-3 font-display text-2xl text-gold-300"><Trophy className="h-6 w-6 shrink-0" aria-hidden />{teamName(champion)}</p>
                <p className="mt-2 flex flex-wrap gap-x-3 text-sm text-parchment-200">
                  {teams.get(champion)?.members.map((m) => (
                    <span key={m.playerId} className="inline-flex items-center gap-1">
                      {m.player.country && <Flag code={m.player.country} className="leading-none" />}
                      <Link href={`/players/${m.player.profileId}`} className="text-parchment-50">{m.player.alias}</Link>
                    </span>
                  ))}
                </p>
                {finalMatch && bothTeams(finalMatch) && (
                  <p className="mt-2 text-sm text-parchment-400">{t('finalLine', { a: teamName(finalMatch.teamAId), sa: finalMatch.scoreA, sb: finalMatch.scoreB, b: teamName(finalMatch.teamBId) })}</p>
                )}
              </section>
            )}

            {myMatch && myTeam && oppTeam && (
              <NextMatchCard
                kicker={t('next.title', { round: stageLabel(myMatch) })}
                me={sideOf(myTeam)} opp={sideOf(oppTeam)} vs={t('next.vs')}
                facts={[
                  [t('next.when'), myMatch.scheduledAt ? `${agendaDay(myMatch.scheduledAt)}, ${timeFmt.format(myMatch.scheduledAt)}` : t('next.tba')],
                  [t('next.format'), myMatch.stage === 'group' && tour.groupPlayAll ? t('next.playAll', { n: myMatch.bestOf }) : myMatch.stage === 'swiss' && tour.groupPlayAll ? t('swiss.nextPlayAll', { n: myMatch.bestOf }) : t('next.bestOf', { n: myMatch.bestOf })],
                ]}
                how={t('next.how')}
                steps={[t('next.step1', { size: t('format.size', { n: tour.teamSize }) }), t('next.step2'), t('next.step3')]}
                pathTitle={t('path.mine')} path={myPath}
              />
            )}

            {agenda.length > 0 && (
              <section id="agenda" className="scroll-mt-16">
                <SectionHead title={t('agenda.title')}><span className="text-[0.85rem] text-parchment-400">{t('agenda.hint')}</span></SectionHead>
                <MatchAgenda items={agenda} teams={teams} hidden={hidden} day={agendaDay} time={(d) => timeFmt.format(d)} showRound={new Set(agenda.map((a) => a.round)).size > 1}
                  labels={{ tbd: t('agenda.tbd'), captain: (name) => t('agenda.captain', { name }), set: t('agenda.set'), edit: t('agenda.edit'), save: t('agenda.save'), cancel: t('agenda.cancel'), clear: t('agenda.clear'), field: t('agenda.field') }} />
              </section>
            )}

            {top && <StandingsTop title={top.title} more={{ href: top.href, label: t('seeFullTable') }} items={top.items} />}

            {!overviewHasContent && (
              <div className="rounded border border-dashed border-gold-600 bg-stone-800 p-5 text-center">
                <p className="text-parchment-200">
                  {tour.status === 'open' ? t(isSwiss ? 'overviewEmpty.startSwiss' : hasGroups ? 'overviewEmpty.startGroups' : 'overviewEmpty.startBracket') : t('overviewEmpty.idle')}
                </p>
                <Link href={tabHref(tour.status === 'open' ? 'teams' : 'bracket')} scroll={false} className="mt-1 inline-block text-sm">
                  {tour.status === 'open' ? t('overviewEmpty.teams') : t('overviewEmpty.bracket')}
                </Link>
              </div>
            )}
          </div>
        )}

        {tab === 'swiss' && (
          <div className="flex flex-col gap-5">
            {isOwner && swissPlan && (
              <p className="rounded border border-moss-500 bg-stone-800 px-4 py-2.5 text-sm text-parchment-200">
                {t.rich('swiss.planNotice', { n: swissPlan.round, a: (chunks) => <Link href={tabHref('admin')} scroll={false}>{chunks}</Link> })}
              </p>
            )}
            <SwissStage
              rows={swissRows} matches={swissMatches} teams={teams} advance={tour.swissAdvance} exit={swissExit != null} showBestOf={swissDecisive != null} isOwner={isOwner} hidden={hidden} replays={replays}
              myTeamId={myTeam?.id ?? null} round={swissSel} currentRound={tour.status === 'groups' ? swiss.round : null} roundHref={(n) => `${base}?tab=swiss&round=${n}`}
              labels={{
                intro: swissExit ? t('swiss.introExit', { n: swissExit }) : t('swiss.intro', { rounds: tour.swissRounds, adv: tour.swissAdvance }), tiebreakToggle: t('swiss.tiebreakToggle'),
                tiebreak: `${swissExit ? `${t('swiss.tiebreakExit')} ` : ''}${t(tour.swissTiebreak === 'mb_h2h' ? 'swiss.tiebreakBodyMb' : 'swiss.tiebreakBody')}`,
                cutNote: swissExit ? t('swiss.cutNoteExit', { n: swissExit }) : t('swiss.cutNote', { adv: tour.swissAdvance }),
                state: { qualified: t('swiss.state.qualified'), eliminated: t('swiss.state.eliminated') }, bestOfTag: (n) => t('swiss.bestOfTag', { n }), empty: t('swiss.empty'), matchesTitle: t('matchesTitle'),
                roundChip: (n, cur) => t(cur ? 'roundChipCurrent' : 'roundChip', { n }), bye: (name) => t('swiss.bye', { name }),
                report: (name) => t('groupStage.report', { name }), undo: t('admin.undo'), when: whenShort, tbd: t('matchTbd'),
                col: { rank: '#', team: t('col.team'), w: t('col.w'), l: t('col.l'), maps: t('swiss.col.maps'), mapsTitle: t('swiss.col.mapsTitle'), mb: t('swiss.col.mb'), mbTitle: t('swiss.col.mbTitle'), pts: t('col.pts') },
              }}
            />
          </div>
        )}

        {tab === 'groups' && (
          <div className="flex flex-col gap-5">
            {tour.groupPlayAll && <p className="max-w-[48rem] text-sm leading-[1.35rem] text-parchment-300">{t('groupPlayAllNote', { n: tour.groupBestOf })}</p>}
            {groupMatches.length === 0 ? <p className="italic text-parchment-400">{t('groupStage.empty')}</p> : (
              <GroupStage
                standings={standings} matches={groupMatches} teams={teams} advancePerGroup={tour.advancePerGroup} isOwner={isOwner} hidden={hidden} replays={replays}
                myTeamId={myTeam?.id ?? null} round={groupSel} currentRound={groupCurrent} roundHref={(n) => `${base}?tab=groups&round=${n}`}
                labels={{
                  group: (n) => t('group', { n }), bye: (names) => t('groupStage.bye', { names }), cutNote: t('groupStage.cutNote', { n: tour.advancePerGroup }),
                  matchesTitle: t('matchesTitle'), roundChip: (n, cur) => t(cur ? 'roundChipCurrent' : 'roundChip', { n }),
                  report: (name) => t('groupStage.report', { name }), undo: t('admin.undo'), when: whenShort, tbd: t('matchTbd'),
                  col: { rank: '#', team: t('col.team'), p: t('col.p'), w: t('col.w'), l: t('col.l'), gd: t('col.gd'), pts: t('col.pts') },
                }}
              />
            )}
          </div>
        )}

        {tab === 'bracket' && (bracketMatches.length > 0 ? (
          <section>
            <Bracket
              matches={bracketMatches} teams={teams} ratings={teamRatings} running={tour.status === 'running'} replays={replays}
              labels={{
                tbd: t('tbd'), bye: t('bye'), walkover: t('walkover'), roundName,
                statusAuto: t('matchStatus.auto'), statusManual: t('matchStatus.manual'), statusSearching: t('matchStatus.searching'), statusWaiting: t('matchStatus.waiting'),
                gamesCount: (n) => t('gamesCount', { count: n }), formatDate: (d) => dts.format(d),
              }}
            />
            <p className="mt-4 text-sm text-parchment-400">{t('bracketNote', { size: t('format.size', { n: tour.teamSize }) })}</p>
          </section>
        ) : <BracketEmpty title={bracketEmptyTitle} text={bracketEmptyText} preview={preview} byeLabel={t('bye')} />)}

        {tab === 'teams' && (teamRows.length === 0 ? <p className="italic text-parchment-400">{t('noTeams')}</p> : (
          <TeamSearch placeholder={t('teamsSearch')} info={teamsInfo} shown={t('teamsShown', { n: '{n}', total: teamRows.length })}>
            <TeamsTable teams={teamRows} myTeamId={myTeam?.id ?? null} isOwner={isOwner} open={tour.status === 'open'} teamSize={tour.teamSize} hidden={hidden}
              labels={{
                col: { seed: t('teamCol.seed'), team: t('teamCol.team'), players: t('teamCol.players'), captain: t('teamCol.captain'), status: t('teamCol.status'), actions: t('teamCol.actions') },
                status: (s) => t(`teamStatus.${s}`), group: (n) => t('group', { n }),
                captainShort: t('admin.captainShort'), captainField: t('admin.captainName'), save: t('admin.saveCaptain'), cancel: t('agenda.cancel'),
                confirm: t('admin.confirm'), unconfirm: t('admin.unconfirm'), remove: t('admin.remove'), withdraw: t('admin.withdrawShort'),
              }} />
          </TeamSearch>
        ))}

        {tab === 'rules' && (
          <RulesCards topics={topics} maps={maps} format={formatRows} labels={{ rules: t('rulesTab.rules'), maps: t('rulesTab.maps'), format: t('rulesTab.format') }} />
        )}

        {tab === 'admin' && (
          <div className="grid grid-cols-[repeat(auto-fill,minmax(min(300px,100%),1fr))] items-start gap-4">
            {phaseCard && (
              <div className={`${PHASE_CARD} ${phaseCard.wide ? 'md:col-span-2' : ''}`}>
                <h3 className={CARD_TITLE}>{phaseCard.title}</h3>
                {phaseCard.body}
              </div>
            )}
            {reportOptions.length > 0 && (
              <div className={`${CARD} flex flex-col gap-3`}>
                <h3 className={CARD_TITLE}>{t('admin.report')}</h3>
                <p className={CARD_TEXT}>{t('admin.reportHint')}</p>
                <ReportGameForm options={reportOptions} hidden={hidden} labels={{ match: t('admin.match'), winner: t('admin.gameWinner'), submit: t('admin.report') }} />
              </div>
            )}
            {undoList.length > 0 && (
              <div className={`${CARD} flex flex-col gap-3`}>
                <h3 className={CARD_TITLE}>{t('admin.undoTitle')}</h3>
                <p className={CARD_TEXT}>{t('admin.undoHint')}</p>
                <ul className="flex max-h-64 flex-col divide-y divide-gold-700/40 overflow-y-auto text-sm">
                  {undoList.map((m) => (
                    <li key={m.id}>
                      <form action={undoGameAction} className="flex items-center justify-between gap-2 py-1.5">
                        {hidden}<input type="hidden" name="matchId" value={m.id} />
                        <span className="min-w-0 truncate text-parchment-200">
                          {teamName(m.teamAId)} <span className="font-display tabular-nums text-parchment-50">{m.scoreA}–{m.scoreB}</span> {teamName(m.teamBId)}
                        </span>
                        <button type="submit" className="shrink-0 cursor-pointer text-xs text-gold-300 hover:text-crimson-500">↶ {t('admin.undoShort')}</button>
                      </form>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {tour.status === 'open' && (
              <form action={addTeamAction} className={`${CARD} flex flex-col gap-2 text-sm`}>
                {hidden}
                <h3 className={CARD_TITLE}>{t('admin.addTeam')}</h3>
                {Array.from({ length: tour.teamSize }, (_, i) => (
                  <input key={i} name={`player.${i}`} type="number" min={1} required placeholder={t('admin.player', { n: i + 1 })} aria-label={t('admin.player', { n: i + 1 })} className={field} />
                ))}
                {tour.teamSize > 1 && <input name="name" maxLength={60} placeholder={t('register.name')} aria-label={t('register.name')} className={field} />}
                {hasReqs && <label className="flex items-center gap-2 text-parchment-300"><input type="checkbox" name="skipEligibility" /> {t('admin.skipEligibility')}</label>}
                <button type="submit" className={CARD_BTN}>{t('admin.add')}</button>
              </form>
            )}
            <div className={`${CARD} flex flex-col gap-[0.6rem]`}>
              <h3 className={CARD_TITLE}>{t('admin.tournament')}</h3>
              {tour.status !== 'finished' && <Link href={`${base}/edit`} className={`${CARD_BTN} no-underline hover:no-underline`}>{t('admin.edit')}</Link>}
              <p className={CARD_TEXT}>{t.rich('admin.teamsNote', { a: (chunks) => <Link href={tabHref('teams')} scroll={false}>{chunks}</Link> })}</p>
              {tour.status !== 'finished' && isMainOwner && (
                <form action={cancelAction}>{hidden}<button type="submit" className={`cursor-pointer text-[0.8rem] hover:underline ${LOSS_TEXT}`}>{t('admin.cancel')}</button></form>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
