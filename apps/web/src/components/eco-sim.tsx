'use client';

import { useEffect, useMemo, useReducer, useState, useSyncExternalStore } from 'react';
import { useTranslations } from 'next-intl';
import { Check, Flag, Pause, Play, RotateCcw } from 'lucide-react';
import { mmss } from '@/lib/bo-time';
import {
  BOAR_FOOD, BUILD, FEUDAL_COST, LOOM_COST, LOOM_S, TASKS, VIL_COST, VIL_S,
  accepts, build, canBuild, canQueue, cancelLast, enqueue, feudalBuildings, housed, idealClick, lure, move, newSim, popCap, population,
  rateOf, setRally, step, villagers,
  type Building, type Place, type QueueItem, type Sim, type Task,
} from '@/lib/eco-sim';
import { ACTIONS, MODIFIER_CODES, bindingParts, cleanKeys, sameBinding, type ActionId, type Binding } from '@/lib/hotkeys';

export type SimBo = { id: string; name: string; steps: { at: number; vils: number | null; text: string }[] };

const SPEEDS = [1, 1.7, 3, 5] as const;
const TICK_MS = 100;
const STEP_S = 0.25;
const PREFS = 'feudal-eco-sim';
const HOTKEY_PREFS = 'feudal-hotkeys';

type Sel = null | 'tc' | { vil: Place };
type Menu = 'root' | 'eco' | 'mil';
/** Marcador de um aldeão no mapa. `fresh`: acabou de sair do Centro (desenhado nele por um instante, depois anda). */
type Spot = Place | 'site' | 'lure';
type Dot = { id: number; at: Spot; fresh?: boolean };
type NoteKey = 'noIdle' | 'cant';
type Keys = Partial<Record<ActionId, Binding>>;
type State = { sim: Sim; running: boolean; last: number; speed: number; sel: Sel; menu: Menu; dots: Dot[]; nextDot: number; note: { key: NoteKey; t: number } | null };
type Act =
  | { type: 'tick'; now: number }
  | { type: 'toggle'; now: number }
  | { type: 'reset' }
  | { type: 'speed'; speed: number; now: number }
  | { type: 'key'; b: Binding; keys: Keys }
  | { type: 'node'; place: Place }
  | { type: 'tc' }
  | { type: 'clear' }
  | { type: 'menu'; menu: Menu }
  | { type: 'queue'; item: QueueItem }
  | { type: 'cancel' }
  | { type: 'build'; kind: Building };

/** Onde cada aldeão aparece: a tarefa, parado, numa obra ou indo buscar o javali. */
function wanted(sim: Sim): Record<Spot, number> {
  const w: Record<Spot, number> = { ...sim.vils, site: 0, lure: 0 };
  for (const j of sim.jobs) w[j.kind === 'lure' ? 'lure' : 'site'] += 1;
  return w;
}
/** Ajusta os marcadores à contagem do motor mexendo no mínimo: quem sobra num lugar anda pro lugar que falta. */
function reconcile(dots: Dot[], nextDot: number, sim: Sim): { dots: Dot[]; nextDot: number } {
  const want = wanted(sim);
  const free: Dot[] = [];
  const out: Dot[] = [];
  for (const d of dots) {
    if (want[d.at] > 0) { want[d.at] -= 1; out.push(d.fresh ? { id: d.id, at: d.at } : d); } else free.push(d);
  }
  let changed = free.length > 0 || dots.some((d) => d.fresh);
  for (const [at, n] of Object.entries(want) as [Spot, number][]) {
    for (let i = 0; i < n; i++) {
      const d = free.pop();
      if (d) out.push({ id: d.id, at }); else { out.push({ id: nextDot, at, fresh: true }); nextDot += 1; }
      changed = true;
    }
  }
  return changed ? { dots: out, nextDot } : { dots, nextDot };
}
const START_DOTS: Dot[] = [{ id: 1, at: 'idle' }, { id: 2, at: 'idle' }, { id: 3, at: 'idle' }];
const init = (speed: number): State => ({ sim: newSim(), running: false, last: 0, speed, sel: null, menu: 'root', dots: START_DOTS, nextDot: 4, note: null });

function settle(st: State): State {
  const sel = st.sel && st.sel !== 'tc' && st.sim.vils[st.sel.vil] <= 0 ? null : st.sel;
  const r = reconcile(st.dots, st.nextDot, st.sim);
  if (sel === st.sel && r.dots === st.dots) return st;
  return { ...st, sel, menu: sel === st.sel ? st.menu : 'root', dots: r.dots, nextDot: r.nextDot };
}
function advance(st: State, now: number): State {
  if (!st.running) return st;
  // aba em segundo plano atrasa o intervalo: no máximo 1 s real por vez, pra não pular o jogo
  let left = Math.min((now - st.last) / 1000, 1) * st.speed;
  let sim = st.sim;
  while (left > 0 && sim.clickedAt == null) { const dt = Math.min(STEP_S, left); sim = step(sim, dt); left -= dt; }
  return { ...st, sim, last: now, running: sim.clickedAt == null };
}
/** Tenta uma ação do motor; se nada mudou, avisa. */
function attempt(st: State, fn: (s: Sim) => Sim, after?: Partial<State>): State {
  const sim = fn(st.sim);
  if (sim === st.sim) return { ...st, note: { key: 'cant', t: st.sim.t } };
  return { ...st, sim, ...after };
}
const bindOf = (keys: Keys, id: ActionId): Binding => keys[id] ?? ACTIONS[id].d;
const ECO_MENU: Building[] = ['house', 'mill', 'miningCamp', 'lumberCamp', 'farm'];
const MIL_MENU: Building[] = ['barracks'];
const TC_KEYS: [ActionId, QueueItem][] = [['villager', 'vil'], ['loom', 'loom'], ['ageUp', 'feudal']];

function doBuild(st: State, kind: Building): State {
  if (!st.sel || st.sel === 'tc') return st;
  const from = st.sel.vil;
  return attempt(st, (s) => build(s, kind, from), { sel: null, menu: 'root' });
}
function onKey(st: State, b: Binding, keys: Keys): State {
  const is = (id: ActionId) => sameBinding(b, bindOf(keys, id));
  if (b.code === 'Escape') return st.menu !== 'root' ? { ...st, menu: 'root' } : { ...st, sel: null };
  // primeiro o que vale pro que está selecionado, depois os atalhos globais
  if (st.sel === 'tc') {
    for (const [id, item] of TC_KEYS) if (is(id)) return attempt(st, (s) => enqueue(s, item));
  } else if (st.sel) {
    if (st.menu === 'root') {
      if (is('buildEco')) return { ...st, menu: 'eco' };
      if (is('buildMil')) return { ...st, menu: 'mil' };
    } else {
      for (const kind of st.menu === 'eco' ? ECO_MENU : MIL_MENU) if (is(kind as ActionId)) return doBuild(st, kind);
    }
  }
  if (is('goTc')) return { ...st, sel: 'tc', menu: 'root' };
  if (is('idleVil')) return st.sim.vils.idle > 0 ? { ...st, sel: { vil: 'idle' }, menu: 'root' } : { ...st, note: { key: 'noIdle', t: st.sim.t } };
  return st;
}
function onNode(st: State, place: Place): State {
  if (st.sel === 'tc') return { ...st, sim: setRally(st.sim, place) };
  if (st.sel) {
    const from = st.sel.vil;
    if (from === place) return { ...st, sel: null, menu: 'root' };
    if (place === 'boar' && st.sim.pools.boar <= 0) return attempt(st, (s) => lure(s, from), { sel: null, menu: 'root' });
    return attempt(st, (s) => move(s, from, place), { sel: null, menu: 'root' });
  }
  return st.sim.vils[place] > 0 ? { ...st, sel: { vil: place }, menu: 'root' } : st;
}
function reduce(st: State, a: Act): State {
  if (a.type === 'reset') return init(st.speed);
  if (a.type === 'tick') return settle(advance(st, a.now));
  if (a.type === 'toggle') return st.sim.clickedAt != null ? st : st.running ? { ...advance(st, a.now), running: false } : { ...st, running: true, last: a.now };
  if (a.type === 'speed') return { ...advance(st, a.now), speed: a.speed };
  if (st.sim.clickedAt != null) return st;
  if (a.type === 'key') return settle(onKey(st, a.b, a.keys));
  if (a.type === 'node') return settle(onNode(st, a.place));
  if (a.type === 'tc') return { ...st, sel: 'tc', menu: 'root' };
  if (a.type === 'clear') return st.sel ? { ...st, sel: null, menu: 'root' } : st;
  if (a.type === 'menu') return { ...st, menu: a.menu };
  if (a.type === 'queue') return attempt(st, (s) => enqueue(s, a.item));
  if (a.type === 'cancel') return { ...st, sim: cancelLast(st.sim) };
  return settle(doBuild(st, a.kind));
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
/** Teclas trocadas pelo jogador no treino de hotkeys (mesmo navegador). */
const readHotkeys = () => { try { return localStorage.getItem(HOTKEY_PREFS) ?? '{}'; } catch { return '{}'; } };
const subscribeHotkeys = (l: () => void) => { window.addEventListener('storage', l); return () => window.removeEventListener('storage', l); };
function parseKeys(raw: string): Keys {
  try { return cleanKeys((JSON.parse(raw) as { keys?: unknown }).keys); } catch { return {}; }
}

/** Ordem do jogo: madeira, comida, ouro, pedra. */
const RES = ['w', 'f', 'g', 's'] as const;
const FEUDAL_REQ = ['lumberCamp', 'mill', 'miningCamp', 'barracks'] as const;
const taskRes = (t: Task) => (t === 'wood' ? 'w' : t === 'gold' ? 'g' : t === 'stone' ? 's' : 'f');

/** Posição de cada lugar no mapa, em % da área. */
const POS: Record<Spot | 'tc', { x: number; y: number }> = {
  tc: { x: 50, y: 41 }, idle: { x: 50, y: 12 }, site: { x: 27, y: 38 }, lure: { x: 96, y: 44 },
  wood: { x: 16, y: 14 }, berries: { x: 84, y: 14 }, sheep: { x: 33, y: 64 }, boar: { x: 67, y: 64 },
  farm: { x: 50, y: 85 }, gold: { x: 85, y: 85 }, stone: { x: 15, y: 85 },
};
const TONE: Record<Task, string> = {
  wood: 'border-[#7fa865]', sheep: 'border-[#c0554d]', boar: 'border-[#c0554d]', berries: 'border-[#c0554d]', farm: 'border-[#c0554d]',
  gold: 'border-gold-400', stone: 'border-parchment-400',
};
/** Deslocamento do n-ésimo marcador em volta do lugar (espiral), em px. */
const spot = (i: number) => { const r = 9 + 6.5 * Math.sqrt(i); const a = i * 2.4; return { dx: Math.cos(a) * r * 1.5, dy: Math.sin(a) * r * 0.6 }; };

function KeyCap({ b }: { b: Binding }) {
  return <kbd className="ml-2 rounded-[3px] border border-gold-700 px-1 font-mono text-[0.65rem] text-parchment-300">{bindingParts(b).join('+')}</kbd>;
}

/**
 * Simulador de economia da Idade das Trevas: o relógio corre, o Centro produz e o jogador comanda como no jogo, pelos
 * atalhos (os mesmos do treino de hotkeys) ou pelo mouse, até clicar a Idade Feudal. Motor em lib/eco-sim.ts.
 */
export function EcoSim({ bos }: { bos: SimBo[] }) {
  const t = useTranslations('ecoSim');
  const [st, dispatch] = useReducer(reduce, 1.7, init);
  const [boId, setBoId] = useState(bos[0]?.id ?? '');
  const bestRaw = useSyncExternalStore(subscribe, read, () => '{}');
  const best = useMemo(() => parseBest(bestRaw), [bestRaw]);
  const keysRaw = useSyncExternalStore(subscribeHotkeys, readHotkeys, () => '{}');
  const keys = useMemo(() => parseKeys(keysRaw), [keysRaw]);
  const { sim, running, sel, menu } = st;

  useEffect(() => {
    if (!running) return;
    const id = window.setInterval(() => dispatch({ type: 'tick', now: performance.now() }), TICK_MS);
    return () => window.clearInterval(id);
  }, [running]);

  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      if (e.metaKey || e.repeat || MODIFIER_CODES.has(e.code)) return;
      const el = e.target as HTMLElement | null;
      if (el && ['INPUT', 'SELECT', 'TEXTAREA'].includes(el.tagName)) return;
      if (e.code === 'Space' && !e.ctrlKey && !e.altKey && !e.shiftKey) { e.preventDefault(); dispatch({ type: 'toggle', now: performance.now() }); return; }
      if (e.code === 'Tab' || e.code === 'Enter' || /^F\d+$/.test(e.code)) return;
      e.preventDefault();
      dispatch({ type: 'key', b: { code: e.code, ...(e.ctrlKey ? { ctrl: true } : {}), ...(e.shiftKey ? { shift: true } : {}), ...(e.altKey ? { alt: true } : {}) }, keys });
    };
    window.addEventListener('keydown', on);
    return () => window.removeEventListener('keydown', on);
  }, [keys]);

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
  const tcStopped = !done && sim.t > 0 && (!head || isHoused);
  const headS = head === 'loom' ? LOOM_S : VIL_S;
  const bo = bos.find((b) => b.id === boId) ?? null;
  const boIdx = bo ? bo.steps.reduce((idx, s, i) => (s.vils != null && s.vils <= vils ? i : idx), 0) : 0;
  const perMin = (task: Task) => Math.round(sim.vils[task] * rateOf(sim, task) * 60);
  const income = (r: (typeof RES)[number]) => TASKS.filter((k) => taskRes(k) === r).reduce((n, k) => n + perMin(k), 0);
  const vilsOn = (r: (typeof RES)[number]) => TASKS.filter((k) => taskRes(k) === r).reduce((n, k) => n + sim.vils[k], 0);
  const selVil = sel && sel !== 'tc' ? sel.vil : null;
  const sub = (task: Task) => (task === 'sheep' || task === 'berries' ? t('work.left', { n: Math.round(sim.pools[task]) })
    : task === 'boar' ? (sim.pools.boar > 0 ? t('work.left', { n: Math.round(sim.pools.boar) }) : t('map.boars', { n: sim.boarsLeft }))
    : task === 'farm' ? t('work.farms', { n: sim.farms }) : sim.vils[task] > 0 ? t('perMin', { n: perMin(task) }) : '');
  const order: Partial<Record<Spot, number>> = {};

  const cmd = (key: string, label: string, cost: string, b: Binding | null, disabled: boolean, onClick: () => void, mark?: string) => (
    <button key={key} type="button" disabled={disabled} onClick={onClick}
      className="flex min-w-36 flex-col items-start rounded-[4px] border border-gold-700 px-3 py-2 text-left enabled:cursor-pointer enabled:hover:border-gold-400 disabled:opacity-45">
      <span className="text-sm text-parchment-50">{label}{b && <KeyCap b={b} />}{mark && <span className="ml-2 text-xs text-[#7fa865]">{mark}</span>}</span>
      <span className="text-xs text-parchment-400">{cost}</span>
    </button>
  );
  const buildCmd = (kind: Building) => cmd(kind, t(`buildings.${kind}`), t('woodCost', { n: BUILD[kind].wood }), bindOf(keys, kind as ActionId), !canBuild(sim, kind),
    () => dispatch({ type: 'build', kind }), kind !== 'house' && kind !== 'farm' && sim.built[kind] ? t('builtMark') : undefined);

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
              <dd data-pop className={`stat-num text-xl tabular-nums ${housed(sim) ? 'text-crimson-500' : 'text-parchment-50'}`}>{population(sim)}/{popCap(sim)}</dd>
              <dd className="text-[0.7rem] text-parchment-400">{t('vils', { n: vils })}</dd>
              <dd className={`text-[0.7rem] ${sim.vils.idle > 0 ? 'text-crimson-500' : 'text-parchment-400'}`}>{t('map.idle', { n: sim.vils.idle })}</dd>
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
        <>
          {/* mapa: Centro no meio, recursos em volta, um marcador por aldeão */}
          <div className="panel p-2">
            <div className="relative z-[1] flex flex-wrap items-baseline gap-x-4 gap-y-1 px-2 pt-1 pb-2">
              <p className="text-xs text-parchment-400">{t('build.houses', { n: sim.houses, farms: sim.farms })}</p>
              <ul className="flex flex-wrap gap-x-3 text-xs sm:ml-auto">
                <li className="text-parchment-400">{t('build.req', { have: Math.min(2, feudalBuildings(sim)) })}</li>
                {FEUDAL_REQ.map((k) => {
                  const doing = sim.jobs.some((j) => j.kind === k);
                  return (
                    <li key={k} className={`flex items-center gap-1 ${sim.built[k] ? 'text-[#7fa865]' : doing ? 'text-gold-300' : 'text-parchment-400'}`}>
                      {sim.built[k] ? <Check className="h-3 w-3" aria-hidden /> : <span aria-hidden>–</span>}{t(`buildings.${k}`)}{doing && ` (${t('build.doing')})`}
                    </li>
                  );
                })}
              </ul>
            </div>
            <div data-map className="relative z-[1] h-[32rem] overflow-hidden rounded-[4px] bg-stone-950" onClick={() => dispatch({ type: 'clear' })}>
              {/* Centro da Cidade */}
              <button type="button" data-node="tc" onClick={(e) => { e.stopPropagation(); dispatch({ type: 'tc' }); }}
                style={{ left: `${POS.tc.x}%`, top: `${POS.tc.y}%` }}
                className={`absolute w-44 -translate-x-1/2 -translate-y-1/2 cursor-pointer rounded-[6px] border-2 bg-stone-800 px-3 py-2 text-left ${tcStopped ? 'border-crimson-500' : 'border-gold-600'} ${sel === 'tc' ? 'ring-2 ring-gold-300' : ''}`}>
                <span className="block text-xs tracking-[0.12em] text-gold-300 uppercase">{t('tc.title')}</span>
                {head && !isHoused ? (
                  <>
                    <span className="block text-sm text-parchment-50">{t(`queue.${head}`)} · {t('secs', { n: Math.ceil(headS - sim.progress) })}{sim.queue.length > 1 && ` · +${sim.queue.length - 1}`}</span>
                    <span className="mt-1 block h-1.5 overflow-hidden rounded-full bg-stone-950"><span className="block h-full bg-gold-400" style={{ width: `${Math.min(100, (sim.progress / headS) * 100)}%` }} /></span>
                  </>
                ) : (
                  <span className={`block text-sm ${sim.t > 0 ? 'text-crimson-500' : 'text-parchment-300'}`}>{isHoused ? t('tc.housed') : t('tc.stopped')}</span>
                )}
                <span className="block text-[0.7rem] text-parchment-400">{t('tc.idle', { n: Math.round(sim.stats.tcIdle) })}</span>
              </button>

              {/* ociosos e obras */}
              <button type="button" data-node="idle" onClick={(e) => { e.stopPropagation(); dispatch({ type: 'node', place: 'idle' }); }}
                style={{ left: `${POS.idle.x}%`, top: `${POS.idle.y}%` }}
                className={`absolute w-[5.25rem] sm:w-28 -translate-x-1/2 -translate-y-1/2 cursor-pointer rounded-[4px] border border-dashed px-2 py-1 text-center ${sim.vils.idle > 0 ? 'border-crimson-500 text-crimson-500' : 'border-gold-700 text-parchment-400'} ${selVil === 'idle' ? 'ring-2 ring-gold-300' : ''}`}>
                <span className="block text-xs">{t('tasks.idle')}</span>
                <span className="stat-num block text-xl leading-none tabular-nums">{sim.vils.idle}</span>
                {sim.rally === 'idle' && <Flag className="absolute -top-2 -right-2 h-4 w-4 text-gold-300" aria-label={t('map.rally')} />}
              </button>
              {sim.jobs.length > 0 && (
                <ul style={{ left: `${POS.site.x}%`, top: `${POS.site.y}%` }} className="pointer-events-none absolute w-36 -translate-x-1/2 -translate-y-full pb-3 text-center text-[0.7rem] text-parchment-300">
                  {sim.jobs.filter((j) => j.kind !== 'lure').map((j, i) => <li key={i}>{t(`buildings.${j.kind as Building}`)} · {t('secs', { n: Math.ceil(j.left) })}</li>)}
                </ul>
              )}

              {/* recursos */}
              {TASKS.map((task) => (
                <button key={task} type="button" data-node={task} onClick={(e) => { e.stopPropagation(); dispatch({ type: 'node', place: task }); }}
                  style={{ left: `${POS[task].x}%`, top: `${POS[task].y}%` }}
                  className={`absolute w-[5.25rem] sm:w-28 -translate-x-1/2 -translate-y-1/2 cursor-pointer rounded-[4px] border bg-stone-900 px-2 py-1 text-center ${TONE[task]} ${selVil === task ? 'ring-2 ring-gold-300' : ''} ${!accepts(sim, task) && !(task === 'boar' && sim.boarsLeft > 0) ? 'opacity-50' : ''}`}>
                  <span className="block text-xs text-parchment-200">{t(`tasks.${task}`)}</span>
                  <span className="stat-num block text-2xl leading-none text-parchment-50 tabular-nums">{sim.vils[task]}</span>
                  <span className="block min-h-4 text-[0.65rem] text-parchment-400">{sub(task)}</span>
                  {sim.rally === task && <Flag className="absolute -top-2 -right-2 h-4 w-4 text-gold-300" aria-label={t('map.rally')} />}
                </button>
              ))}

              {/* aldeões */}
              {st.dots.map((d) => {
                const i = order[d.at] = (order[d.at] ?? -1) + 1;
                const at = d.fresh ? POS.tc : POS[d.at];
                const o = d.fresh ? { dx: 0, dy: 0 } : spot(i);
                const lift = d.fresh || d.at === 'site' || d.at === 'lure' ? 0 : 52;
                return (
                  <span key={d.id} aria-hidden style={{ left: `calc(${at.x}% + ${o.dx}px)`, top: `calc(${at.y}% + ${lift + o.dy}px)` }}
                    className={`pointer-events-none absolute h-2 w-2 -translate-x-1/2 -translate-y-1/2 rounded-full transition-[left,top] duration-700 ease-linear ${d.at === 'idle' ? 'bg-crimson-500' : 'bg-parchment-100'}`} />
                );
              })}
            </div>
          </div>

          {/* painel de comandos do que está selecionado */}
          <div className="panel p-5">
            <div className="relative z-[1] space-y-3">
              <p className="kicker">{sel === 'tc' ? t('tc.title') : selVil ? t('cmd.vil', { from: t(`tasks.${selVil}`) }) : t('cmd.none')}</p>
              {sel === 'tc' ? (
                <>
                  <div className="flex flex-wrap gap-2">
                    {cmd('vil', t('queue.vil'), t('foodCost', { n: VIL_COST }), bindOf(keys, 'villager'), !canQueue(sim, 'vil'), () => dispatch({ type: 'queue', item: 'vil' }))}
                    {cmd('loom', t('queue.loom'), sim.loom ? t('doneMark') : t('goldCost', { n: LOOM_COST }), bindOf(keys, 'loom'), !canQueue(sim, 'loom'), () => dispatch({ type: 'queue', item: 'loom' }))}
                    {cmd('feudal', t('queue.feudal'), t('feudalCost', { n: FEUDAL_COST, have: Math.min(2, feudalBuildings(sim)) }), bindOf(keys, 'ageUp'), !canQueue(sim, 'feudal'), () => dispatch({ type: 'queue', item: 'feudal' }))}
                    {cmd('cancel', t('tc.cancel'), t('cmd.queued', { n: sim.queue.length }), null, sim.queue.length === 0, () => dispatch({ type: 'cancel' }))}
                  </div>
                  <p className="text-xs text-parchment-400">{t('cmd.tcHint', { to: t(`tasks.${sim.rally}`) })}</p>
                </>
              ) : selVil ? (
                <>
                  <div className="flex flex-wrap gap-2">
                    {menu === 'root' && cmd('eco', t('cmd.eco'), t('cmd.ecoNote'), bindOf(keys, 'buildEco'), false, () => dispatch({ type: 'menu', menu: 'eco' }))}
                    {menu === 'root' && cmd('mil', t('cmd.mil'), t('cmd.milNote'), bindOf(keys, 'buildMil'), false, () => dispatch({ type: 'menu', menu: 'mil' }))}
                    {menu === 'eco' && ECO_MENU.map(buildCmd)}
                    {menu === 'mil' && MIL_MENU.map(buildCmd)}
                    {menu !== 'root' && cmd('back', t('cmd.back'), '', { code: 'Escape' }, false, () => dispatch({ type: 'menu', menu: 'root' }))}
                  </div>
                  <p className="text-xs text-parchment-400">{t('cmd.vilHint', { food: BOAR_FOOD })}</p>
                </>
              ) : (
                <p className="text-sm text-parchment-200">
                  {t('cmd.noneHint')}
                  <KeyCap b={bindOf(keys, 'goTc')} /> <span className="text-parchment-400">{t('tc.title')}</span>
                  <KeyCap b={bindOf(keys, 'idleVil')} /> <span className="text-parchment-400">{t('cmd.idleVil')}</span>
                  <KeyCap b={{ code: 'Space' }} /> <span className="text-parchment-400">{t('pause')}</span>
                </p>
              )}
              {st.note && sim.t - st.note.t < 6 && <p data-note className="text-sm text-crimson-500">{t(`notes.${st.note.key}`)}</p>}
              {sim.alert && sim.t - sim.alert.t < 20 && <p className="text-sm text-crimson-500">{t(`alerts.${sim.alert.key}`)}</p>}
            </div>
          </div>
        </>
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
