import { getTranslations } from 'next-intl/server';
import { CHALLENGE_MATCHES, type Challenge } from '@aoe2/sync';
import { Link } from '@/i18n/navigation';
import { SITE_TZ } from '@/lib/format';
import { METRIC_LABEL, fmtMetric } from '@/lib/metrics-format';
import { NamesToggle } from './names-toggle';

type Props = {
  ch: Challenge;
  locale: string;
  target: number | null;
  divisionLabel: string;
  completers: { profileId: number; alias: string; country: string | null }[];
};

const NAMES_FIRST = 6;

/** Desafio da semana na lateral da liga: título, prazo, alvo da divisão e quem já cumpriu (altura limitada). */
export async function ChallengeSide({ ch, locale, target, divisionLabel, completers }: Props) {
  const t = await getTranslations('challenge');
  const ts = await getTranslations('leagues.detail.side');
  // weekEnd é a segunda seguinte; o prazo é o domingo.
  const sunday = new Date(ch.weekEnd.getTime() - 24 * 60 * 60 * 1000);
  const weekday = new Intl.DateTimeFormat(locale, { weekday: 'short', timeZone: SITE_TZ }).format(sunday).replace('.', '');
  const day = new Intl.DateTimeFormat(locale, { day: '2-digit', month: '2-digit', timeZone: SITE_TZ }).format(sunday);
  return (
    <div className="relative flex flex-col gap-2 rounded-[4px] border border-gold-500 bg-stone-800 px-[1.1rem] py-4">
      <div className="flex items-baseline justify-between gap-2">
        <p className="kicker">{t('title')}</p>
        <span className="text-[0.8rem] text-parchment-400">{ts('challengeUntil', { date: `${weekday} ${day}` })}</span>
      </div>
      <p className="font-display text-base leading-[1.3] text-parchment-50">{t(`goal.${METRIC_LABEL[ch.metric]}`)}</p>
      <p className="text-[0.85rem] text-parchment-300">
        {target == null
          ? t('targetNone', { division: divisionLabel })
          : ts.rich('challengeTarget', { division: divisionLabel, value: fmtMetric(ch.metric, target), n: CHALLENGE_MATCHES, v: (c) => <span className="text-parchment-50">{c}</span> })}
      </p>
      <div className="flex flex-col border-t border-gold-700/50 pt-2">
        <p className="text-[0.85rem] text-parchment-200">
          {completers.length === 0
            ? t('nobody')
            : ts.rich('challengeDone', { count: completers.length, n: (c) => <span className="font-display text-gold-300">{c}</span> })}
        </p>
        {completers.length > 0 && (
          <NamesToggle
            names={completers}
            first={NAMES_FIRST}
            labels={{ all: ts('viewAll'), less: ts('viewLess'), more: ts.raw('andMore') as string }}
          />
        )}
      </div>
      <p className="text-[0.85rem]"><Link href="/training#now">{ts('challengeMore')}</Link></p>
    </div>
  );
}
