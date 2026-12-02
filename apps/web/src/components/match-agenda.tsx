import type { ReactNode } from 'react';
import { CalendarClock } from 'lucide-react';
import type { MatchFull, TeamFull } from '@aoe2/sync';
import { scheduleMatchAction } from '@/app/[locale]/tournaments/actions';
import { toBrasiliaLocalInput } from '@/lib/format';
import { DetailsCancel } from './details-cancel';

export type AgendaItem = { m: MatchFull; round: string; canEdit: boolean };

type Props = {
  items: AgendaItem[];
  teams: Map<number, TeamFull>;
  /** Campos escondidos dos formulários (locale, tournamentId, slug). */
  hidden: ReactNode;
  /** Dia ("sex., 04/12", "hoje") e hora ("21:00") já no horário de Brasília. */
  day: (d: Date) => string;
  time: (d: Date) => string;
  labels: { tbd: string; captain: (name: string) => string; set: string; edit: string; save: string; cancel: string; clear: string; field: string };
};

/**
 * Agenda dos confrontos abertos: os marcados em ordem de horário, depois os que faltam marcar. A organização e os
 * jogadores dos dois times marcam pelo próprio item.
 */
export function MatchAgenda({ items, teams, hidden, day, time, labels }: Props) {
  const Team = ({ id, right }: { id: number | null; right?: boolean }) => {
    const team = id != null ? teams.get(id) : undefined;
    return (
      <div className={`min-w-0 ${right ? 'text-right' : ''}`}>
        <div className="leading-tight text-parchment-50 [overflow-wrap:anywhere]">{team?.name ?? '?'}</div>
        {team?.captainName && <div className="text-xs text-parchment-400 [overflow-wrap:anywhere]">{labels.captain(team.captainName)}</div>}
      </div>
    );
  };

  return (
    <ul className="panel divide-y divide-gold-700/30">
      {items.map(({ m, round, canEdit }) => (
        <li key={m.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-3 py-3 sm:px-4">
          <div className="w-20 shrink-0 sm:w-24">
            {m.scheduledAt ? (
              <>
                <div className="text-[0.7rem] uppercase tracking-wider text-parchment-400">{day(m.scheduledAt)}</div>
                <div className="stat-num text-xl text-gold-300">{time(m.scheduledAt)}</div>
              </>
            ) : <div className="text-sm italic text-parchment-400">{labels.tbd}</div>}
          </div>
          <div className="grid min-w-0 flex-1 grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-3 text-sm">
            <Team id={m.teamAId} right />
            <span className={`stat-num text-center ${m.games.length > 0 ? 'text-parchment-50' : 'font-display text-xs text-gold-500'}`}>{m.games.length > 0 ? `${m.scoreA} – ${m.scoreB}` : '×'}</span>
            <Team id={m.teamBId} />
          </div>
          <span className="hidden text-xs text-parchment-400 md:block">{round}</span>
          {canEdit && (
            <details className="group shrink-0 open:basis-full">
              {/* largura fixa: "Alterar" e "Marcar horário" ocupam o mesmo espaço e o × fica alinhado entre as linhas */}
              <summary className="ml-auto flex w-[7.5rem] cursor-pointer list-none items-center justify-end gap-1 text-xs text-gold-300 hover:text-gold-400 [&::-webkit-details-marker]:hidden">
                <CalendarClock className="h-3.5 w-3.5" />{m.scheduledAt ? labels.edit : labels.set}
              </summary>
              <form action={scheduleMatchAction} className="mt-2 flex flex-wrap items-center justify-end gap-2">
                {hidden}<input type="hidden" name="matchId" value={m.id} />
                <input type="datetime-local" name="scheduledAt" required defaultValue={toBrasiliaLocalInput(m.scheduledAt)} aria-label={labels.field}
                  className="rounded border border-gold-700/60 bg-stone-950/60 px-2 py-1 text-sm text-parchment-50 [color-scheme:dark]" />
                <button type="submit" className="btn btn-primary py-1 text-xs">{labels.save}</button>
                <DetailsCancel label={labels.cancel} className="btn btn-ghost py-1 text-xs" />
                {m.scheduledAt && <button type="submit" name="op" value="clear" formNoValidate className="btn btn-ghost py-1 text-xs">{labels.clear}</button>}
              </form>
            </details>
          )}
        </li>
      ))}
    </ul>
  );
}
