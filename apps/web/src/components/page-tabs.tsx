import { Link } from '@/i18n/navigation';

export type PageTab = { key: string; label: string; href: string; count?: number | null };

/**
 * Barra de abas de página (protótipo v5: torneio e jogador). A aba vem da URL (`?tab=`): cada aba é um link, funciona
 * sem JS e dá pra compartilhar. Fica presa no topo ao rolar; no celular rola de lado.
 */
export function PageTabs({ tabs, active, label }: { tabs: PageTab[]; active: string; label: string }) {
  return (
    <nav aria-label={label} className="sticky top-0 z-10 overflow-x-auto border-b border-gold-700/60 bg-stone-950/95 backdrop-blur-[6px]">
      <div className="flex min-w-max gap-0.5">
        {tabs.map((tb) => {
          const on = tb.key === active;
          return (
            <Link key={tb.key} href={tb.href} scroll={false} aria-current={on ? 'page' : undefined}
              className={`inline-flex items-center gap-[0.45rem] whitespace-nowrap border-b-2 px-[0.85rem] pt-[0.8rem] pb-[0.7rem] font-display text-[0.8rem] uppercase tracking-[0.06em] no-underline hover:text-gold-300 hover:no-underline ${on ? 'border-gold-400 text-gold-300' : 'border-transparent text-parchment-300'}`}>
              {tb.label}
              {tb.count != null && (
                <span className="rounded-[2px] border border-gold-700 bg-black/35 px-[0.4rem] font-body text-[0.8rem] normal-case tracking-normal text-parchment-300">{tb.count}</span>
              )}
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
