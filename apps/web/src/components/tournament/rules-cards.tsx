import { Linkified } from '@/components/linkified';
import { CARD, CARD_TITLE } from './ui';

/** Aba Regras: tópicos da descrição, mapas (quando a descrição lista) e o formato tirado das configurações. */
export function RulesCards({ topics, maps, format, labels }: {
  topics: string[];
  maps: string[];
  /** Pares rótulo/valor (Suíço, Mata-mata, Final, Premiação…). */
  format: [string, string][];
  labels: { rules: string; maps: string; format: string };
}) {
  return (
    <section className="grid grid-cols-[repeat(auto-fit,minmax(280px,1fr))] items-start gap-4">
      {topics.length > 0 && (
        <div className={CARD}>
          <h3 className={CARD_TITLE}>{labels.rules}</h3>
          <ul className="mt-2 flex list-disc flex-col gap-[0.4rem] pl-[1.1rem] text-[0.9rem] leading-[1.35rem] text-parchment-200">
            {topics.map((tp, i) => <li key={i} className="[overflow-wrap:anywhere]"><Linkified text={tp} /></li>)}
          </ul>
        </div>
      )}
      {maps.length > 0 && (
        <div className={CARD}>
          <h3 className={CARD_TITLE}>{labels.maps} <span className="font-body text-sm text-parchment-400">· {maps.length}</span></h3>
          <ul className="mt-[0.6rem] flex flex-wrap gap-[0.4rem]">
            {maps.map((mp, i) => (
              <li key={i} className="rounded-[2px] border border-gold-700 bg-black/25 px-[0.55rem] py-[0.15rem] text-[0.85rem] text-parchment-200">{mp}</li>
            ))}
          </ul>
        </div>
      )}
      <div className={CARD}>
        <h3 className={CARD_TITLE}>{labels.format}</h3>
        <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-4 gap-y-[0.35rem] text-[0.9rem]">
          {format.map(([k, v]) => (
            <div key={k} className="contents">
              <dt className="text-parchment-400">{k}</dt>
              <dd className="text-parchment-50">{v}</dd>
            </div>
          ))}
        </dl>
      </div>
    </section>
  );
}
