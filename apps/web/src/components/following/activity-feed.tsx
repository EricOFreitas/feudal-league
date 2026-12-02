import { replayPath } from '@aoe2/sync';
import type { Match, MatchMember } from '@aoe2/db';
import { Link } from '@/i18n/navigation';
import { SITE_TZ, mapLabel, matchTypeKey } from '@/lib/format';
import type { ReplayKind } from '@/lib/replay';
import { brasiliaDay, daysSince } from './day';

export type FeedItem = {
  match: Match & { members: MatchMember[] };
  subject: number;
  analysis: string | null;
  replay: ReplayKind;
};

export type FeedFilter = 'all' | '1v1' | 'team' | 'lobby';

type Labels = {
  title: string; empty: string; emptyFilter: string; filters: Record<FeedFilter, string>;
  today: string; yesterday: string; won: string; lost: string; against: string; unknownMap: string;
  type: (k: ReturnType<typeof matchTypeKey>) => string;
  replay: string; replayTitle: string; replayTitleStored: string; viewAnalysis: string; analysisPending: string;
};

type Props = { items: FeedItem[]; filter: FeedFilter; hasFeed: boolean; locale: string; labels: Labels };

const FILTERS: FeedFilter[] = ['all', '1v1', 'team', 'lobby'];

/** Atividade dos seguidos: chips de tipo (filtro pela URL, sem JS) e partidas agrupadas por dia em Brasília. */
export function ActivityFeed({ items, filter, hasFeed, locale, labels }: Props) {
  const dayFmt = new Intl.DateTimeFormat(locale, { weekday: 'short', day: '2-digit', month: '2-digit', timeZone: SITE_TZ });
  const timeFmt = new Intl.DateTimeFormat(locale, { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: SITE_TZ });

  const groups: { key: string; at: Date; items: FeedItem[] }[] = [];
  for (const it of items) {
    const key = brasiliaDay(it.match.completedAt);
    const last = groups[groups.length - 1];
    if (last?.key === key) last.items.push(it);
    else groups.push({ key, at: it.match.completedAt, items: [it] });
  }
  const dayLabel = (at: Date) => {
    const n = daysSince(at);
    return n <= 0 ? labels.today : n === 1 ? labels.yesterday : dayFmt.format(at).replace(/[.,]/g, '');
  };

  return (
    <section aria-label={labels.title} className="flex min-w-0 flex-[999_1_420px] flex-col gap-3">
      <div className="flex flex-wrap items-center gap-[0.4rem]">
        <h2 className="mr-2 font-display text-[0.8rem] font-normal uppercase tracking-[0.2em] text-gold-500">{labels.title}</h2>
        {FILTERS.map((f) => (
          <Link key={f} href={f === 'all' ? '/following' : `/following?type=${f}`} scroll={false} className="chip" aria-current={f === filter ? 'page' : undefined}>
            {labels.filters[f]}
          </Link>
        ))}
      </div>

      {groups.map((g) => (
        <div key={g.key}>
          <p className="mb-[0.35rem] text-xs uppercase tracking-[0.08em] text-parchment-400">{dayLabel(g.at)}</p>
          <ul className="rounded-[4px] border border-gold-600 bg-stone-800">
            {g.items.map(({ match, subject, analysis, replay }, i) => {
              const mine = match.members.find((m) => m.profileId === subject);
              const won = mine?.outcome === 1;
              const delta = mine ? mine.newRating - mine.oldRating : 0;
              const foes = match.members.filter((m) => !mine || m.team !== mine.team);
              const mins = Math.round((match.completedAt.getTime() - match.startedAt.getTime()) / 60000);
              const k = matchTypeKey(match.matchtypeId);
              return (
                <li key={match.id} className={`grid grid-cols-[4px_minmax(0,1fr)_auto] items-center gap-3 py-[0.55rem] pr-4 pl-0 ${i > 0 ? 'border-t border-gold-700/50' : ''}`}>
                  <span className={`self-stretch ${won ? 'bg-moss-500' : 'bg-crimson-500'}`} />
                  <div className="min-w-0 text-[0.9rem] leading-[1.3]">
                    <div className="flex flex-wrap items-baseline gap-x-2 gap-y-[0.15rem]">
                      <Link href={`/players/${subject}`} className="font-display text-parchment-50">{mine?.alias ?? `#${subject}`}</Link>
                      <span className={won ? 'text-moss-500' : 'text-crimson-500'}>
                        {mine ? (won ? labels.won : labels.lost) : '–'}{mine && delta !== 0 ? ` ${delta > 0 ? '+' : ''}${delta}` : ''}
                      </span>
                      <span className="text-parchment-400"><span className="hidden sm:inline">· </span>{match.mapName ? mapLabel(match.mapName) : labels.unknownMap} · {labels.type(k)}</span>
                    </div>
                    <div className="truncate text-[0.82rem] text-parchment-300">
                      {labels.against} {foes.map((m, j) => (
                        <span key={m.profileId}>{j > 0 && ', '}{m.alias ?? `#${m.profileId}`} ({m.oldRating})</span>
                      ))}
                    </div>
                  </div>
                  <div className="flex flex-col items-end text-[0.78rem] leading-[1.15rem] whitespace-nowrap text-parchment-400">
                    <span>{timeFmt.format(match.completedAt)} · {mins} min</span>
                    {mine && analysis === 'done' && <Link href={`/analyses/${match.id}/${subject}`} className="text-gold-300">{labels.viewAnalysis}</Link>}
                    {mine && analysis && analysis !== 'done' && <Link href={`/analyses/${match.id}/${subject}`} className="text-parchment-300">{labels.analysisPending}</Link>}
                    {replay && (
                      <a href={replayPath(match.id)} rel="nofollow" title={replay === 'stored' ? labels.replayTitleStored : labels.replayTitle} className="text-gold-300">{labels.replay}</a>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      ))}

      {items.length === 0 && <p className="italic text-parchment-400">{hasFeed ? labels.emptyFilter : labels.empty}</p>}
    </section>
  );
}
