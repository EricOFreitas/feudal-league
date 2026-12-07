/**
 * Mundo do simulador de economia com cena (protótipo): aldeões são objetos que andam até o recurso, coletam, carregam
 * e entregam, então a caminhada conta de verdade. Vista de cima, em tiles. Estado mutável: `tick` altera o mundo.
 *
 * Custos, tempos, taxas de coleta, carga (10) e velocidade do aldeão (0,8 tile/s) são os do jogo. Simplificações:
 * andar em linha reta (sem desvio), edifício cai num lugar fixo (sem escolher onde), javali não fere, sem cervo/peixe.
 */
import { BOAR_FOOD, BUILD, FEUDAL_COST, HOUSE_POP, LOOM_COST, LOOM_S, QUEUE_MAX, VIL_COST, VIL_S, type Building, type QueueItem, type Task } from './eco-sim';

export const MAP_W = 44;
export const MAP_H = 30;
export const TC = { x: 22, y: 14, size: 4 };
const SPEED = 0.8;
const BOAR_SPEED = 0.95;
const CARRY = 10;
const RATE: Record<Task, number> = { sheep: 0.33, boar: 0.41, berries: 0.31, farm: 0.32, wood: 0.39, gold: 0.38, stone: 0.36 };

export type NodeKind = Exclude<Task, 'farm'>;
export type ResNode = { id: number; kind: NodeKind; x: number; y: number; amount: number; max: number; state?: 'wild' | 'chase' | 'dead' };
export type Bld = { id: number; kind: Building; x: number; y: number; size: number; progress: number; total: number; done: boolean };
export type Job = { t: 'gather'; kind: Task; farm?: number } | { t: 'build'; b: number } | { t: 'lure'; boar: number };
export type Vil = { id: number; x: number; y: number; job: Job | null; phase: 'go' | 'work' | 'return' | 'wait'; carry: number; carryKind: Task | null; node: number | null; face: number; moving: boolean };
export type World = {
  t: number;
  res: { f: number; w: number; g: number; s: number };
  vils: Vil[];
  nodes: ResNode[];
  blds: Bld[];
  queue: QueueItem[];
  progress: number;
  loom: boolean;
  rally: Task | null;
  /** Onde o jogador clicou pra marcar o destino dos novos aldeões (só pra desenhar a bandeira). */
  rallyAt: { x: number; y: number } | null;
  stats: { tcIdle: number; housed: number; idleVil: number };
  clickedAt: number | null;
  nextId: number;
  idleCursor: number;
};

const SIZE: Record<Building, number> = { house: 2, lumberCamp: 2, mill: 2, miningCamp: 2, barracks: 3, farm: 3 };
const SLOTS: Record<Building, [number, number][]> = {
  house: [[15, 5], [17.5, 5], [20, 5], [22.5, 5], [25, 5], [27.5, 5], [15, 7.5], [17.5, 7.5], [25, 7.5], [27.5, 7.5], [13, 12], [13, 14.5]],
  lumberCamp: [[10.5, 8]],
  mill: [[31, 9.5]],
  miningCamp: [[32.5, 21]],
  barracks: [[14, 22]],
  farm: [[26.5, 12.8], [26.5, 16.2], [22, 19.6], [25.5, 19.6], [17.5, 11.8], [30, 14.5], [29, 19.6], [22, 23]],
};
const RES_OF = (k: Task) => (k === 'wood' ? 'w' : k === 'gold' ? 'g' : k === 'stone' ? 's' : 'f') as 'f' | 'w' | 'g' | 's';
const DROP: Record<'f' | 'w' | 'g' | 's', Building> = { f: 'mill', w: 'lumberCamp', g: 'miningCamp', s: 'miningCamp' };
const AFTER: Partial<Record<Building, Task>> = { lumberCamp: 'wood', mill: 'berries', miningCamp: 'gold', farm: 'farm' };

export function newWorld(): World {
  let id = 1;
  const nodes: ResNode[] = [];
  const add = (kind: NodeKind, x: number, y: number, amount: number, state?: ResNode['state']) => nodes.push({ id: id++, kind, x, y, amount, max: amount, state });
  // bosque: fileiras desencontradas
  for (let y = 3; y <= 12; y++) for (let x = 3; x <= 8; x++) add('wood', x + (y % 2 ? 0.35 : 0), y, 100);
  for (const [x, y] of [[33, 7], [34.2, 6.6], [35.3, 7.2], [33.4, 8.2], [34.6, 8.1], [35.8, 8.4]] as const) add('berries', x, y, 125);
  for (const [x, y] of [[18.2, 16.6], [19.3, 17.4], [17.4, 17.6], [18.6, 18.4], [16.6, 16.8], [19.8, 18.6], [17.2, 18.8], [16.2, 18]] as const) add('sheep', x, y, 100);
  add('boar', 40, 12, BOAR_FOOD, 'wild');
  add('boar', 4.5, 18.5, BOAR_FOOD, 'wild');
  for (const [x, y] of [[34.5, 22.6], [35.6, 22.2], [36.5, 23], [35.2, 23.6], [36.4, 24]] as const) add('gold', x, y, 800);
  for (const [x, y] of [[7, 23.4], [8.1, 23], [8.9, 23.9], [7.7, 24.4]] as const) add('stone', x, y, 350);
  const vil = (x: number, y: number): Vil => ({ id: id++, x, y, job: null, phase: 'go', carry: 0, carryKind: null, node: null, face: 0, moving: false });
  return {
    t: 0, res: { f: 200, w: 200, g: 100, s: 200 }, vils: [vil(20.8, 17.2), vil(22, 17.6), vil(23.2, 17.2)], nodes, blds: [], queue: [], progress: 0, loom: false, rally: null, rallyAt: null,
    stats: { tcIdle: 0, housed: 0, idleVil: 0 }, clickedAt: null, nextId: id, idleCursor: 0,
  };
}

export const population = (w: World) => w.vils.length + 1;
export const houses = (w: World) => w.blds.filter((b) => b.kind === 'house' && b.done).length;
export const popCap = (w: World) => HOUSE_POP + HOUSE_POP * houses(w);
export const isHoused = (w: World) => population(w) >= popCap(w);
export const has = (w: World, kind: Building) => w.blds.some((b) => b.kind === kind && b.done);
export const FEUDAL_REQ = ['lumberCamp', 'mill', 'miningCamp', 'barracks'] as const;
export const feudalBuildings = (w: World) => FEUDAL_REQ.filter((k) => has(w, k)).length;
export const idleVils = (w: World) => w.vils.filter((v) => !v.job);
/** Aldeões por tarefa (quem está indo atrair conta no javali). */
export function countsByTask(w: World): Record<Task, number> {
  const c: Record<Task, number> = { sheep: 0, boar: 0, berries: 0, farm: 0, wood: 0, gold: 0, stone: 0 };
  for (const v of w.vils) { if (v.job?.t === 'gather') c[v.job.kind] += 1; else if (v.job?.t === 'lure') c.boar += 1; }
  return c;
}
export const remaining = (w: World, kind: NodeKind) => w.nodes.reduce((n, x) => (x.kind === kind && (kind !== 'boar' || x.state === 'dead') ? n + x.amount : n), 0);
export const wildBoars = (w: World) => w.nodes.filter((n) => n.kind === 'boar' && n.state === 'wild').length;

const dist = (ax: number, ay: number, bx: number, by: number) => Math.hypot(ax - bx, ay - by);
/** Anda em direção ao ponto; devolve true quando chegou a `reach` dele. */
function moveTo(v: { x: number; y: number; face?: number; moving?: boolean }, tx: number, ty: number, reach: number, dt: number, speed = SPEED): boolean {
  const d = dist(v.x, v.y, tx, ty);
  if (d <= reach + 1e-6) return true;
  const stepLen = Math.min(speed * dt, d - reach);
  v.x += ((tx - v.x) / d) * stepLen;
  v.y += ((ty - v.y) / d) * stepLen;
  v.face = Math.atan2(ty - v.y, tx - v.x);
  v.moving = true;
  return d - stepLen <= reach + 1e-6;
}
const usable = (n: ResNode) => n.amount > 0 && (n.kind !== 'boar' || n.state === 'dead');
function pickNode(w: World, v: Vil, kind: NodeKind): ResNode | null {
  let best: ResNode | null = null;
  let bestScore = Infinity;
  for (const n of w.nodes) {
    if (n.kind !== kind || !usable(n)) continue;
    // ovelha: todos na que já está sendo comida
    const score = dist(v.x, v.y, n.x, n.y) + (kind === 'sheep' ? (n.amount < n.max ? -100 : 0) : 0);
    if (score < bestScore) { best = n; bestScore = score; }
  }
  return best;
}
const farmFree = (w: World, id: number, me: number) => !w.vils.some((v) => v.id !== me && v.job?.t === 'gather' && v.job.farm === id);
function dropSite(w: World, v: Vil, kind: Task): { x: number; y: number; reach: number } {
  let best = { x: TC.x, y: TC.y, reach: TC.size / 2 + 0.4 };
  let bestD = dist(v.x, v.y, TC.x, TC.y) - best.reach;
  for (const b of w.blds) {
    if (!b.done || b.kind !== DROP[RES_OF(kind)]) continue;
    const d = dist(v.x, v.y, b.x, b.y) - (b.size / 2 + 0.4);
    if (d < bestD) { best = { x: b.x, y: b.y, reach: b.size / 2 + 0.4 }; bestD = d; }
  }
  return best;
}

/** Manda o aldeão coletar. No javali vivo, ele vai atrair. Devolve false se não há o que coletar. */
export function assign(w: World, v: Vil, kind: Task, nodeId?: number): boolean {
  if (kind === 'farm') {
    const farm = w.blds.find((b) => b.kind === 'farm' && b.done && farmFree(w, b.id, v.id));
    if (!farm) return false;
    setJob(v, { t: 'gather', kind, farm: farm.id });
    return true;
  }
  if (kind === 'boar' && !w.nodes.some((n) => n.kind === 'boar' && usable(n))) {
    const boar = w.nodes.find((n) => n.kind === 'boar' && n.state === 'wild' && (nodeId == null || n.id === nodeId)) ?? w.nodes.find((n) => n.kind === 'boar' && n.state === 'wild');
    if (!boar) return w.nodes.some((n) => n.kind === 'boar' && n.state === 'chase') ? (setJob(v, { t: 'gather', kind }), true) : false;
    setJob(v, { t: 'lure', boar: boar.id });
    return true;
  }
  if (kind !== 'boar' && !w.nodes.some((n) => n.kind === kind && usable(n))) return false;
  setJob(v, { t: 'gather', kind });
  const wantNode = nodeId != null ? w.nodes.find((n) => n.id === nodeId && n.kind === kind && usable(n)) : null;
  v.node = wantNode?.id ?? null;
  return true;
}
function setJob(v: Vil, job: Job | null) {
  const kind = job?.t === 'gather' ? job.kind : null;
  if (v.carryKind && kind && RES_OF(kind) !== RES_OF(v.carryKind)) { v.carry = 0; v.carryKind = null; }
  v.job = job; v.phase = 'go'; v.node = null;
}
export const stop = (v: Vil) => setJob(v, null);

export function canQueue(w: World, item: QueueItem): boolean {
  if (w.clickedAt != null || w.queue.length >= QUEUE_MAX || w.queue.includes('feudal')) return false;
  if (item === 'vil') return w.res.f >= VIL_COST;
  if (item === 'loom') return !w.loom && !w.queue.includes('loom') && w.res.g >= LOOM_COST;
  return w.res.f >= FEUDAL_COST && feudalBuildings(w) >= 2;
}
export function enqueue(w: World, item: QueueItem): boolean {
  if (!canQueue(w, item)) return false;
  if (item === 'vil') w.res.f -= VIL_COST; else if (item === 'loom') w.res.g -= LOOM_COST; else w.res.f -= FEUDAL_COST;
  w.queue.push(item);
  return true;
}
export function cancelLast(w: World): boolean {
  const item = w.queue.pop();
  if (!item) return false;
  if (item === 'vil') w.res.f += VIL_COST; else if (item === 'loom') w.res.g += LOOM_COST; else w.res.f += FEUDAL_COST;
  if (w.queue.length === 0) w.progress = 0;
  return true;
}
export function canBuild(w: World, kind: Building): boolean {
  if (w.clickedAt != null || w.res.w < BUILD[kind].wood) return false;
  return w.blds.filter((b) => b.kind === kind).length < SLOTS[kind].length;
}
/** O aldeão põe a fundação no próximo lugar livre e vai construir. */
export function orderBuild(w: World, v: Vil, kind: Building): boolean {
  if (!canBuild(w, kind)) return false;
  const slot = SLOTS[kind][w.blds.filter((b) => b.kind === kind).length]!;
  w.res.w -= BUILD[kind].wood;
  const b: Bld = { id: w.nextId++, kind, x: slot[0], y: slot[1], size: SIZE[kind], progress: 0, total: BUILD[kind].s, done: false };
  w.blds.push(b);
  setJob(v, { t: 'build', b: b.id });
  return true;
}
/** Ajuda numa obra em andamento. */
export function orderHelp(w: World, v: Vil, bldId: number): boolean {
  const b = w.blds.find((x) => x.id === bldId && !x.done);
  if (!b) return false;
  setJob(v, { t: 'build', b: b.id });
  return true;
}

function tickVil(w: World, v: Vil, dt: number) {
  v.moving = false;
  const job = v.job;
  if (!job) return;
  if (job.t === 'build') {
    const b = w.blds.find((x) => x.id === job.b);
    if (!b || b.done) {
      const next = b ? AFTER[b.kind] : undefined;
      if (!next || !(next === 'farm' && b ? (farmFree(w, b.id, v.id) && (setJob(v, { t: 'gather', kind: 'farm', farm: b.id }), true)) : assign(w, v, next))) setJob(v, null);
      return;
    }
    if (v.phase === 'go') { if (moveTo(v, b.x, b.y, b.size / 2 + 0.3, dt)) v.phase = 'work'; return; }
    b.progress += dt;
    if (b.progress >= b.total) b.done = true;
    return;
  }
  if (job.t === 'lure') {
    const boar = w.nodes.find((n) => n.id === job.boar);
    if (!boar) { setJob(v, null); return; }
    if (v.phase === 'go') { if (moveTo(v, boar.x, boar.y, 2.5, dt)) { boar.state = 'chase'; v.phase = 'return'; } return; }
    if (v.phase === 'return') { if (moveTo(v, TC.x + 2.2, TC.y + 2.6, 0.2, dt)) v.phase = 'wait'; return; }
    if (boar.state === 'dead') setJob(v, { t: 'gather', kind: 'boar' });
    return;
  }
  const kind = job.kind;
  if (v.phase === 'return') {
    const d = dropSite(w, v, v.carryKind ?? kind);
    if (moveTo(v, d.x, d.y, d.reach, dt)) { w.res[RES_OF(v.carryKind ?? kind)] += v.carry; v.carry = 0; v.carryKind = null; v.phase = 'go'; }
    return;
  }
  if (kind === 'farm') {
    const farm = w.blds.find((b) => b.id === job.farm && b.done);
    if (!farm) { if (!assign(w, v, 'farm')) setJob(v, null); return; }
    if (v.phase === 'go') { if (moveTo(v, farm.x + 0.5, farm.y + 0.3, 0.3, dt)) v.phase = 'work'; return; }
    v.carry += RATE.farm * dt; v.carryKind = 'farm';
    if (v.carry >= CARRY) v.phase = 'return';
    return;
  }
  let node = v.node != null ? w.nodes.find((n) => n.id === v.node && usable(n)) ?? null : null;
  if (!node) {
    node = pickNode(w, v, kind);
    v.node = node?.id ?? null;
    if (!node) {
      if (kind === 'boar' && w.nodes.some((n) => n.kind === 'boar' && n.state === 'chase')) { moveTo(v, TC.x + 2.2, TC.y + 2.6, 0.6, dt); return; }
      if (v.carry > 0) v.phase = 'return'; else setJob(v, null);
      return;
    }
    v.phase = 'go';
  }
  if (v.phase === 'go') { if (moveTo(v, node.x, node.y, 0.75, dt)) v.phase = 'work'; return; }
  const take = Math.min(RATE[kind] * dt, node.amount, CARRY - v.carry);
  v.carry += take; v.carryKind = kind; node.amount -= take;
  if (node.amount <= 1e-6) { w.nodes = w.nodes.filter((n) => n !== node); v.node = null; if (v.carry < CARRY) v.phase = 'go'; }
  if (v.carry >= CARRY - 1e-6) v.phase = 'return';
}

/** Avança `dt` segundos de jogo (passos de até 0,1 s). */
export function tick(w: World, dt: number) {
  if (w.clickedAt != null) return;
  for (const v of w.vils) tickVil(w, v, dt);
  for (const n of w.nodes) {
    if (n.kind === 'boar' && n.state === 'chase' && moveTo(n, TC.x + 3.4, TC.y + 3.2, 0.2, dt, BOAR_SPEED)) n.state = 'dead';
  }
  const head = w.queue[0];
  if (head === 'feudal') { w.clickedAt = w.t; return; }
  if (!head) w.stats.tcIdle += dt;
  else if (head === 'vil' && isHoused(w)) { w.stats.tcIdle += dt; w.stats.housed += dt; }
  else {
    w.progress += dt;
    if (w.progress >= (head === 'vil' ? VIL_S : LOOM_S)) {
      if (head === 'vil') {
        const n = w.vils.length;
        const v: Vil = { id: w.nextId++, x: TC.x - 1.5 + (n % 4), y: TC.y + TC.size / 2 + 0.6 + ((n >> 2) % 2) * 0.7, job: null, phase: 'go', carry: 0, carryKind: null, node: null, face: Math.PI / 2, moving: false };
        w.vils.push(v);
        if (w.rally) assign(w, v, w.rally);
      } else w.loom = true;
      w.queue.shift();
      w.progress = 0;
    }
  }
  w.stats.idleVil += idleVils(w).length * dt;
  w.t += dt;
}

/** Próximo aldeão ocioso (o atalho passa por todos, um por vez). */
export function nextIdle(w: World): Vil | null {
  const idle = idleVils(w);
  if (idle.length === 0) return null;
  w.idleCursor = (w.idleCursor + 1) % idle.length;
  return idle[w.idleCursor]!;
}
export function setRally(w: World, kind: Task | null, at: { x: number; y: number } | null = null) { w.rally = kind; w.rallyAt = at; }
