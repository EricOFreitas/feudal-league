import { SITE_TZ } from '@/lib/format';

/** Cartão simples do protótipo v5 (sem o filete duplo do `.panel`): fundo de pedra, borda dourada, canto de 4px. */
const CARD_BASE = 'rounded-[4px] border bg-stone-800';
export const CARD = `${CARD_BASE} border-gold-600`;
/** Cartão de destaque (foco de treino): borda um tom mais clara. */
export const CARD_HI = `${CARD_BASE} border-gold-500`;

/** Verde e vermelho de texto do protótipo v5: mais claros que moss/crimson, pra ler no fundo escuro. */
export const UP = 'text-[#7fa865]';
export const DOWN = 'text-[#e0756c]';

/** Botão pequeno do cabeçalho do perfil (Seguir, Esse sou eu, Seguindo · N). */
export const SMALL_BTN =
  'inline-flex cursor-pointer items-center gap-1.5 rounded-[3px] border border-gold-600 px-[0.8rem] py-[0.4rem] font-display text-xs uppercase tracking-[0.06em] text-gold-300 no-underline hover:bg-gold-500/15 hover:text-gold-300 hover:no-underline';

/** Chip de filtro com as medidas do protótipo (a classe `.chip` dá cor, borda e estado ativo). */
export const CHIP = 'chip px-[0.65rem] py-[0.3rem] tracking-[0.1em]';

export const signed = (n: number) => (n > 0 ? `+${n}` : String(n));

/** Cor de uma variação: verde subiu, vermelho caiu, neutro sem dado ou zero. */
export const toneOf = (d: number | null | undefined) => (d == null || d === 0 ? 'text-parchment-400' : d > 0 ? UP : DOWN);

/** "30/11 23:35" no horário de Brasília; partida de outro ano leva o ano ("30/11/25 23:35"). */
export function matchWhen(d: Date, locale: string, now = new Date()) {
  const year = (x: Date) => new Intl.DateTimeFormat('en', { year: 'numeric', timeZone: SITE_TZ }).format(x);
  const date = new Intl.DateTimeFormat(locale, { day: '2-digit', month: '2-digit', ...(year(d) === year(now) ? {} : { year: '2-digit' }), timeZone: SITE_TZ }).format(d);
  const time = new Intl.DateTimeFormat(locale, { hour: '2-digit', minute: '2-digit', timeZone: SITE_TZ }).format(d);
  return `${date} ${time}`;
}
