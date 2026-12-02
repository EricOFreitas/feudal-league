import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { AoeApiError, LEADERBOARD_ORDER } from '@aoe2/aoe-api';
import { db, players } from '@aoe2/db';
import { analysesForMatches, badgesOf, bestMedal, divisionAbove, kindBenchmarks, playerMainMapKind, type MapKind, findPlayerByProfileId, importPlayerByProfileId, medalsOf, membershipsOf, playerRecentMetrics, syncMatchHistory, syncRatingsByProfileIds, recentMatchesOf, storedReplayIds, challengeAwardsOf, clansOfPlayer, trainingFocus, isFollowing, followCount, FOLLOW_MAX } from '@aoe2/sync';
import { eq } from 'drizzle-orm';
import { Breadcrumbs } from '@/components/breadcrumbs';
import { PageTabs } from '@/components/page-tabs';
import { PlayerHeader } from '@/components/player/player-header';
import { OverviewTab } from '@/components/player/overview-tab';
import { MatchesTab, isMatchFilter } from '@/components/player/matches-tab';
import { NumbersTab } from '@/components/player/numbers-tab';
import { EvolutionTab } from '@/components/player/evolution-tab';
import { leaguePositions, weekDeltaOf } from '@/components/player/league-positions';
import { Link } from '@/i18n/navigation';
import { divisionName } from '@/lib/leagues';
import { getSession } from '@/lib/session';
import { checkAdditionLimit, recordAddition } from '@/lib/additions';
import { isBot } from '@/lib/bots';

type Props = {
  params: Promise<{ locale: string; profileId: string }>;
  searchParams: Promise<{ claimed?: string; evo?: string; follow?: string; maps?: string; tab?: string; type?: string }>;
};

const STALE_MS = 60 * 60 * 1000;

/** Abas do perfil (`?tab=`); sem valor ou com valor inválido, Visão geral. */
const TABS = ['overview', 'matches', 'numbers', 'evolution'] as const;
type Tab = (typeof TABS)[number];
const isTab = (v: string | undefined): v is Tab => TABS.some((k) => k === v);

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
  const { claimed, evo, follow, maps, tab: tabParam, type } = await searchParams;
  const evoLeagueId = evo && /^\d+$/.test(evo) ? Number(evo) : null;

  const t = await getTranslations('player');
  const ta = await getTranslations('auth');
  const ts = await getTranslations('search');
  const td = await getTranslations('division');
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

  // o que o cabeçalho e as abas visíveis precisam, em qualquer aba
  const ratings = [...player.ratings].sort((a, b) => LEADERBOARD_ORDER.indexOf(a.leaderboardId as never) - LEADERBOARD_ORDER.indexOf(b.leaderboardId as never));
  const matches = await recentMatchesOf(profileId, 20);
  const memberships = await membershipsOf(player.id);
  // números de treino (T1): mediana das últimas partidas com gravação lida, ao lado da divisão na Global
  const recentAll = await playerRecentMetrics(profileId);
  const benchHome = memberships.find((m) => m.league.isGlobal) ?? memberships[0] ?? null;
  const benchKinds = recentAll.samples > 0 && benchHome ? await (async () => {
    const above = await divisionAbove(benchHome.divisionId);
    const kinds = await kindBenchmarks(benchHome.leagueId, benchHome.divisionId, above?.id ?? null);
    return { kinds, divisionLabel: divisionName(benchHome.division, td), aboveLabel: above ? divisionName(above, td) : null };
  })() : null;
  // foco de treino (T3): um objetivo só, cada partida comparada com a divisão no tipo de mapa dela
  const focus = recentAll.samples > 0 ? await trainingFocus(profileId, benchKinds?.kinds ?? null) : null;
  const awards = await challengeAwardsOf(player.id);
  const playerClans = await clansOfPlayer(player.id);
  const badges = await badgesOf(player.id);
  const medals = await medalsOf(player.id);
  const homePositions = benchHome ? await leaguePositions(player.id, benchHome) : null;

  // abas: Números e Evolução só aparecem quando têm o que mostrar (mesmas regras de antes das abas)
  const showNumbers = recentAll.samples > 0 || isMine || awards.length > 0;
  const showEvolution = memberships.length > 0;
  const wanted: Tab = isTab(tabParam) ? tabParam : 'overview';
  const tab: Tab = (wanted === 'numbers' && !showNumbers) || (wanted === 'evolution' && !showEvolution) ? 'overview' : wanted;
  const base = `/players/${profileId}`;
  const tabHref = (k: Tab) => (k === 'overview' ? base : `${base}?tab=${k}`);
  const tabs = [
    { key: 'overview', label: t('tabs.overview'), href: tabHref('overview') },
    { key: 'matches', label: t('tabs.matches'), href: tabHref('matches'), count: matches.length },
    ...(showNumbers ? [{ key: 'numbers', label: t('tabs.numbers'), href: tabHref('numbers') }] : []),
    ...(showEvolution ? [{ key: 'evolution', label: t('tabs.evolution'), href: tabHref('evolution') }] : []),
  ];

  // conteúdo da aba ativa: cada aba busca só o que ela mostra
  let content: React.ReactNode;
  if (tab === 'matches') {
    const ids = matches.map((m) => m.id);
    const [analyses, storedReplays] = await Promise.all([analysesForMatches(profileId, ids), storedReplayIds(ids)]);
    content = (
      <MatchesTab
        profileId={profileId} locale={locale} matches={matches} filter={isMatchFilter(type) ? type : 'all'}
        analyses={analyses} storedReplays={storedReplays} isMine={isMine}
      />
    );
  } else if (tab === 'numbers') {
    // tipo de mapa da tabela (?maps=open|closed; sem escolha, o tipo que o jogador mais jogou nas últimas partidas lidas)
    const mapTab: MapKind = maps === 'open' || maps === 'closed' ? maps : await playerMainMapKind(profileId);
    const recent = recentAll.samples > 0 ? await playerRecentMetrics(profileId, 10, mapTab) : recentAll;
    const bench = benchKinds && benchHome ? {
      division: benchKinds.kinds[mapTab].division ?? { divisionId: benchHome.divisionId, samples: 0, metrics: {} as never },
      above: benchKinds.kinds[mapTab].above, divisionLabel: benchKinds.divisionLabel, aboveLabel: benchKinds.aboveLabel,
    } : null;
    content = (
      <NumbersTab
        profileId={profileId} locale={locale} isMine={isMine} samples={recentAll.samples} focus={focus} awards={awards}
        mapTab={mapTab} recent={recent} bench={bench}
      />
    );
  } else if (tab === 'evolution') {
    content = (
      <EvolutionTab
        profileId={player.profileId} playerId={player.id} memberships={memberships} evo={evoLeagueId} locale={locale}
        known={benchHome && homePositions ? { id: benchHome.id, positions: homePositions } : null}
      />
    );
  } else {
    content = (
      <OverviewTab
        profileId={profileId} locale={locale} ratings={ratings} memberships={memberships} medals={medals}
        focus={focus} divisionLabel={benchKinds?.divisionLabel ?? null} aboveLabel={benchKinds?.aboveLabel ?? null}
        isMine={isMine} numbersHref={showNumbers ? tabHref('numbers') : null} matchesHref={tabHref('matches')} matches={matches}
      />
    );
  }

  return (
    <div>
      <Breadcrumbs items={[{ label: player.alias }]} />
      <div className="flex flex-col gap-5">
        {claimed && <div className="panel border-moss-500 p-4 text-parchment-50">{ta('claimDone')}</div>}
        {follow === 'limit' && <div className="panel border-crimson-500 p-4 text-parchment-50">{tf('limit', { max: FOLLOW_MAX })} <Link href="/following">{tf('title')} →</Link></div>}

        <PlayerHeader
          player={player} locale={locale} clan={playerClans[0] ?? null} apiError={apiError}
          isMine={isMine} canClaim={Boolean(canClaim)} logged={session != null} following={following} myFollows={myFollows} tab={tab}
          best={bestMedal(medals)} badges={badges}
          rm1v1={ratings.find((r) => r.leaderboardId === 3) ?? null} rmTeam={ratings.find((r) => r.leaderboardId === 4) ?? null}
          home={benchHome} weekDelta={homePositions ? weekDeltaOf(homePositions) : null}
          focus={focus} numbersHref={tabHref('numbers')}
        />

        <PageTabs tabs={tabs} active={tab} label={t('tabs.label')} />

        {content}
      </div>
    </div>
  );
}
