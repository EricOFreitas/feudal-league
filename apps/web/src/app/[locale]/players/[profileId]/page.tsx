import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { ExternalLink, ShieldCheck } from 'lucide-react';
import { AoeApiError, LEADERBOARD_ORDER } from '@aoe2/aoe-api';
import { db, players } from '@aoe2/db';
import { BENCHMARK_MIN_SAMPLES, analysesForMatches, badgesOf, bestMedal, divisionAbove, kindBenchmarks, playerMainMapKind, type MapKind, findPlayerByProfileId, importPlayerByProfileId, medalsOf, membershipsOf, playerRecentMetrics, syncMatchHistory, syncRatingsByProfileIds, recentMatchesOf, storedReplayIds, challengeAwardsOf, clansOfPlayer, trainingFocus, isFollowing, followCount, FOLLOW_MAX } from '@aoe2/sync';
import { eq } from 'drizzle-orm';
import { Breadcrumbs } from '@/components/breadcrumbs';
import { Flag } from '@/components/flag';
import { RatingCard } from '@/components/rating-card';
import { MatchRow } from '@/components/match-row';
import { replayKind } from '@/lib/replay';
import { DivisionMark } from '@/components/division-mark';
import { BadgeList } from '@/components/badge-list';
import { BenchmarkTable } from '@/components/benchmark-table';
import { FocusCard } from '@/components/focus-card';
import { ChallengeAwards } from '@/components/challenge-awards';
import { FollowButton } from '@/components/follow-button';
import { BestMedalIcon, MedalShelf } from '@/components/medal';
import { EvolutionSection } from '@/components/evolution-section';
import { Link } from '@/i18n/navigation';
import { divisionName, monthTitle } from '@/lib/leagues';
import { getSession } from '@/lib/session';
import { checkAdditionLimit, recordAddition } from '@/lib/additions';
import { isBot } from '@/lib/bots';
import { agoParts, isKnownLb, lbKey } from '@/lib/format';

type Props = { params: Promise<{ locale: string; profileId: string }>; searchParams: Promise<{ claimed?: string; evo?: string; follow?: string; maps?: string }> };

const STALE_MS = 60 * 60 * 1000;

/** Jogador da página. Robô vê só o que já está no banco: não importa, não sincroniza e não marca como visto. */
async function loadPlayer(profileId: number) {
  let player = await findPlayerByProfileId(profileId);
  let apiError: string | null = null;
  const bot = await isBot();
  if (bot) return { player: player ?? null, apiError };

  if (!player) {
    if (!(await checkAdditionLimit())) return { player: null, apiError: 'rate' as const };
    try {
      const r = await importPlayerByProfileId(profileId);
      if (!r) return { player: null, apiError: null };
      await recordAddition(profileId);
      await syncMatchHistory([profileId]).catch(() => undefined);
      player = await findPlayerByProfileId(profileId);
    } catch (e) {
      console.error(`[player ${profileId}] import falhou: ${(e as Error).message}`);
      return { player: null, apiError: e instanceof AoeApiError ? e.message : 'erro' };
    }
  } else if (!player.lastSyncedAt || Date.now() - player.lastSyncedAt.getTime() > STALE_MS) {
    try {
      await syncRatingsByProfileIds([profileId]);
      await syncMatchHistory([profileId]);
      player = await findPlayerByProfileId(profileId);
    } catch (e) {
      console.error(`[player ${profileId}] sync falhou: ${(e as Error).message}`);
      apiError = e instanceof AoeApiError ? e.message : 'erro';
    }
  }
  if (player) await db.update(players).set({ lastViewedAt: new Date() }).where(eq(players.id, player.id));
  return { player: player ?? null, apiError };
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { profileId } = await params;
  const p = await findPlayerByProfileId(Number(profileId));
  return { title: p ? p.alias : `#${profileId}` };
}

export default async function PlayerPage({ params, searchParams }: Props) {
  const { locale, profileId: raw } = await params;
  setRequestLocale(locale);
  const profileId = Number(raw);
  if (!Number.isInteger(profileId) || profileId <= 0) notFound();
  const { claimed, evo, follow, maps } = await searchParams;
  const evoLeagueId = evo && /^\d+$/.test(evo) ? Number(evo) : null;

  const t = await getTranslations('player');
  const tc = await getTranslations('common');
  const tl = await getTranslations('leaderboard');
  const ta = await getTranslations('auth');
  const ts = await getTranslations('search');
  const td = await getTranslations('division');
  const tlg = await getTranslations('leagues');
  const tpo = await getTranslations('podium.profile');
  const tf = await getTranslations('following');

  const { player, apiError } = await loadPlayer(profileId);
  if (!player) {
    if (apiError === 'rate') return <div className="panel mx-auto max-w-2xl p-6">{ts('rateLimited')}</div>;
    if (apiError) return <div className="panel mx-auto max-w-2xl p-6">{ts('apiDown')}</div>;
    notFound();
  }

  const session = await getSession();
  const isMine = session != null && player.claimedByUserId === session.uid;
  const canClaim = !player.claimedByUserId && player.steamId64 && (!session || session.sid === player.steamId64);
  const following = session && !isMine ? await isFollowing(session.uid, player.id) : false;
  const myFollows = isMine ? await followCount(session!.uid) : 0;

  const ratings = [...player.ratings].sort((a, b) => LEADERBOARD_ORDER.indexOf(a.leaderboardId as never) - LEADERBOARD_ORDER.indexOf(b.leaderboardId as never));
  const matches = await recentMatchesOf(profileId, 20);
  const analyses = await analysesForMatches(profileId, matches.map((m) => m.id));
  const storedReplays = await storedReplayIds(matches.map((m) => m.id));
  const trp = await getTranslations('replay');
  const memberships = await membershipsOf(player.id);
  // números de treino (T1): mediana das últimas partidas com gravação lida, ao lado da divisão na Global, por tipo de
  // mapa (aba ?maps=open|closed; sem escolha, o tipo que o jogador mais jogou nas últimas partidas lidas)
  const recentAll = await playerRecentMetrics(profileId);
  const tb = await getTranslations('benchmarks');
  const mapTab: MapKind = maps === 'open' || maps === 'closed' ? maps : await playerMainMapKind(profileId);
  const recent = recentAll.samples > 0 ? await playerRecentMetrics(profileId, 10, mapTab) : recentAll;
  const benchHome = memberships.find((m) => m.league.isGlobal) ?? memberships[0] ?? null;
  const benchKinds = recentAll.samples > 0 && benchHome ? await (async () => {
    const above = await divisionAbove(benchHome.divisionId);
    const kinds = await kindBenchmarks(benchHome.leagueId, benchHome.divisionId, above?.id ?? null);
    return { kinds, divisionLabel: divisionName(benchHome.division, td), aboveLabel: above ? divisionName(above, td) : null };
  })() : null;
  const bench = benchKinds && benchHome ? {
    division: benchKinds.kinds[mapTab].division ?? { divisionId: benchHome.divisionId, samples: 0, metrics: {} as never },
    above: benchKinds.kinds[mapTab].above, divisionLabel: benchKinds.divisionLabel, aboveLabel: benchKinds.aboveLabel,
  } : null;
  // foco de treino (T3): um objetivo só, cada partida comparada com a divisão no tipo de mapa dela
  const focus = recentAll.samples > 0 ? await trainingFocus(profileId, benchKinds?.kinds ?? null) : null;
  // abas: mantém a evolução escolhida; a aba não rola a página
  const mapsHref = (k: MapKind) => `/players/${profileId}?${new URLSearchParams({ ...(evoLeagueId ? { evo: String(evoLeagueId) } : {}), maps: k })}`;
  const awards = await challengeAwardsOf(player.id);
  const playerClans = await clansOfPlayer(player.id);
  const badges = await badgesOf(player.id);
  const medals = await medalsOf(player.id);
  const best = bestMedal(medals);
  const ago = agoParts(player.lastSyncedAt);
  const countryName = player.country ? new Intl.DisplayNames([locale], { type: 'region' }).of(player.country.toUpperCase()) : null;

  return (
    <div className="space-y-10">
      <Breadcrumbs items={[{ label: player.alias }]} />
      {claimed && <div className="panel border-moss-500 p-4 text-parchment-50">{ta('claimDone')}</div>}
      {follow === 'limit' && <div className="panel border-crimson-500 p-4 text-parchment-50">{tf('limit', { max: FOLLOW_MAX })} <Link href="/following">{tf('title')} →</Link></div>}

      <header className="panel corners p-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="flex items-center gap-4">
          <Flag code={player.country} className="text-5xl leading-none" />
          <div>
            <p className="kicker">
              {playerClans[0] ? <Link href={`/clans/${playerClans[0].slug}`} className="!text-gold-500">[{playerClans[0].name}]</Link>
                : player.clan ? `[${player.clan}]` : countryName ?? ''}
            </p>
            <h1 className="flex items-center gap-2 text-3xl font-semibold text-gold-300 sm:text-4xl">{player.alias}{best && <BestMedalIcon medal={best} locale={locale} />}</h1>
            <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-parchment-300">
              <span>{t('profileId')} <span className="font-mono text-parchment-200">{player.profileId}</span></span>
              {player.steamId64 && (
                <a href={`https://steamcommunity.com/profiles/${player.steamId64}`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1">
                  {t('steam')} <ExternalLink className="h-3 w-3" />
                </a>
              )}
              <span className="text-parchment-400">
                {ago ? t('synced', { ago: tc(`ago.${ago.key}`, { n: ago.n }) }) : t('neverSynced')}
              </span>
            </p>
            {(apiError || player.lastSyncError) && <p className="mt-1 text-sm text-crimson-500">{t('syncError', { error: apiError ?? player.lastSyncError ?? '' })}</p>}
          </div>
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-3">
          {!isMine && (
            <FollowButton
              playerId={player.id} locale={locale} logged={session != null} following={following}
              labels={{ follow: tf('follow'), following: tf('following'), unfollow: tf('unfollow') }}
            />
          )}
          {isMine && <Link href="/following" className="btn btn-ghost !py-1.5 !px-3 !text-xs">{tf('mine', { n: myFollows })}</Link>}
          {isMine ? (
            <span className="tag border-moss-500 text-parchment-50"><ShieldCheck className="h-4 w-4 text-moss-500" />{t('yours')}</span>
          ) : player.claimedByUserId ? (
            <span className="tag"><ShieldCheck className="h-4 w-4 text-gold-400" />{t('claimed')}</span>
          ) : canClaim ? (
            <a href={`/auth/steam?next=/${locale}/players/${player.profileId}?claimed=1`} className="btn btn-ghost">{t('claim')}</a>
          ) : null}
        </div>
      </div>
      <div className="relative z-[1] mt-4 flex flex-col gap-[0.6rem] border-t border-[#3a2c1c] pt-4">
        <MedalShelf medals={medals} locale={locale} />
      </div>
      {badges.length > 0 && (
        <div className="relative z-[1] mt-4 flex flex-col gap-[0.4rem] border-t border-[#3a2c1c] pt-4">
          <p className="font-display text-xs tracking-[0.2em] text-gold-500 uppercase">{tpo('support')}</p>
          <Link href="/supporters" className="flex w-fit hover:no-underline"><BadgeList badges={badges} /></Link>
        </div>
      )}
      </header>

      <section>
        <div className="rule mb-5"><span className="kicker">{t('ratings')}</span></div>
        {ratings.length === 0 ? (
          <p className="italic text-parchment-400">{t('noRatings')}</p>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {ratings.map((r) => (
              <RatingCard
                key={r.leaderboardId}
                r={r}
                title={isKnownLb(r.leaderboardId) ? tl(lbKey(r.leaderboardId) as never) : `Ladder ${r.leaderboardId}`}
                labels={{ rank: t('rank'), of: (total) => t('of', { total }), winrate: t('winrate'), peak: t('peak'), streak: t('streak'), w: t('wins'), l: t('losses') }}
                locale={locale}
              />
            ))}
          </div>
        )}
      </section>

      <section>
        <div className="rule mb-5"><span className="kicker">{t('leagues')}</span></div>
        {memberships.length === 0 ? (
          <p className="italic text-parchment-400">{t('noLeagues')} {isMine && <Link href="/leagues">{tlg('title')} →</Link>}</p>
        ) : (
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {memberships.map((m) => (
              <li key={m.id} className="panel p-4">
                <Link href={`/leagues/${m.league.slug}`} className="block no-underline hover:no-underline">
                  <p className="font-display text-lg text-gold-300">{m.league.isGlobal ? tlg('global') : m.league.name}</p>
                  <p className="mt-1 flex items-center gap-2 text-sm text-parchment-200"><DivisionMark nameKey={m.division.nameKey} className="h-4 w-4 text-gold-400" />{divisionName(m.division, td)} · {monthTitle(m.season, locale) ?? tlg('season', { n: m.season.number })}</p>
                  <p className="mt-2 flex items-baseline justify-between"><span className="stat-num text-2xl">{t('position', { pos: m.position, total: m.total })}</span><span className="text-parchment-300">{t('points', { n: m.row?.points ?? 0 })}</span></p>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      {(recentAll.samples > 0 || isMine || awards.length > 0) && (
        <section id="numbers">
          <div className="rule mb-5"><span className="kicker">{tb('player.title')}</span></div>
          {recentAll.samples === 0 ? (
            <div className="space-y-4">
              <p className="italic text-parchment-400">{tb('player.empty')}</p>
              <ChallengeAwards awards={awards} locale={locale} />
            </div>
          ) : (
            <div className="space-y-4">
            {focus && <FocusCard focus={focus} divisionLabel={bench?.divisionLabel ?? null} aboveLabel={bench?.aboveLabel ?? null} showEmpty={isMine} />}
            <ChallengeAwards awards={awards} locale={locale} />
            <div className="panel p-6">
              <div className="relative z-[1]">
                <nav aria-label={tb('tabs.label')} className="mb-4 flex flex-wrap gap-2">
                  {(['open', 'closed'] as const).map((k) => (
                    <Link
                      key={k}
                      href={mapsHref(k)}
                      scroll={false}
                      aria-current={k === mapTab ? 'page' : undefined}
                      className={`rounded-[3px] border px-3 py-1.5 font-display text-[0.72rem] tracking-[0.15em] uppercase hover:border-gold-500 hover:!text-gold-300 hover:no-underline ${k === mapTab ? 'border-gold-500 bg-gold-600/30 !text-gold-300' : 'border-gold-700 !text-parchment-400'}`}
                    >
                      {tb(`tabs.${k}`)}
                    </Link>
                  ))}
                </nav>
                <p className="text-sm text-parchment-300">
                  {recent.samples > 0
                    ? tb('player.intro', { kind: mapTab, n: recent.samples, d: bench?.division?.samples ?? 0 })
                    : tb('player.none', { kind: mapTab, d: bench?.division?.samples ?? 0 })}
                </p>
                <BenchmarkTable mine={recent.medians} division={bench?.division ?? null} above={bench?.above ?? null} divisionLabel={bench?.divisionLabel ?? null} aboveLabel={bench?.aboveLabel ?? null} minSamples={BENCHMARK_MIN_SAMPLES} heading={false} kind={mapTab} />
                <p className="mt-2 text-xs text-parchment-400">{tb('maps')}</p>
              </div>
            </div>
            </div>
          )}
        </section>
      )}

      <EvolutionSection profileId={player.profileId} playerId={player.id} memberships={memberships} evo={evoLeagueId} locale={locale} maps={maps === 'open' || maps === 'closed' ? maps : null} />

      <section>
        <div className="rule mb-5"><span className="kicker">{t('matches')}</span></div>
        {matches.length === 0 ? (
          <p className="italic text-parchment-400">{t('noMatches')}</p>
        ) : (
          <ul className="space-y-2">
            {matches.map((m) => (
              <MatchRow
                key={m.id}
                match={m}
                me={profileId}
                locale={locale}
                analysis={analyses.get(m.id) ?? null}
                canAnalyze={isMine}
                replay={replayKind(m.id, m.completedAt, storedReplays)}
                labels={{
                  win: t('win'), loss: t('loss'), vs: t('vs'), team: t('team'), unknownMap: t('unknownMap'), type: (k) => t(`matchType.${k}`),
                  analyze: t('analyze'), viewAnalysis: t('viewAnalysis'), analysisPending: t('analysisPending'),
                  replay: { link: trp('link'), title: trp('title'), titleStored: trp('titleStored') },
                }}
              />
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
