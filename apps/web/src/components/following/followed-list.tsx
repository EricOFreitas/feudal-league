import { X } from 'lucide-react';
import type { FollowedRow } from '@aoe2/sync';
import { Link } from '@/i18n/navigation';
import { Flag } from '@/components/flag';
import { unfollowAction } from '@/app/[locale]/players/actions';
import { daysSince } from './day';

type Labels = {
  list: string; player: string; rating: string; hint: string; unfollow: string; globalLeague: string;
  today: string; yesterday: string; daysAgo: (n: number) => string;
};

type Props = { rows: (FollowedRow & { divisionLabel: string | null })[]; locale: string; labels: Labels };

/** Lista compacta dos seguidos: bandeira, nick, rating e variação da semana; divisão, última partida e botão de deixar de seguir. */
export function FollowedList({ rows, locale, labels }: Props) {
  const ago = (d: Date | null) => {
    if (!d) return '–';
    const n = daysSince(d);
    return n <= 0 ? labels.today : n === 1 ? labels.yesterday : labels.daysAgo(n);
  };
  const week = (w: number | null, hasRating: boolean) => {
    if (!hasRating || w == null) return { text: '–', cls: 'text-parchment-400' };
    if (w > 0) return { text: `▲ +${w}`, cls: 'text-moss-500' };
    if (w < 0) return { text: `▼ ${w}`, cls: 'text-crimson-500' };
    return { text: '0', cls: 'text-parchment-400' };
  };

  return (
    <section aria-label={labels.list} className="max-w-full flex-[1_1_280px] rounded-[4px] border border-gold-600 bg-stone-800">
      <div className="flex items-baseline justify-between border-b border-gold-700/50 px-4 py-[0.65rem] text-[0.68rem] uppercase tracking-[0.08em] text-parchment-400">
        <span>{labels.player}</span><span>{labels.rating}</span>
      </div>
      <ul>
        {rows.map((r, i) => {
          const w = week(r.weekDelta, r.rating != null);
          const sub = [r.divisionLabel, r.divisionLabel ? labels.globalLeague : null].filter(Boolean).join(' · ');
          return (
            <li key={r.playerId} className={`flex items-center ${i > 0 ? 'border-t border-gold-700/50' : ''}`}>
              <Link href={`/players/${r.profileId}`} className="grid min-w-0 flex-1 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-[0.15rem] py-2 pr-1 pl-4 text-parchment-50 hover:no-underline">
                <span className="flex min-w-0 items-center gap-[0.4rem] overflow-hidden whitespace-nowrap">
                  <Flag code={r.country} />
                  <span className="truncate">{r.alias}</span>
                </span>
                <span className="stat-num text-right">
                  {r.rating ?? '–'} <span className={`font-body text-[0.8rem] ${w.cls}`}>{w.text}</span>
                </span>
                <span className="truncate text-xs text-parchment-400">{sub}</span>
                <span className="text-right text-xs whitespace-nowrap text-parchment-400">{ago(r.lastMatchAt)}</span>
              </Link>
              <form action={unfollowAction} className="flex-none">
                <input type="hidden" name="playerId" value={r.playerId} />
                <input type="hidden" name="locale" value={locale} />
                <input type="hidden" name="back" value="following" />
                <button type="submit" title={labels.unfollow} aria-label={`${labels.unfollow}: ${r.alias}`} className="flex cursor-pointer px-3 py-2 text-parchment-400 hover:text-[#e0756c]">
                  <X className="h-[14px] w-[14px]" strokeWidth={2} aria-hidden />
                </button>
              </form>
            </li>
          );
        })}
      </ul>
      <p className="border-t border-gold-700/50 px-4 py-[0.55rem] text-xs text-parchment-400">{labels.hint}</p>
    </section>
  );
}
