import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { ExternalLink, ShieldCheck, Trophy, Users } from 'lucide-react';
import { db, leagues, players } from '@aoe2/db';
import { canManageTournament, eligibilityOf, groupStandings, replayLinkFresh, rm1v1RatingsOf, storedReplayIds, suggestSwissRound, teamIdsOfSession, swissProgress, swissStandings, tournamentBySlug, tournamentImageVersion, tournamentStatusKey, type GroupRow, type MatchFull, type TeamFull, type TournamentStatusKey } from '@aoe2/sync';
import { eq } from 'drizzle-orm';
import { Breadcrumbs } from '@/components/breadcrumbs';
import { Bracket } from '@/components/bracket';
import { Flag } from '@/components/flag';
import { GroupStage } from '@/components/group-stage';
import type { StageReplays } from '@/components/stage-match-row';
import { SwissStage } from '@/components/swiss-stage';
import { Linkified } from '@/components/linkified';
import { MatchAgenda, type AgendaItem } from '@/components/match-agenda';
import { Link } from '@/i18n/navigation';
import { sessionPlayer } from '@/lib/leagues';
import { addTeamAction, cancelAction, redrawGroupsAction, registerTeamAction, reportGameAction, startBracketAction, startGroupsAction, teamCaptainAction, teamStatusAction, undoGameAction } from '../actions';
import { SITE_TZ } from '@/lib/format';

type Props = { params: Promise<{ locale: string; slug: string }>; searchParams: Promise<{ ok?: string; err?: string; id?: string; rules?: string }> };
type Status = TournamentStatusKey;
const ERRS = ['closed', 'full', 'size', 'player_taken', 'player_missing', 'duplicate', 'ineligible', 'few_teams', 'groups_open', 'status', 'no_groups', 'has_games', 'round_open', 'rounds_done', 'pairs', 'when'] as const;
type Err = (typeof ERRS)[number];
const RULES = ['peak', 'games', 'recent', 'no_rating'] as const;
type Rule = (typeof RULES)[number];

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
  const myTeam = player ? tour.teams.find((x) => x.status !== 'withdrawn' && x.members.some((m) => m.playerId === player.id)) : null;
  const eligibility = player && tour.status === 'open' && !myTeam ? await eligibilityOf(tour, player.id) : null;
  const hasReqs = tour.maxPeakRating != null || tour.minGames != null || tour.minRecentGames != null;
  const groupMatches = tour.matches.filter((m) => m.stage === 'group');
  const bracketMatches = tour.matches.filter((m) => m.stage === 'bracket');
  const standings: Map<number, GroupRow[]> = tour.groupCount > 0 ? groupStandings(tour) : new Map();
  const champion = tour.status === 'finished' ? bracketMatches.find((m) => m.nextMatchId == null)?.winnerTeamId ?? null : null;
  // registrar/desfazer na lateral só pra chave; os confrontos de grupo têm os botões na própria linha
  const openMatches = bracketMatches.filter((m) => m.status === 'ready');
  const undoable = bracketMatches.filter((m) => m.games.length > 0);
  const anyGame = tour.matches.some((m) => m.games.length > 0);
  const groupsDone = groupMatches.filter((m) => m.status === 'done' || m.status === 'walkover').length;
  const isSwiss = tour.format === 'swiss_elim';
  const swissMatches = tour.matches.filter((m) => m.stage === 'swiss');
  const swiss = swissProgress(tour);
  const swissDone = isSwiss && swiss.round >= tour.swissRounds && swiss.open === 0;
  const lastSwissRound = swissMatches.filter((m) => m.round === swiss.round);
  // lateral: requisitos e inscrição só com inscrições abertas; organização só pro dono. Sem nada, o conteúdo ocupa a largura toda.
  const registrationOpen = tour.status === 'open' && !tour.registrationClosed;
  const showAside = registrationOpen || isOwner;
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
  const swissRows = isSwiss ? swissStandings(tour.teams, tour.matches) : [];
  const swissPlan = isSwiss && isOwner ? suggestSwissRound(tour, teamRatings) : null;
  const undoableRound = isSwiss && tour.status === 'groups' && swiss.round > 0 && lastSwissRound.every((m) => m.games.length === 0) ? swiss.round : null;
  const myMatch = myTeam && (tour.status === 'groups' || tour.status === 'running') ? tour.matches.find((m) => m.status === 'ready' && (m.teamAId === myTeam.id || m.teamBId === myTeam.id)) ?? null : null;
  const oppTeam = myMatch && myTeam ? teams.get((myMatch.teamAId === myTeam.id ? myMatch.teamBId : myMatch.teamAId) ?? -1) ?? null : null;
  const currentBracketRound = Math.min(Infinity, ...bracketMatches.filter((m) => m.status !== 'done' && m.status !== 'walkover').map((m) => m.round));
  const leagueOf = tour.leagueId ? await db.query.leagues.findFirst({ where: eq(leagues.id, tour.leagueId), columns: { slug: true, name: true } }) : null;
  const activeTeamCount = visibleTeams.filter((x) => x.status !== 'withdrawn').length;
  const imageV = await tournamentImageVersion(tour.id);
  const dt = new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short', timeZone: SITE_TZ });
  const dts = new Intl.DateTimeFormat(locale, { dateStyle: 'short', timeStyle: 'short', timeZone: SITE_TZ });
  // agenda: dia da semana + data (ou hoje/amanhã) e hora, sempre em Brasília
  const ymd = new Intl.DateTimeFormat('en-CA', { year: 'numeric', month: '2-digit', day: '2-digit', timeZone: SITE_TZ });
  const dayFmt = new Intl.DateTimeFormat(locale, { weekday: 'short', day: '2-digit', month: '2-digit', timeZone: SITE_TZ });
  const timeFmt = new Intl.DateTimeFormat(locale, { hour: '2-digit', minute: '2-digit', timeZone: SITE_TZ });
  const now = new Date();
  const today = ymd.format(now), tomorrow = ymd.format(new Date(now.getTime() + 86_400_000));
  const agendaDay = (d: Date) => { const k = ymd.format(d); return k === today ? t('agenda.today') : k === tomorrow ? t('agenda.tomorrow') : dayFmt.format(d); };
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
  // agenda: confrontos abertos com os dois times; marca a organização ou um jogador de um dos times
  const sessionTeams = await teamIdsOfSession(tour.id, session);
  const stageRank = { group: 0, swiss: 1, bracket: 2 } as Record<string, number>;
  const agenda: AgendaItem[] = (tour.status === 'groups' || tour.status === 'running' ? tour.matches : [])
    .filter((m) => m.status === 'ready' && m.teamAId != null && m.teamBId != null)
    .sort((a, b) => (a.scheduledAt?.getTime() ?? Infinity) - (b.scheduledAt?.getTime() ?? Infinity) || (stageRank[a.stage] ?? 9) - (stageRank[b.stage] ?? 9) || a.round - b.round || a.position - b.position)
    .map((m) => ({
      m,
      round: m.stage === 'group' ? t('group', { n: m.groupNo ?? 0 }) : m.stage === 'swiss' ? t('swiss.roundOf', { n: m.round, total: tour.swissRounds }) : roundName(m.round, bracketRounds),
      canEdit: isOwner || sessionTeams.has(m.teamAId!) || sessionTeams.has(m.teamBId!),
    }));
  const hidden = (
    <>
      <input type="hidden" name="locale" value={locale} />
      <input type="hidden" name="tournamentId" value={tour.id} />
      <input type="hidden" name="slug" value={tour.slug} />
    </>
  );
  const field = 'w-full rounded border border-gold-700/60 bg-stone-950/60 px-3 py-2 text-parchment-50';

  const TeamLine = ({ team }: { team: TeamFull }) => (
    <li className={`panel p-3 ${team.status === 'withdrawn' ? 'opacity-50' : ''}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="font-display text-gold-300">{team.name} {team.seed != null && <span className="text-xs text-parchment-400">· {t('seed')} {team.seed}</span>}{team.groupNo != null && <span className="text-xs text-parchment-400"> · {t('group', { n: team.groupNo })}</span>}</p>
        <span className="tag">{t(`teamStatus.${team.status as 'pending' | 'confirmed' | 'withdrawn'}`)}</span>
      </div>
      <p className="mt-1 flex flex-wrap gap-x-3 text-sm text-parchment-200">
        {team.members.map((m) => (
          <span key={m.playerId} className="inline-flex items-center gap-1">
            <Flag code={m.player.country} className="text-base leading-none" />
            <Link href={`/players/${m.player.profileId}`}>{m.player.alias}</Link>
            {m.isCaptain && tour.teamSize > 1 && <span className="text-xs text-parchment-500">({t('captain')})</span>}
          </span>
        ))}
      </p>
      {team.captainName && <p className="mt-1 text-sm text-parchment-400">{t('captainLine', { name: team.captainName })}</p>}
      {isOwner && tour.teamSize > 1 && (
        <form action={teamCaptainAction} className="mt-2 flex gap-2 text-xs">
          {hidden}<input type="hidden" name="teamId" value={team.id} />
          <input name="captainName" maxLength={60} defaultValue={team.captainName ?? ''} placeholder={t('admin.captainName')} aria-label={t('admin.captainName')}
            className="min-w-0 flex-1 rounded border border-gold-700/60 bg-stone-950/60 px-2 py-1 text-parchment-50" />
          <button type="submit" className="btn btn-ghost shrink-0">{t('admin.saveCaptain')}</button>
        </form>
      )}
      {isOwner && (
        <form action={teamStatusAction} className="mt-2 flex flex-wrap gap-2 text-xs">
          {hidden}<input type="hidden" name="teamId" value={team.id} />
          {team.status === 'pending' && <button name="op" value="confirm" className="btn btn-primary">{t('admin.confirm')}</button>}
          {team.status === 'confirmed' && tour.status === 'open' && <button name="op" value="unconfirm" className="btn btn-ghost">{t('admin.unconfirm')}</button>}
          {tour.status === 'open' ? <button name="op" value="remove" className="btn btn-ghost">{t('admin.remove')}</button>
            : team.status !== 'withdrawn' && <button name="op" value="withdraw" className="btn btn-ghost">{t('admin.withdraw')}</button>}
        </form>
      )}
    </li>
  );

  const Games = ({ m }: { m: MatchFull }) => (
    <p className="text-xs text-parchment-400">
      {m.games.length === 0 ? t('noGames') : m.games.map((g, i) => (
        <span key={g.id}>{i > 0 && ' · '}{teamName(g.winnerTeamId)} ({g.source === 'auto' ? t('admin.auto') : t('admin.manual')}{g.matchId ? `, ${t('gameAuto', { id: g.matchId })}` : ''})</span>
      ))}
    </p>
  );

  return (
    <div className="space-y-10">
      <Breadcrumbs items={[{ label: tn('tournaments'), href: '/tournaments' }, { label: tour.name }]} />
      {flash.ok === 'registered' && <div className="panel border-moss-500 p-4 text-parchment-50">{t('register.done')}</div>}
      {flash.ok === 'edited' && isOwner && <div className="panel border-moss-500 p-4 text-parchment-50">{t('admin.edited')}</div>}
      {flash.ok === 'redrawn' && isOwner && <div className="panel border-moss-500 p-4 text-parchment-50">{t('admin.redrawn')}</div>}
      {(flash.ok === 'round' || flash.ok === 'round_undone') && isOwner && <div className="panel border-moss-500 p-4 text-parchment-50">{t(flash.ok === 'round' ? 'swiss.created' : 'swiss.undone')}</div>}
      {(flash.ok === 'scheduled' || flash.ok === 'unscheduled') && <div className="panel border-moss-500 p-4 text-parchment-50">{t(`agenda.${flash.ok}`)}</div>}
      {flash.err && <div className="panel border-crimson-500 p-4 text-parchment-50">{errText(flash.err)}</div>}

      <header className="panel corners p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0">
            <p className="kicker">{leagueOf ? <><Link href={`/leagues/${leagueOf.slug}`} className="text-gold-500">{leagueOf.name}</Link> · {t('kickerPlain')}</> : t('kickerPlain')}</p>
            <h1 className="text-3xl font-semibold text-gold-300 sm:text-4xl">{tour.name}</h1>
            {tour.description && <p className="mt-2 max-w-2xl whitespace-pre-line text-parchment-200"><Linkified text={tour.description} /></p>}
            <p className="mt-3 flex flex-wrap items-center gap-2 text-sm text-parchment-300">
              <span className="tag"><Trophy className="h-3.5 w-3.5" />{t(`status.${statusKey as Status}`)}</span>
              <span className="tag"><Users className="h-3.5 w-3.5" />{t('format.size', { n: tour.teamSize })}</span>
              <span>{t('formatLine', {
                format: isSwiss ? t('swiss.format', { rounds: tour.swissRounds, adv: tour.swissAdvance }) : tour.groupCount > 0 ? t('formatGroups') : t('formatKnockout'),
                teams: tour.maxTeams ? t('teamsOf', { count: activeTeamCount, max: tour.maxTeams }) : t('teams', { count: activeTeamCount }),
                bestOf: [t('bestOfLine', { n: tour.bestOf }), tour.finalBestOf && tour.finalBestOf !== tour.bestOf ? t('finalBestOfLine', { n: tour.finalBestOf }) : null, isSwiss ? (tour.groupPlayAll ? t('swiss.playAllLine', { n: tour.groupBestOf }) : t('swiss.bestOfLine', { n: tour.groupBestOf })) : tour.groupCount > 0 && tour.groupPlayAll ? t('format.groupPlayAll', { n: tour.groupBestOf }) : tour.groupCount > 0 && tour.groupBestOf !== tour.bestOf ? t('format.groupBestOf', { n: tour.groupBestOf }) : null].filter(Boolean).join(', '),
              })}</span>
            </p>
            <p className="mt-2 flex flex-wrap gap-x-4 text-sm text-parchment-400">
              {tour.startsAt && <span>{t('startsAt', { date: dt.format(tour.startsAt) })}</span>}
              {(tour.organizerName || owner) && (
                <span>{t.rich('byRich', {
                  name: tour.organizerName ?? owner!.alias,
                  who: (chunks) => tour.organizerUrl
                    ? <a href={tour.organizerUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-gold-300">{chunks}<ExternalLink className="h-3 w-3" /></a>
                    : <>{chunks}</>,
                })}</span>
              )}
            </p>
            {tour.prize && <p className="mt-2 text-sm text-parchment-200"><span className="kicker">{t('prize')}</span> {tour.prize}</p>}
            {champion && <p className="mt-3 font-display text-xl text-gold-300">🏆 {t('champion', { name: teamName(champion) })}</p>}
          </div>
          <div className="flex shrink-0 flex-col items-start gap-3 sm:items-end sm:text-right">
            {/* eslint-disable-next-line @next/next/no-img-element -- imagem servida pela própria rota, já pequena */}
            {imageV && <img src={`/api/tournaments/${tour.id}/image?v=${imageV}`} alt={tour.name} width={160} height={160} className="h-32 w-32 object-contain mix-blend-lighten sm:h-40 sm:w-40" />}
            {isOwner && <span className="tag border-moss-500 text-parchment-50"><ShieldCheck className="h-4 w-4 text-moss-500" />{t('admin.youOwn')}</span>}
            {tour.status !== 'cancelled' && (
              <p className="text-sm text-parchment-300">{t('currentRound')}<br /><span className="stat-num text-2xl">{currentLabel}</span></p>
            )}
          </div>
        </div>
      </header>

      <div className={`grid gap-8 ${showAside ? 'lg:grid-cols-[1fr_320px]' : ''}`}>
        <div className="space-y-10">
          {myMatch && myTeam && oppTeam && (
            <section className="flex flex-wrap items-start gap-4">
            <div className="panel min-w-0 flex-[1_1_320px] !border-gold-500 p-5">
              <p className="kicker">{t('next.title', { round: myMatch.stage === 'group' ? t('group', { n: myMatch.groupNo ?? 0 }) : myMatch.stage === 'swiss' ? t('swiss.roundOf', { n: myMatch.round, total: tour.swissRounds }) : roundName(myMatch.round, bracketRounds) })}</p>
              <div className="mt-3 grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-3">
                {[myTeam, oppTeam].map((tm, i) => (
                  <div key={tm.id} className={i === 1 ? 'order-3 text-right' : 'order-1'}>
                    <Flag code={[...tm.members].sort((a, b) => Number(b.isCaptain) - Number(a.isCaptain))[0]?.player.country} className="text-3xl leading-none" />
                    <div className="mt-1 truncate font-display text-xl text-parchment-50">{tm.name}</div>
                    <div className="text-sm text-parchment-400">{[teamRatings.get(tm.id), tm.seed != null ? `${t('seed')} ${tm.seed}` : null].filter((x) => x != null).join(' · ')}</div>
                  </div>
                ))}
                <span className="order-2 font-display text-gold-500">{t('next.vs')}</span>
              </div>
              <dl className="mt-4 grid grid-cols-2 gap-2 border-t border-gold-700/50 pt-3 text-sm">
                <div><dt className="text-parchment-400">{t('next.when')}</dt><dd className="text-parchment-50">{myMatch.scheduledAt ? dt.format(myMatch.scheduledAt) : t('next.tba')}</dd></div>
                <div><dt className="text-parchment-400">{t('next.format')}</dt><dd className="text-parchment-50">{myMatch.stage === 'group' && tour.groupPlayAll ? t('next.playAll', { n: myMatch.bestOf }) : myMatch.stage === 'swiss' && tour.groupPlayAll ? t('swiss.nextPlayAll', { n: myMatch.bestOf }) : t('next.bestOf', { n: myMatch.bestOf })}</dd></div>
              </dl>
              <ol className="mt-4 space-y-1.5 text-sm text-parchment-200">
                <li><span className="font-display text-gold-300">I.</span> {t('next.step1', { size: t('format.size', { n: tour.teamSize }) })}</li>
                <li><span className="font-display text-gold-300">II.</span> {t('next.step2')}</li>
                <li><span className="font-display text-gold-300">III.</span> {t('next.step3')}</li>
              </ol>
            </div>
            {bracketMatches.length > 0 && (
              <div className="panel min-w-0 flex-[1_1_260px] p-5">
                <p className="kicker">{t('path.title')}</p>
                <ul className="mt-3 space-y-2 text-sm">
                  {Array.from({ length: bracketRounds }, (_, i) => i + 1).map((round) => {
                    const m = bracketMatches.find((x) => x.round === round && (x.teamAId === myTeam.id || x.teamBId === myTeam.id));
                    let text: string; let tone = 'text-parchment-400';
                    if (m && (m.status === 'done' || m.status === 'walkover')) {
                      const opp = m.teamAId === myTeam.id ? m.teamBId : m.teamAId;
                      const won = m.winnerTeamId === myTeam.id;
                      text = won ? (opp ? t('path.won', { name: teamName(opp) }) : t('walkover')) : t('path.lost', { name: teamName(opp) });
                      tone = won ? 'text-moss-500' : 'text-crimson-500';
                    } else if (m && m.status === 'ready') {
                      text = m.scheduledAt ? dts.format(m.scheduledAt) : t('matchStatus.searching'); tone = 'text-gold-300';
                    } else {
                      // rodada futura: quem pode vir do outro lado da chave
                      const feeder = m ? bracketMatches.filter((x) => x.nextMatchId === m.id && !(x.teamAId === myTeam.id || x.teamBId === myTeam.id))[0] : undefined;
                      text = feeder && feeder.teamAId && feeder.teamBId ? t('path.or', { a: teamName(feeder.teamAId), b: teamName(feeder.teamBId) }) : t('path.pending');
                    }
                    return <li key={round} className="flex justify-between gap-2"><span className="text-parchment-200">{roundName(round, bracketRounds)}</span><span className={`text-right ${tone}`}>{text}</span></li>;
                  })}
                </ul>
              </div>
            )}
            </section>
          )}

          {agenda.length > 0 && (
            <section id="agenda" className="scroll-mt-6">
              <div className="rule mb-5"><span className="kicker">{t('agenda.title')}</span></div>
              <p className="mb-4 text-sm text-parchment-300">{t('agenda.intro')}</p>
              <MatchAgenda items={agenda} teams={teams} hidden={hidden} day={agendaDay} time={(d) => timeFmt.format(d)}
                labels={{ tbd: t('agenda.tbd'), captain: (name) => t('agenda.captain', { name }), set: t('agenda.set'), edit: t('agenda.edit'), save: t('agenda.save'), cancel: t('agenda.cancel'), clear: t('agenda.clear'), field: t('agenda.field') }} />
            </section>
          )}

          {tour.groupCount > 0 && groupMatches.length > 0 && (
            <section>
              <div className="rule mb-5"><span className="kicker">{t('groupsTitle')}</span></div>
              {tour.groupPlayAll && <p className="mb-4 text-sm text-parchment-300">{t('groupPlayAllNote', { n: tour.groupBestOf })}</p>}
              <GroupStage
                standings={standings} matches={groupMatches} teams={teams} advancePerGroup={tour.advancePerGroup} isOwner={isOwner} hidden={hidden} replays={replays}
                labels={{
                  group: (n) => t('group', { n }), round: (n) => t('round', { n }), bye: (names) => t('groupStage.bye', { names }),
                  qualify: t('groupStage.qualify'), report: (name) => t('groupStage.report', { name }), undo: t('admin.undo'), when: whenShort,
                  col: { rank: '#', team: t('col.team'), p: t('col.p'), w: t('col.w'), l: t('col.l'), gd: t('col.gd'), pts: t('col.pts') },
                }}
              />
            </section>
          )}

          {isSwiss && (swissMatches.length > 0 || swissPlan) && (
            <section id="swiss">
              <div className="rule mb-5"><span className="kicker">{t('swiss.title')}</span></div>
              <p className="mb-4 text-sm text-parchment-300">{t('swiss.intro', { rounds: tour.swissRounds, adv: tour.swissAdvance })}</p>
              <SwissStage
                rows={swissRows} matches={swissMatches} teams={teams} advance={tour.swissAdvance} isOwner={isOwner} plan={swissPlan}
                activeTeams={tour.teams.filter((x) => x.status === 'confirmed')} undoableRound={undoableRound} hidden={hidden} replays={replays}
                labels={{
                  roundOf: (n) => t('swiss.roundOf', { n, total: tour.swissRounds }), bye: (name) => t('swiss.bye', { name }),
                  qualify: t('swiss.qualify'), report: (name) => t('groupStage.report', { name }), undo: t('admin.undo'), when: whenShort, tiebreak: t('swiss.tiebreak'),
                  col: { rank: '#', team: t('col.team'), w: t('col.w'), l: t('col.l'), maps: t('swiss.col.maps'), mapsTitle: t('swiss.col.mapsTitle'), mb: t('swiss.col.mb'), mbTitle: t('swiss.col.mbTitle'), pts: t('col.pts') },
                  plan: { title: (n) => t('swiss.plan.title', { n }), hint: t('swiss.plan.hint'), vs: t('next.vs'), bye: t('swiss.plan.bye'), submit: (n) => t('swiss.plan.submit', { n }) },
                  undoRound: (n) => t('swiss.undoRound', { n }), undoRoundHint: t('swiss.undoRoundHint'),
                }}
              />
            </section>
          )}

          <section>
            <div className="rule mb-5"><span className="kicker">{t('bracketTitle')}</span></div>
            {bracketMatches.length === 0 ? <p className="italic text-parchment-400">{t('noBracket')}</p> : (
              <>
                <Bracket
                  matches={bracketMatches} teams={teams} ratings={teamRatings} running={tour.status === 'running'} replays={replays}
                  labels={{
                    tbd: t('tbd'), bye: t('bye'), walkover: t('walkover'), roundName,
                    statusAuto: t('matchStatus.auto'), statusManual: t('matchStatus.manual'), statusSearching: t('matchStatus.searching'), statusWaiting: t('matchStatus.waiting'),
                    gamesCount: (n) => t('gamesCount', { count: n }), formatDate: (d) => dts.format(d),
                  }}
                />
                <p className="mt-4 text-sm text-parchment-400">{t('bracketNote', { size: t('format.size', { n: tour.teamSize }) })}</p>
              </>
            )}
          </section>

          <section>
            <div className="rule mb-5"><span className="kicker">{t('teamsTitle')}</span></div>
            {visibleTeams.length === 0 ? <p className="italic text-parchment-400">{t('noTeams')}</p> : (
              <ul className="grid gap-3 sm:grid-cols-2">{visibleTeams.map((team) => <TeamLine key={team.id} team={team} />)}</ul>
            )}
          </section>
        </div>

        {showAside && <aside className="space-y-4">
          {registrationOpen && <div className="panel p-4">
            <h3 className="font-display text-gold-300">{t('requirements.title')}</h3>
            {hasReqs ? (
              <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-parchment-200">
                {tour.maxPeakRating != null && <li>{t('requirements.peak', { n: tour.maxPeakRating })}</li>}
                {tour.minGames != null && <li>{t('requirements.games', { n: tour.minGames })}</li>}
                {tour.minRecentGames != null && <li>{t('requirements.recent', { n: tour.minRecentGames })}</li>}
              </ul>
            ) : <p className="mt-2 text-sm text-parchment-300">{t('requirements.none')}</p>}
            {eligibility && hasReqs && (
              <p className={`mt-3 text-sm ${eligibility.ok ? 'text-moss-500' : 'text-crimson-500'}`}>
                {t('requirements.you', { peak: eligibility.peak ?? '–', games: eligibility.games, recent: eligibility.recent })} {eligibility.ok ? t('requirements.youOk') : t('requirements.youFail', { rules: eligibility.fails.map((r) => t(`requirements.rule.${r}`)).join(', ') })}
              </p>
            )}
          </div>}

          {registrationOpen && (
            <div className="panel p-4">
              <h3 className="font-display text-gold-300">{t('register.title')}</h3>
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
          )}

          {isOwner && (
            <div className="panel space-y-4 border-moss-500/50 p-4">
              <h3 className="font-display text-gold-300">{t('admin.title')}</h3>
              {tour.status !== 'finished' && <Link href={`/tournaments/${tour.slug}/edit`} className="btn btn-ghost w-full justify-center">{t('admin.edit')}</Link>}
              {tour.status === 'open' && (
                <form action={addTeamAction} className="space-y-2 text-sm">
                  {hidden}
                  <p className="font-semibold text-parchment-200">{t('admin.addTeam')}</p>
                  {Array.from({ length: tour.teamSize }, (_, i) => (
                    <input key={i} name={`player.${i}`} type="number" min={1} required placeholder={t('admin.player', { n: i + 1 })} className={field} />
                  ))}
                  {tour.teamSize > 1 && <input name="name" maxLength={60} placeholder={t('register.name')} className={field} />}
                  {hasReqs && <label className="flex items-center gap-2 text-parchment-300"><input type="checkbox" name="skipEligibility" /> {t('admin.skipEligibility')}</label>}
                  <button type="submit" className="btn btn-ghost">{t('admin.add')}</button>
                </form>
              )}
              {tour.status === 'open' && isSwiss && <p className="text-xs text-parchment-400">{t.rich('swiss.startHint', { a: (chunks) => <a href="#swiss" className="text-gold-300">{chunks}</a> })}</p>}
              {tour.status === 'open' && !isSwiss && (
                <form action={tour.groupCount > 0 ? startGroupsAction : startBracketAction} className="space-y-1 text-sm">
                  {hidden}
                  <button type="submit" className="btn btn-primary w-full">{tour.groupCount > 0 ? t('admin.startGroups') : t('admin.startBracket')}</button>
                  <p className="text-xs text-parchment-400">{tour.groupCount > 0 ? t('admin.startGroupsHint') : t('admin.startBracketHint')}</p>
                </form>
              )}
              {tour.status === 'groups' && !isSwiss && !anyGame && (
                <form action={redrawGroupsAction} className="space-y-1 text-sm">
                  {hidden}
                  <button type="submit" className="btn btn-ghost w-full justify-center">{t('admin.redraw')}</button>
                  <p className="text-xs text-parchment-400">{t('admin.redrawHint')}</p>
                </form>
              )}
              {tour.status === 'groups' && ((isSwiss ? swissDone : groupsDone === groupMatches.length) ? (
                <form action={startBracketAction} className="space-y-1 text-sm">
                  {hidden}
                  <button type="submit" className="btn btn-primary w-full">{t('admin.startBracket')}</button>
                  <p className="text-xs text-parchment-400">{t('admin.startBracketHint')}</p>
                </form>
              ) : isSwiss ? <p className="text-xs text-parchment-400">{t('swiss.bracketLater', { total: tour.swissRounds })}</p>
                : <p className="text-xs text-parchment-400">{t('groupStage.bracketLater', { done: groupsDone, total: groupMatches.length })}</p>)}
              {openMatches.length > 0 && (
                <div className="space-y-3 text-sm">
                  <p className="font-semibold text-parchment-200">{t('admin.report')}</p>
                  {openMatches.map((m) => (
                    <form key={m.id} action={reportGameAction} className="space-y-1 rounded border border-gold-700/40 p-2">
                      {hidden}<input type="hidden" name="matchId" value={m.id} />
                      <p className="text-xs text-parchment-400">{m.stage === 'group' ? t('group', { n: m.groupNo ?? 0 }) : roundName(m.round, Math.max(...bracketMatches.map((x) => x.round)))} · {m.scoreA}–{m.scoreB}</p>
                      <div className="flex gap-2">
                        <select name="winnerTeamId" className={field}>
                          <option value={m.teamAId ?? ''}>{teamName(m.teamAId)}</option>
                          <option value={m.teamBId ?? ''}>{teamName(m.teamBId)}</option>
                        </select>
                        <button type="submit" className="btn btn-ghost shrink-0">{t('admin.report')}</button>
                      </div>
                      <Games m={m} />
                    </form>
                  ))}
                </div>
              )}
              {undoable.length > 0 && (
                <div className="space-y-2 text-sm">
                  <p className="font-semibold text-parchment-200">{t('admin.undo')}</p>
                  {undoable.map((m) => (
                    <form key={m.id} action={undoGameAction} className="flex items-center justify-between gap-2">
                      {hidden}<input type="hidden" name="matchId" value={m.id} />
                      <span className="truncate text-parchment-300">{teamName(m.teamAId)} {m.scoreA}–{m.scoreB} {teamName(m.teamBId)}</span>
                      <button type="submit" className="btn btn-ghost shrink-0 text-xs">{t('admin.undo')}</button>
                    </form>
                  ))}
                </div>
              )}
              {tour.status !== 'finished' && isMainOwner && (
                <form action={cancelAction}>{hidden}<button type="submit" className="text-xs text-crimson-500">{t('admin.cancel')}</button></form>
              )}
            </div>
          )}
        </aside>}
      </div>
    </div>
  );
}
