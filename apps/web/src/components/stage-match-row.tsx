import type { CSSProperties, ReactNode } from 'react';
import type { MatchFull } from '@aoe2/sync';
import { reportGameAction, undoGameAction } from '@/app/[locale]/tournaments/actions';
import { ReplayGameLinks } from './replay-links';

/** Replays dos jogos: partidas com replay disponível e os textos dos links. */
export type StageReplays = { available: Set<number>; label: string; gameTitle: (n: number) => string };

type Props = {
  m: MatchFull;
  name: (id: number | null) => string;
  /** Etiqueta à esquerda (ex.: "G1" na fase de grupos); sem ela a coluna some. */
  tag?: string;
  isOwner: boolean;
  /** Campos escondidos dos formulários do organizador (locale, tournamentId, slug, tab). */
  hidden: ReactNode;
  /** when: horário marcado, já formatado ("sex 04/12 · 21:00"); tbd: confronto aberto sem horário ("a marcar"). */
  labels: { report: (name: string) => string; undo: string; when: (d: Date) => string; tbd: string };
  replays?: StageReplays;
};

/**
 * Linha de confronto da fase 1 (grupos ou suíço), como no protótipo v5: times nas pontas, placar (ou ×) no meio e, à
 * direita, o horário (aberto) ou os replays (jogado). O organizador registra (+1) e desfaz (↶) na própria linha.
 * No celular o horário/replays desce pra uma 2ª linha, pra sobrar espaço pros nomes.
 */
export function StageMatchRow({ m, name, tag, isOwner, hidden, labels, replays }: Props) {
  const done = m.status === 'done' || m.status === 'walkover';
  const open = m.status === 'ready';
  const tone = (id: number | null) => (done && m.winnerTeamId !== id ? 'text-parchment-400' : 'text-parchment-50');
  const tagCol = tag != null ? 'auto' : null, ownerCol = isOwner ? 'auto' : null;
  const cols = [tagCol, 'minmax(0,1fr)', '3.5rem', 'minmax(0,1fr)', ownerCol].filter(Boolean).join(' ');
  const colsSm = [tagCol, 'minmax(0,1fr)', '3.5rem', 'minmax(0,1fr)', 'auto', ownerCol].filter(Boolean).join(' ');
  const hasReplay = replays != null && m.games.some((g) => g.matchId != null && replays.available.has(g.matchId));
  const meta = open
    ? (m.scheduledAt ? <span className="text-gold-300">{labels.when(m.scheduledAt)}</span> : <span className="text-parchment-400">{labels.tbd}</span>)
    : hasReplay && replays ? <ReplayGameLinks games={m.games} available={replays.available} label={replays.label} gameTitle={replays.gameTitle} className="text-[0.7rem]" />
    : null;

  return (
    <li className="grid items-center gap-x-3 gap-y-1 px-4 py-[0.6rem] text-[0.9rem] leading-tight [grid-template-columns:var(--cols)] sm:[grid-template-columns:var(--cols-sm)]"
      style={{ '--cols': cols, '--cols-sm': colsSm } as CSSProperties}>
      {tag != null && <span className="rounded-[2px] border border-gold-700/60 px-1.5 text-[0.68rem] text-parchment-300">{tag}</span>}
      <span className="flex min-w-0 items-center justify-end gap-2">
        <span className={`text-right [overflow-wrap:anywhere] ${tone(m.teamAId)}`}>{name(m.teamAId)}</span>
        {isOwner && open && m.teamAId && <ReportButton matchId={m.id} teamId={m.teamAId} title={labels.report(name(m.teamAId))} hidden={hidden} />}
      </span>
      <span className={`text-center font-display tabular-nums ${open && m.games.length === 0 ? 'text-gold-500' : 'text-parchment-50'}`}>
        {open && m.games.length === 0 ? '×' : `${m.scoreA}–${m.scoreB}`}
      </span>
      <span className="flex min-w-0 items-center gap-2">
        {isOwner && open && m.teamBId && <ReportButton matchId={m.id} teamId={m.teamBId} title={labels.report(name(m.teamBId))} hidden={hidden} />}
        <span className={`[overflow-wrap:anywhere] ${tone(m.teamBId)}`}>{name(m.teamBId)}</span>
      </span>
      {meta
        ? <span className="col-span-full flex justify-center text-[0.8rem] sm:col-span-1 sm:min-w-[5.5rem] sm:justify-end">{meta}</span>
        : <span className="hidden sm:block sm:min-w-[5.5rem]" aria-hidden />}
      {isOwner && (
        m.games.length > 0 ? (
          <form action={undoGameAction} className="row-start-1 sm:row-start-auto" style={{ gridColumn: '-2 / -1' }}>
            {hidden}<input type="hidden" name="matchId" value={m.id} />
            <button type="submit" title={labels.undo} aria-label={labels.undo} className="cursor-pointer px-1 text-parchment-400 hover:text-crimson-500">↶</button>
          </form>
        ) : <span className="row-start-1 w-5 sm:row-start-auto" style={{ gridColumn: '-2 / -1' }} aria-hidden />
      )}
    </li>
  );
}

/** +1 pra um time: registra um jogo vencido por ele (manual). */
function ReportButton({ matchId, teamId, title, hidden }: { matchId: number; teamId: number; title: string; hidden: ReactNode }) {
  return (
    <form action={reportGameAction} className="flex-none">
      {hidden}<input type="hidden" name="matchId" value={matchId} /><input type="hidden" name="winnerTeamId" value={teamId} />
      <button type="submit" title={title} aria-label={title}
        className="cursor-pointer rounded-[2px] border border-gold-700/70 px-1.5 text-[0.7rem] leading-5 text-gold-300 hover:bg-gold-700/25">+1</button>
    </form>
  );
}
