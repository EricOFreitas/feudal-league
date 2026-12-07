'use client';

import { useEffect, useMemo, useReducer, useState, useSyncExternalStore } from 'react';
import { useTranslations } from 'next-intl';
import { Check, Minus, Pause, Play, Plus, RotateCcw, Undo2 } from 'lucide-react';
import { mmss } from '@/lib/bo-time';
import {
  BOAR_FOOD, BUILD, BUILDINGS, FEUDAL_COST, LOOM_COST, LOOM_S, TASKS, VIL_COST, VIL_S,
  accepts, build, canBuild, canLure, canQueue, cancelLast, enqueue, feudalBuildings, housed, idealClick, lure, move, newSim, popCap, population,
  rateOf, setRally, step, villagers,
  type Building, type Place, type QueueItem, type Sim, type Task,
} from '@/lib/eco-sim';

export type SimBo = { id: string; name: string; steps: { at: number; vils: number | null; text: string }[] };

const SPEEDS = [1, 1.7, 3, 5] as const;
const TICK_MS = 100;
const STEP_S = 0.25;
const PREFS = 'feudal-eco-sim';

type State = { sim: Sim; running: boolean; last: number; speed: number };
type Act =
  | { type: 'tick'; now: number }
  | { type: 'toggle'; now: number }
  | { type: 'reset' }
  | { type: 'speed'; speed: number; now: number }
  | { type: 'do'; fn: (s: Sim) => Sim };

function advance(st: State, now: number): State {
  if (!st.running) return st;
  // aba em segundo plano atrasa o intervalo: no máximo 1 s real por vez, pra não pular o jogo
  let left = Math.min((now - st.last) / 1000, 1) * st.speed;
  let sim = st.sim;
  while (left > 0 && sim.clickedAt == null) { const dt = Math.min(STEP_S, left); sim = step(sim, dt); left -= dt; }
  return { ...st, sim, last: now, running: sim.clickedAt == null };
}
function reduce(st: State, a: Act): State {
  if (a.type === 'tick') return advance(st, a.now);
  if (a.type === 'toggle') return st.sim.clickedAt != null ? st : st.running ? { ...advance(st, a.now), running: false } : { ...st, running: true, last: a.now };
  if (a.type === 'reset') return { ...st, sim: newSim(), running: false };
  if (a.type === 'speed') return { ...advance(st, a.now), speed: a.speed };
  return { ...st, sim: a.fn(st.sim) };
}

const listeners = new Set<() => void>();
let mem = '{}';
const read = () => { try { return localStorage.getItem(PREFS) ?? mem; } catch { return mem; } };
const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };
function write(v: Record<string, number>) {
  mem = JSON.stringify(v);
  try { localStorage.setItem(PREFS, mem); } catch { /* fica na memória */ }
  listeners.forEach((l) => l());
}
/** Recorde: menor clique por número de aldeões. */
function parseBest(raw: string): Record<string, number> {
  const out: Record<string, number> = {};
  try {
    const p = JSON.parse(raw) as Record<string, unknown>;
    for (const [k, v] of Object.entries(p)) if (/^\d{1,3}$/.test(k) && typeof v === 'number' && v > 0) out[k] = v;
  } catch { /* vazio */ }
  return out;
}

/** Ordem do jogo: madeira, comida, ouro, pedra. */
const RES = ['w', 'f', 'g', 's'] as const;
const TASK_ORDER: Task[] = ['wood', 'sheep', 'boar', 'berries', 'farm', 'gold', 'stone'];
const FEUDAL_REQ = ['lumberCamp', 'mill', 'miningCamp', 'barracks'] as const;
const taskRes = (t: Task) => (t === 'wood' ? 'w' : t === 'gold' ? 'g' : t === 'stone' ? 's' : 'f');

/**
 * Simulador de economia da Idade das Trevas: o relógio corre, o Centro produz e o jogador decide fila, casas,
 * construções e onde cada aldeão trabalha, até clicar a Idade Feudal. Motor em lib/eco-sim.ts.
 */
export function EcoSim({ bos }: { bos: SimBo[] }) {
  const t = useTranslations('ecoSim');
  const [st, dispatch] = useReducer(reduce, null, (): State => ({ sim: newSim(), running: false, last: 0, speed: 1.7 }));
  const [boId, setBoId] = useState(bos[0]?.id ?? '');
  const bestRaw = useSyncExternalStore(subscribe, read, () => '{}');
  const best = useMemo(() => parseBest(bestRaw), [bestRaw]);
  const { sim, running } = st;
  const act = (fn: (s: Sim) => Sim) => dispatch({ type: 'do', fn });

  useEffect(() => {
    if (!running) return;
    const id = window.setInterval(() => dispatch({ type: 'tick', now: performance.now() }), TICK_MS);
    return () => window.clearInterval(id);
  }, [running]);

  // teclado: Q aldeão, C casa, Espaço pausa
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
      const el = e.target as HTMLElement | null;
      if (el && ['INPUT', 'SELECT', 'TEXTAREA', 'BUTTON'].includes(el.tagName) && e.code === 'Space') return;
      if (e.code === 'KeyQ') dispatch({ type: 'do', fn: (s) => enqueue(s, 'vil') });
      else if (e.code === 'KeyC') dispatch({ type: 'do', fn: (s) => build(s, 'house') });
      else if (e.code === 'Space') { e.preventDefault(); dispatch({ type: 'toggle', now: performance.now() }); }
    };
    window.addEventListener('keydown', on);
    return () => window.removeEventListener('keydown', on);
  }, []);

  const done = sim.clickedAt != null;
  const vils = villagers(sim);
  useEffect(() => {
    if (sim.clickedAt == null) return;
    const cur = parseBest(read());
    const old = cur[String(vils)];
    if (old == null || sim.clickedAt < old) write({ ...cur, [String(vils)]: sim.clickedAt });
  }, [sim.clickedAt, vils]);

  const head = sim.queue[0];
  const isHoused = head === 'vil' && housed(sim);
  const tcStopped = !done && (!head || isHoused);
  const headS = head === 'loom' ? LOOM_S : VIL_S;
  const bo = bos.find((b) => b.id === boId) ?? null;
  const boIdx = bo ? bo.steps.reduce((idx, s, i) => (s.vils != null && s.vils <= vils ? i : idx), 0) : 0;
  const perMin = (task: Task) => Math.round(sim.vils[task] * rateOf(sim, task) * 60);
  const income = (r: (typeof RES)[number]) => TASKS.filter((k) => taskRes(k) === r).reduce((n, k) => n + perMin(k), 0);
  const vilsOn = (r: (typeof RES)[number]) => TASKS.filter((k) => taskRes(k) === r).reduce((n, k) => n + sim.vils[k], 0);
  const poolLeft = (task: Task) => (task === 'sheep' || task === 'boar' || task === 'berries' ? Math.round(sim.pools[task]) : null);

  const queueBtn = (item: QueueItem, label: string, cost: string, key?: string) => (
    <button type="button" disabled={!canQueue(sim, item)} onClick={() => act((s) => enqueue(s, item))}
      className="flex flex-col items-start rounded-[4px] border border-gold-700 px-3 py-2 text-left enabled:cursor-pointer enabled:hover:border-gold-400 disabled:opacity-45">
      <span className="text-sm text-parchment-50">{label}{key && <kbd className="ml-2 rounded-[3px] border border-gold-700 px-1 font-mono text-[0.65rem] text-parchment-300">{key}</kbd>}</span>
      <span className="text-xs text-parchment-400">{cost}</span>
    </button>
  );
  const buildBtn = (kind: Building) => (
    <button key={kind} type="button" disabled={!canBuild(sim, kind)} onClick={() => act((s) => build(s, kind))}
      className={`flex flex-col items-start rounded-[4px] border px-3 py-2 text-left enabled:cursor-pointer enabled:hover:border-gold-400 ${kind !== 'house' && kind !== 'farm' && sim.built[kind] ? 'border-[#7fa865]' : 'border-gold-700 disabled:opacity-45'}`}>
      <span className="text-sm text-parchment-50">
        {t(`buildings.${kind}`)}{kind === 'house' && <kbd className="ml-2 rounded-[3px] border border-gold-700 px-1 font-mono text-[0.65rem] text-parchment-300">C</kbd>}
        {kind !== 'house' && kind !== 'farm' && sim.built[kind] && <span className="ml-2 text-xs text-[#7fa865]">{t('builtMark')}</span>}
      </span>
      <span className="text-xs text-parchment-400">{t('woodCost', { n: BUILD[kind].wood })}</span>
    </button>
  );

  return (
    <div className="space-y-4">
      {/* relógio, recursos e população */}
      <div className="panel p-5">
        <div className="relative z-[1] flex flex-wrap items-center gap-x-6 gap-y-3">
          <span className="stat-num text-4xl leading-none text-gold-300 tabular-nums">{mmss(sim.t)}</span>
          <div className="flex items-center gap-1">
            <button type="button" disabled={done} onClick={() => dispatch({ type: 'toggle', now: performance.now() })} className="btn btn-primary !py-1.5 !text-xs">
              {running ? <Pause className="h-4 w-4" aria-hidden /> : <Play className="h-4 w-4" aria-hidden />}{running ? t('pause') : sim.t > 0 ? t('resume') : t('start')}
            </button>
            <button type="button" onClick={() => dispatch({ type: 'reset' })} className="btn btn-ghost !py-1.5 !text-xs"><RotateCcw className="h-4 w-4" aria-hidden />{t('reset')}</button>
          </div>
          <label className="flex items-center gap-2 text-sm text-parchment-300">
            {t('speed')}
            <select value={String(st.speed)} onChange={(e) => dispatch({ type: 'speed', speed: Number(e.target.value), now: performance.now() })} className="input !w-auto !py-1 !text-sm">
              {SPEEDS.map((s) => <option key={s} value={String(s)}>{t(`speeds.${String(s).replace('.', '_')}`)}</option>)}
            </select>
          </label>
          <dl className="ml-auto flex flex-wrap gap-x-5 gap-y-1 text-sm">
            {RES.map((r) => (
              <div key={r} className="text-right">
                <dt className="text-[0.65rem] tracking-[0.12em] text-parchment-400 uppercase">{t(`res.${r}`)}</dt>
                <dd className="stat-num text-xl text-parchment-50 tabular-nums">{Math.floor(sim.res[r])}</dd>
                <dd className={`text-[0.7rem] tabular-nums ${vilsOn(r) > 0 ? 'text-parchment-100' : 'text-parchment-400'}`}>{t('vils', { n: vilsOn(r) })}</dd>
                <dd className="text-[0.7rem] text-parchment-400 tabular-nums">{t('perMin', { n: income(r) })}</dd>
              </div>
            ))}
            <div className="text-right">
              <dt className="text-[0.65rem] tracking-[0.12em] text-parchment-400 uppercase">{t('pop')}</dt>
              <dd className={`stat-num text-xl tabular-nums ${housed(sim) ? 'text-crimson-500' : 'text-parchment-50'}`}>{population(sim)}/{popCap(sim)}</dd>
              <dd className="text-[0.7rem] text-parchment-400">{t('vils', { n: vils })}</dd>
            </div>
          </dl>
        </div>
      </div>

      {done ? (
        <div className="panel p-5">
          <div className="relative z-[1] space-y-4">
            <p className="kicker">{t('result.title')}</p>
            <p className="font-display text-2xl text-parchment-50">{t('result.click', { time: mmss(sim.clickedAt ?? 0), vils })}</p>
            <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <Stat label={t('result.ideal')} value={mmss(idealClick(vils, sim.loom))} note={t('result.idealNote')} />
              <Stat label={t('result.tcIdle')} value={t('secs', { n: Math.round(sim.stats.tcIdle) })} note={t('result.housed', { n: Math.round(sim.stats.housed) })} bad={sim.stats.tcIdle >= 30} />
              <Stat label={t('result.idleVil')} value={t('secs', { n: Math.round(sim.stats.idleVil) })} note={t('result.idleVilNote')} bad={sim.stats.idleVil >= 60} />
              <Stat label={t('result.float')} value={`${Math.floor(sim.res.f)} · ${Math.floor(sim.res.w)}`} note={t('result.floatNote')} />
            </dl>
            {best[String(vils)] != null && <p className="text-sm text-parchment-300">{t('result.best', { vils, time: mmss(best[String(vils)]!) })}</p>}
            <button type="button" onClick={() => dispatch({ type: 'reset' })} autoFocus className="btn btn-primary"><RotateCcw className="h-4 w-4" aria-hidden />{t('again')}</button>
          </div>
        </div>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {/* Centro da Cidade */}
          <div className={`panel p-5 ${tcStopped && sim.t > 0 ? '!border-crimson-500' : ''}`}>
            <div className="relative z-[1] space-y-3">
              <div className="flex items-baseline justify-between gap-3">
                <p className="kicker">{t('tc.title')}</p>
                <p className="text-xs text-parchment-400">{t('tc.idle', { n: Math.round(sim.stats.tcIdle) })}</p>
              </div>
              {head && !isHoused ? (
                <div>
                  <p className="text-sm text-parchment-100">{t(`queue.${head}`)} <span className="text-parchment-400">· {t('secs', { n: Math.ceil(headS - sim.progress) })}</span>{sim.queue.length > 1 && <span className="text-parchment-400"> · {t('tc.more', { n: sim.queue.length - 1 })}</span>}</p>
                  <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-stone-950"><div className="h-full bg-gold-400" style={{ width: `${Math.min(100, (sim.progress / headS) * 100)}%` }} /></div>
                </div>
              ) : (
                <p className={`text-sm ${sim.t > 0 ? 'text-crimson-500' : 'text-parchment-300'}`}>{isHoused ? t('tc.housed') : t('tc.stopped')}</p>
              )}
              <div className="grid grid-cols-2 gap-2">
                {queueBtn('vil', t('queue.vil'), t('foodCost', { n: VIL_COST }), 'Q')}
                {queueBtn('loom', t('queue.loom'), sim.loom ? t('doneMark') : t('goldCost', { n: LOOM_COST }))}
                {queueBtn('feudal', t('queue.feudal'), t('feudalCost', { n: FEUDAL_COST, have: feudalBuildings(sim) }))}
                <button type="button" disabled={sim.queue.length === 0} onClick={() => act(cancelLast)} className="flex items-center gap-2 rounded-[4px] border border-gold-700 px-3 py-2 text-left text-sm text-parchment-300 enabled:cursor-pointer enabled:hover:border-gold-400 disabled:opacity-45">
                  <Undo2 className="h-4 w-4" aria-hidden />{t('tc.cancel')}
                </button>
              </div>
              <label className="flex flex-wrap items-center gap-2 text-sm text-parchment-300">
                {t('tc.rally')}
                <select value={sim.rally} onChange={(e) => act((s) => setRally(s, e.target.value as Place))} className="input !w-auto !py-1 !text-sm">
                  {(['idle', ...TASKS] as Place[]).map((p) => <option key={p} value={p}>{t(`tasks.${p}`)}</option>)}
                </select>
              </label>
            </div>
          </div>

          {/* construções */}
          <div className="panel p-5">
            <div className="relative z-[1] space-y-3">
              <div className="flex items-baseline justify-between gap-3">
                <p className="kicker">{t('build.title')}</p>
                <p className="text-xs text-parchment-400">{t('build.houses', { n: sim.houses, farms: sim.farms })}</p>
              </div>
              <div className="rounded-[4px] border border-gold-700 bg-stone-950 px-3 py-2">
                <p className="text-xs text-parchment-300">{t('build.req', { have: Math.min(2, feudalBuildings(sim)) })}</p>
                <ul className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-sm">
                  {FEUDAL_REQ.map((k) => {
                    const doing = sim.jobs.some((j) => j.kind === k);
                    return (
                      <li key={k} className={`flex items-center gap-1 ${sim.built[k] ? 'text-[#7fa865]' : doing ? 'text-gold-300' : 'text-parchment-400'}`}>
                        {sim.built[k] ? <Check className="h-3.5 w-3.5" aria-hidden /> : <span aria-hidden>–</span>}
                        {t(`buildings.${k}`)}{doing && <span className="text-xs"> ({t('build.doing')})</span>}
                        <span className="sr-only">{sim.built[k] ? t('builtMark') : doing ? '' : t('build.missing')}</span>
                      </li>
                    );
                  })}
                </ul>
              </div>
              <div className="grid grid-cols-2 gap-2">
                {BUILDINGS.map(buildBtn)}
                <button type="button" disabled={!canLure(sim)} onClick={() => act(lure)}
                  className="flex flex-col items-start rounded-[4px] border border-gold-700 px-3 py-2 text-left enabled:cursor-pointer enabled:hover:border-gold-400 disabled:opacity-45">
                  <span className="text-sm text-parchment-50">{t('build.lure')}</span>
                  <span className="text-xs text-parchment-400">{t('build.lureNote', { n: sim.boarsLeft, food: BOAR_FOOD })}</span>
                </button>
              </div>
              {sim.jobs.length > 0 && (
                <ul className="space-y-1 text-xs text-parchment-300">
                  {sim.jobs.map((j, i) => <li key={i}>{j.kind === 'lure' ? t('build.luring') : t(`buildings.${j.kind}`)} · {t('secs', { n: Math.ceil(j.left) })}</li>)}
                </ul>
              )}
              <p className="text-xs text-parchment-400">{t('build.who')}</p>
            </div>
          </div>

          {/* aldeões por tarefa */}
          <div className="panel p-5 lg:col-span-2">
            <div className="relative z-[1]">
              <p className="kicker mb-2">{t('work.title')}</p>
              <ul className="grid gap-x-6 sm:grid-cols-2">
                <li className={`flex items-center justify-between gap-3 border-b border-gold-700/30 py-1.5 text-sm sm:col-span-2 ${sim.vils.idle > 0 ? 'text-crimson-500' : 'text-parchment-300'}`}>
                  <span>{t('tasks.idle')}</span>
                  <span className="stat-num text-lg tabular-nums">{sim.vils.idle}</span>
                </li>
                {TASK_ORDER.map((task) => {
                  const left = poolLeft(task);
                  const can = accepts(sim, task);
                  return (
                    <li key={task} className="flex items-center justify-between gap-3 border-b border-gold-700/30 py-1.5 text-sm">
                      <span className="min-w-0">
                        <span className="text-parchment-100">{t(`tasks.${task}`)}</span>
                        <span className="ml-2 text-xs text-parchment-400">
                          {[left != null ? t('work.left', { n: left }) : task === 'farm' ? t('work.farms', { n: sim.farms }) : null, sim.vils[task] > 0 ? t('perMin', { n: perMin(task) }) : null].filter(Boolean).join(' · ')}
                        </span>
                      </span>
                      <span className="flex flex-none items-center gap-2">
                        <button type="button" aria-label={t('work.remove', { task: t(`tasks.${task}`) })} disabled={sim.vils[task] === 0} onClick={() => act((s) => move(s, task, 'idle'))}
                          className="inline-flex h-7 w-7 items-center justify-center rounded-[3px] border border-gold-700 text-parchment-300 enabled:cursor-pointer enabled:hover:border-gold-400 disabled:opacity-40"><Minus className="h-3.5 w-3.5" /></button>
                        <span className="stat-num w-6 text-center text-lg text-parchment-50 tabular-nums">{sim.vils[task]}</span>
                        <button type="button" aria-label={t('work.add', { task: t(`tasks.${task}`) })} disabled={sim.vils.idle === 0 || !can} onClick={() => act((s) => move(s, 'idle', task))}
                          className="inline-flex h-7 w-7 items-center justify-center rounded-[3px] border border-gold-700 text-parchment-300 enabled:cursor-pointer enabled:hover:border-gold-400 disabled:opacity-40"><Plus className="h-3.5 w-3.5" /></button>
                      </span>
                    </li>
                  );
                })}
              </ul>
              {sim.alert && sim.t - sim.alert.t < 20 && <p className="mt-2 text-sm text-crimson-500">{t(`alerts.${sim.alert.key}`)}</p>}
            </div>
          </div>
        </div>
      )}

      {/* build order de referência, pra seguir ao lado */}
      {bos.length > 0 && (
        <div className="panel p-5">
          <div className="relative z-[1] space-y-3">
            <label className="flex flex-wrap items-center gap-2 text-sm text-parchment-300">
              <span className="kicker">{t('bo.title')}</span>
              <select value={boId} onChange={(e) => setBoId(e.target.value)} className="input !w-auto !py-1 !text-sm">
                <option value="">{t('bo.none')}</option>
                {bos.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
              </select>
            </label>
            {bo && (
              <ol className="space-y-1 text-sm">
                {bo.steps.map((s, i) => (
                  <li key={i} className={`flex gap-3 rounded-[3px] px-2 py-1 ${i === boIdx ? 'bg-gold-600/15 text-parchment-50' : i < boIdx ? 'text-parchment-400' : 'text-parchment-200'}`}>
                    <span className="stat-num w-10 flex-none text-right text-gold-300">{mmss(s.at)}</span>
                    <span>{s.text}</span>
                  </li>
                ))}
              </ol>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function Stat({ label, value, note, bad }: { label: string; value: string; note?: string; bad?: boolean }) {
  return (
    <div className="rounded-[4px] border border-gold-700 bg-stone-950 px-4 py-3">
      <dt className="text-[0.7rem] tracking-[0.15em] text-parchment-400 uppercase">{label}</dt>
      <dd className={`stat-num text-2xl ${bad ? 'text-crimson-500' : 'text-gold-300'}`}>{value}</dd>
      {note && <p className="text-xs text-parchment-400">{note}</p>}
    </div>
  );
}
