import { snapshotSeries, type membershipsOf } from '@aoe2/sync';

export type Membership = Awaited<ReturnType<typeof membershipsOf>>[number];

/**
 * Posição do jogador na divisão semana a semana (fotos semanais) mais a de agora. Só fotos da divisão atual: posição de
 * outra divisão (troca no meio da temporada) não é comparável.
 */
export async function leaguePositions(playerId: number, m: Membership): Promise<number[]> {
  const series = (await snapshotSeries(playerId, m.seasonId)).filter((s) => s.divisionId === m.divisionId);
  const positions = series.map((s) => s.position);
  if (m.position > 0) positions.push(m.position);
  return positions;
}

/** Variação da última semana; positiva = subiu na tabela (posição menor). null com menos de 2 pontos. */
export const weekDeltaOf = (p: number[]) => (p.length >= 2 ? p[p.length - 2]! - p[p.length - 1]! : null);
