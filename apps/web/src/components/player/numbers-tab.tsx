import { getTranslations } from 'next-intl/server';
import type { ChallengeAward, Division } from '@aoe2/db';
import {
  BENCHMARK_MIN_SAMPLES, BENCHMARK_SHOW_SAMPLES, LOWER_IS_BETTER, METRIC_KEYS,
  type DivisionBenchmark, type MapKind, type MetricKey, type MetricNumbers, type TrainingFocus,
} from '@aoe2/sync';
import { Link } from '@/i18n/navigation';
import { ChallengeAwards } from '@/components/challenge-awards';
import { FocusCard } from '@/components/focus-card';
import { METRIC_LABEL as LABEL, TIME_KEYS, fmtMetric as fmt } from '@/lib/metrics-format';
import { CARD, CHIP, DOWN, UP } from './ui';

type Props = {
  profileId: number;
  locale: string;
  isMine: boolean;
  /** Partidas lidas em qualquer mapa (0 = ainda nenhuma: só o aviso e os desafios). */
  samples: number;
  focus: TrainingFocus | null;
  awards: (ChallengeAward & { division: Division | null })[];
  mapTab: MapKind;
  /** Mediana das últimas partidas no tipo de mapa da aba. */
  recent: { samples: number; medians: MetricNumbers };
  bench: { division: DivisionBenchmark | null; above: DivisionBenchmark | null; divisionLabel: string | null; aboveLabel: string | null } | null;
};

/**
 * Aba Números do perfil: o foco de treino completo, a tabela "Você / divisão / divisão acima" por tipo de mapa
 * (formato do protótipo v5, mesmas regras do BenchmarkTable) e os desafios da semana cumpridos.
 */
export async function NumbersTab(p: Props) {
  const tb = await getTranslations('benchmarks');
  const t = await getTranslations('player.numbers');

  if (p.samples === 0) {
    return (
      <section className="flex flex-col gap-4">
        <p className="italic text-parchment-400">{tb('player.empty')}</p>
        <ChallengeAwards awards={p.awards} locale={p.locale} />
      </section>
    );
  }

  const division = p.bench?.division ?? null;
  const above = p.bench?.above ?? null;
  const divisionLabel = p.bench?.divisionLabel ?? null;
  const aboveLabel = p.bench?.aboveLabel ?? null;
  // mostra a partir de BENCHMARK_SHOW_SAMPLES; até BENCHMARK_MIN_SAMPLES avisa que ainda é pouco
  const enough = division != null && division.samples >= BENCHMARK_SHOW_SAMPLES;
  const few = enough && division.samples < BENCHMARK_MIN_SAMPLES;
  const aboveOk = above != null && above.samples >= BENCHMARK_SHOW_SAMPLES;
  const focusKey = p.focus?.kind === 'focus' ? p.focus.key : null;

  // 1 = melhor que a mediana da divisão, -1 = pior, 0 = igual ou sem referência
  const cmp = (k: MetricKey, v: number | null) => {
    const ref = enough ? division.metrics[k]?.p50 : undefined;
    if (v == null || ref == null || v === ref) return 0;
    return (LOWER_IS_BETTER[k] ? v < ref : v > ref) ? 1 : -1;
  };
  const missing = (k: MetricKey) => (k === 'firstMilitaryS' ? tb('none') : TIME_KEYS.has(k) && k !== 'tcIdleS' ? tb('never') : '–');
  const mine = p.recent.samples > 0 ? t('mine', { n: p.recent.samples }) : t('mineNone', { kind: p.mapTab });
  const caption = divisionLabel != null ? `${mine} · ${t('division', { d: division?.samples ?? 0 })}` : mine;

  return (
    <section className="flex flex-col gap-4">
      {p.focus && <FocusCard focus={p.focus} divisionLabel={divisionLabel} aboveLabel={aboveLabel} showEmpty={p.isMine} />}

      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <nav aria-label={tb('tabs.label')} className="flex gap-[0.4rem]">
          {(['open', 'closed'] as const).map((k) => (
            <Link key={k} href={`/players/${p.profileId}?tab=numbers&maps=${k}`} scroll={false} aria-current={k === p.mapTab ? 'true' : undefined} className={CHIP}>
              {tb(`tabs.${k}`)}
            </Link>
          ))}
        </nav>
        <span className="text-[0.85rem] text-parchment-400">{caption}</span>
      </div>

      {divisionLabel == null ? (
        <p className="text-sm text-parchment-300">{tb('noDivision')}</p>
      ) : few ? (
        <p className="text-sm text-gold-300">{tb('few', { n: division.samples, min: BENCHMARK_MIN_SAMPLES })}</p>
      ) : !enough ? (
        <p className="text-sm text-parchment-300">{tb('notEnough', { n: division?.samples ?? 0, min: BENCHMARK_SHOW_SAMPLES })}</p>
      ) : null}

      <div className={`${CARD} overflow-x-auto`}>
        <table className="w-full min-w-[560px] border-collapse text-[0.9rem] tabular-nums">
          <thead>
            <tr className="text-[0.68rem] uppercase tracking-[0.08em] text-parchment-400">
              <th className="px-4 py-[0.6rem] text-left font-normal">{tb('col.metric')}</th>
              <th className="pr-4 text-right font-normal">{tb('col.you')}</th>
              {divisionLabel != null && <th className="pr-4 text-right font-normal">{divisionLabel}</th>}
              {divisionLabel != null && <th className="pr-4 text-right font-normal">{aboveLabel ? t('aboveCol', { name: aboveLabel }) : tb('col.above')}</th>}
            </tr>
          </thead>
          <tbody>
            {METRIC_KEYS.map((k) => {
              const v = p.recent.medians[k];
              const c = cmp(k, v);
              const tone = c > 0 ? UP : c < 0 ? DOWN : 'text-parchment-50';
              const d = enough ? division.metrics[k] : null;
              const a = aboveOk ? above.metrics[k] : null;
              return (
                <tr key={k} className={`border-t border-gold-700/40 ${k === focusKey ? 'bg-gold-500/14' : ''}`}>
                  <td className="px-4 py-[0.45rem] text-parchment-200">{tb(`metric.${LABEL[k]}`)}</td>
                  <td className="pr-4 text-right">
                    <span className={`font-display ${tone}`}>{v == null ? missing(k) : fmt(k, v)}</span>
                    {c !== 0 && <> <span className={`text-xs ${tone}`} aria-hidden>{c > 0 ? '▲' : '▼'}</span><span className="sr-only">{t(c > 0 ? 'better' : 'worse')}</span></>}
                  </td>
                  {divisionLabel != null && (
                    <td className="pr-4 text-right text-parchment-50">
                      {d ? (
                        <>{fmt(k, d.p50)}<br /><span className="text-[0.72rem] text-parchment-400" title={tb('range', { lo: fmt(k, d.p25), hi: fmt(k, d.p75) })}>{t('range', { lo: fmt(k, d.p25), hi: fmt(k, d.p75) })}</span></>
                      ) : <span className="text-parchment-400">–</span>}
                    </td>
                  )}
                  {divisionLabel != null && (
                    <td className="pr-4 text-right text-parchment-300">
                      {aboveLabel == null ? <span className="text-xs text-parchment-400">{tb('topDivision')}</span> : a ? fmt(k, a.p50) : <span className="text-parchment-400">–</span>}
                    </td>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <p className="flex flex-wrap gap-x-4 gap-y-1 text-[0.8rem] text-parchment-400">
        <span><span className={UP}>▲</span> {t('better')}</span>
        <span><span className={DOWN}>▼</span> {t('worse')}</span>
        {focusKey && <span>{t('focusRow')}</span>}
      </p>
      <details className="text-[0.85rem] text-parchment-400">
        <summary className="cursor-pointer text-gold-300">{t('how')}</summary>
        <div className="mt-[0.4rem] max-w-[48rem] space-y-2">
          <p>{t('howIntro')}</p>
          <p>{tb('note')}</p>
          <p>{tb('maps')}</p>
        </div>
      </details>

      <ChallengeAwards awards={p.awards} locale={p.locale} />
    </section>
  );
}
