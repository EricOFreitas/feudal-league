'use client';

import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { useTranslations } from 'next-intl';
import { Pause, Play, RotateCcw } from 'lucide-react';
import { mmss } from '@/lib/bo-time';
import { BOAR_FOOD, BUILD, FEUDAL_COST, LOOM_COST, LOOM_S, VIL_COST, VIL_S, idealClick, type Building, type QueueItem, type Task } from '@/lib/eco-sim';
import {
  FEUDAL_REQ, MAP_H, MAP_W, TC, assign, canBuild, canQueue, cancelLast, countsByTask, enqueue, feudalBuildings, has, houses, idleVils, isHoused, newWorld, nextIdle, setRally,
  orderBuild, orderHelp, popCap, population, tick, type Bld, type ResNode, type Vil, type World,
} from '@/lib/eco-world';
import { ACTIONS, MODIFIER_CODES, bindingParts, cleanKeys, sameBinding, type ActionId, type Binding } from '@/lib/hotkeys';

const SPEEDS = [1, 1.7, 3, 5] as const;
const HOTKEY_PREFS = 'feudal-hotkeys';
const PREFS = 'feudal-eco-sim';

export type SimBo = { id: string; name: string; steps: { at: number; vils: number | null; text: string }[] };
type Sel = null | 'tc' | { vil: number };
type Menu = 'root' | 'eco' | 'mil';
type Keys = Partial<Record<ActionId, Binding>>;
const ECO_MENU: Building[] = ['house', 'mill', 'miningCamp', 'lumberCamp', 'farm'];
const MIL_MENU: Building[] = ['barracks'];
const TC_KEYS: [ActionId, QueueItem][] = [['villager', 'vil'], ['loom', 'loom'], ['ageUp', 'feudal']];
const RES = ['w', 'f', 'g', 's'] as const;
const TASK_RES: Record<Task, (typeof RES)[number]> = { wood: 'w', sheep: 'f', boar: 'f', berries: 'f', farm: 'f', gold: 'g', stone: 's' };

const readHotkeys = () => { try { return localStorage.getItem(HOTKEY_PREFS) ?? '{}'; } catch { return '{}'; } };
const subscribeHotkeys = (l: () => void) => { window.addEventListener('storage', l); return () => window.removeEventListener('storage', l); };
function parseKeys(raw: string): Keys {
  try { return cleanKeys((JSON.parse(raw) as { keys?: unknown }).keys); } catch { return {}; }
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
const bindOf = (keys: Keys, id: ActionId): Binding => keys[id] ?? ACTIONS[id].d;

/* ---------- desenho (arte própria, formas simples) ---------- */
const C = {
  grass: '#2f3a22', grass2: '#34402a', dirt: '#4a3d2a', tree: '#1f4a2a', tree2: '#2f6a3a', trunk: '#3a2a1a', bush: '#3d6b35', berry: '#c0392b',
  sheep: '#e8e2d0', sheepHead: '#3a3530', meat: '#a6453c', boar: '#4a3628', tusk: '#e8e2d0', gold: '#d4af5a', gold2: '#f1d98a', stone: '#8d8a84', stone2: '#b5b2ab',
  wall: '#b9a47a', roof: '#8a4b2f', roof2: '#a85f3c', wood: '#7a5a36', farm: '#6b5230', crop: '#9aa64a', vil: '#e9cf8a', vilHead: '#f3e6c4', shadow: 'rgba(0,0,0,0.35)',
  sel: '#f1d98a', idle: '#d9534a', text: '#f3ead6', flag: '#d9534a',
};
/** Ruído fixo pra salpicar o chão sem depender de Math.random a cada quadro. */
const SPECKS = Array.from({ length: 260 }, (_, i) => { const a = Math.sin(i * 127.1) * 43758.5453; const b = Math.sin(i * 311.7) * 12543.123; return { x: (a - Math.floor(a)) * MAP_W, y: (b - Math.floor(b)) * MAP_H, r: i % 3 }; });

function drawBld(g: CanvasRenderingContext2D, b: Bld | { kind: 'tc'; x: number; y: number; size: number; done: true; progress: 1; total: 1 }, s: number) {
  const x = (b.x - b.size / 2) * s, y = (b.y - b.size / 2) * s, w = b.size * s;
  if (!b.done) {
    g.strokeStyle = C.wall; g.setLineDash([4, 3]); g.lineWidth = 1.5; g.strokeRect(x + 1, y + 1, w - 2, w - 2); g.setLineDash([]);
    g.fillStyle = 'rgba(185,164,122,0.25)'; g.fillRect(x + 1, y + 1 + (w - 2) * (1 - b.progress / b.total), w - 2, (w - 2) * (b.progress / b.total));
    return;
  }
  if (b.kind === 'farm') {
    g.fillStyle = C.farm; g.fillRect(x + 2, y + 2, w - 4, w - 4);
    g.strokeStyle = C.crop; g.lineWidth = 1.5;
    for (let i = 1; i < 6; i++) { g.beginPath(); g.moveTo(x + 4, y + (w * i) / 6); g.lineTo(x + w - 4, y + (w * i) / 6); g.stroke(); }
    return;
  }
  g.fillStyle = C.shadow; g.fillRect(x + 4, y + 5, w - 2, w - 2);
  g.fillStyle = C.wall; g.fillRect(x + 1, y + 1, w - 2, w - 2);
  const pad = b.kind === 'tc' ? w * 0.14 : w * 0.1;
  g.fillStyle = b.kind === 'lumberCamp' || b.kind === 'miningCamp' || b.kind === 'mill' ? C.wood : C.roof;
  g.fillRect(x + pad, y + pad, w - pad * 2, w - pad * 2);
  g.strokeStyle = C.roof2; g.lineWidth = 2;
  g.beginPath(); g.moveTo(x + pad, y + w / 2); g.lineTo(x + w - pad, y + w / 2); g.stroke();
  if (b.kind === 'tc') {
    g.beginPath(); g.moveTo(x + w / 2, y + pad); g.lineTo(x + w / 2, y + w - pad); g.stroke();
    g.fillStyle = C.gold; g.fillRect(x + w / 2 - 3, y + w / 2 - 3, 6, 6);
  } else if (b.kind === 'mill') {
    g.strokeStyle = C.vilHead; g.beginPath(); g.moveTo(x + w * 0.3, y + w * 0.3); g.lineTo(x + w * 0.7, y + w * 0.7); g.moveTo(x + w * 0.7, y + w * 0.3); g.lineTo(x + w * 0.3, y + w * 0.7); g.stroke();
  } else if (b.kind === 'miningCamp') {
    g.fillStyle = C.stone2; g.beginPath(); g.arc(x + w / 2, y + w / 2, w * 0.14, 0, 7); g.fill();
  } else if (b.kind === 'barracks') {
    g.fillStyle = C.flag; g.fillRect(x + w / 2 - 2, y + w * 0.25, 4, w * 0.2);
  }
}
function drawNode(g: CanvasRenderingContext2D, n: ResNode, s: number, time: number) {
  const x = n.x * s, y = n.y * s;
  g.fillStyle = C.shadow; g.beginPath(); g.ellipse(x + 2, y + 3, s * 0.45, s * 0.3, 0, 0, 7); g.fill();
  if (n.kind === 'wood') {
    g.fillStyle = C.tree; g.beginPath(); g.arc(x, y, s * 0.52, 0, 7); g.fill();
    g.fillStyle = C.tree2; g.beginPath(); g.arc(x - s * 0.12, y - s * 0.14, s * 0.28, 0, 7); g.fill();
  } else if (n.kind === 'berries') {
    g.fillStyle = C.bush; g.beginPath(); g.arc(x, y, s * 0.46, 0, 7); g.fill();
    const dots = Math.ceil((n.amount / n.max) * 6);
    g.fillStyle = C.berry;
    for (let i = 0; i < dots; i++) { g.beginPath(); g.arc(x + Math.cos(i * 1.05) * s * 0.24, y + Math.sin(i * 1.05) * s * 0.24, s * 0.08, 0, 7); g.fill(); }
  } else if (n.kind === 'sheep') {
    const eaten = n.amount < n.max;
    g.fillStyle = eaten ? C.meat : C.sheep; g.beginPath(); g.ellipse(x, y, s * 0.36, s * 0.26, 0, 0, 7); g.fill();
    if (!eaten) { g.fillStyle = C.sheepHead; g.beginPath(); g.arc(x + s * 0.34, y + Math.sin(time * 2 + n.id) * 0.6, s * 0.12, 0, 7); g.fill(); }
  } else if (n.kind === 'boar') {
    const dead = n.state === 'dead';
    g.fillStyle = dead ? C.meat : C.boar; g.beginPath(); g.ellipse(x, y, s * 0.55, s * 0.36, 0, 0, 7); g.fill();
    if (!dead) { g.fillStyle = C.tusk; g.fillRect(x + s * 0.45, y - s * 0.16, s * 0.16, 2); g.fillRect(x + s * 0.45, y + s * 0.12, s * 0.16, 2); }
  } else {
    const a = n.kind === 'gold' ? C.gold : C.stone, b = n.kind === 'gold' ? C.gold2 : C.stone2;
    g.fillStyle = a; g.beginPath(); g.moveTo(x - s * 0.5, y + s * 0.3); g.lineTo(x - s * 0.2, y - s * 0.4); g.lineTo(x + s * 0.35, y - s * 0.3); g.lineTo(x + s * 0.5, y + s * 0.3); g.closePath(); g.fill();
    g.fillStyle = b; g.beginPath(); g.moveTo(x - s * 0.15, y - s * 0.3); g.lineTo(x + s * 0.2, y - s * 0.22); g.lineTo(x, y + s * 0.05); g.closePath(); g.fill();
  }
}
const CARRY_COLOR: Record<Task, string> = { wood: C.wood, sheep: C.meat, boar: C.meat, berries: C.berry, farm: C.crop, gold: C.gold, stone: C.stone2 };
function drawVil(g: CanvasRenderingContext2D, v: Vil, s: number, time: number, selected: boolean) {
  const bob = v.moving ? Math.sin(time * 12 + v.id) * 1.2 : v.phase === 'work' && v.job ? Math.abs(Math.sin(time * 6 + v.id)) * 1.5 : 0;
  const x = v.x * s, y = v.y * s - bob;
  g.fillStyle = C.shadow; g.beginPath(); g.ellipse(v.x * s + 1, v.y * s + 3, s * 0.26, s * 0.14, 0, 0, 7); g.fill();
  if (selected) { g.strokeStyle = C.sel; g.lineWidth = 2; g.beginPath(); g.arc(v.x * s, v.y * s, s * 0.6, 0, 7); g.stroke(); }
  g.fillStyle = v.job ? C.vil : C.idle; g.beginPath(); g.arc(x, y, s * 0.36, 0, 7); g.fill();
  g.fillStyle = C.vilHead; g.beginPath(); g.arc(x + Math.cos(v.face) * s * 0.1, y + Math.sin(v.face) * s * 0.1 - s * 0.08, s * 0.19, 0, 7); g.fill();
  if (v.carry >= 1 && v.carryKind) { g.fillStyle = CARRY_COLOR[v.carryKind]; g.fillRect(x - s * 0.36, y - s * 0.1, s * 0.2, s * 0.2); }
  if (v.phase === 'work' && v.job && !v.moving) {
    // ferramenta batendo
    const a = v.face + Math.sin(time * 6 + v.id) * 0.7;
    g.strokeStyle = C.vilHead; g.lineWidth = 1.5; g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * s * 0.5, y + Math.sin(a) * s * 0.5); g.stroke();
  }
  if (!v.job) { g.fillStyle = C.idle; g.font = `700 ${Math.round(s * 0.7)}px sans-serif`; g.textAlign = 'center'; g.fillText('!', v.x * s, v.y * s - s * 0.55); }
}
type Labels = Record<Task | 'idle', string>;
const LABEL_AT: Record<Task, [number, number]> = { wood: [5.7, 1.6], berries: [34.5, 4.9], sheep: [18, 20.4], boar: [0, 0], farm: [0, 0], gold: [35.5, 25.6], stone: [8, 26] };
type Ping = { x: number; y: number; at: number; ok: boolean };
const PING_MS = 700;
function draw(g: CanvasRenderingContext2D, w: World, s: number, time: number, sel: Sel, labels: Labels, ping: Ping | null, now: number) {
  g.fillStyle = C.grass; g.fillRect(0, 0, MAP_W * s, MAP_H * s);
  for (const p of SPECKS) { g.fillStyle = p.r === 0 ? C.dirt : C.grass2; g.globalAlpha = p.r === 0 ? 0.35 : 0.8; g.beginPath(); g.arc(p.x * s, p.y * s, (p.r + 1) * s * 0.12, 0, 7); g.fill(); }
  g.globalAlpha = 1;
  for (const b of w.blds) if (b.kind === 'farm') drawBld(g, b, s);
  drawBld(g, { kind: 'tc', x: TC.x, y: TC.y, size: TC.size, done: true, progress: 1, total: 1 }, s);
  if (sel === 'tc') { g.strokeStyle = C.sel; g.lineWidth = 2; g.strokeRect((TC.x - TC.size / 2) * s - 3, (TC.y - TC.size / 2) * s - 3, TC.size * s + 6, TC.size * s + 6); }
  for (const b of w.blds) if (b.kind !== 'farm') drawBld(g, b, s);
  for (const n of w.nodes) drawNode(g, n, s, time);
  for (const v of w.vils) drawVil(g, v, s, time, sel !== null && sel !== 'tc' && sel.vil === v.id);
  // bandeira no destino dos novos aldeões, ligada ao Centro quando ele está selecionado
  if (w.rallyAt) {
    const fx = w.rallyAt.x * s, fy = w.rallyAt.y * s;
    if (sel === 'tc') { g.strokeStyle = 'rgba(241,217,138,0.55)'; g.setLineDash([5, 4]); g.lineWidth = 1.5; g.beginPath(); g.moveTo(TC.x * s, TC.y * s); g.lineTo(fx, fy); g.stroke(); g.setLineDash([]); }
    g.strokeStyle = C.vilHead; g.lineWidth = 2; g.beginPath(); g.moveTo(fx, fy); g.lineTo(fx, fy - s * 1.3); g.stroke();
    const wave = Math.sin(time * 5) * s * 0.08;
    g.fillStyle = C.flag; g.beginPath(); g.moveTo(fx, fy - s * 1.3); g.lineTo(fx + s * 0.75, fy - s * 1.05 + wave); g.lineTo(fx, fy - s * 0.8); g.closePath(); g.fill();
  }
  // marca da ordem: anel que fecha no ponto clicado (dourado = aceito, vermelho = recusado)
  if (ping && now - ping.at < PING_MS) {
    const k = (now - ping.at) / PING_MS;
    g.strokeStyle = ping.ok ? C.sel : C.idle; g.globalAlpha = 1 - k * 0.6; g.lineWidth = 2.5;
    g.beginPath(); g.arc(ping.x * s, ping.y * s, s * (1.3 - k * 0.9), 0, 7); g.stroke();
    g.beginPath(); g.arc(ping.x * s, ping.y * s, s * 0.12, 0, 7); g.fillStyle = g.strokeStyle; g.fill();
    g.globalAlpha = 1;
  }
  // fila do Centro
  const head = w.queue[0];
  if (head && !(head === 'vil' && isHoused(w))) {
    const total = head === 'loom' ? LOOM_S : VIL_S;
    const bx = (TC.x - TC.size / 2) * s, by = (TC.y - TC.size / 2) * s - 8;
    g.fillStyle = 'rgba(0,0,0,0.6)'; g.fillRect(bx, by, TC.size * s, 4);
    g.fillStyle = C.gold; g.fillRect(bx, by, TC.size * s * Math.min(1, w.progress / total), 4);
  }
  // fila do Centro: um quadrinho por item, o primeiro é o que está sendo feito
  if (w.queue.length > 0) {
    const q = s * 0.95, gap = 3, n = Math.min(w.queue.length, 8);
    const x0 = TC.x * s - (n * (q + gap) - gap) / 2, y0 = (TC.y - TC.size / 2) * s - 14 - q;
    for (let i = 0; i < n; i++) {
      const item = w.queue[i]!, x = x0 + i * (q + gap);
      g.fillStyle = 'rgba(15,12,9,0.85)'; g.fillRect(x, y0, q, q);
      g.strokeStyle = i === 0 ? C.sel : C.wall; g.lineWidth = i === 0 ? 2 : 1; g.strokeRect(x + 0.5, y0 + 0.5, q - 1, q - 1);
      if (item === 'vil') {
        g.fillStyle = C.vil; g.beginPath(); g.arc(x + q / 2, y0 + q * 0.6, q * 0.24, 0, 7); g.fill();
        g.fillStyle = C.vilHead; g.beginPath(); g.arc(x + q / 2, y0 + q * 0.34, q * 0.15, 0, 7); g.fill();
      } else {
        g.fillStyle = C.gold2; g.font = `700 ${Math.round(q * 0.55)}px sans-serif`; g.textAlign = 'center'; g.fillText(item === 'loom' ? 'T' : 'II', x + q / 2, y0 + q * 0.7);
      }
    }
    if (w.queue.length > n) { g.fillStyle = C.text; g.font = `600 ${Math.round(q * 0.6)}px sans-serif`; g.textAlign = 'left'; g.fillText(`+${w.queue.length - n}`, x0 + n * (q + gap) + 2, y0 + q * 0.75); }
  }
  if (head && !(head === 'vil' && isHoused(w))) {
    // produzindo
  } else if (w.t > 0) {
    g.fillStyle = C.idle; g.font = `700 ${Math.round(s * 0.9)}px sans-serif`; g.textAlign = 'center'; g.fillText('!', (TC.x + TC.size / 2) * s + s * 0.6, (TC.y - TC.size / 2) * s + s * 0.8);
  }
  // quantos aldeões em cada lugar
  const counts = countsByTask(w);
  g.font = `600 ${Math.max(11, Math.round(s * 0.62))}px sans-serif`; g.textAlign = 'center';
  const tag = (text: string, tx: number, ty: number, color = C.text) => {
    const tw = g.measureText(text).width + 10;
    g.fillStyle = 'rgba(15,12,9,0.7)'; g.fillRect(tx * s - tw / 2, ty * s - s * 0.6, tw, s * 0.85);
    g.fillStyle = color; g.fillText(text, tx * s, ty * s);
  };
  for (const k of ['wood', 'berries', 'sheep', 'gold', 'stone'] as const) {
    if (k === 'sheep' && !w.nodes.some((n) => n.kind === 'sheep')) continue;
    tag(`${labels[k]} ${counts[k]}`, LABEL_AT[k][0], LABEL_AT[k][1]);
  }
  for (const n of w.nodes) if (n.kind === 'boar') tag(n.state === 'dead' ? `${labels.boar} ${counts.boar}` : labels.boar, n.x, n.y - 1);
  if (counts.farm > 0 || w.blds.some((b) => b.kind === 'farm')) tag(`${labels.farm} ${counts.farm}`, TC.x + 6.5, TC.y - 3.2);
  const idle = idleVils(w).length;
  if (idle > 0) tag(`${labels.idle} ${idle}`, TC.x, TC.y + 5.2, C.idle);
}

function KeyCap({ b }: { b: Binding }) {
  return <kbd className="ml-2 rounded-[3px] border border-gold-700 px-1 font-mono text-[0.65rem] text-parchment-300">{bindingParts(b).join('+')}</kbd>;
}

/**
 * Simulador de economia da Idade das Trevas: cena vista de cima em que o jogador comanda como no jogo, pelos atalhos
 * (os mesmos do treino de hotkeys) e pelo mouse, até clicar a Idade Feudal. Mundo em lib/eco-world.ts.
 */
export function EcoScene({ bos }: { bos: SimBo[] }) {
  const t = useTranslations('ecoSim');
  const [w, setW] = useState(newWorld);
  const [running, setRunning] = useState(false);
  const [speed, setSpeed] = useState(1.7);
  const [sel, setSel] = useState<Sel>(null);
  const [menu, setMenu] = useState<Menu>('root');
  const [note, setNote] = useState<'noIdle' | 'cant' | null>(null);
  const [ping, setPing] = useState<Ping | null>(null);
  const [boId, setBoId] = useState(bos[0]?.id ?? '');
  const bestRaw = useSyncExternalStore(subscribe, read, () => '{}');
  const best = useMemo(() => parseBest(bestRaw), [bestRaw]);
  const [, setFrame] = useState(0);
  const canvas = useRef<HTMLCanvasElement>(null);
  const keysRaw = useSyncExternalStore(subscribeHotkeys, readHotkeys, () => '{}');
  const keys = useMemo(() => parseKeys(keysRaw), [keysRaw]);
  const labels = useMemo<Labels>(() => ({ wood: t('tasks.wood'), berries: t('tasks.berries'), sheep: t('tasks.sheep'), boar: t('tasks.boar'), farm: t('tasks.farm'), gold: t('tasks.gold'), stone: t('tasks.stone'), idle: t('tasks.idle') }), [t]);

  // laço de animação: avança o mundo e redesenha
  useEffect(() => {
    const el = canvas.current;
    const g = el?.getContext('2d');
    if (!el || !g) return;
    let raf = 0, last = performance.now(), shown = 0;
    const loop = (now: number) => {
      const dpr = window.devicePixelRatio || 1;
      const cssW = el.clientWidth;
      const s = cssW / MAP_W;
      if (el.width !== Math.round(cssW * dpr)) { el.width = Math.round(cssW * dpr); el.height = Math.round(s * MAP_H * dpr); }
      if (running) {
        let left = Math.min((now - last) / 1000, 0.25) * speed;
        while (left > 0 && w.clickedAt == null) { const dt = Math.min(0.1, left); tick(w, dt); left -= dt; }
        if (w.clickedAt != null) {
          const cur = parseBest(read());
          const key = String(w.vils.length);
          if (cur[key] == null || w.clickedAt < cur[key]) write({ ...cur, [key]: w.clickedAt });
          setRunning(false);
        }
      }
      last = now;
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      draw(g, w, s, now / 1000, sel, labels, ping, now);
      if (now - shown > 150) { shown = now; setFrame((n) => (n + 1) % 1e6); }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [w, running, speed, sel, labels, ping]);

  const selVil = sel && sel !== 'tc' ? w.vils.find((v) => v.id === sel.vil) ?? null : null;
  const done = w.clickedAt != null;
  /** Todo comando liga o relógio: como no jogo, a partida já está correndo. */
  const go = () => { if (!done) setRunning(true); };
  const fail = () => setNote('cant');
  const queueItem = (item: QueueItem) => { go(); if (enqueue(w, item)) setNote(null); else fail(); };
  const buildWith = (kind: Building) => { go(); if (selVil && orderBuild(w, selVil, kind)) { setNote(null); setSel(null); setMenu('root'); } else fail(); };
  const selectIdle = () => {
    go();
    const v = nextIdle(w);
    if (!v) { setNote('noIdle'); return; }
    setSel({ vil: v.id }); setMenu('root'); setNote(null);
  };
  const reset = () => { setPing(null); setW(newWorld()); setRunning(false); setSel(null); setMenu('root'); setNote(null); };

  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      if (e.metaKey || e.repeat || MODIFIER_CODES.has(e.code)) return;
      const el = e.target as HTMLElement | null;
      if (el && ['INPUT', 'SELECT', 'TEXTAREA'].includes(el.tagName)) return;
      if (e.code === 'Tab' || e.code === 'Enter' || /^F\d+$/.test(e.code)) return;
      e.preventDefault();
      if (e.code === 'Space') { if (!done) setRunning((r) => !r); return; }
      if (e.code === 'Escape') { if (menu !== 'root') setMenu('root'); else setSel(null); return; }
      if (done) return;
      const b: Binding = { code: e.code, ...(e.ctrlKey ? { ctrl: true } : {}), ...(e.shiftKey ? { shift: true } : {}), ...(e.altKey ? { alt: true } : {}) };
      const is = (id: ActionId) => sameBinding(b, bindOf(keys, id));
      if (sel === 'tc') {
        for (const [id, item] of TC_KEYS) if (is(id)) { queueItem(item); return; }
      } else if (selVil) {
        if (menu === 'root') {
          if (is('buildEco')) { setMenu('eco'); return; }
          if (is('buildMil')) { setMenu('mil'); return; }
        } else {
          for (const kind of menu === 'eco' ? ECO_MENU : MIL_MENU) if (is(kind as ActionId)) { buildWith(kind); return; }
        }
      }
      if (is('goTc')) { go(); setSel('tc'); setMenu('root'); return; }
      if (is('idleVil')) selectIdle();
    };
    window.addEventListener('keydown', on);
    return () => window.removeEventListener('keydown', on);
  });

  /** Clique na cena: esquerdo seleciona; direito (ou esquerdo num recurso, com algo selecionado) dá a ordem. */
  const onPointer = (e: React.MouseEvent<HTMLCanvasElement>, right: boolean) => {
    if (done) return;
    const r = e.currentTarget.getBoundingClientRect();
    const s = r.width / MAP_W;
    const x = (e.clientX - r.left) / s, y = (e.clientY - r.top) / s;
    const near = (px: number, py: number, d: number) => Math.hypot(px - x, py - y) <= d;
    const vil = w.vils.find((v) => near(v.x, v.y, 0.7));
    const node = w.nodes.find((n) => near(n.x, n.y, n.kind === 'boar' ? 1 : 0.8));
    const bld = w.blds.find((b) => Math.abs(b.x - x) <= b.size / 2 && Math.abs(b.y - y) <= b.size / 2);
    const onTc = Math.abs(TC.x - x) <= TC.size / 2 && Math.abs(TC.y - y) <= TC.size / 2;
    const target: { kind: Task; id?: number } | null = node ? { kind: node.kind, id: node.id } : bld?.kind === 'farm' && bld.done ? { kind: 'farm' } : null;
    go();
    if (!right && vil) { setSel({ vil: vil.id }); setMenu('root'); setNote(null); return; }
    if (selVil && (target || (bld && !bld.done))) {
      const ok = target ? assign(w, selVil, target.kind, target.id) : orderHelp(w, selVil, bld!.id);
      setPing({ x: node?.x ?? bld?.x ?? x, y: node?.y ?? bld?.y ?? y, at: performance.now(), ok });
      if (ok) { setNote(null); setSel(null); setMenu('root'); } else fail();
      return;
    }
    if (sel === 'tc' && target) {
      const at = { x: node?.x ?? bld?.x ?? x, y: node?.y ?? bld?.y ?? y };
      setRally(w, target.kind, at); setPing({ ...at, at: performance.now(), ok: true }); setNote(null);
      return;
    }
    if (!right) { if (onTc) { setSel('tc'); setMenu('root'); } else setSel(null); }
  };

  const counts = countsByTask(w);
  const vilsOn = (r: (typeof RES)[number]) => (Object.keys(counts) as Task[]).reduce((n, k) => (TASK_RES[k] === r ? n + counts[k] : n), 0);
  const vils = w.vils.length;
  const idle = idleVils(w).length;
  const head = w.queue[0];
  const housedNow = head === 'vil' && isHoused(w);
  const bo = bos.find((b) => b.id === boId) ?? null;
  const boIdx = bo ? bo.steps.reduce((idx, st, i) => (st.vils != null && st.vils <= vils ? i : idx), 0) : 0;
  const cmd = (key: string, label: string, cost: string, b: Binding | null, disabled: boolean, onClick: () => void, mark?: string) => (
    <button key={key} type="button" disabled={disabled} onClick={onClick}
      className="flex min-w-36 flex-col items-start rounded-[4px] border border-gold-700 px-3 py-2 text-left enabled:cursor-pointer enabled:hover:border-gold-400 disabled:opacity-45">
      <span className="text-sm text-parchment-50">{label}{b && <KeyCap b={b} />}{mark && <span className="ml-2 text-xs text-[#7fa865]">{mark}</span>}</span>
      <span className="text-xs text-parchment-400">{cost}</span>
    </button>
  );
  const buildCmd = (kind: Building) => cmd(kind, t(`buildings.${kind}`), t('woodCost', { n: BUILD[kind].wood }), bindOf(keys, kind as ActionId), !canBuild(w, kind),
    () => buildWith(kind), kind !== 'house' && kind !== 'farm' && has(w, kind) ? t('builtMark') : undefined);
  const jobName = (v: Vil) => (!v.job ? t('tasks.idle') : v.job.t === 'gather' ? t(`tasks.${v.job.kind}`) : v.job.t === 'lure' ? t('tasks.boar') : t('build.doing'));

  return (
    <div className="space-y-3">
      {/* barra de cima, como no jogo: recursos com aldeões em cada um, população, relógio */}
      <div className="panel p-4">
        <div className="relative z-[1] flex flex-wrap items-center gap-x-6 gap-y-2">
          <dl className="flex flex-wrap gap-x-5 gap-y-1 text-sm">
            {RES.map((r) => (
              <div key={r}>
                <dt className="text-[0.65rem] tracking-[0.12em] text-parchment-400 uppercase">{t(`res.${r}`)}</dt>
                <dd className="stat-num text-xl text-parchment-50 tabular-nums">{Math.floor(w.res[r])}</dd>
                <dd className={`text-[0.7rem] tabular-nums ${vilsOn(r) > 0 ? 'text-parchment-100' : 'text-parchment-400'}`}>{t('vils', { n: vilsOn(r) })}</dd>
              </div>
            ))}
            <div>
              <dt className="text-[0.65rem] tracking-[0.12em] text-parchment-400 uppercase">{t('pop')}</dt>
              <dd data-pop className={`stat-num text-xl tabular-nums ${isHoused(w) ? 'text-crimson-500' : 'text-parchment-50'}`}>{population(w)}/{popCap(w)}</dd>
              <dd className={`text-[0.7rem] ${idle > 0 ? 'text-crimson-500' : 'text-parchment-400'}`}>{t('map.idle', { n: idle })}</dd>
            </div>
          </dl>
          <span data-clock className="stat-num ml-auto text-3xl leading-none text-gold-300 tabular-nums">{mmss(w.t)}</span>
          <div className="flex items-center gap-1">
            <button type="button" disabled={done} onClick={() => setRunning((r) => !r)} className="btn btn-primary !py-1.5 !text-xs">
              {running ? <Pause className="h-4 w-4" aria-hidden /> : <Play className="h-4 w-4" aria-hidden />}{running ? t('pause') : w.t > 0 ? t('resume') : t('start')}
            </button>
            <button type="button" onClick={reset} className="btn btn-ghost !py-1.5 !text-xs"><RotateCcw className="h-4 w-4" aria-hidden />{t('reset')}</button>
            <select aria-label={t('speed')} value={String(speed)} onChange={(e) => setSpeed(Number(e.target.value))} className="input !w-auto !py-1 !text-sm">
              {SPEEDS.map((s) => <option key={s} value={String(s)}>{t(`speeds.${String(s).replace('.', '_')}`)}</option>)}
            </select>
          </div>
        </div>
        <ul className="relative z-[1] mt-2 flex flex-wrap gap-x-3 text-xs">
          <li className="text-parchment-400">{t('build.houses', { n: houses(w), farms: w.blds.filter((b) => b.kind === 'farm' && b.done).length })}</li>
          <li className="text-parchment-400">· {t('build.req', { have: Math.min(2, feudalBuildings(w)) })}</li>
          {FEUDAL_REQ.map((k) => {
            const doing = w.blds.some((b) => b.kind === k && !b.done);
            return <li key={k} className={has(w, k) ? 'text-[#7fa865]' : doing ? 'text-gold-300' : 'text-parchment-400'}>{has(w, k) ? '✓ ' : '– '}{t(`buildings.${k}`)}{doing && ` (${t('build.doing')})`}</li>;
          })}
        </ul>
      </div>

      <canvas ref={canvas} data-scene className="block w-full cursor-pointer rounded-[4px] border border-gold-700"
        style={{ aspectRatio: `${MAP_W} / ${MAP_H}` }}
        onClick={(e) => onPointer(e, false)} onContextMenu={(e) => { e.preventDefault(); onPointer(e, true); }} />

      {/* painel de baixo: comandos do que está selecionado */}
      <div className="panel p-4">
        <div className="relative z-[1] space-y-2">
          {done ? (
            <>
              <p className="kicker">{t('result.title')}</p>
              <p className="font-display text-2xl text-parchment-50">{t('result.click', { time: mmss(w.clickedAt ?? 0), vils })}</p>
              <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <Stat label={t('result.ideal')} value={mmss(idealClick(vils, w.loom))} note={t('result.idealNote')} />
                <Stat label={t('result.tcIdle')} value={t('secs', { n: Math.round(w.stats.tcIdle) })} note={t('result.housed', { n: Math.round(w.stats.housed) })} bad={w.stats.tcIdle >= 30} />
                <Stat label={t('result.idleVil')} value={t('secs', { n: Math.round(w.stats.idleVil) })} note={t('result.idleVilNote')} bad={w.stats.idleVil >= 60} />
                <Stat label={t('result.float')} value={`${Math.floor(w.res.f)} · ${Math.floor(w.res.w)}`} note={t('result.floatNote')} />
              </dl>
              {best[String(vils)] != null && <p className="text-sm text-parchment-300">{t('result.best', { vils, time: mmss(best[String(vils)]!) })}</p>}
              <button type="button" onClick={reset} className="btn btn-primary"><RotateCcw className="h-4 w-4" aria-hidden />{t('again')}</button>
            </>
          ) : (
            <>
              <p data-sel className="kicker">{sel === 'tc' ? t('tc.title') : selVil ? t('cmd.vil', { from: jobName(selVil) }) : t('cmd.none')}</p>
              {sel === 'tc' ? (
                <>
                  <p className={`text-sm ${head && !housedNow ? 'text-parchment-100' : w.t > 0 ? 'text-crimson-500' : 'text-parchment-300'}`}>
                    {head && !housedNow ? `${t(`queue.${head}`)} · ${t('secs', { n: Math.ceil((head === 'loom' ? LOOM_S : VIL_S) - w.progress) })} · ${t('cmd.queued', { n: w.queue.length })}` : housedNow ? t('tc.housed') : t('tc.stopped')}
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {cmd('vil', t('queue.vil'), t('foodCost', { n: VIL_COST }), bindOf(keys, 'villager'), !canQueue(w, 'vil'), () => queueItem('vil'))}
                    {cmd('loom', t('queue.loom'), w.loom ? t('doneMark') : t('goldCost', { n: LOOM_COST }), bindOf(keys, 'loom'), !canQueue(w, 'loom'), () => queueItem('loom'))}
                    {cmd('feudal', t('queue.feudal'), t('feudalCost', { n: FEUDAL_COST, have: Math.min(2, feudalBuildings(w)) }), bindOf(keys, 'ageUp'), !canQueue(w, 'feudal'), () => queueItem('feudal'))}
                    {cmd('cancel', t('tc.cancel'), t('cmd.queued', { n: w.queue.length }), null, w.queue.length === 0, () => { cancelLast(w); })}
                  </div>
                  <p className="text-xs text-parchment-400">{t('cmd.tcHint', { to: w.rally ? t(`tasks.${w.rally}`) : t('tasks.idle') })}</p>
                </>
              ) : selVil ? (
                <>
                  <div className="flex flex-wrap gap-2">
                    {menu === 'root' && cmd('eco', t('cmd.eco'), t('cmd.ecoNote'), bindOf(keys, 'buildEco'), false, () => setMenu('eco'))}
                    {menu === 'root' && cmd('mil', t('cmd.mil'), t('cmd.milNote'), bindOf(keys, 'buildMil'), false, () => setMenu('mil'))}
                    {menu === 'eco' && ECO_MENU.map(buildCmd)}
                    {menu === 'mil' && MIL_MENU.map(buildCmd)}
                    {menu !== 'root' && cmd('back', t('cmd.back'), '', { code: 'Escape' }, false, () => setMenu('root'))}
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
              {note && <p data-note className="text-sm text-crimson-500">{t(`notes.${note}`)}</p>}
            </>
          )}
        </div>
      </div>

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
                {bo.steps.map((st, i) => (
                  <li key={i} className={`flex gap-3 rounded-[3px] px-2 py-1 ${i === boIdx ? 'bg-gold-600/15 text-parchment-50' : i < boIdx ? 'text-parchment-400' : 'text-parchment-200'}`}>
                    <span className="stat-num w-10 flex-none text-right text-gold-300">{mmss(st.at)}</span>
                    <span>{st.text}</span>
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
