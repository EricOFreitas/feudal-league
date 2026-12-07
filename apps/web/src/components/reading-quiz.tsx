'use client';

import { useEffect, useMemo, useReducer, useSyncExternalStore } from 'react';
import { useTranslations } from 'next-intl';
import { ArrowRight, Check, Play, X } from 'lucide-react';
import type { ReadAnswer, ReadItem, ReadQuestion } from '@aoe2/sync';
import { mmss } from '@/lib/bo-time';
import { mapLabel } from '@/lib/format';
import { gameName } from '@/lib/game-names';

/** Mesma ordem de READ_ANSWERS (packages/sync/src/reading-quiz.ts); repetida aqui pra não puxar o pacote do banco pro navegador. */
const ANSWERS: ReadAnswer[] = ['scouts', 'archers', 'skirms', 'militia', 'spears', 'towers', 'fc', 'eco'];
const ROUND = 10;
const PREFS = 'feudal-reading-quiz';

const listeners = new Set<() => void>();
let mem = '';
const read = () => { try { return localStorage.getItem(PREFS) ?? mem; } catch { return mem; } };
const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };
function writeBest(n: number) {
  mem = String(n);
  try { localStorage.setItem(PREFS, mem); } catch { /* fica na memória */ }
  listeners.forEach((l) => l());
}

type Result = { answer: ReadAnswer; picked: ReadAnswer };
type Run =
  | { phase: 'idle' }
  | { phase: 'run'; queue: ReadQuestion[]; i: number; picked: ReadAnswer | null; results: Result[] }
  | { phase: 'done'; results: Result[] };
type Act = { type: 'start'; queue: ReadQuestion[] } | { type: 'pick'; answer: ReadAnswer } | { type: 'next' };

function reduce(run: Run, a: Act): Run {
  if (a.type === 'start') return a.queue.length === 0 ? run : { phase: 'run', queue: a.queue, i: 0, picked: null, results: [] };
  if (run.phase !== 'run') return run;
  if (a.type === 'pick') return run.picked ? run : { ...run, picked: a.answer, results: [...run.results, { answer: run.queue[run.i]!.answer, picked: a.answer }] };
  if (!run.picked) return run;
  return run.i + 1 >= run.queue.length ? { phase: 'done', results: run.results } : { ...run, i: run.i + 1, picked: null };
}

function draw(pool: ReadQuestion[], n: number): ReadQuestion[] {
  const bag = [...pool];
  for (let i = bag.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [bag[i], bag[j]] = [bag[j]!, bag[i]!]; }
  return bag.slice(0, n);
}

/**
 * Quiz de leitura de jogo: mostra o que um jogador de uma partida real fez até 1 min depois da chegada à Feudal e
 * pergunta o que ele fez nos 5 min seguintes. As perguntas chegam prontas do servidor (readingQuizPool).
 */
export function ReadingQuiz({ pool, lang }: { pool: ReadQuestion[]; lang: 'pt' | 'en' }) {
  const t = useTranslations('reading');
  const [run, dispatch] = useReducer(reduce, { phase: 'idle' } as Run);
  const bestRaw = useSyncExternalStore(subscribe, read, () => '');
  const best = /^\d+$/.test(bestRaw) ? Math.min(ROUND, Number(bestRaw)) : null;
  const size = Math.min(ROUND, pool.length);
  const start = () => dispatch({ type: 'start', queue: draw(pool, size) });

  const phase = run.phase;
  const answered = run.phase === 'run' && run.picked != null;
  // teclado: 1 a 8 responde, Enter passa pra próxima
  useEffect(() => {
    if (phase !== 'run') return;
    const on = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const n = /^Digit[1-8]$/.test(e.code) ? Number(e.code.slice(5)) : /^Numpad[1-8]$/.test(e.code) ? Number(e.code.slice(6)) : 0;
      if (n && !answered) { e.preventDefault(); dispatch({ type: 'pick', answer: ANSWERS[n - 1]! }); }
      else if (e.key === 'Enter' && answered) { e.preventDefault(); dispatch({ type: 'next' }); }
    };
    window.addEventListener('keydown', on);
    return () => window.removeEventListener('keydown', on);
  }, [phase, answered]);

  const score = run.phase === 'done' ? run.results.filter((r) => r.answer === r.picked).length : 0;
  const full = run.phase === 'done' && run.results.length === ROUND;
  useEffect(() => { if (full && (best == null || score > best)) writeBest(score); }, [full, score, best]);

  const byAnswer = useMemo(() => {
    if (run.phase !== 'done') return [];
    return ANSWERS.map((a) => {
      const rows = run.results.filter((r) => r.answer === a);
      return { a, total: rows.length, ok: rows.filter((r) => r.picked === a).length };
    }).filter((x) => x.total > 0);
  }, [run]);

  const item = (it: ReadItem, i: number) => (
    <li key={i} className="flex items-baseline gap-3 py-1">
      <span className="stat-num w-12 flex-none text-right text-gold-300">{mmss(it.t)}</span>
      <span className="text-parchment-100">{it.a > 1 && <span className="text-parchment-300">{it.a} × </span>}{gameName(it.n, lang)}</span>
      <span className="text-xs text-parchment-400">{t(`kind.${it.k}`)}</span>
    </li>
  );

  if (pool.length < 4) return <div className="panel p-5"><p className="relative z-[1] text-parchment-300">{t('empty')}</p></div>;

  return (
    <div className="panel p-5">
      <div className="relative z-[1] space-y-5">
        {run.phase === 'idle' && (
          <div className="flex flex-wrap items-center justify-between gap-4">
            <p className="max-w-xl text-sm text-parchment-300">{t('idle', { n: size })}</p>
            <div className="sm:ml-auto sm:text-right">
              <button type="button" onClick={start} autoFocus className="btn btn-primary"><Play className="h-4 w-4" aria-hidden />{t('start')}</button>
              {best != null && <p className="mt-2 text-xs text-parchment-400">{t('best', { n: best, total: ROUND })}</p>}
            </div>
          </div>
        )}

        {run.phase === 'run' && (() => {
          const q = run.queue[run.i]!;
          const right = run.picked === q.answer;
          return (
            <div className="space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-parchment-400">
                <span className="tabular-nums">{run.i + 1}/{run.queue.length}</span>
                <span>{mapLabel(q.mapName)} · {q.civ}</span>
              </div>
              <div className="rounded-[4px] border border-gold-700 bg-stone-950 px-5 py-4">
                <p className="text-[0.7rem] tracking-[0.15em] text-gold-400 uppercase">{t('seenTitle', { time: mmss(q.cutS) })}</p>
                <p className="mt-1 text-sm text-parchment-300">
                  {q.feudalVils != null ? t('feudalVils', { time: mmss(q.feudalS), vils: q.feudalVils }) : t('feudal', { time: mmss(q.feudalS) })}
                </p>
                {q.seen.length > 0 ? <ul className="mt-2 text-sm">{q.seen.map(item)}</ul> : <p className="mt-2 text-sm italic text-parchment-300">{t('seenNone')}</p>}
              </div>
              <p className="font-display text-xl text-parchment-50" aria-live="polite">{t('question', { time: mmss(q.endS) })}</p>
              <div className="grid gap-2 sm:grid-cols-2">
                {ANSWERS.map((a, i) => {
                  const isAnswer = run.picked != null && a === q.answer;
                  const isWrong = run.picked === a && a !== q.answer;
                  const tone = isAnswer ? 'border-moss-500 bg-moss-600/25 text-parchment-50' : isWrong ? 'border-crimson-500 bg-crimson-600/20 text-parchment-50'
                    : run.picked ? 'border-gold-700 text-parchment-400' : 'cursor-pointer border-gold-700 text-parchment-100 hover:border-gold-400';
                  return (
                    <button key={a} type="button" disabled={run.picked != null} onClick={() => dispatch({ type: 'pick', answer: a })}
                      className={`flex items-center gap-3 rounded-[4px] border px-3 py-2 text-left text-sm ${tone}`}>
                      <kbd className="inline-flex h-6 w-6 flex-none items-center justify-center rounded-[3px] border border-gold-700 font-mono text-xs text-parchment-300">{i + 1}</kbd>
                      <span className="flex-1">{t(`answers.${a}`)}</span>
                      {isAnswer && <Check className="h-4 w-4 flex-none text-[#7fa865]" aria-hidden />}
                      {isWrong && <X className="h-4 w-4 flex-none text-crimson-500" aria-hidden />}
                    </button>
                  );
                })}
              </div>
              {run.picked && (
                <div className={`space-y-3 rounded-[4px] border px-5 py-4 ${right ? 'border-moss-500' : 'border-crimson-500'}`}>
                  <p className={`font-display text-lg ${right ? 'text-[#7fa865]' : 'text-crimson-500'}`}>{right ? t('right') : t('wrong', { answer: t(`answers.${q.answer}`) })}</p>
                  <div>
                    <p className="text-[0.7rem] tracking-[0.15em] text-gold-400 uppercase">{t('afterTitle', { from: mmss(q.cutS), to: mmss(q.endS) })}</p>
                    {q.after.length > 0 ? <ul className="mt-1 text-sm">{q.after.map(item)}</ul> : <p className="mt-1 text-sm italic text-parchment-300">{t('afterNone')}</p>}
                  </div>
                  <p className="text-sm text-parchment-200"><span className="text-gold-300">{t('whyLabel')}</span> {t(`why.${q.answer}`)}</p>
                  <p className="text-sm text-parchment-200"><span className="text-gold-300">{t('tipLabel')}</span> {t(`tip.${q.answer}`)}</p>
                  <button type="button" onClick={() => dispatch({ type: 'next' })} className="btn btn-primary">
                    {run.i + 1 >= run.queue.length ? t('finish') : t('next')}<ArrowRight className="h-4 w-4" aria-hidden />
                  </button>
                </div>
              )}
            </div>
          );
        })()}

        {run.phase === 'done' && (
          <div className="space-y-5">
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div>
                <p className="text-[0.7rem] tracking-[0.15em] text-parchment-400 uppercase">{t('result.title')}</p>
                <p className="stat-num text-4xl text-gold-300">{score}/{run.results.length}</p>
                {best != null && <p className="text-xs text-parchment-400">{t('best', { n: best, total: ROUND })}</p>}
              </div>
              <button type="button" onClick={start} autoFocus className="btn btn-primary"><Play className="h-4 w-4" aria-hidden />{t('again')}</button>
            </div>
            <div>
              <p className="kicker mb-2">{t('result.byAnswer')}</p>
              <ul className="divide-y divide-gold-700/40 text-sm">
                {byAnswer.map((x) => (
                  <li key={x.a} className="flex items-center justify-between gap-4 py-2">
                    <span className="text-parchment-100">{t(`answers.${x.a}`)}</span>
                    <span className={`tabular-nums ${x.ok === x.total ? 'text-[#7fa865]' : x.ok === 0 ? 'text-crimson-500' : 'text-parchment-300'}`}>{x.ok}/{x.total}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
