/**
 * Classes da página de torneio em abas (protótipo v5). Caixa simples (sem o filete duplo do `panel`), cartão,
 * títulos de seção e cores de vitória/derrota em texto (as do protótipo, mais claras que moss/crimson do tema).
 */
export const BOX = 'rounded border border-gold-600 bg-stone-800';
export const CARD = `${BOX} px-[1.1rem] py-4`;
export const CARD_TITLE = 'font-display text-base font-normal text-gold-300';
export const SECTION_TITLE = 'font-display text-[0.8rem] font-normal uppercase tracking-[0.2em] text-gold-500';
/** Linha do seu time numa lista ou tabela. */
export const MINE_ROW = 'bg-gold-700/28';
/** Botão do organizador nos cartões (btn-ghost menor). */
export const CARD_BTN = 'btn btn-ghost self-start px-[0.85rem] py-2 text-[0.75rem]';
/** Botão mínimo nas linhas da tabela de times. */
export const ROW_BTN = 'cursor-pointer rounded-[3px] border border-gold-700 bg-transparent px-2 py-0.5 text-[0.75rem] text-gold-300 hover:border-gold-600';
export const SELECT = 'w-full min-w-0 rounded-[3px] border border-gold-700 bg-stone-950 px-[0.6rem] py-[0.45rem] text-[0.95rem] text-parchment-50';
export const WIN_TEXT = 'text-[#7fa865]';
export const LOSS_TEXT = 'text-[#e0756c]';
