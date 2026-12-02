import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { FOLLOW_MAX, analysesForMatches, followedFeed, followingOf, storedReplayIds, weeklyRatingDelta } from '@aoe2/sync';
import { Link } from '@/i18n/navigation';
import { Breadcrumbs } from '@/components/breadcrumbs';
import { ActivityFeed, type FeedFilter } from '@/components/following/activity-feed';
import { FollowedList } from '@/components/following/followed-list';
import { matchTypeKey } from '@/lib/format';
import { divisionName } from '@/lib/leagues';
import { replayKind } from '@/lib/replay';
import { getSession } from '@/lib/session';

type Props = { params: Promise<{ locale: string }>; searchParams: Promise<{ type?: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'following' });
  return { title: t('title') };
}

export default async function FollowingPage({ params, searchParams }: Props) {
  const { locale } = await params;
  const { type } = await searchParams;
  const filter: FeedFilter = type === '1v1' || type === 'team' || type === 'lobby' ? type : 'all';
  setRequestLocale(locale);
  const t = await getTranslations('following');
  const tn = await getTranslations('nav');
  const tp = await getTranslations('player');
  const td = await getTranslations('division');
  const crumbs = <Breadcrumbs items={[{ label: t('title') }]} />;

  const session = await getSession();
  if (!session) {
    return (
      <>
        {crumbs}
        <div className="panel mx-auto max-w-md p-8 text-center">
          <h1 className="text-2xl text-gold-300">{t('title')}</h1>
          <p className="mt-3 text-parchment-200">{t('notLogged')}</p>
          <Link href="/login" className="btn mt-6">{tn('login')}</Link>
        </div>
      </>
    );
  }

  const rows = await followingOf(session.uid);
  const weekBy = await weeklyRatingDelta(rows.map((r) => r.profileId));
  const listRows = rows.map((r) => ({
    ...r,
    weekDelta: r.rating == null ? null : (weekBy.get(r.profileId) ?? 0),
    divisionLabel: r.division ? divisionName(r.division, td) : null,
  }));

  // o filtro por tipo roda depois da consulta: busca mais partidas pra sobrar o suficiente em cada tipo
  const wanted: Record<FeedFilter, string[] | null> = { all: null, '1v1': ['ranked1v1'], team: ['rankedTeam'], lobby: ['lobby'] };
  const all = await followedFeed(session.uid, 100);
  const feed = all.filter((f) => !wanted[filter] || wanted[filter]!.includes(matchTypeKey(f.match.matchtypeId))).slice(0, 40);
  const storedReplays = await storedReplayIds(feed.map((f) => f.match.id));
  const trp = await getTranslations('replay');
  // status da análise de cada partida, do ponto de vista do seguido daquela linha
  const analyses = new Map<string, string>();
  for (const subject of new Set(feed.map((f) => f.subject))) {
    const ids = feed.filter((f) => f.subject === subject).map((f) => f.match.id);
    for (const [matchId, status] of await analysesForMatches(subject, ids)) analyses.set(`${matchId}:${subject}`, status);
  }
  const items = feed.map((f) => ({
    ...f,
    analysis: analyses.get(`${f.match.id}:${f.subject}`) ?? null,
    replay: replayKind(f.match.id, f.match.completedAt, storedReplays),
  }));
  const typeShort: Partial<Record<ReturnType<typeof matchTypeKey>, string>> = { ranked1v1: t('typeRanked1v1'), rankedTeam: t('typeRankedTeam') };

  return (
    <div className="flex flex-col gap-5">
      {crumbs}
      <header className="flex flex-wrap items-end justify-between gap-x-4 gap-y-2">
        <div>
          <p className="kicker">{t('kicker')}</p>
          <h1 className="text-[clamp(1.75rem,4.5vw,2.125rem)] leading-[1.15] font-semibold tracking-[0.02em] text-gold-300">{t('heading')}</h1>
        </div>
        <span className="text-[0.9rem] text-parchment-400">{t('count', { n: rows.length, max: FOLLOW_MAX })}</span>
      </header>

      {rows.length === 0 ? (
        <div className="panel p-6 text-parchment-200">
          {t('empty')} <Link href="/">{t('emptyLink')} →</Link>
        </div>
      ) : (
        <div className="flex flex-wrap items-start gap-5">
          <FollowedList
            rows={listRows}
            locale={locale}
            labels={{
              list: t('listLabel'), player: t('colPlayer'), rating: t('colRating'), hint: t('weekHint'), unfollow: t('unfollow'),
              globalLeague: t('globalLeague'), today: t('today'), yesterday: t('yesterday'), daysAgo: (n) => t('daysAgo', { n }),
            }}
          />
          <ActivityFeed
            items={items}
            filter={filter}
            hasFeed={all.length > 0}
            locale={locale}
            labels={{
              title: t('feed'), empty: t('feedEmpty'), emptyFilter: t('feedEmptyFilter'),
              filters: { all: t('filterAll'), '1v1': t('filter1v1'), team: t('filterTeam'), lobby: t('filterLobby') },
              today: t('dayToday'), yesterday: t('dayYesterday'), won: t('won'), lost: t('lost'), against: t('against'), unknownMap: tp('unknownMap'),
              type: (k) => typeShort[k] ?? tp(`matchType.${k}`),
              replay: trp('link'), replayTitle: trp('title'), replayTitleStored: trp('titleStored'),
              viewAnalysis: tp('viewAnalysis'), analysisPending: tp('analysisPending'),
            }}
          />
        </div>
      )}
    </div>
  );
}
