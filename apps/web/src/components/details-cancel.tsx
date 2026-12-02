'use client';

/** Botão Cancelar de um formulário dentro de <details>: desfaz o que foi digitado e fecha o <details>. */
export function DetailsCancel({ label, className }: { label: string; className?: string }) {
  return (
    <button type="button" className={className}
      onClick={(e) => { e.currentTarget.form?.reset(); e.currentTarget.closest('details')?.removeAttribute('open'); }}>
      {label}
    </button>
  );
}
