/**
 * Simulador de economia da Idade das Trevas (docs/TREINO.md §6, item 4). Sem mapa: relógio do jogo, Centro da Cidade,
 * recursos e a distribuição dos aldeões. Treina produção contínua de aldeões, casa na hora e pra onde vai cada um.
 * Motor puro: `step` avança o tempo e as ações devolvem um estado novo (ou o mesmo, se a ação não vale).
 *
 * Custos e tempos são os do jogo. As taxas de coleta são as do jogo multiplicadas por um fator de caminhada, que é uma
 * aproximação minha: no jogo ela depende de onde ficam o recurso e o ponto de entrega. Simplificações: ovelhas já estão
 * no Centro, javali vem com "atrair" (35 s) sem risco, não há cervo, peixe nem batedor, e a fazenda não acaba.
 */
export const TASKS = ['sheep', 'boar', 'berries', 'farm', 'wood', 'gold', 'stone'] as const;
export type Task = (typeof TASKS)[number];
export type Place = Task | 'idle';
export const BUILDINGS = ['house', 'lumberCamp', 'mill', 'miningCamp', 'barracks', 'farm'] as const;
export type Building = (typeof BUILDINGS)[number];
export type QueueItem = 'vil' | 'loom' | 'feudal';
export type Job = { kind: Building | 'lure'; left: number; total: number; back: Place };
export type Res = { f: number; w: number; g: number; s: number };
export type Alert = 'outSheep' | 'outBoar' | 'outBerries';
const OUT_ALERT = { sheep: 'outSheep', boar: 'outBoar', berries: 'outBerries' } as const;

export type Sim = {
  t: number;
  res: Res;
  pools: { sheep: number; boar: number; berries: number };
  boarsLeft: number;
  vils: Record<Place, number>;
  jobs: Job[];
  houses: number;
  farms: number;
  built: { lumberCamp: boolean; mill: boolean; miningCamp: boolean; barracks: boolean };
  queue: QueueItem[];
  progress: number;
  loom: boolean;
  rally: Place;
  /** Segundos de jogo: Centro sem produzir, Centro travado por falta de casa (incluso no parado) e soma de aldeões ociosos. */
  stats: { tcIdle: number; housed: number; idleVil: number };
  /** Momento do clique da Idade Feudal: a simulação termina aqui. */
  clickedAt: number | null;
  alert: { key: Alert; t: number } | null;
};

export const VIL_COST = 50;
export const VIL_S = 25;
export const LOOM_COST = 50;
export const LOOM_S = 25;
export const FEUDAL_COST = 500;
export const BOAR_FOOD = 340;
export const LURE_S = 35;
export const QUEUE_MAX = 15;
export const HOUSE_POP = 5;
export const BUILD: Record<Building, { wood: number; s: number }> = {
  house: { wood: 25, s: 25 },
  lumberCamp: { wood: 100, s: 35 },
  mill: { wood: 100, s: 35 },
  miningCamp: { wood: 100, s: 35 },
  barracks: { wood: 175, s: 50 },
  farm: { wood: 60, s: 15 },
};
/** Taxas do jogo (recurso por segundo por aldeão, sem melhorias). */
const BASE: Record<Task, number> = { sheep: 0.33, boar: 0.41, berries: 0.31, farm: 0.32, wood: 0.39, gold: 0.38, stone: 0.36 };
/** Fator de caminhada com ponto de entrega perto, e sem o edifício de entrega (anda até o Centro). */
const WALK = 0.9;
const NO_CAMP: Partial<Record<Task, number>> = { berries: 0.55, wood: 0.6, gold: 0.35, stone: 0.35 };

export const newSim = (): Sim => ({
  t: 0,
  res: { f: 200, w: 200, g: 100, s: 200 },
  pools: { sheep: 800, boar: 0, berries: 750 },
  boarsLeft: 2,
  vils: { sheep: 0, boar: 0, berries: 0, farm: 0, wood: 0, gold: 0, stone: 0, idle: 3 },
  jobs: [],
  houses: 0,
  farms: 0,
  built: { lumberCamp: false, mill: false, miningCamp: false, barracks: false },
  queue: [],
  progress: 0,
  loom: false,
  rally: 'idle',
  stats: { tcIdle: 0, housed: 0, idleVil: 0 },
  clickedAt: null,
  alert: null,
});

export const villagers = (s: Sim) => TASKS.reduce((n, k) => n + s.vils[k], 0) + s.vils.idle + s.jobs.length;
/** População: aldeões + o batedor inicial. */
export const population = (s: Sim) => villagers(s) + 1;
export const popCap = (s: Sim) => HOUSE_POP + HOUSE_POP * s.houses;
export const housed = (s: Sim) => population(s) >= popCap(s);
export const feudalBuildings = (s: Sim) => Object.values(s.built).filter(Boolean).length;

/** Coleta por segundo de UM aldeão na tarefa, no estado atual. */
export function rateOf(s: Sim, task: Task): number {
  const camp = task === 'wood' ? s.built.lumberCamp : task === 'berries' ? s.built.mill : task === 'gold' || task === 'stone' ? s.built.miningCamp : true;
  return BASE[task] * (camp ? WALK : NO_CAMP[task] ?? WALK);
}

const isPool = (p: Place): p is 'sheep' | 'boar' | 'berries' => p === 'sheep' || p === 'boar' || p === 'berries';
/** O aldeão pode ir pra lá agora? (recurso que acabou e fazenda sem vaga não aceitam) */
export function accepts(s: Sim, to: Place): boolean {
  if (isPool(to)) return s.pools[to] > 0;
  if (to === 'farm') return s.farms > s.vils.farm;
  return true;
}
const place = (s: Sim, to: Place): Place => (accepts(s, to) ? to : 'idle');

/** Avança `dt` segundos de jogo (use passos de até 0,25 s). */
export function step(prev: Sim, dt: number): Sim {
  if (prev.clickedAt != null) return prev;
  const s: Sim = { ...prev, res: { ...prev.res }, pools: { ...prev.pools }, vils: { ...prev.vils }, stats: { ...prev.stats }, built: { ...prev.built } };

  // coleta
  for (const task of TASKS) {
    const n = s.vils[task];
    if (n === 0) continue;
    let got = n * rateOf(s, task) * dt;
    if (isPool(task)) {
      got = Math.min(got, s.pools[task]);
      s.pools[task] -= got;
      if (s.pools[task] <= 0.0001) { s.pools[task] = 0; s.vils.idle += n; s.vils[task] = 0; s.alert = { key: OUT_ALERT[task], t: s.t }; }
    }
    if (task === 'wood') s.res.w += got; else if (task === 'gold') s.res.g += got; else if (task === 'stone') s.res.s += got; else s.res.f += got;
  }

  // construções e javali
  if (s.jobs.length > 0) {
    const left: Job[] = [];
    for (const j of s.jobs) {
      const rest = j.left - dt;
      if (rest > 0) { left.push({ ...j, left: rest }); continue; }
      let back = j.back;
      if (j.kind === 'house') s.houses += 1;
      else if (j.kind === 'farm') { s.farms += 1; back = 'farm'; }
      else if (j.kind === 'lure') { s.pools.boar += BOAR_FOOD; back = 'boar'; }
      else s.built[j.kind] = true;
      s.vils[place(s, back)] += 1;
    }
    s.jobs = left;
  }

  // Centro da Cidade
  const head = s.queue[0];
  if (head === 'feudal') { s.clickedAt = s.t; return s; }
  if (!head) s.stats.tcIdle += dt;
  else if (head === 'vil' && housed(s)) { s.stats.tcIdle += dt; s.stats.housed += dt; }
  else {
    s.progress += dt;
    if (s.progress >= (head === 'vil' ? VIL_S : LOOM_S)) {
      if (head === 'vil') s.vils[place(s, s.rally)] += 1; else s.loom = true;
      s.queue = s.queue.slice(1);
      s.progress = 0;
    }
  }

  s.stats.idleVil += s.vils.idle * dt;
  s.t += dt;
  return s;
}

export function canQueue(s: Sim, item: QueueItem): boolean {
  if (s.clickedAt != null || s.queue.length >= QUEUE_MAX || s.queue.includes('feudal')) return false;
  if (item === 'vil') return s.res.f >= VIL_COST;
  if (item === 'loom') return !s.loom && !s.queue.includes('loom') && s.res.g >= LOOM_COST;
  return s.res.f >= FEUDAL_COST && feudalBuildings(s) >= 2;
}
/** Põe na fila do Centro; o custo sai na hora, como no jogo. */
export function enqueue(s: Sim, item: QueueItem): Sim {
  if (!canQueue(s, item)) return s;
  const res = { ...s.res };
  if (item === 'vil') res.f -= VIL_COST; else if (item === 'loom') res.g -= LOOM_COST; else res.f -= FEUDAL_COST;
  return { ...s, res, queue: [...s.queue, item] };
}
/** Tira o último da fila e devolve o custo. */
export function cancelLast(s: Sim): Sim {
  const item = s.queue[s.queue.length - 1];
  if (!item || s.clickedAt != null) return s;
  const res = { ...s.res };
  if (item === 'vil') res.f += VIL_COST; else if (item === 'loom') res.g += LOOM_COST; else res.f += FEUDAL_COST;
  return { ...s, res, queue: s.queue.slice(0, -1), progress: s.queue.length === 1 ? 0 : s.progress };
}

/** Move um aldeão de uma tarefa pra outra. */
export function move(s: Sim, from: Place, to: Place): Sim {
  if (from === to || s.vils[from] <= 0 || !accepts(s, to) || s.clickedAt != null) return s;
  return { ...s, vils: { ...s.vils, [from]: s.vils[from] - 1, [to]: s.vils[to] + 1 } };
}

/** Quem constrói: um ocioso; sem ocioso, sai da madeira, depois das ovelhas, depois do maior grupo. */
function pickWorker(s: Sim): Place | null {
  if (s.vils.idle > 0) return 'idle';
  if (s.vils.wood > 0) return 'wood';
  if (s.vils.sheep > 0) return 'sheep';
  let best: Place | null = null;
  for (const k of TASKS) if (s.vils[k] > 0 && (best == null || s.vils[k] > s.vils[best])) best = k;
  return best;
}
export function canBuild(s: Sim, kind: Building): boolean {
  if (s.clickedAt != null || s.res.w < BUILD[kind].wood || pickWorker(s) == null) return false;
  if (kind === 'house' || kind === 'farm') return true;
  return !s.built[kind] && !s.jobs.some((j) => j.kind === kind);
}
/** `worker`: de onde sai o aldeão (o selecionado); sem ele, vale a ordem de `pickWorker`. */
export function build(s: Sim, kind: Building, worker?: Place): Sim {
  const from = !canBuild(s, kind) ? null : worker && s.vils[worker] > 0 ? worker : pickWorker(s);
  if (!from) return s;
  const job: Job = { kind, left: BUILD[kind].s, total: BUILD[kind].s, back: from };
  return { ...s, res: { ...s.res, w: s.res.w - BUILD[kind].wood }, vils: { ...s.vils, [from]: s.vils[from] - 1 }, jobs: [...s.jobs, job] };
}
export const canLure = (s: Sim) => s.clickedAt == null && s.boarsLeft > 0 && pickWorker(s) != null;
/** Um aldeão vai buscar o javali; quando chega, a comida entra e ele fica no javali. */
export function lure(s: Sim, worker?: Place): Sim {
  const from = !canLure(s) ? null : worker && s.vils[worker] > 0 ? worker : pickWorker(s);
  if (!from) return s;
  return { ...s, boarsLeft: s.boarsLeft - 1, vils: { ...s.vils, [from]: s.vils[from] - 1 }, jobs: [...s.jobs, { kind: 'lure', left: LURE_S, total: LURE_S, back: 'boar' }] };
}
export const setRally = (s: Sim, rally: Place): Sim => ({ ...s, rally });

/** Clique mais cedo possível com `vils` aldeões: Centro sem parar um segundo, com ou sem Tear. */
export const idealClick = (vils: number, loom: boolean) => Math.max(0, vils - 3) * VIL_S + (loom ? LOOM_S : 0);
