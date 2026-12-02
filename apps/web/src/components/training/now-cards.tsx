import { getTranslations } from 'next-intl/server';
import { ChevronDown } from 'lucide-react';
import { FOCUS_MIN_MATCHES, type Challenge, type ChallengeProgress, type TrainingFocus } from '@aoe2/sync';
import { Link } from '@/i18n/navigation';
import { SITE_TZ } from '@/lib/format';
import { METRIC_LABEL as LABEL, fmtMetric as fmt } from '@/lib/metrics-format';

const CARD = 'flex flex-col gap-2 rounded-[4px] border bg-stone-800 px-5 py-[1.1rem] [background-image:linear-gradient(180deg,rgba(255,255,255,0.025),transparent_40%)]';
const BODY = 'text-[0.9rem] leading-[1.35rem] text-parchment-300';
const GOAL = 'font-display text-[1.2rem] leading-[1.3] text-parchment-50';

type FocusProps = {
  /** Foco do jogador; null = a conta ainda não tem jogador ligado. */
  focus: TrainingFocus | null;
  divisionLabel: string | null;
  aboveLabel: string | null;
  profileId: number | null;
};

/** Cartão "Foco de treino" da página Como treinar: versão compacta do FocusCard, com a dica atrás de um <details> (sem JS). */
export async function FocusNow({ focus, divisionLabel, aboveLabel, profileId }: FocusProps) {
  const t = await getTranslations('training');
  const tf = await getTranslations('focus');
  const tb = await getTranslations('benchmarks');

  // cada partida foi comparada com o mesmo tipo de mapa: com um tipo só, uma frase; com os dois, os números de cada
  const why = (f: Extract<TrainingFocus, { kind: 'focus' }>) => {
    const base = {
      metric: tb(`metric.${LABEL[f.key]}`), worse: f.worse, total: f.total,
      ref: f.level === 'above' ? tf('refAbove', { name: aboveLabel ?? '' }) : tf('refDivision', { name: divisionLabel ?? '' }),
    };
    const { open, closed } = f.byKind;
    if (open && closed) {
      return tf('whyBoth', { ...base, targetOpen: fmt(f.key, open.target), mineOpen: fmt(f.key, open.mine), targetClosed: fmt(f.key, closed.target), mineClosed: fmt(f.key, closed.mine) });
    }
    const one = (open ?? closed)!;
    return tf('why', { ...base, mk: open ? 'open' : 'closed', target: fmt(f.key, one.target), mine: fmt(f.key, one.mine) });
  };

  return (
    <div className={`${CARD} border-gold-500`}>
      <p className="kicker">{t('focus.title')}</p>
      {focus == null ? (
        <p className={BODY}>{t('focus.noPlayer')}</p>
      ) : focus.kind === 'focus' ? (
        <>
          <p className={GOAL}>{tf(`goal.${LABEL[focus.key]}`)}</p>
          <p className={BODY}>{why(focus)}</p>
          {focus.level === 'above' && <p className="text-[0.9rem] leading-[1.35rem] text-moss-500">{tf('aboveNote')}</p>}
          <details className="group">
            <summary className="inline-flex cursor-pointer list-none items-center gap-1 text-sm text-gold-300 hover:text-gold-400 [&::-webkit-details-marker]:hidden">
              {t('now.how')}<ChevronDown className="h-3.5 w-3.5 transition-transform group-open:rotate-180" aria-hidden />
            </summary>
            <p className="mt-2 text-[0.9rem] leading-[1.35rem] text-parchment-200">{tf(`tip.${LABEL[focus.key]}`)}</p>
          </details>
        </>
      ) : focus.kind === 'ahead' ? (
        <p className={BODY}>{tf(focus.checkedAbove ? 'aheadAbove' : 'ahead', { total: focus.total })}</p>
      ) : focus.kind === 'few' ? (
        <p className={BODY}>{tf('few', { total: focus.total, min: FOCUS_MIN_MATCHES })}</p>
      ) : (
        <p className={BODY}>{tf('noBench')}</p>
      )}
      <p className="mt-auto pt-1 text-sm">
        {profileId != null ? <Link href={`/players/${profileId}`}>{t('now.numbers')} →</Link> : <Link href="/me">{t('focus.profile')} →</Link>}
      </p>
    </div>
  );
}

type ChallengeProps = {
  ch: Challenge;
  locale: string;
  target: number | null;
  divisionLabel: string | null;
  progress: ChallengeProgress | null;
  needed: number;
};

/** Cartão "Desafio da semana": meta, alvo da divisão e três marcas de progresso. */
export async function ChallengeNow({ ch, locale, target, divisionLabel, progress, needed }: ChallengeProps) {
  const t = await getTranslations('training');
  const tc = await getTranslations('challenge');
  // weekEnd é a segunda seguinte às 03:00 UTC: o desafio vale até o domingo anterior
  const sunday = new Date(ch.weekEnd.getTime() - 24 * 60 * 60 * 1000);
  const day = new Intl.DateTimeFormat(locale, { weekday: 'short', day: '2-digit', month: '2-digit', timeZone: SITE_TZ }).format(sunday).replace(/\./g, '').replace(',', '');
  const done = Math.min(progress?.done ?? 0, needed);
  const label = LABEL[ch.metric];

  return (
    <div className={`${CARD} border-gold-600`}>
      <div className="flex items-baseline justify-between gap-2">
        <p className="kicker">{tc('title')}</p>
        <span className="text-[0.8rem] text-parchment-400">{t('now.until', { date: day })}</span>
      </div>
      <p className={GOAL}>{tc(`goal.${label}`)}</p>
      <p className={BODY}>
        {divisionLabel == null ? tc('noDivision') : target == null ? tc('targetNone', { division: divisionLabel }) : t.rich('now.target', {
          division: divisionLabel, value: fmt(ch.metric, target), n: needed, v: (c) => <span className="text-parchment-50">{c}</span>,
        })}
      </p>
      {progress && (
        <div className="flex items-center gap-[0.6rem]">
          {Array.from({ length: needed }, (_, i) => (
            <span key={i} className={`h-2 w-9 rounded-[2px] border ${i < done ? 'border-gold-500 bg-gradient-to-b from-gold-300 to-gold-500' : 'border-gold-700 bg-black/30'}`} />
          ))}
          <span className="text-sm text-parchment-50">{tc('progress', { done, n: needed })}</span>
        </div>
      )}
      {progress && done >= needed && <p className="text-[0.9rem] text-moss-500">{tc('completed')}</p>}
      <p className="mt-auto pt-1 text-[0.8rem] text-parchment-400">{t('now.badge')}</p>
    </div>
  );
}
