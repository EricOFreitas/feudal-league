'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { Minus, Plus, RotateCcw } from 'lucide-react';
import { DEFAULT_RATES, SUSTAIN_AGES, sustain, trainS, unitsOf, type Rates, type SustainAge } from '@/lib/sustain';

const MAX = 12;
const START: Record<string, number> = { villager: 1 };
const RES = ['f', 'w', 'g'] as const;

/** Calculadora de sustentação: edifícios produzindo sem parar → gasto por minuto e aldeões por recurso. */
export function SustainCalc() {
  const t = useTranslations('sustain');
  const [age, setAge] = useState<SustainAge>('castle');
  const [counts, setCounts] = useState<Record<string, number>>(START);
  const [custom, setCustom] = useState<Partial<Record<SustainAge, Rates>>>({});
  const rates = custom[age] ?? DEFAULT_RATES[age];
  const units = unitsOf(age);
  const r = sustain(age, counts, rates);
  const bump = (key: string, d: number) => setCounts((c) => ({ ...c, [key]: Math.max(0, Math.min(MAX, (c[key] ?? 0) + d)) }));
  const setRate = (res: (typeof RES)[number], v: string) => {
    const n = Number(v);
    if (!Number.isFinite(n) || n < 1 || n > 99) return;
    setCustom((c) => ({ ...c, [age]: { ...(c[age] ?? DEFAULT_RATES[age]), [res]: n } }));
  };
  const cost = (c: { f?: number; w?: number; g?: number }) => RES.filter((k) => c[k]).map((k) => `${c[k]} ${t(`resShort.${k}`)}`).join(' · ');

  return (
    <div className="space-y-4">
      <div className="panel p-5">
        <div className="relative z-[1] flex flex-wrap items-center gap-x-6 gap-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm text-parchment-300">{t('age')}</span>
            {SUSTAIN_AGES.map((a) => (
              <button key={a} type="button" aria-pressed={age === a} onClick={() => setAge(a)}
                className={`rounded-[4px] border px-3 py-1.5 text-sm cursor-pointer ${age === a ? 'border-gold-400 bg-gold-600/15 text-parchment-50' : 'border-gold-700 text-parchment-300 hover:border-gold-400'}`}>
                {t(`ages.${a}`)}
              </button>
            ))}
          </div>
          <button type="button" onClick={() => setCounts(START)} className="btn btn-ghost !py-1.5 !text-xs sm:ml-auto"><RotateCcw className="h-4 w-4" aria-hidden />{t('clear')}</button>
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-[3fr_2fr]">
        <div className="panel p-5">
          <div className="relative z-[1]">
            <p className="kicker mb-1">{t('prodTitle')}</p>
            <p className="mb-2 text-xs text-parchment-400">{t('prodNote')}</p>
            <ul>
              {units.map((u) => {
                const n = counts[u.key] ?? 0;
                return (
                  <li key={u.key} className="flex items-center justify-between gap-3 border-b border-gold-700/30 py-1.5 text-sm">
                    <span className="min-w-0">
                      <span className={n > 0 ? 'text-parchment-50' : 'text-parchment-200'}>{t(`units.${u.key}`)}</span>
                      <span className="ml-2 text-xs text-parchment-400">{cost(u.cost)} · {t('secs', { n: trainS(u, age) })}</span>
                    </span>
                    <span className="flex flex-none items-center gap-2">
                      <button type="button" aria-label={t('less', { unit: t(`units.${u.key}`) })} disabled={n === 0} onClick={() => bump(u.key, -1)}
                        className="inline-flex h-7 w-7 items-center justify-center rounded-[3px] border border-gold-700 text-parchment-300 enabled:cursor-pointer enabled:hover:border-gold-400 disabled:opacity-40"><Minus className="h-3.5 w-3.5" /></button>
                      <span className={`stat-num w-6 text-center text-lg tabular-nums ${n > 0 ? 'text-gold-300' : 'text-parchment-400'}`}>{n}</span>
                      <button type="button" aria-label={t('more', { unit: t(`units.${u.key}`) })} disabled={n >= MAX} onClick={() => bump(u.key, 1)}
                        className="inline-flex h-7 w-7 items-center justify-center rounded-[3px] border border-gold-700 text-parchment-300 enabled:cursor-pointer enabled:hover:border-gold-400 disabled:opacity-40"><Plus className="h-3.5 w-3.5" /></button>
                    </span>
                  </li>
                );
              })}
            </ul>
          </div>
        </div>

        <div className="space-y-4">
          <div className="panel p-5">
            <div className="relative z-[1]">
              <p className="kicker mb-2">{t('needTitle')}</p>
              <dl className="space-y-2">
                {RES.map((k) => (
                  <div key={k} className="flex items-baseline justify-between gap-3 rounded-[4px] border border-gold-700 bg-stone-950 px-4 py-2">
                    <dt className="text-sm text-parchment-200">
                      {t(`jobs.${k}`)}
                      <span className="block text-xs text-parchment-400">{t('perMin', { n: Math.round(r.need[k]) })}</span>
                    </dt>
                    <dd className="stat-num text-3xl text-gold-300 tabular-nums">{Math.ceil(r.vils[k] - 1e-9)}</dd>
                  </div>
                ))}
              </dl>
              <p className="mt-3 text-sm text-parchment-100">{t('total', { n: r.total })}</p>
              {r.need.reseed > 0 && <p className="mt-1 text-xs text-parchment-400">{t('reseed', { n: Math.round(r.need.reseed) })}</p>}
            </div>
          </div>

          <div className="panel p-5">
            <div className="relative z-[1]">
              <p className="kicker mb-1">{t('ratesTitle')}</p>
              <p className="mb-2 text-xs text-parchment-400">{t(`ratesNote.${age}`)}</p>
              <div className="flex flex-wrap gap-3">
                {RES.map((k) => (
                  <label key={k} className="text-xs text-parchment-300">
                    {t(`jobs.${k}`)}
                    <input type="number" min={1} max={99} step={0.5} value={rates[k]} onChange={(e) => setRate(k, e.target.value)} className="input mt-1 block !w-20 !py-1 !text-sm" />
                  </label>
                ))}
              </div>
              {custom[age] && (
                <button type="button" onClick={() => setCustom((c) => ({ ...c, [age]: undefined }))} className="mt-2 cursor-pointer text-xs text-gold-300 underline">{t('ratesReset')}</button>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
