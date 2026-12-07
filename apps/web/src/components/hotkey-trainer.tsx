'use client';

import { useEffect, useMemo, useReducer, useRef, useState, useSyncExternalStore } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { Eye, EyeOff, Maximize2, Play, RotateCcw, TriangleAlert } from 'lucide-react';
import {
  ACTIONS, ACTION_IDS, GROUPS, MODIFIER_CODES, PROMPTS, SETS, bindingParts, cleanKeys, isReserved, promptsOf, sameBinding,
  type ActionId, type Binding, type Ctx, type Prompt, type SetId,
} from '@/lib/hotkeys';

const PREFS = 'feudal-hotkeys';
const LENGTHS = [10, 20, 40] as const;
/** Recorde só vale com esta fração de exercícios sem erro. */
const RECORD_MIN_ACC = 0.9;
const WORST_SHOWN = 5;

type Best = { ms: number; acc: number; at: number };
type Prefs = { keys: Partial<Record<ActionId, Binding>>; best: Partial<Record<SetId, Best>>; hints: boolean; len: number; set: SetId };

/* Preferências no localStorage lidas por useSyncExternalStore, como no treino de BO: o servidor renderiza o padrão e o
   cliente troca depois. Sem armazenamento (aba anônima, bloqueio), fica só na memória. */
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
  const best: Prefs['best'] = {};
  if (p.best && typeof p.best === 'object') {
    for (const s of SETS) {
      const b = (p.best as Record<string, unknown>)[s] as Partial<Best> | undefined;
      if (b && typeof b.ms === 'number' && typeof b.acc === 'number' && typeof b.at === 'number') best[s] = { ms: b.ms, acc: b.acc, at: b.at };
    }
  }
  return {
    keys: cleanKeys(p.keys),
    best,
    hints: p.hints !== false,
    len: LENGTHS.includes(p.len as (typeof LENGTHS)[number]) ? (p.len as number) : 20,
    set: SETS.includes(p.set as SetId) ? (p.set as SetId) : 'eco',
  };
}

type Item = { id: string; ctx: Ctx; keys: Binding[] };
type Result = { id: string; ms: number; errors: number; keys: Binding[] };
type Run =
  | { phase: 'idle' }
  | { phase: 'run'; set: SetId | 'retry'; queue: Item[]; i: number; pos: number; errors: number; bad: boolean; t0: number; results: Result[] }
  | { phase: 'done'; set: SetId | 'retry'; results: Result[]; at: number };
type Act =
  | { type: 'start'; set: SetId | 'retry'; queue: Item[]; at: number }
  | { type: 'key'; ev: Binding; at: number; wall: number }
  | { type: 'stop' };

function reduce(run: Run, a: Act): Run {
  if (a.type === 'start') return a.queue.length === 0 ? run : { phase: 'run', set: a.set, queue: a.queue, i: 0, pos: 0, errors: 0, bad: false, t0: a.at, results: [] };
  if (a.type === 'stop') return { phase: 'idle' };
  if (run.phase !== 'run') return run;
  const item = run.queue[run.i]!;
  if (!sameBinding(item.keys[run.pos]!, a.ev)) return { ...run, errors: run.errors + 1, bad: true };
  if (run.pos + 1 < item.keys.length) return { ...run, pos: run.pos + 1, bad: false };
  const results = [...run.results, { id: item.id, ms: a.at - run.t0, errors: run.errors, keys: item.keys }];
  if (run.i + 1 >= run.queue.length) return { phase: 'done', set: run.set, results, at: a.wall };
  return { ...run, i: run.i + 1, pos: 0, errors: 0, bad: false, t0: a.at, results };
}

/** Sorteia `len` exercícios, passando por todos antes de repetir e sem repetir o mesmo em seguida. */
function drawQueue(pool: Prompt[], len: number, bindingOf: (id: ActionId) => Binding): Item[] {
  if (pool.length === 0) return [];
  const out: Prompt[] = [];
  while (out.length < len) {
    const bag = [...pool];
    for (let i = bag.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [bag[i], bag[j]] = [bag[j]!, bag[i]!]; }
    if (out.length > 0 && bag.length > 1 && bag[0]!.id === out[out.length - 1]!.id) bag.push(bag.shift()!);
    out.push(...bag);
  }
  return out.slice(0, len).map((x) => ({ id: x.id, ctx: x.ctx, keys: x.steps.map(bindingOf) }));
}


/**
 * Treino de hotkeys: mostra uma ação do jogo, o jogador aperta a sequência de teclas e a página mede tempo e erro.
 * Não tem mouse nem mapa: treina só o caminho das teclas. As teclas são as do jogador (padrão do jogo, editáveis).
 */
export function HotkeyTrainer() {
  const t = useTranslations('hotkeys');
  const locale = useLocale();
  /** Segundos com duas casas, no formato do idioma (0,14 em português). */
  const fmtS = (ms: number) => (ms / 1000).toLocaleString(locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const raw = useSyncExternalStore(subscribe, read, () => '{}');
  const prefs = useMemo(() => parsePrefs(raw), [raw]);
  const [run, dispatch] = useReducer(reduce, { phase: 'idle' } as Run);
  const [capturing, setCapturing] = useState<ActionId | null>(null);
  const box = useRef<HTMLDivElement>(null);

  const bindingOf = (id: ActionId): Binding => prefs.keys[id] ?? ACTIONS[id].d;
  const start = (set: SetId | 'retry', pool: Prompt[], len: number) =>
    dispatch({ type: 'start', set, queue: drawQueue(pool, len, bindingOf), at: performance.now() });
  const startSet = () => start(prefs.set, promptsOf(prefs.set), prefs.len);

  const phase = run.phase;
  // teclado durante a rodada: tudo vai pro treino (o navegador não rola a página nem abre atalho)
  useEffect(() => {
    if (phase !== 'run') return;
    const on = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.preventDefault(); dispatch({ type: 'stop' }); return; }
      if (MODIFIER_CODES.has(e.code)) return;
      e.preventDefault();
      if (e.repeat) return;
      dispatch({ type: 'key', ev: { code: e.code, ctrl: e.ctrlKey || e.metaKey, shift: e.shiftKey, alt: e.altKey }, at: performance.now(), wall: Date.now() });
    };
    window.addEventListener('keydown', on, true);
    return () => window.removeEventListener('keydown', on, true);
  }, [phase]);

  // troca de tecla: a próxima tecla apertada vira a da ação
  useEffect(() => {
    if (!capturing) return;
    const on = (e: KeyboardEvent) => {
      e.preventDefault();
      if (e.key === 'Escape') { setCapturing(null); return; }
      if (MODIFIER_CODES.has(e.code)) return;
      const b: Binding = { code: e.code, ...(e.ctrlKey || e.metaKey ? { ctrl: true } : {}), ...(e.shiftKey ? { shift: true } : {}), ...(e.altKey ? { alt: true } : {}) };
      const cur = parsePrefs(read());
      const keys = { ...cur.keys };
      if (sameBinding(b, ACTIONS[capturing].d)) delete keys[capturing]; else keys[capturing] = b;
      write({ ...cur, keys });
      setCapturing(null);
    };
    window.addEventListener('keydown', on, true);
    return () => window.removeEventListener('keydown', on, true);
  }, [capturing]);

  const stats = useMemo(() => {
    if (run.phase !== 'done') return null;
    const keys = run.results.reduce((n, r) => n + r.keys.length, 0);
    const ms = run.results.reduce((n, r) => n + r.ms, 0);
    const clean = run.results.filter((r) => r.errors === 0).length;
    const worst = [...run.results].sort((a, b) => b.errors - a.errors || b.ms / b.keys.length - a.ms / a.keys.length).slice(0, WORST_SHOWN);
    const missed = [...new Set(run.results.filter((r) => r.errors > 0).map((r) => r.id))];
    return { perKey: ms / keys, total: ms, acc: clean / run.results.length, clean, worst, missed };
  }, [run]);

  // recorde por conjunto: menor tempo por tecla com acerto mínimo; a rodada "só as que errei" não conta
  const doneSet = run.phase === 'done' ? run.set : null;
  const doneAt = run.phase === 'done' ? run.at : 0;
  useEffect(() => {
    if (!stats || !doneSet || doneSet === 'retry' || stats.acc < RECORD_MIN_ACC) return;
    const cur = parsePrefs(read());
    const old = cur.best[doneSet];
    if (old && (old.ms <= stats.perKey || old.at === doneAt)) return;
    write({ ...cur, best: { ...cur.best, [doneSet]: { ms: stats.perKey, acc: stats.acc, at: doneAt } } });
  }, [stats, doneSet, doneAt]);

  const fullscreen = async () => {
    try {
      if (document.fullscreenElement) { await document.exitFullscreen(); return; }
      await box.current?.requestFullscreen();
      // Chrome/Edge: em tela cheia a página pode receber também Ctrl+W, Ctrl+T e Ctrl+N
      await (navigator as unknown as { keyboard?: { lock?: () => Promise<void> } }).keyboard?.lock?.();
    } catch { /* navegador sem tela cheia ou sem trava de teclado */ }
  };

  const best = prefs.best[prefs.set];
  const custom = Object.keys(prefs.keys).length;
  const setPrefs = (p: Partial<Prefs>) => write({ ...prefs, ...p });

  return (
    <div ref={box} className="space-y-6 [&:fullscreen]:overflow-auto [&:fullscreen]:bg-stone-950 [&:fullscreen]:p-8">
      <div className="panel p-5">
        <div className="relative z-[1] space-y-5">
          {run.phase !== 'run' && (
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div className="space-y-3">
                <div role="group" aria-label={t('setLabel')} className="flex flex-wrap gap-[0.4rem]">
                  {SETS.map((s) => (
                    <button key={s} type="button" onClick={() => setPrefs({ set: s })} aria-current={s === prefs.set ? 'true' : undefined} className="chip cursor-pointer">
                      {t(`sets.${s}`)}<span className="font-body normal-case tracking-normal text-parchment-400">{promptsOf(s).length}</span>
                    </button>
                  ))}
                </div>
                <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-parchment-300">
                  <label className="flex items-center gap-2">
                    {t('length')}
                    <select value={String(prefs.len)} onChange={(e) => setPrefs({ len: Number(e.target.value) })} className="input !w-auto !py-1 !text-sm">
                      {LENGTHS.map((n) => <option key={n} value={String(n)}>{n}</option>)}
                    </select>
                  </label>
                  <button type="button" onClick={() => setPrefs({ hints: !prefs.hints })} aria-pressed={prefs.hints} className="inline-flex cursor-pointer items-center gap-1.5 hover:text-gold-300">
                    {prefs.hints ? <Eye className="h-4 w-4" aria-hidden /> : <EyeOff className="h-4 w-4" aria-hidden />}
                    {prefs.hints ? t('hintsOn') : t('hintsOff')}
                  </button>
                  <button type="button" onClick={fullscreen} className="inline-flex cursor-pointer items-center gap-1.5 hover:text-gold-300">
                    <Maximize2 className="h-4 w-4" aria-hidden />{t('fullscreen')}
                  </button>
                </div>
              </div>
              <div className="sm:ml-auto sm:text-right">
                <button type="button" onClick={startSet} autoFocus className="btn btn-primary"><Play className="h-4 w-4" aria-hidden />{run.phase === 'done' ? t('again') : t('start')}</button>
                <p className="mt-2 text-xs text-parchment-400">
                  {best ? t('best', { s: fmtS(best.ms), acc: Math.round(best.acc * 100) }) : t('noBest', { acc: Math.round(RECORD_MIN_ACC * 100) })}
                </p>
              </div>
            </div>
          )}

          {run.phase === 'idle' && <p className="text-sm text-parchment-300">{t('idle')}</p>}

          {run.phase === 'run' && (() => {
            const item = run.queue[run.i]!;
            const show = prefs.hints || run.errors > 0;
            return (
              <div className="space-y-4">
                <div className="flex items-center justify-between text-xs text-parchment-400">
                  <span className="tabular-nums">{run.i + 1}/{run.queue.length} · {t(`sets.${run.set}`)}</span>
                  <span>{t('escToStop')}</span>
                </div>
                <div className={`rounded-[4px] border px-5 py-8 text-center ${run.bad ? 'border-crimson-500 bg-crimson-600/15' : 'border-gold-700 bg-stone-950'}`}>
                  <p className="text-[0.7rem] tracking-[0.15em] text-gold-400 uppercase">{t(`ctx.${item.ctx}`)}</p>
                  <p className="mt-2 font-display text-3xl text-parchment-50 sm:text-4xl" aria-live="polite">{t(`prompts.${item.id}`)}</p>
                  <div className="mt-6 flex flex-wrap items-center justify-center gap-2">
                    {item.keys.map((b, i) => <KeyCap key={i} binding={b} state={i < run.pos ? 'done' : show ? 'hint' : 'hidden'} />)}
                  </div>
                  <p className={`mt-4 h-5 text-sm ${run.bad ? 'text-crimson-500' : 'text-parchment-400'}`}>
                    {run.bad ? t('wrong') : run.results.length > 0 ? t('last', { s: fmtS(run.results[run.results.length - 1]!.ms) }) : ''}
                  </p>
                </div>
              </div>
            );
          })()}

          {run.phase === 'done' && stats && (
            <div className="space-y-5">
              <dl className="grid gap-3 sm:grid-cols-3">
                <Stat label={t('result.perKey')} value={`${fmtS(stats.perKey)} s`} />
                <Stat label={t('result.acc')} value={`${Math.round(stats.acc * 100)}%`} note={t('result.clean', { n: stats.clean, total: run.results.length })} />
                <Stat label={t('result.total')} value={`${fmtS(stats.total)} s`} />
              </dl>
              {run.set !== 'retry' && best?.at === run.at && <p className="text-sm text-[#7fa865]">{t('result.record')}</p>}
              <div>
                <p className="kicker mb-2">{t('result.worst')}</p>
                <ul className="divide-y divide-gold-700/40 text-sm">
                  {stats.worst.map((r, i) => (
                    <li key={i} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-2">
                      <span className="text-parchment-100">{t(`prompts.${r.id}`)}</span>
                      <span className="flex flex-wrap items-center gap-2">
                        {r.keys.map((b, j) => <KeyCap key={j} binding={b} state="done" small />)}
                        <span className="w-28 text-right tabular-nums text-parchment-300">
                          {fmtS(r.ms)} s{r.errors > 0 && <span className="text-crimson-500"> · {t('result.errors', { n: r.errors })}</span>}
                        </span>
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
              {stats.missed.length > 0 && (
                <button type="button" onClick={() => start('retry', PROMPTS.filter((x) => stats.missed.includes(x.id)), Math.max(10, stats.missed.length * 3))} className="btn btn-ghost">
                  <RotateCcw className="h-4 w-4" aria-hidden />{t('result.retry', { n: stats.missed.length })}
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      {run.phase !== 'run' && (
        <details className="panel p-5">
          <summary className="relative z-[1] cursor-pointer font-display text-gold-300">
            {t('keys.title')} <span className="font-body text-sm text-parchment-400">· {custom > 0 ? t('keys.custom', { n: custom }) : t('keys.default')}</span>
          </summary>
          <div className="relative z-[1] mt-4 space-y-5">
            <p className="text-sm text-parchment-300">{t('keys.intro')}</p>
            {GROUPS.map((g) => (
              <section key={g}>
                <p className="kicker mb-2">{t(`groups.${g}`)}</p>
                <ul className="grid gap-x-6 gap-y-1 sm:grid-cols-2">
                  {ACTION_IDS.filter((id) => ACTIONS[id].g === g).map((id) => {
                    const b = bindingOf(id);
                    const changed = prefs.keys[id] != null;
                    return (
                      <li key={id} className="flex items-center justify-between gap-3 border-b border-gold-700/30 py-1.5 text-sm">
                        <span className="min-w-0 truncate text-parchment-200">{t(`actions.${id}`)}</span>
                        <span className="flex flex-none items-center gap-2">
                          {isReserved(b) && <span title={t('keys.reserved')} aria-label={t('keys.reserved')}><TriangleAlert className="h-4 w-4 text-crimson-500" /></span>}
                          {changed && <button type="button" onClick={() => { const keys = { ...prefs.keys }; delete keys[id]; setPrefs({ keys }); }} className="cursor-pointer text-xs text-parchment-400 hover:text-gold-300">{t('keys.reset')}</button>}
                          <button type="button" onClick={() => setCapturing(capturing === id ? null : id)} title={t('keys.change')}
                            className={`inline-flex min-w-[4.5rem] cursor-pointer items-center justify-center gap-1 rounded-[3px] border px-2 py-1 ${capturing === id ? 'border-gold-400 text-gold-300' : changed ? 'border-gold-500 text-parchment-50' : 'border-gold-700 text-parchment-100'} hover:border-gold-400`}>
                            {capturing === id ? t('keys.press') : <span className="font-mono text-xs">{bindingParts(b).join(' + ')}</span>}
                          </button>
                        </span>
                      </li>
                    );
                  })}
                </ul>
              </section>
            ))}
            {custom > 0 && <button type="button" onClick={() => setPrefs({ keys: {} })} className="btn btn-ghost !py-1.5 !text-xs">{t('keys.resetAll')}</button>}
          </div>
        </details>
      )}
    </div>
  );
}

function KeyCap({ binding, state, small }: { binding: Binding; state: 'done' | 'hint' | 'hidden'; small?: boolean }) {
  const tone = state === 'done' ? 'border-gold-400 bg-gold-600/30 text-gold-300' : state === 'hint' ? 'border-gold-700 text-parchment-200' : 'border-gold-700 text-parchment-400';
  return (
    <kbd className={`inline-flex font-mono items-center justify-center rounded-[4px] border ${small ? 'min-w-7 px-1.5 py-0.5 text-xs' : 'min-w-12 px-3 py-2 text-lg'} ${tone}`}>
      {state === 'hidden' ? '?' : bindingParts(binding).join(' + ')}
    </kbd>
  );
}

function Stat({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <div className="rounded-[4px] border border-gold-700 bg-stone-950 px-4 py-3">
      <dt className="text-[0.7rem] tracking-[0.15em] text-parchment-400 uppercase">{label}</dt>
      <dd className="stat-num text-2xl text-gold-300">{value}</dd>
      {note && <p className="text-xs text-parchment-400">{note}</p>}
    </div>
  );
}
