export type PreviewSlot = { seed: number; name: string } | null;

/**
 * Aba Chave antes do mata-mata: aviso de quando ela sai e, na fase suíça ou de grupos, a prévia "Se acabasse hoje"
 * com os cruzamentos da classificação atual (mesma ordem que a chave gerada vai usar).
 */
export function BracketEmpty({ title, text, preview, byeLabel }: {
  title: string;
  text: string;
  preview: { label: string; pairs: [PreviewSlot, PreviewSlot][] } | null;
  byeLabel: string;
}) {
  return (
    <section className="flex flex-col gap-4">
      <div className="rounded border border-dashed border-gold-600 bg-stone-800 p-5 text-center">
        <p className="font-display text-gold-300">{title}</p>
        <p className="mt-1 text-sm text-parchment-300">{text}</p>
      </div>
      {preview && preview.pairs.length > 0 && (
        <div>
          <p className="mb-[0.6rem] font-display text-[0.72rem] uppercase tracking-[0.2em] text-parchment-400">{preview.label}</p>
          <ul className="grid grid-cols-[repeat(auto-fill,minmax(260px,1fr))] gap-2">
            {preview.pairs.map(([a, b], i) => (
              <li key={i} className="rounded border border-gold-700 bg-stone-800 text-[0.9rem]">
                <Slot slot={a} byeLabel={byeLabel} />
                <Slot slot={b} byeLabel={byeLabel} divider />
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}

function Slot({ slot, byeLabel, divider }: { slot: PreviewSlot; byeLabel: string; divider?: boolean }) {
  return (
    <div className={`flex gap-[0.6rem] px-3 py-[0.4rem] ${divider ? 'border-t border-gold-700/40' : ''}`}>
      <span className="w-5 shrink-0 font-display text-[0.75rem] text-parchment-400">{slot?.seed ?? ''}</span>
      {slot ? <span className="truncate text-parchment-50">{slot.name}</span> : <span className="italic text-parchment-400">{byeLabel}</span>}
    </div>
  );
}
