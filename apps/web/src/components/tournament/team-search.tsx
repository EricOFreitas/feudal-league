'use client';

import { useRef, useState, type ReactNode } from 'react';
import { searchKey } from './search-key';

/**
 * Busca da aba Times: filtra as linhas `[data-search]` da tabela (renderizada no servidor e passada como children)
 * enquanto a pessoa digita. Sem JS, a tabela aparece inteira.
 */
export function TeamSearch({ placeholder, info, shown, children }: {
  placeholder: string;
  /** Texto ao lado da busca vazia ("10 times confirmados"). */
  info: string;
  /** Texto com busca; "{n}" vira a quantidade achada ("{n} de 10 times"). */
  shown: string;
  children: ReactNode;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [q, setQ] = useState('');
  const [found, setFound] = useState<number | null>(null);

  const filter = (v: string) => {
    setQ(v);
    const needle = searchKey(v.trim());
    let n = 0;
    box.current?.querySelectorAll<HTMLElement>('[data-search]').forEach((el) => {
      const hit = !needle || (el.dataset.search ?? '').includes(needle);
      el.hidden = !hit;
      if (hit) n++;
    });
    setFound(needle ? n : null);
  };

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <label className="relative max-w-[22rem] flex-[1_1_240px]">
          <span className="sr-only">{placeholder}</span>
          <input type="search" value={q} onChange={(e) => filter(e.target.value)} placeholder={placeholder} autoComplete="off"
            className="w-full rounded-[3px] border border-gold-700 bg-stone-950 px-[0.9rem] py-2 text-[0.95rem] text-parchment-50 outline-none placeholder:text-parchment-400 focus:border-gold-400 focus:shadow-[0_0_0_3px_rgba(212,175,90,0.18)]" />
        </label>
        <span className="text-sm text-parchment-400">{found == null ? info : shown.replace('{n}', String(found))}</span>
      </div>
      <div ref={box}>{children}</div>
    </div>
  );
}
