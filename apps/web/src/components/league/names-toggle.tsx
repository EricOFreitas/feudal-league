'use client';

import { useState } from 'react';
import { Link } from '@/i18n/navigation';

type Props = {
  names: { profileId: number; alias: string }[];
  /** Quantos nomes aparecem antes de "Ver todos". */
  first: number;
  labels: { all: string; less: string; more: string };
};

/** Lista de nomes da lateral da liga: seis nomes e "e mais N"; "Ver todos" abre a lista inteira numa caixa com rolagem. */
export function NamesToggle({ names, first, labels }: Props) {
  const [all, setAll] = useState(false);
  const shown = all ? names : names.slice(0, first);
  const hidden = names.length - shown.length;
  return (
    <>
      <p className={`mt-1 text-[0.85rem] leading-[1.35rem] text-parchment-300 ${all ? 'max-h-36 overflow-y-auto' : ''}`}>
        {shown.map((p, i) => (
          <span key={p.profileId}>{i > 0 && ', '}<Link href={`/players/${p.profileId}`} className="text-parchment-50">{p.alias}</Link></span>
        ))}
        {hidden > 0 && <span className="text-parchment-400">{labels.more.replace('{n}', String(hidden))}</span>}
      </p>
      {names.length > first && (
        <button type="button" onClick={() => setAll(!all)} aria-expanded={all} className="mt-[0.35rem] cursor-pointer self-start border-0 bg-transparent p-0 text-[0.85rem] text-gold-300 hover:text-gold-400">
          {all ? labels.less : labels.all}
        </button>
      )}
    </>
  );
}
