import type { ReactNode } from 'react';
import type { SwissPlan, TeamFull } from '@aoe2/sync';
import { swissRoundAction } from '@/app/[locale]/tournaments/actions';

/**
 * Montar a próxima rodada do suíço (aba Organização): a sugestão do site já vem nos seletores; o organizador troca os
 * times se a tabela oficial dele for diferente. Manda `pairs`, `a.<i>`, `b.<i>` e `bye` pra swissRoundAction.
 */
export function SwissPlanForm({ plan, activeTeams, hidden, labels }: {
  plan: SwissPlan & { round: number };
  /** Times que entram no emparelhamento (confirmados). */
  activeTeams: TeamFull[];
  hidden: ReactNode;
  labels: { title: (n: number) => string; hint: string; vs: string; bye: string; submit: (n: number) => string };
}) {
  const field = 'w-full min-w-0 rounded-[3px] border border-gold-700 bg-stone-950 px-2 py-1.5 text-sm text-parchment-50';
  const options = activeTeams.map((x) => <option key={x.id} value={x.id}>{x.name}</option>);
  return (
    <form action={swissRoundAction} className="flex flex-col gap-3 border-t border-gold-700/50 pt-3">
      {hidden}
      <input type="hidden" name="pairs" value={plan.pairs.length} />
      <p className="font-display text-gold-300">{labels.title(plan.round)}</p>
      <p className="text-sm leading-5 text-parchment-300">{labels.hint}</p>
      <ol className="flex flex-col gap-2">
        {plan.pairs.map(([a, b], i) => (
          <li key={i} className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2">
            <select name={`a.${i}`} defaultValue={a} className={field} aria-label={`${i + 1}A`}>{options}</select>
            <span className="font-display text-xs text-gold-500">{labels.vs}</span>
            <select name={`b.${i}`} defaultValue={b} className={field} aria-label={`${i + 1}B`}>{options}</select>
          </li>
        ))}
      </ol>
      {plan.bye != null && (
        <label className="flex flex-col gap-1 text-sm text-parchment-300">{labels.bye}
          <select name="bye" defaultValue={plan.bye} className={field}>{options}</select>
        </label>
      )}
      <button type="submit" className="btn btn-primary self-start px-[0.85rem] py-2 text-[0.75rem]">{labels.submit(plan.round)}</button>
    </form>
  );
}
