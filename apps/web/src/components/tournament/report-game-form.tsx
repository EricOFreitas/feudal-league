'use client';

import { useState, type ReactNode } from 'react';
import { reportGameAction } from '@/app/[locale]/tournaments/actions';
import { CARD_BTN, SELECT } from './ui';

export type ReportOption = { id: number; label: string; a: { id: number; name: string }; b: { id: number; name: string } };

/**
 * Registrar jogo (aba Organização): um formulário só. Escolhe o confronto aberto (de qualquer fase) e o vencedor,
 * que troca para os dois times do confronto escolhido. Manda matchId e winnerTeamId, como os botões +1 das linhas.
 */
export function ReportGameForm({ options, hidden, labels }: {
  options: ReportOption[];
  /** Campos escondidos (locale, tournamentId, slug, tab). */
  hidden: ReactNode;
  labels: { match: string; winner: string; submit: string };
}) {
  const [picked, setPicked] = useState(options[0]?.id ?? 0);
  // depois de registrar, o confronto pode ter fechado e sumido da lista: volta pro primeiro
  const cur = options.find((o) => o.id === picked) ?? options[0];
  if (!cur) return null;
  return (
    <form action={reportGameAction} className="flex flex-col gap-3">
      {hidden}
      <label className="flex flex-col gap-1 text-[0.85rem] text-parchment-300">{labels.match}
        <select name="matchId" value={cur.id} onChange={(e) => setPicked(Number(e.target.value))} className={SELECT}>
          {options.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
        </select>
      </label>
      <label className="flex flex-col gap-1 text-[0.85rem] text-parchment-300">{labels.winner}
        <select key={cur.id} name="winnerTeamId" defaultValue={cur.a.id} className={SELECT}>
          <option value={cur.a.id}>{cur.a.name}</option>
          <option value={cur.b.id}>{cur.b.name}</option>
        </select>
      </label>
      <button type="submit" className={CARD_BTN}>{labels.submit}</button>
    </form>
  );
}
