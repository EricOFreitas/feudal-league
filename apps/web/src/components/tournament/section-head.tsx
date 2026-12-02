import type { ReactNode } from 'react';
import { SECTION_TITLE } from './ui';

/** Título de seção das abas do torneio (Agenda, Classificação…) com um texto ou link à direita. */
export function SectionHead({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="mb-3 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-2">
      <h2 className={SECTION_TITLE}>{title}</h2>
      {children}
    </div>
  );
}
