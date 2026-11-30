/**
 * Treino, etapa T3 (docs/TREINO.md): foco de treino = o número que mais ficou atrás da divisão nas últimas partidas.
 * Uma coisa por vez. Calculado ao vivo a partir de match_metrics, então muda sozinho a cada partida lida.
 *
 * Regra: nas últimas FOCUS_MATCHES partidas lidas em mapa aberto ou fechado (map-kind.ts; as de fora não contam), pra
 * cada métrica conta em quantas o jogador ficou pior que a mediana da divisão NO TIPO DE MAPA DAQUELA PARTIDA. Vence a
 * métrica pior na maioria das partidas; empate decide a ordem de treino (FOCUS_PRIORITY). Se nada ficou atrás da própria
 * divisão, compara com a divisão acima. Se também não, o jogador está "à frente".
 */
import { membershipsOf } from './leagues';
import { BENCHMARK_SHOW_SAMPLES, LOWER_IS_BETTER, divisionAbove, kindBenchmarks, playerMetricRows, type DivisionBenchmark, type KindBenchmarks, type MetricKey, type MetricNumbers } from './metrics';
import { MAP_KINDS, type MapKind } from './map-kind';

/** Últimas partidas lidas que entram na conta, e quantas comparáveis a métrica precisa ter. */
export const FOCUS_MATCHES = 5;
export const FOCUS_MIN_MATCHES = 3;
/** Desempate = ordem de treino: Centro parado e aldeões aos 10 são o que mais separa divisões; APM por último (consequência, não causa). */
export const FOCUS_PRIORITY: MetricKey[] = ['tcIdleS', 'vils10', 'feudalS', 'vils15', 'castleS', 'vils20', 'firstMilitaryS', 'imperialS', 'apm'];
/** Quantas linhas buscar pra achar FOCUS_MATCHES em mapa aberto ou fechado. */
const FOCUS_LOOKBACK = 30;

/** Por tipo de mapa presente nas partidas comparadas: mediana do jogador, mediana da divisão de referência e quantas partidas. */
export type FocusByKind = Partial<Record<MapKind, { mine: number; target: number; n: number }>>;

export type TrainingFocus =
  /** a métrica a treinar, pior que a referência em `worse` de `total` partidas comparáveis */
  | { kind: 'focus'; key: MetricKey; worse: number; total: number; byKind: FocusByKind; level: 'division' | 'above' }
  /** na mediana ou melhor em tudo; checkedAbove = também comparado com a divisão de cima */
  | { kind: 'ahead'; total: number; checkedAbove: boolean }
  /** menos de FOCUS_MIN_MATCHES partidas lidas em mapa aberto ou fechado */
  | { kind: 'few'; total: number }
  /** divisão sem amostras suficientes pra comparar */
  | { kind: 'noBench'; total: number };

export type FocusRow = MetricNumbers & { mapKind: MapKind };

const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid]! : (s[mid - 1]! + s[mid]!) / 2;
};
const usable = (b: DivisionBenchmark | null | undefined): b is DivisionBenchmark => b != null && b.samples >= BENCHMARK_SHOW_SAMPLES;

function against(rows: FocusRow[], refOf: (k: MapKind) => DivisionBenchmark | null, level: 'division' | 'above'): TrainingFocus | null {
  let best: Extract<TrainingFocus, { kind: 'focus' }> | null = null;
  for (const key of FOCUS_PRIORITY) {
    // null = não comparável (não chegou à era, partida curta, divisão sem a métrica nesse tipo de mapa)
    const cmp = rows.flatMap((r) => {
      const target = refOf(r.mapKind)?.metrics[key]?.p50;
      const v = r[key];
      return v != null && target != null ? [{ v, target, mapKind: r.mapKind }] : [];
    });
    if (cmp.length < FOCUS_MIN_MATCHES) continue;
    const worse = cmp.filter((c) => (LOWER_IS_BETTER[key] ? c.v > c.target : c.v < c.target)).length;
    if (worse * 2 <= cmp.length) continue;  // precisa ser pior na maioria
    // maior proporção vence; empate fica com quem veio antes na prioridade (o primeiro achado)
    if (best && worse / cmp.length <= best.worse / best.total) continue;
    const byKind: FocusByKind = {};
    for (const k of MAP_KINDS) {
      const of = cmp.filter((c) => c.mapKind === k);
      if (of.length > 0) byKind[k] = { mine: median(of.map((c) => c.v)), target: of[0]!.target, n: of.length };
    }
    best = { kind: 'focus', key, worse, total: cmp.length, byKind, level };
  }
  return best;
}

/** Escolhe o foco a partir das linhas já carregadas (puro; testável). */
export function pickFocus(rows: FocusRow[], bench: KindBenchmarks | null): TrainingFocus {
  if (rows.length < FOCUS_MIN_MATCHES) return { kind: 'few', total: rows.length };
  const own = rows.filter((r) => usable(bench?.[r.mapKind].division));
  if (own.length < FOCUS_MIN_MATCHES) return { kind: 'noBench', total: rows.length };
  const mine = against(own, (k) => bench![k].division, 'division');
  if (mine) return mine;
  const up = rows.filter((r) => usable(bench?.[r.mapKind].above));
  const aboveOk = up.length >= FOCUS_MIN_MATCHES;
  const fromAbove = aboveOk ? against(up, (k) => bench![k].above, 'above') : null;
  return fromAbove ?? { kind: 'ahead', total: own.length, checkedAbove: aboveOk };
}

/** Foco do jogador dado os benchmarks da divisão dele nos dois tipos de mapa (a página do perfil já tem). */
export async function trainingFocus(profileId: number, bench: KindBenchmarks | null): Promise<TrainingFocus> {
  const rows = (await playerMetricRows(profileId, FOCUS_LOOKBACK))
    .filter((r): r is typeof r & { mapKind: MapKind } => r.mapKind != null)
    .slice(0, FOCUS_MATCHES);
  return pickFocus(rows, bench);
}

/** Foco com a divisão resolvida pela liga do jogador (Global primeiro), pra páginas que não têm os benchmarks na mão. */
export async function trainingFocusOf(player: { id: number; profileId: number }) {
  const memberships = await membershipsOf(player.id);
  const home = memberships.find((m) => m.league.isGlobal) ?? memberships[0] ?? null;
  if (!home) return { focus: await trainingFocus(player.profileId, null), division: null, above: null };
  const above = await divisionAbove(home.divisionId);
  const focus = await trainingFocus(player.profileId, await kindBenchmarks(home.leagueId, home.divisionId, above?.id ?? null));
  return { focus, division: home.division, above };
}
