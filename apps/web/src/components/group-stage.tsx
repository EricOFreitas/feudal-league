import type { ReactNode } from 'react';
import type { GroupRow, MatchFull, TeamFull } from '@aoe2/sync';
import { Link } from '@/i18n/navigation';
import { StageMatchRow, type StageReplays } from './stage-match-row';
import { BOX, CARD_TITLE, LOSS_TEXT, MINE_ROW, SECTION_TITLE, WIN_TEXT } from './tournament/ui';

type Labels = {
  group: (n: number) => string;
  bye: (names: string) => string;
  cutNote: string;
  matchesTitle: string;
  /** Rótulo do chip da rodada ("Rodada 2 · atual"). */
  roundChip: (n: number, current: boolean) => string;
  report: (name: string) => string;
  undo: string;
  when: (d: Date) => string;
  tbd: string;
  col: { rank: string; team: string; p: string; w: string; l: string; gd: string; pts: string };
};

type Props = {
  standings: Map<number, GroupRow[]>;
  matches: MatchFull[];
  teams: Map<number, TeamFull>;
  advancePerGroup: number;
  isOwner: boolean;
  /** Campos escondidos dos formulários do organizador (locale, tournamentId, slug, tab). */
  hidden: ReactNode;
  labels: Labels;
  /** Links de replay por jogo. */
  replays?: StageReplays;
  myTeamId: number | null;
  /** Rodada mostrada nos confrontos (vem de `?round=`). */
  round: number;
  /** Rodada em andamento (a menor com confronto aberto); null fora da fase de grupos. */
  currentRound: number | null;
  roundHref: (n: number) => string;
};

/**
 * Aba Grupos: tabelas lado a lado (linha dourada no corte) e os confrontos de uma rodada por vez, com os grupos juntos
 * (cada rodada = o que precisa ser jogado naquela semana). O organizador registra e desfaz jogos na própria linha.
 */
export function GroupStage({ standings, matches, teams, advancePerGroup, isOwner, hidden, labels, replays, myTeamId, round, currentRound, roundHref }: Props) {
  const name = (id: number | null) => (id == null ? '?' : teams.get(id)?.name ?? '?');
  const groups = [...standings.entries()].sort((a, b) => a[0] - b[0]);
  const groupMatches = matches.filter((m) => m.stage === 'group');
  const rounds = [...new Set(groupMatches.map((m) => m.round))].sort((a, b) => a - b);
  const ms = groupMatches.filter((m) => m.round === round).sort((a, b) => (a.groupNo ?? 0) - (b.groupNo ?? 0) || a.position - b.position);
  const byes = groups.flatMap(([groupNo, rows]) => rows
    .filter((r) => !ms.some((m) => m.teamAId === r.teamId || m.teamBId === r.teamId))
    .map((r) => (groups.length > 1 ? `${name(r.teamId)} (G${groupNo})` : name(r.teamId))));
  const anyCut = groups.some(([, rows]) => rows.length > advancePerGroup);

  return (
    <div className="flex flex-col gap-7">
      <div>
        <div className="grid gap-4 md:grid-cols-2">
          {groups.map(([groupNo, rows]) => (
            <div key={groupNo} className={`overflow-x-auto ${BOX}`}>
              <h3 className={`${CARD_TITLE} px-4 pt-3`}>{labels.group(groupNo)}</h3>
              <table className="w-full border-collapse text-[0.9rem] tabular-nums">
                <thead>
                  <tr className="text-[0.68rem] uppercase tracking-[0.08em] text-parchment-400">
                    <th className="w-10 px-4 py-[0.6rem] text-left font-normal">{labels.col.rank}</th>
                    <th className="text-left font-normal">{labels.col.team}</th>
                    <th className="w-9 text-center font-normal">{labels.col.p}</th>
                    <th className="w-9 text-center font-normal">{labels.col.w}</th>
                    <th className="w-9 text-center font-normal">{labels.col.l}</th>
                    <th className="w-14 text-center font-normal">{labels.col.gd}</th>
                    <th className="w-12 pr-4 text-right font-normal">{labels.col.pts}</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r, i) => {
                    const gd = r.gamesWon - r.gamesLost;
                    const line = i === 0 ? '' : rows.length > advancePerGroup && i === advancePerGroup ? 'border-t-2 border-gold-500' : 'border-t border-gold-700/40';
                    return (
                      <tr key={r.teamId} className={`${line} ${r.teamId === myTeamId ? MINE_ROW : ''}`}>
                        <td className={`px-4 py-[0.4rem] ${i < advancePerGroup ? 'text-gold-300' : 'text-parchment-400'}`}>{i + 1}</td>
                        <td className="py-[0.4rem] pr-2 text-parchment-50 [overflow-wrap:anywhere]">{name(r.teamId)}</td>
                        <td className="text-center text-parchment-200">{r.played}</td>
                        <td className="text-center text-parchment-200">{r.wins}</td>
                        <td className="text-center text-parchment-200">{r.losses}</td>
                        <td className={`text-center ${gd > 0 ? WIN_TEXT : gd < 0 ? LOSS_TEXT : 'text-parchment-200'}`}>{gd > 0 ? `+${gd}` : gd}</td>
                        <td className="pr-4 text-right font-display text-gold-300">{r.points}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ))}
        </div>
        {anyCut && <p className="mt-2 text-[0.8rem] text-parchment-400">{labels.cutNote}</p>}
      </div>

      {rounds.length > 0 && (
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
            {ms.map((m) => (
              <StageMatchRow key={m.id} m={m} name={name} tag={`G${m.groupNo}`} isOwner={isOwner} hidden={hidden} replays={replays}
                labels={{ report: labels.report, undo: labels.undo, when: labels.when, tbd: labels.tbd }} />
            ))}
            {byes.length > 0 && <li className="px-4 py-2 text-xs text-parchment-400">{labels.bye(byes.join(' · '))}</li>}
          </ul>
        </section>
      )}
    </div>
  );
}
