import type { ReactNode } from 'react';
import type { MatchFull, SwissRow, TeamFull } from '@aoe2/sync';
import { Link } from '@/i18n/navigation';
import { StageMatchRow, type StageReplays } from './stage-match-row';
import { BOX, LOSS_TEXT, MINE_ROW, SECTION_TITLE, WIN_TEXT } from './tournament/ui';

type Labels = {
  intro: string;
  tiebreakToggle: string;
  tiebreak: string;
  cutNote: string;
  empty: string;
  matchesTitle: string;
  /** Rótulo do chip da rodada ("Rodada 3 · atual"). */
  roundChip: (n: number, current: boolean) => string;
  bye: (name: string) => string;
  report: (name: string) => string;
  undo: string;
  when: (d: Date) => string;
  tbd: string;
  col: { rank: string; team: string; w: string; l: string; maps: string; mapsTitle: string; mb: string; mbTitle: string; pts: string };
};

type Props = {
  rows: SwissRow[];
  matches: MatchFull[];
  teams: Map<number, TeamFull>;
  advance: number;
  isOwner: boolean;
  hidden: ReactNode;
  labels: Labels;
  /** Links de replay por jogo. */
  replays?: StageReplays;
  /** Seu time (linha destacada na tabela). */
  myTeamId: number | null;
  /** Rodada mostrada nos confrontos (vem de `?round=`). */
  round: number;
  /** Rodada em andamento (chip "atual"); null depois da fase suíça. */
  currentRound: number | null;
  roundHref: (n: number) => string;
};

/**
 * Aba Fase suíça (protótipo v5): intro com o desempate recolhido, classificação com a linha dourada de corte e os
 * confrontos de uma rodada por vez, escolhida nos chips (links `?round=`, funciona sem JS).
 */
export function SwissStage({ rows, matches, teams, advance, isOwner, hidden, labels, replays, myTeamId, round, currentRound, roundHref }: Props) {
  const name = (id: number | null) => (id == null ? '?' : teams.get(id)?.name ?? '?');
  const rounds = [...new Set(matches.map((m) => m.round))].sort((a, b) => b - a); // mais recente primeiro
  const ms = matches.filter((m) => m.round === round).sort((a, b) => a.position - b.position);
  const games = ms.filter((m) => m.teamBId != null);
  const byes = ms.filter((m) => m.teamBId == null && m.teamAId != null);
  const cut = rows.length > advance;

  return (
    <div className="flex flex-col gap-7">
      <details className="group max-w-[48rem]">
        <summary className="cursor-pointer list-none text-sm leading-[1.35rem] text-parchment-300 [&::-webkit-details-marker]:hidden">
          {labels.intro} <span className="text-gold-300 group-hover:text-gold-400">{labels.tiebreakToggle}</span>
        </summary>
        <p className="mt-2 text-[0.85rem] text-parchment-400">{labels.tiebreak}</p>
      </details>

      {/* sem série encerrada a ordem é só a de cadastro: a tabela (e a linha de corte) só aparece depois do primeiro resultado */}
      {rows.some((r) => r.played > 0) && (
        <div className={`overflow-x-auto ${BOX}`}>
          <table className="w-full min-w-[480px] border-collapse text-[0.9rem] tabular-nums">
            <thead>
              <tr className="text-[0.68rem] uppercase tracking-[0.08em] text-parchment-400">
                <th className="w-10 px-4 py-[0.6rem] text-left font-normal">{labels.col.rank}</th>
                <th className="text-left font-normal">{labels.col.team}</th>
                <th className="w-12 text-center font-normal">{labels.col.w}</th>
                <th className="w-12 text-center font-normal">{labels.col.l}</th>
                <th className="w-16 text-center font-normal" title={labels.col.mapsTitle}>{labels.col.maps}</th>
                <th className="w-12 text-center font-normal" title={labels.col.mbTitle}>{labels.col.mb}</th>
                <th className="w-14 pr-4 text-right font-normal">{labels.col.pts}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r, i) => {
                const diff = r.gamesWon - r.gamesLost;
                const line = i === 0 ? '' : cut && i === advance ? 'border-t-2 border-gold-500' : 'border-t border-gold-700/40';
                return (
                  <tr key={r.teamId} className={`${line} ${r.teamId === myTeamId ? MINE_ROW : ''}`}>
                    <td className={`px-4 py-[0.4rem] ${i < advance ? 'text-gold-300' : 'text-parchment-400'}`}>{i + 1}</td>
                    <td className="py-[0.4rem] pr-2 text-parchment-50 [overflow-wrap:anywhere]">{name(r.teamId)}</td>
                    <td className="text-center text-parchment-200">{r.wins}</td>
                    <td className="text-center text-parchment-200">{r.losses}</td>
                    <td className={`text-center ${diff > 0 ? WIN_TEXT : diff < 0 ? LOSS_TEXT : 'text-parchment-200'}`}>{diff > 0 ? `+${diff}` : diff}</td>
                    <td className="text-center text-parchment-200">{r.buchholz}</td>
                    <td className="pr-4 text-right font-display text-gold-300">{r.points}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {cut && <p className="border-t border-gold-700/50 px-4 py-2 text-[0.8rem] text-parchment-400">{labels.cutNote}</p>}
        </div>
      )}

      {rounds.length === 0 ? <p className="italic text-parchment-400">{labels.empty}</p> : (
        <section>
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <h2 className={`${SECTION_TITLE} mr-2`}>{labels.matchesTitle}</h2>
            {rounds.map((n) => (
              <Link key={n} href={roundHref(n)} scroll={false} className="chip" aria-current={n === round ? 'true' : undefined}>
                {labels.roundChip(n, n === currentRound)}
              </Link>
            ))}
          </div>
          <ul className={`${BOX} divide-y divide-gold-700/40`}>
            {games.map((m) => (
              <StageMatchRow key={m.id} m={m} name={name} isOwner={isOwner} hidden={hidden} replays={replays}
                labels={{ report: labels.report, undo: labels.undo, when: labels.when, tbd: labels.tbd }} />
            ))}
            {byes.map((m) => <li key={m.id} className="px-4 py-2 text-xs text-parchment-400">{labels.bye(name(m.teamAId))}</li>)}
          </ul>
        </section>
      )}
    </div>
  );
}
