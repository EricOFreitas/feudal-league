import type { Match, MatchMember } from '@aoe2/db';
import { civName } from '@aoe2/aoe-api';
import { replayPath } from '@aoe2/sync';
import { Link } from '@/i18n/navigation';
import { mapLabel, matchTypeKey } from '@/lib/format';
import type { ReplayKind } from '@/lib/replay';
import { DOWN, UP, matchWhen, signed } from './ui';

export type PlayerMatch = Match & { members: MatchMember[] };

type BaseLabels = { win: string; loss: string; vs: string; unknownMap: string; type: (k: ReturnType<typeof matchTypeKey>) => string };

/** O que as duas linhas usam: resultado, variação, aliados, adversários e duração, do ponto de vista de `me`. */
function view(match: PlayerMatch, me: number) {
  const mine = match.members.find((m) => m.profileId === me);
  return {
    mine,
    won: mine?.outcome === 1,
    delta: mine ? mine.newRating - mine.oldRating : 0,
    allies: match.members.filter((m) => m.profileId !== me && mine && m.team === mine.team),
    foes: match.members.filter((m) => !mine || m.team !== mine.team),
    mins: Math.round((match.completedAt.getTime() - match.startedAt.getTime()) / 60000),
  };
}

const edgeOf = (mine: MatchMember | undefined, won: boolean) => (!mine ? 'bg-gold-700' : won ? 'bg-moss-500' : 'bg-crimson-500');
const ROW = 'grid grid-cols-[4px_minmax(0,1fr)_auto] items-center gap-3 pr-4';
const RULE = 'border-t border-gold-700/40';

function Result({ mine, won, delta, labels }: { mine: MatchMember | undefined; won: boolean; delta: number; labels: BaseLabels }) {
  return (
    <span className={`font-display ${!mine ? 'text-parchment-400' : won ? UP : DOWN}`}>
      {mine ? (won ? labels.win : labels.loss) : '–'}{mine && delta !== 0 && ` ${signed(delta)}`}
    </span>
  );
}

/** Linha curta de "Últimas partidas" na Visão geral: resultado, mapa, civ, tipo e adversários com rating. */
export function RecentMatchLine({ match, me, locale, first, labels }: { match: PlayerMatch; me: number; locale: string; first: boolean; labels: BaseLabels }) {
  const v = view(match, me);
  return (
    <li className={`${ROW} py-[0.55rem] ${first ? '' : RULE}`}>
      <span className={`self-stretch ${edgeOf(v.mine, v.won)}`} aria-hidden />
      <div className="min-w-0 text-[0.9rem] leading-[1.3]">
        <div className="flex flex-wrap items-baseline gap-x-2 gap-y-[0.15rem]">
          <Result mine={v.mine} won={v.won} delta={v.delta} labels={labels} />
          <span className="text-parchment-50">{match.mapName ? mapLabel(match.mapName) : labels.unknownMap}</span>
          <span className="text-parchment-400"><span className="hidden sm:inline">· </span>{v.mine && `${civName(v.mine.civId)} · `}{labels.type(matchTypeKey(match.matchtypeId))}</span>
        </div>
        <div className="truncate text-[0.82rem] text-parchment-300">
          {labels.vs}{' '}
          {v.foes.map((m, i) => (
            <span key={m.profileId}>{i > 0 && ', '}<Link href={`/players/${m.profileId}`} className="text-parchment-300 hover:text-gold-300">{m.alias ?? `#${m.profileId}`}</Link> ({m.oldRating})</span>
          ))}
        </div>
      </div>
      <div className="whitespace-nowrap text-right text-[0.78rem] leading-[1.15rem] text-parchment-400">
        {matchWhen(match.completedAt, locale)}<br />{v.mins} min
      </div>
    </li>
  );
}

/** Jogador da linha completa: nick (link), rating antes da partida e civ. */
function Who({ m }: { m: MatchMember }) {
  return (
    <span>
      <Link href={`/players/${m.profileId}`} className="text-parchment-200 hover:text-gold-300">{m.alias ?? `#${m.profileId}`}</Link>
      <span className="text-parchment-400"> ({m.oldRating}, {civName(m.civId)})</span>
    </span>
  );
}

type FullLabels = BaseLabels & {
  team: string;
  analyze: string; viewAnalysis: string; analysisPending: string;
  replay: { link: string; title: string; titleStored: string };
};

/**
 * Linha da aba Partidas (protótipo v5): tudo o que o MatchRow mostra (aliados e adversários com rating e civ, análise,
 * replay), no formato de lista do protótipo.
 */
export function MatchLine({ match, me, locale, first, labels, analysis, canAnalyze, replay }: {
  match: PlayerMatch; me: number; locale: string; first: boolean; labels: FullLabels;
  /** Status da análise desta partida pro jogador (null = nenhuma). */
  analysis: string | null;
  /** Visitante é o dono do perfil e pode pedir análise. */
  canAnalyze: boolean;
  replay: ReplayKind;
}) {
  const v = view(match, me);
  const analysisLink = !v.mine ? null
    : analysis === 'done' ? <Link href={`/analyses/${match.id}/${me}`} className="text-gold-300">{labels.viewAnalysis}</Link>
    : analysis ? <Link href={`/analyses/${match.id}/${me}`} className="text-parchment-300">{labels.analysisPending}</Link>
    : canAnalyze ? <Link href={`/analyses/${match.id}/${me}`} className="text-gold-300">{labels.analyze}</Link>
    : null;

  return (
    <li className={`${ROW} py-[0.6rem] ${first ? '' : RULE}`}>
      <span className={`self-stretch ${edgeOf(v.mine, v.won)}`} aria-hidden />
      <div className="min-w-0 text-[0.9rem] leading-[1.3]">
        <div className="flex flex-wrap items-baseline gap-x-2 gap-y-[0.15rem]">
          <Result mine={v.mine} won={v.won} delta={v.delta} labels={labels} />
          <span className="rounded-[2px] border border-gold-700 px-[0.4rem] text-xs text-parchment-200">{labels.type(matchTypeKey(match.matchtypeId))}</span>
          <span className="text-parchment-50">{match.mapName ? mapLabel(match.mapName) : labels.unknownMap}</span>
          {v.mine && <span className="text-parchment-400"><span className="hidden sm:inline">· </span>{civName(v.mine.civId)}</span>}
        </div>
        <div className="text-[0.82rem] text-parchment-300 [overflow-wrap:anywhere]">
          {v.allies.length > 0 && <>{labels.team}: {v.allies.map((m, i) => <span key={m.profileId}>{i > 0 && ', '}<Who m={m} /></span>)} · </>}
          {labels.vs} {v.foes.map((m, i) => <span key={m.profileId}>{i > 0 && ', '}<Who m={m} /></span>)}
        </div>
      </div>
      <div className="flex flex-col items-end gap-[0.1rem] whitespace-nowrap text-[0.78rem] leading-[1.15rem] text-parchment-400">
        <span>{matchWhen(match.completedAt, locale)} · {v.mins} min</span>
        {(replay || analysisLink) && (
          <span className="flex gap-3">
            {replay && <a href={replayPath(match.id)} rel="nofollow" title={replay === 'stored' ? labels.replay.titleStored : labels.replay.title} className="text-gold-300">{labels.replay.link}</a>}
            {analysisLink}
          </span>
        )}
      </div>
    </li>
  );
}
