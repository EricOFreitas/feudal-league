import type { ReactNode } from 'react';
import { Calendar } from 'lucide-react';
import type { MatchFull, TeamFull } from '@aoe2/sync';
import { scheduleMatchAction } from '@/app/[locale]/tournaments/actions';
import { toBrasiliaLocalInput } from '@/lib/format';
import { DetailsCancel } from './details-cancel';
import { BOX, MINE_ROW } from './tournament/ui';

/** mine: confronto do seu time (linha destacada). */
export type AgendaItem = { m: MatchFull; round: string; canEdit: boolean; mine?: boolean };

type Props = {
  items: AgendaItem[];
  teams: Map<number, TeamFull>;
  /** Campos escondidos dos formulários (locale, tournamentId, slug, tab). */
  hidden: ReactNode;
  /** Dia ("sex 04/12", "hoje") e hora ("21:00") já no horário de Brasília. */
  day: (d: Date) => string;
  time: (d: Date) => string;
  /** Mostra a fase/rodada de cada item (só quando a agenda mistura rodadas ou grupos). */
  showRound?: boolean;
  labels: { tbd: string; captain: (name: string) => string; set: string; edit: string; save: string; cancel: string; clear: string; field: string };
};

/**
 * Agenda dos confrontos abertos (protótipo v5): os marcados em ordem de horário, depois os que faltam marcar. A
 * organização e os jogadores dos dois times marcam pelo próprio item, num <details> que abre sem JS.
 */
export function MatchAgenda({ items, teams, hidden, day, time, showRound, labels }: Props) {
  const Team = ({ id, right }: { id: number | null; right?: boolean }) => {
    const team = id != null ? teams.get(id) : undefined;
    return (
      <div className={`min-w-0 ${right ? 'text-right' : ''}`}>
        <div className="text-parchment-50 [overflow-wrap:anywhere]">{team?.name ?? '?'}</div>
        {team?.captainName && <div className="text-xs text-parchment-400 [overflow-wrap:anywhere]">{labels.captain(team.captainName)}</div>}
      </div>
    );
  };

  return (
    <ul className={`${BOX} divide-y divide-gold-700/40 overflow-hidden`}>
      {items.map(({ m, round, canEdit, mine }) => (
        <li key={m.id} className={`flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-[0.65rem] ${mine ? MINE_ROW : ''}`}>
          <div className="w-[5.5rem] flex-none">
            {m.scheduledAt ? (
              <>
                <div className="text-[0.7rem] uppercase tracking-[0.08em] text-parchment-400">{day(m.scheduledAt)}</div>
                <div className="font-display text-[1.15rem] leading-[1.3] text-gold-300">{time(m.scheduledAt)}</div>
              </>
            ) : <div className="text-sm italic text-parchment-400">{labels.tbd}</div>}
          </div>
          <div className="grid min-w-0 flex-[1_1_300px] grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-3 text-[0.95rem] leading-tight">
            <Team id={m.teamAId} right />
            <span className={`text-center font-display ${m.games.length > 0 ? 'tabular-nums text-parchment-50' : 'text-xs text-gold-500'}`}>{m.games.length > 0 ? `${m.scoreA}–${m.scoreB}` : '×'}</span>
            <Team id={m.teamBId} />
          </div>
          {showRound && <span className="hidden text-xs text-parchment-400 md:block">{round}</span>}
          {canEdit && (
            <details className="flex-none open:basis-full">
              {/* largura fixa: "Alterar" e "Marcar horário" ocupam o mesmo espaço e o × fica alinhado entre as linhas */}
              <summary className="ml-auto flex w-[7.5rem] cursor-pointer list-none items-center justify-end gap-[0.3rem] text-[0.8rem] text-gold-300 hover:text-gold-400 [&::-webkit-details-marker]:hidden">
                <Calendar className="h-[13px] w-[13px]" aria-hidden />{m.scheduledAt ? labels.edit : labels.set}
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
