'use client';

import { useEffect, useMemo, useReducer, useRef, useSyncExternalStore } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { ArrowRight, Check, Play, X } from 'lucide-react';
import { AGES, COUNTER_QUESTIONS, type Age, type CounterQuestion, type Unit } from '@/lib/counters';

const ROUND = 10;
const LIMITS = [5, 8, 12] as const;
const PREFS = 'feudal-counter-quiz';

type Prefs = { limit: number; age: Age | 'all'; best: Record<string, number> };
const listeners = new Set<() => void>();
let mem = '{}';
const read = () => { try { return localStorage.getItem(PREFS) ?? mem; } catch { return mem; } };
const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };
function write(p: Prefs) {
  mem = JSON.stringify(p);
  try { localStorage.setItem(PREFS, mem); } catch { /* fica na memória */ }
  listeners.forEach((l) => l());
}
function parsePrefs(raw: string): Prefs {
  let p: Record<string, unknown> = {};
  try { p = JSON.parse(raw) as Record<string, unknown>; } catch { /* padrão */ }
  const best: Record<string, number> = {};
  if (p.best && typeof p.best === 'object') {
    for (const l of LIMITS) { const v = (p.best as Record<string, unknown>)[String(l)]; if (typeof v === 'number') best[String(l)] = Math.max(0, Math.min(ROUND, Math.round(v))); }
  }
  return {
    limit: LIMITS.includes(p.limit as (typeof LIMITS)[number]) ? (p.limit as number) : 8,
    age: (AGES as readonly string[]).includes(p.age as string) ? (p.age as Age) : 'all',
    best,
  };
}

type Item = { q: CounterQuestion; options: Unit[] };
/** picked null = tempo esgotado. */
type Result = { q: CounterQuestion; picked: Unit | null; ms: number };
type Run =
  | { phase: 'idle' }
  | { phase: 'run'; queue: Item[]; i: number; last: Result | null; results: Result[]; limit: number }
  | { phase: 'done'; results: Result[]; limit: number; full: boolean };
type Act = { type: 'start'; queue: Item[]; limit: number } | { type: 'pick'; unit: Unit | null; ms: number } | { type: 'next' };

function reduce(run: Run, a: Act): Run {
  if (a.type === 'start') return a.queue.length === 0 ? run : { phase: 'run', queue: a.queue, i: 0, last: null, results: [], limit: a.limit };
  if (run.phase !== 'run') return run;
  if (a.type === 'pick') {
    if (run.last) return run;
    const last = { q: run.queue[run.i]!.q, picked: a.unit, ms: a.ms };
    return { ...run, last, results: [...run.results, last] };
  }
  if (!run.last) return run;
  return run.i + 1 >= run.queue.length
    ? { phase: 'done', results: run.results, limit: run.limit, full: run.queue.length === ROUND }
    : { ...run, i: run.i + 1, last: null };
}

function shuffle<T>(list: T[]): T[] {
  const bag = [...list];
  for (let i = bag.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [bag[i], bag[j]] = [bag[j]!, bag[i]!]; }
  return bag;
}

/** Quiz de counter com relógio: composição do adversário, quatro opções, uma boa. Tabela em lib/counters.ts. */
export function CounterQuiz() {
  const t = useTranslations('counters');
  const locale = useLocale();
  const fmtS = (ms: number) => (ms / 1000).toLocaleString(locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const raw = useSyncExternalStore(subscribe, read, () => '{}');
  const prefs = useMemo(() => parsePrefs(raw), [raw]);
  const [run, dispatch] = useReducer(reduce, { phase: 'idle' } as Run);
  const t0 = useRef(0);

  const start = () => {
    const pool = COUNTER_QUESTIONS.filter((x) => prefs.age === 'all' || x.age === prefs.age);
    const queue = shuffle(pool).slice(0, ROUND).map((q) => ({ q, options: shuffle([q.answer, ...q.wrong]) }));
    dispatch({ type: 'start', queue, limit: prefs.limit });
  };

  const phase = run.phase;
  const i = run.phase === 'run' ? run.i : -1;
  const open = run.phase === 'run' && run.last == null;
  const limit = run.phase === 'run' ? run.limit : 0;
  // relógio da pergunta: marca o início e, se ninguém responder, conta como erro quando o tempo acaba
  useEffect(() => {
    if (!open) return;
    t0.current = performance.now();
    const id = window.setTimeout(() => dispatch({ type: 'pick', unit: null, ms: limit * 1000 }), limit * 1000);
    return () => window.clearTimeout(id);
  }, [open, i, limit]);

  const options = run.phase === 'run' ? run.queue[run.i]!.options : null;
  // teclado: 1 a 4 responde, Enter passa pra próxima
  useEffect(() => {
    if (phase !== 'run' || !options) return;
    const on = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const n = /^Digit[1-4]$/.test(e.code) ? Number(e.code.slice(5)) : /^Numpad[1-4]$/.test(e.code) ? Number(e.code.slice(6)) : 0;
      if (n && open) { e.preventDefault(); dispatch({ type: 'pick', unit: options[n - 1]!, ms: performance.now() - t0.current }); }
      else if (e.key === 'Enter' && !open) { e.preventDefault(); dispatch({ type: 'next' }); }
    };
    window.addEventListener('keydown', on);
    return () => window.removeEventListener('keydown', on);
  }, [phase, open, options]);

  const done = run.phase === 'done' ? run : null;
  const stats = useMemo(() => {
    if (!done) return null;
    const ok = done.results.filter((r) => r.picked === r.q.answer);
    return { score: ok.length, avg: ok.length ? ok.reduce((n, r) => n + r.ms, 0) / ok.length : null, missed: done.results.filter((r) => r.picked !== r.q.answer) };
  }, [done]);
  // recorde por tempo limite; só rodada completa com todas as idades conta
  const bestNow = prefs.best[String(done?.limit ?? prefs.limit)];
  const record = done?.full && prefs.age === 'all' && stats ? stats.score : null;
  useEffect(() => {
    if (record == null || !done) return;
    const cur = parsePrefs(read());
    if ((cur.best[String(done.limit)] ?? -1) >= record) return;
    write({ ...cur, best: { ...cur.best, [String(done.limit)]: record } });
  }, [record, done]);

  const army = (units: Unit[]) => units.map((u) => t(`units.${u}`)).join(` ${t('and')} `);
  const setPrefs = (p: Partial<Prefs>) => write({ ...prefs, ...p });

  return (
    <div className="panel p-5">
      <div className="relative z-[1] space-y-5">
        {run.phase !== 'run' && (
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div className="space-y-3">
              <div role="group" aria-label={t('ageLabel')} className="flex flex-wrap gap-[0.4rem]">
                {(['all', ...AGES] as const).map((a) => (
                  <button key={a} type="button" onClick={() => setPrefs({ age: a })} aria-current={a === prefs.age ? 'true' : undefined} className="chip cursor-pointer">
                    {t(`ages.${a}`)}<span className="font-body normal-case tracking-normal text-parchment-400">{COUNTER_QUESTIONS.filter((x) => a === 'all' || x.age === a).length}</span>
                  </button>
                ))}
              </div>
              <label className="flex items-center gap-2 text-sm text-parchment-300">
                {t('limit')}
                <select value={String(prefs.limit)} onChange={(e) => setPrefs({ limit: Number(e.target.value) })} className="input !w-auto !py-1 !text-sm">
                  {LIMITS.map((n) => <option key={n} value={String(n)}>{t('seconds', { n })}</option>)}
                </select>
              </label>
            </div>
            <div className="sm:ml-auto sm:text-right">
              <button type="button" onClick={start} autoFocus className="btn btn-primary"><Play className="h-4 w-4" aria-hidden />{run.phase === 'done' ? t('again') : t('start')}</button>
              {bestNow != null && <p className="mt-2 text-xs text-parchment-400">{t('best', { s: done?.limit ?? prefs.limit, n: bestNow, total: ROUND })}</p>}
            </div>
          </div>
        )}

        {run.phase === 'run' && (() => {
          const { q, options: opts } = run.queue[run.i]!;
          const last = run.last;
          const right = last?.picked === q.answer;
          return (
            <div className="space-y-5">
              <div className="flex items-center justify-between text-xs text-parchment-400">
                <span className="tabular-nums">{run.i + 1}/{run.queue.length}</span>
                <span>{t(`ages.${q.age}`)}</span>
              </div>
              <div className="h-1.5 overflow-hidden rounded-full bg-stone-950">
                {!last && <div key={run.i} className="h-full origin-left bg-gold-400" style={{ animation: `quiz-countdown ${run.limit}s linear forwards` }} />}
              </div>
              <div className="rounded-[4px] border border-gold-700 bg-stone-950 px-5 py-6 text-center">
                <p className="text-[0.7rem] tracking-[0.15em] text-gold-400 uppercase">{t('enemy')}</p>
                <p className="mt-2 font-display text-3xl text-parchment-50 sm:text-4xl" aria-live="polite">{army(q.enemy)}</p>
                <p className="mt-3 text-sm text-parchment-300">{t('question')}</p>
              </div>
              <div className="grid gap-2 sm:grid-cols-2">
                {opts.map((u, n) => {
                  const isAnswer = last != null && u === q.answer;
                  const isWrong = last?.picked === u && u !== q.answer;
                  const tone = isAnswer ? 'border-moss-500 bg-moss-600/25 text-parchment-50' : isWrong ? 'border-crimson-500 bg-crimson-600/20 text-parchment-50'
                    : last ? 'border-gold-700 text-parchment-400' : 'cursor-pointer border-gold-700 text-parchment-100 hover:border-gold-400';
                  return (
                    <button key={u} type="button" disabled={last != null} onClick={() => dispatch({ type: 'pick', unit: u, ms: performance.now() - t0.current })}
                      className={`flex items-center gap-3 rounded-[4px] border px-3 py-3 text-left ${tone}`}>
                      <kbd className="inline-flex h-6 w-6 flex-none items-center justify-center rounded-[3px] border border-gold-700 font-mono text-xs text-parchment-300">{n + 1}</kbd>
                      <span className="flex-1">{t(`units.${u}`)}</span>
                      {isAnswer && <Check className="h-4 w-4 flex-none text-[#7fa865]" aria-hidden />}
                      {isWrong && <X className="h-4 w-4 flex-none text-crimson-500" aria-hidden />}
                    </button>
                  );
                })}
              </div>
              {last && (
                <div className={`space-y-3 rounded-[4px] border px-5 py-4 ${right ? 'border-moss-500' : 'border-crimson-500'}`}>
                  <p className={`font-display text-lg ${right ? 'text-[#7fa865]' : 'text-crimson-500'}`}>
                    {right ? t('right', { s: fmtS(last.ms) }) : last.picked == null ? t('timeout', { answer: t(`units.${q.answer}`) }) : t('wrong', { answer: t(`units.${q.answer}`) })}
                  </p>
                  <p className="text-sm text-parchment-200">{t(`why.${q.id}`)}</p>
                  <button type="button" onClick={() => dispatch({ type: 'next' })} className="btn btn-primary">
                    {run.i + 1 >= run.queue.length ? t('finish') : t('next')}<ArrowRight className="h-4 w-4" aria-hidden />
                  </button>
                </div>
              )}
            </div>
          );
        })()}

        {done && stats && (
          <div className="space-y-5">
            <div>
              <p className="text-[0.7rem] tracking-[0.15em] text-parchment-400 uppercase">{t('result.title')}</p>
              <p className="stat-num text-4xl text-gold-300">{stats.score}/{done.results.length}</p>
              {stats.avg != null && <p className="text-sm text-parchment-300">{t('result.avg', { s: fmtS(stats.avg) })}</p>}
            </div>
            {stats.missed.length === 0 ? <p className="text-sm text-[#7fa865]">{t('result.allRight')}</p> : (
              <div>
                <p className="kicker mb-2">{t('result.missed')}</p>
                <ul className="divide-y divide-gold-700/40 text-sm">
                  {stats.missed.map((r) => (
                    <li key={r.q.id} className="py-2">
                      <p className="text-parchment-100">{army(r.q.enemy)} <span className="text-parchment-400">→</span> <span className="text-gold-300">{t(`units.${r.q.answer}`)}</span></p>
                      <p className="text-parchment-300">{t(`why.${r.q.id}`)}</p>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
