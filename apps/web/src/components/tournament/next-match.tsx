import { ChevronDown } from 'lucide-react';
import { LOSS_TEXT, WIN_TEXT } from './ui';

export type PathTone = 'win' | 'loss' | 'next' | 'plain' | 'muted';
export type PathRow = { label: string; value: string; tone: PathTone };
type Side = { name: string; sub: string };

const TONE: Record<PathTone, string> = {
  win: WIN_TEXT, loss: LOSS_TEXT, next: 'text-gold-300', plain: 'text-parchment-50', muted: 'text-parchment-400',
};
const NUMERALS = ['I.', 'II.', 'III.', 'IV.', 'V.'];

/**
 * Cartão "Sua próxima partida" da visão geral: os dois times, quando e formato, "Como jogar" recolhido e, à direita,
 * o seu caminho (rodadas jogadas, a atual e a classificação). O "Como jogar" é um <details>: abre sem JS.
 */
export function NextMatchCard({ kicker, me, opp, vs, facts, how, steps, pathTitle, path }: {
  kicker: string;
  me: Side;
  opp: Side;
  vs: string;
  /** Pares rótulo/valor da linha de baixo ("Quando", "Formato"). */
  facts: [string, string][];
  how: string;
  steps: string[];
  pathTitle: string;
  path: PathRow[];
}) {
  return (
    <section className="panel border-gold-500 p-5">
      <div className="flex flex-wrap items-stretch gap-x-8 gap-y-5">
        <div className="min-w-0 flex-[2_1_340px]">
          <p className="kicker">{kicker}</p>
          <div className="mt-[0.6rem] grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-3">
            <SideBlock side={me} />
            <span className="font-display text-gold-500">{vs}</span>
            <SideBlock side={opp} right />
          </div>
          <details className="group mt-[0.85rem]">
            <summary className="flex cursor-pointer list-none flex-wrap items-center gap-x-5 gap-y-2 border-t border-gold-700/50 pt-3 text-sm [&::-webkit-details-marker]:hidden">
              {facts.map(([k, v]) => (
                <span key={k}><span className="text-parchment-400">{k} </span><span className="text-parchment-50">{v}</span></span>
              ))}
              <span className="ml-auto inline-flex items-center gap-[0.3rem] text-gold-300 hover:text-gold-400">
                {how}<ChevronDown className="h-3.5 w-3.5 transition-transform group-open:rotate-180" aria-hidden />
              </span>
            </summary>
            <ol className="mt-[0.6rem] flex flex-col gap-[0.3rem] text-sm text-parchment-200">
              {steps.map((s, i) => <li key={i}><span className="font-display text-gold-300">{NUMERALS[i]}</span> {s}</li>)}
            </ol>
          </details>
        </div>
        {path.length > 0 && (
          <div className="min-w-0 flex-[1_1_220px] border-l border-gold-700/50 pl-5">
            <p className="kicker">{pathTitle}</p>
            <ul className="mt-[0.6rem] flex flex-col gap-[0.45rem] text-sm">
              {path.map((r, i) => (
                <li key={i} className="flex justify-between gap-2">
                  <span className="text-parchment-200">{r.label}</span>
                  <span className={`text-right ${TONE[r.tone]}`}>{r.value}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </section>
  );
}

function SideBlock({ side, right }: { side: Side; right?: boolean }) {
  return (
    <div className={`min-w-0 ${right ? 'text-right' : ''}`}>
      <div className="font-display text-[1.15rem] text-parchment-50 [overflow-wrap:anywhere]">{side.name}</div>
      {side.sub && <div className="text-[0.85rem] text-parchment-400">{side.sub}</div>}
    </div>
  );
}
