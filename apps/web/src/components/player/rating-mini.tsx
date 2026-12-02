import type { PlayerRating } from '@aoe2/db';
import { SITE_TZ, winrate } from '@/lib/format';
import { CARD, DOWN, UP, signed } from './ui';

type Labels = { of: (total: string) => string; winrate: string; peak: string; streak: string; w: string; l: string; lastMatch: (date: string) => string };

/**
 * Cartão de rating compacto da Visão geral (protótipo v5): posição na ladder e V/D, aproveitamento, pico e sequência.
 * O rating de RM 1v1 e RM em time fica na faixa do cabeçalho; das outras ladders, `showRating` põe o número aqui.
 * A data da última partida da ladder fica na dica da sequência.
 */
export function RatingMini({ r, title, labels, locale, showRating }: { r: PlayerRating; title: string; labels: Labels; locale: string; showRating: boolean }) {
  const nf = new Intl.NumberFormat(locale);
  const last = r.lastMatchAt ? labels.lastMatch(new Intl.DateTimeFormat(locale, { dateStyle: 'short', timeZone: SITE_TZ }).format(r.lastMatchAt)) : undefined;
  return (
    <article className={`${CARD} px-[1.1rem] py-4`}>
      <div className="flex items-baseline justify-between gap-2">
        <p className="kicker">{title}</p>
        <span className="text-right text-[0.8rem] text-parchment-400">
          {showRating && <span className="stat-num mr-2 text-base">{r.rating}</span>}
          {r.rank > 0 ? `#${nf.format(r.rank)} ${labels.of(nf.format(r.rankTotal))}` : '–'}
        </span>
      </div>
      <dl className="mt-[0.6rem] grid grid-cols-4 gap-2 text-sm">
        <div>
          <dt className="text-parchment-400">{labels.w}/{labels.l}</dt>
          <dd><span className={UP}>{r.wins}</span> · <span className={DOWN}>{r.losses}</span></dd>
        </div>
        <div>
          <dt className="text-parchment-400">{labels.winrate}</dt>
          <dd className="text-parchment-50">{winrate(r.wins, r.losses)}</dd>
        </div>
        <div>
          <dt className="text-parchment-400">{labels.peak}</dt>
          <dd className="text-parchment-50">{r.highestRating > 0 ? r.highestRating : '–'}</dd>
        </div>
        <div>
          <dt className="text-parchment-400">{labels.streak}</dt>
          <dd title={last} className={r.streak > 0 ? UP : r.streak < 0 ? DOWN : 'text-parchment-50'}>{signed(r.streak)}</dd>
        </div>
      </dl>
    </article>
  );
}
