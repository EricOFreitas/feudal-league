import { getTranslations } from 'next-intl/server';
import type { PlayerRating } from '@aoe2/db';
import { FOCUS_MIN_MATCHES, seasonMonth, type MedalItem, type TrainingFocus } from '@aoe2/sync';
import { Link } from '@/i18n/navigation';
import { MedalShelf } from '@/components/medal';
import { isKnownLb, lbKey, monthNames } from '@/lib/format';
import { divisionName } from '@/lib/leagues';
import { METRIC_LABEL, fmtMetric } from '@/lib/metrics-format';
import type { Membership } from './league-positions';
import { RecentMatchLine, type PlayerMatch } from './match-lines';
import { RatingMini } from './rating-mini';
import { CARD, CARD_HI } from './ui';

type Props = {
  profileId: number;
  locale: string;
  ratings: PlayerRating[];
  memberships: Membership[];
  medals: MedalItem[];
  focus: TrainingFocus | null;
  divisionLabel: string | null;
  aboveLabel: string | null;
  isMine: boolean;
  /** Link da aba Números; null quando a aba não aparece. */
  numbersHref: string | null;
  matchesHref: string;
  /** As últimas partidas (até 20); aqui aparecem 5. */
  matches: PlayerMatch[];
};

/** Ladders que já aparecem na faixa do cabeçalho (RM 1v1 e RM em time): o cartão não repete o rating. */
const IN_HEADER = new Set([3, 4]);
const RECENT = 5;

/** Aba Visão geral do perfil (protótipo v5): ratings compactos, Ligas + Foco de treino e as 5 últimas partidas. */
export async function OverviewTab(p: Props) {
  const { locale } = p;
  const t = await getTranslations('player');
  const tl = await getTranslations('leaderboard');
  const tlg = await getTranslations('leagues');
  const td = await getTranslations('division');
  const tfo = await getTranslations('focus');
  const tb = await getTranslations('benchmarks');
  const tpo = await getTranslations('podium.profile');
  const nf = new Intl.NumberFormat(locale);

  // cartão do foco: o objetivo e o porquê em uma frase; os números completos ficam na aba Números
  const f = p.focus;
  let focusGoal: string | null = null;
  let focusText: string | null = null;
  if (f?.kind === 'focus') {
    focusGoal = tfo(`goal.${METRIC_LABEL[f.key]}`);
    const ref = f.level === 'above' ? t('overview.refAbove', { name: p.aboveLabel ?? '' }) : p.divisionLabel ?? '';
    const base = { worse: f.worse, total: f.total, ref };
    const { open, closed } = f.byKind;
    if (open && closed) {
      focusText = t('overview.focusWhyBoth', {
        ...base, targetOpen: fmtMetric(f.key, open.target), mineOpen: fmtMetric(f.key, open.mine), targetClosed: fmtMetric(f.key, closed.target), mineClosed: fmtMetric(f.key, closed.mine),
      });
    } else if (open || closed) {
      const one = (open ?? closed)!;
      focusText = t('overview.focusWhy', { ...base, mk: open ? 'open' : 'closed', target: fmtMetric(f.key, one.target), mine: fmtMetric(f.key, one.mine) });
    }
  } else if (f?.kind === 'ahead') {
    focusGoal = t('strip.ahead');
    focusText = tfo(f.checkedAbove ? 'aheadAbove' : 'ahead', { total: f.total });
  } else if (p.isMine) {
    // estados vazios só pro dono, como no FocusCard
    focusText = !f ? tb('player.empty') : f.kind === 'few' ? tfo('few', { total: f.total, min: FOCUS_MIN_MATCHES }) : tfo('noBench');
  }

  const recent = p.matches.slice(0, RECENT);

  return (
    <div className="flex flex-col gap-8">
      {p.ratings.length === 0 ? (
        <p className="italic text-parchment-400">{t('noRatings')}</p>
      ) : (
        <div className="grid grid-cols-[repeat(auto-fit,minmax(280px,1fr))] gap-4">
          {p.ratings.map((r) => (
            <RatingMini
              key={r.leaderboardId}
              r={r}
              title={isKnownLb(r.leaderboardId) ? tl(lbKey(r.leaderboardId) as never) : `Ladder ${r.leaderboardId}`}
              showRating={!IN_HEADER.has(r.leaderboardId)}
              labels={{
                of: (total) => t('of', { total }), winrate: t('card.winrate'), peak: t('peak'), streak: t('streak'), w: t('wins'), l: t('losses'),
                lastMatch: (date) => t('card.lastMatch', { date }),
              }}
              locale={locale}
            />
          ))}
        </div>
      )}

      <div className="grid grid-cols-[repeat(auto-fit,minmax(280px,1fr))] gap-4">
        <div className={`${CARD} flex flex-col gap-[0.4rem] px-[1.1rem] py-4`}>
          <p className="kicker">{t('leagues')}</p>
          {p.memberships.length === 0 ? (
            <p className="text-[0.9rem] italic text-parchment-400">{t('noLeagues')} {p.isMine && <Link href="/leagues">{tlg('title')} →</Link>}</p>
          ) : (
            p.memberships.map((m) => {
              const month = seasonMonth(m.season);
              return (
                <Link key={m.id} href={`/leagues/${m.league.slug}`} className="flex items-baseline justify-between gap-2 no-underline hover:no-underline">
                  <span className="min-w-0">
                    <span className="font-display text-gold-300">{m.league.isGlobal ? tlg('global') : m.league.name}</span><br />
                    <span className="text-[0.85rem] text-parchment-200">
                      {divisionName(m.division, td)} · {month ? monthNames(month.year, month.month, locale).long : tlg('season', { n: m.season.number })}
                    </span>
                  </span>
                  <span className="shrink-0 text-right">
                    <span className="font-display text-xl text-gold-300">{m.position > 0 ? t('evolution.pos', { pos: m.position }) : '—'}</span><br />
                    <span className="text-[0.8rem] text-parchment-400">{t('overview.leagueOf', { total: nf.format(m.total), points: m.row?.points ?? 0 })}</span>
                  </span>
                </Link>
              );
            })
          )}
          <div className="mt-auto flex flex-col gap-[0.6rem] border-t border-gold-700/50 pt-[0.4rem] text-[0.85rem] text-parchment-400">
            {p.medals.length > 0 ? <MedalShelf medals={p.medals} locale={locale} /> : <p>{tpo('empty')}</p>}
          </div>
        </div>

        {focusText != null && (
          <div className={`${CARD_HI} flex flex-col gap-[0.4rem] px-[1.1rem] py-4`}>
            <p className="kicker">{tfo('title')}</p>
            {focusGoal && <p className="font-display text-[1.1rem] text-parchment-50">{focusGoal}</p>}
            <p className="text-sm leading-[1.3rem] text-parchment-300">{focusText}</p>
            {p.numbersHref && (
              <Link href={p.numbersHref} scroll={false} className="mt-auto self-start text-sm text-gold-300 hover:text-gold-400 hover:no-underline">{t('overview.allNumbers')}</Link>
            )}
          </div>
        )}
      </div>

      <section>
        <div className="mb-3 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-2">
          <h2 className="font-display text-[0.8rem] font-normal uppercase tracking-[0.2em] text-gold-500">{t('matches')}</h2>
          {p.matches.length > 0 && (
            <Link href={p.matchesHref} scroll={false} className="text-sm text-gold-300 hover:text-gold-400 hover:no-underline">{t('overview.allMatches', { n: p.matches.length })}</Link>
          )}
        </div>
        {recent.length === 0 ? (
          <p className="italic text-parchment-400">{t('noMatches')}</p>
        ) : (
          <ul className={`${CARD} overflow-hidden`}>
            {recent.map((m, i) => (
              <RecentMatchLine
                key={m.id} match={m} me={p.profileId} locale={locale} first={i === 0}
                labels={{ win: t('win'), loss: t('loss'), vs: t('vs'), unknownMap: t('unknownMap'), type: (k) => t(`typeShort.${k}`) }}
              />
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
