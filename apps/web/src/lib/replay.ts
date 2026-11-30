import { replayLinkFresh } from '@aoe2/sync';

/** De onde vem o replay da partida: cópia do site, servidor oficial (dentro do prazo) ou nenhum. */
export type ReplayKind = 'stored' | 'official' | null;
export const replayKind = (matchId: number, completedAt: Date, stored: Set<number>): ReplayKind =>
  stored.has(matchId) ? 'stored' : replayLinkFresh(completedAt) ? 'official' : null;
