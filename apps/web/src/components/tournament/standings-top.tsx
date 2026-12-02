import { Link } from '@/i18n/navigation';
import { SectionHead } from './section-head';

export type TopItem = { key: number; pos: string; name: string; meta: string };

/** Resumo da classificação na visão geral (top 3 do suíço ou líder de cada grupo) com link pra tabela completa. */
export function StandingsTop({ title, more, items }: { title: string; more: { href: string; label: string }; items: TopItem[] }) {
  return (
    <section>
      <SectionHead title={title}>
        <Link href={more.href} scroll={false} className="text-sm text-gold-300">{more.label}</Link>
      </SectionHead>
      <ol className="grid grid-cols-[repeat(auto-fill,minmax(230px,1fr))] gap-2">
        {items.map((it) => (
          <li key={it.key} className="flex items-center gap-3 rounded border border-gold-700 bg-stone-800 px-[0.8rem] py-[0.55rem] text-[0.9rem]">
            <span className="min-w-5 shrink-0 font-display text-[1.1rem] text-gold-300">{it.pos}</span>
            <span className="min-w-0 flex-1 truncate text-parchment-50">{it.name}</span>
            <span className="shrink-0 text-[0.8rem] text-parchment-400">{it.meta}</span>
          </li>
        ))}
      </ol>
    </section>
  );
}
