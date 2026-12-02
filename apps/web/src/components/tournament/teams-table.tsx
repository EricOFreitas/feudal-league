import type { ReactNode } from 'react';
import type { TeamFull } from '@aoe2/sync';
import { teamCaptainAction, teamStatusAction } from '@/app/[locale]/tournaments/actions';
import { DetailsCancel } from '@/components/details-cancel';
import { Flag } from '@/components/flag';
import { Link } from '@/i18n/navigation';
import { searchKey } from './search-key';
import { BOX, MINE_ROW, ROW_BTN, WIN_TEXT } from './ui';

type TeamStatus = 'pending' | 'confirmed' | 'withdrawn';
type Labels = {
  col: { seed: string; team: string; players: string; captain: string; status: string; actions: string };
  status: (s: TeamStatus) => string;
  group: (n: number) => string;
  captainShort: string; captainField: string; save: string; cancel: string;
  confirm: string; unconfirm: string; remove: string; withdraw: string;
};

const STATUS_TONE: Record<TeamStatus, string> = { confirmed: WIN_TEXT, pending: 'text-gold-300', withdrawn: 'text-parchment-400' };

/**
 * Aba Times: tabela compacta (seed, time, jogadores, capitão, situação). O organizador tem uma coluna de ações à
 * direita: capitão num <details> (abre sem JS), confirmar, voltar a pendente, remover ou retirar.
 */
export function TeamsTable({ teams, myTeamId, isOwner, open, teamSize, hidden, labels }: {
  teams: TeamFull[];
  myTeamId: number | null;
  isOwner: boolean;
  /** Inscrições ainda abertas (status open): remover e voltar a pendente só valem aí. */
  open: boolean;
  teamSize: number;
  hidden: ReactNode;
  labels: Labels;
}) {
  const showCaptain = teamSize > 1;
  const th = 'pr-3 text-left font-normal';
  return (
    <div className={`overflow-x-auto ${BOX}`}>
      <table className="w-full min-w-[600px] border-collapse text-[0.9rem]">
        <thead>
          <tr className="text-[0.68rem] uppercase tracking-[0.08em] text-parchment-400">
            <th className="w-14 px-4 py-[0.6rem] text-left font-normal">{labels.col.seed}</th>
            <th className={th}>{labels.col.team}</th>
            <th className={th}>{labels.col.players}</th>
            {showCaptain && <th className={th}>{labels.col.captain}</th>}
            <th className="pr-4 text-left font-normal">{labels.col.status}</th>
            {isOwner && <th className="pr-4 font-normal"><span className="sr-only">{labels.col.actions}</span></th>}
          </tr>
        </thead>
        <tbody>
          {teams.map((team) => {
            const status = team.status as TeamStatus;
            const cap = team.captainName ?? (showCaptain ? team.members.find((m) => m.isCaptain)?.player.alias : null);
            const hay = searchKey([team.name, team.captainName ?? '', ...team.members.map((m) => m.player.alias)].join(' '));
            return (
              <tr key={team.id} data-search={hay}
                className={`border-t border-gold-700/40 ${team.id === myTeamId ? MINE_ROW : ''} ${status === 'withdrawn' ? 'opacity-50' : ''}`}>
                <td className="px-4 py-[0.45rem] tabular-nums text-parchment-400">{team.seed ?? '–'}</td>
                <td className="py-[0.45rem] pr-3 font-display text-gold-300">
                  {team.name}{team.groupNo != null && <span className="font-body text-xs text-parchment-400"> · {labels.group(team.groupNo)}</span>}
                </td>
                <td className="py-[0.45rem] pr-3 text-parchment-200">
                  {team.members.map((m, i) => (
                    <span key={m.playerId}>
                      {i > 0 && ', '}
                      <span className="whitespace-nowrap">
                        {m.player.country && <Flag code={m.player.country} className="mr-1 leading-none" />}
                        <Link href={`/players/${m.player.profileId}`} className="text-parchment-50">{m.player.alias}</Link>
                      </span>
                    </span>
                  ))}
                </td>
                {showCaptain && <td className="py-[0.45rem] pr-3 text-parchment-300">{cap ?? '—'}</td>}
                <td className={`py-[0.45rem] pr-4 ${STATUS_TONE[status] ?? 'text-parchment-300'}`}>{labels.status(status)}</td>
                {isOwner && (
                  <td className="py-[0.45rem] pr-4 text-right">
                    <div className="flex flex-wrap items-start justify-end gap-1">
                      {showCaptain && (
                        <details className="text-right open:basis-full">
                          <summary className={`${ROW_BTN} inline-block list-none [&::-webkit-details-marker]:hidden`}>{labels.captainShort}</summary>
                          <form action={teamCaptainAction} className="mt-1 flex flex-wrap items-center justify-end gap-1">
                            {hidden}<input type="hidden" name="teamId" value={team.id} />
                            <input name="captainName" maxLength={60} defaultValue={team.captainName ?? ''} placeholder={labels.captainField} aria-label={labels.captainField}
                              className="w-44 min-w-0 rounded-[3px] border border-gold-700 bg-stone-950 px-2 py-0.5 text-[0.8rem] text-parchment-50" />
                            <button type="submit" className={ROW_BTN}>{labels.save}</button>
                            <DetailsCancel label={labels.cancel} className={ROW_BTN} />
                          </form>
                        </details>
                      )}
                      <form action={teamStatusAction} className="contents">
                        {hidden}<input type="hidden" name="teamId" value={team.id} />
                        {status === 'pending' && <button name="op" value="confirm" className={ROW_BTN}>{labels.confirm}</button>}
                        {status === 'confirmed' && open && <button name="op" value="unconfirm" className={ROW_BTN}>{labels.unconfirm}</button>}
                        {open ? <button name="op" value="remove" className={ROW_BTN}>{labels.remove}</button>
                          : status !== 'withdrawn' && <button name="op" value="withdraw" className={ROW_BTN}>{labels.withdraw}</button>}
                      </form>
                    </div>
                  </td>
                )}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
