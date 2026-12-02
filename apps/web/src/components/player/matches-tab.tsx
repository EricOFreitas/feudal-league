import { getTranslations } from 'next-intl/server';
import { Link } from '@/i18n/navigation';
import { matchTypeKey } from '@/lib/format';
import { replayKind } from '@/lib/replay';
import { MatchLine, type PlayerMatch } from './match-lines';
import { CARD, CHIP } from './ui';

/** Filtro por tipo de partida (`?type=`): valor na URL → chave do rótulo. */
export const MATCH_FILTERS = [['all', 'all'], ['1v1', 'rm1v1'], ['team', 'rmTeam'], ['lobby', 'lobby'], ['other', 'other']] as const;
export type MatchFilter = (typeof MATCH_FILTERS)[number][0];
export const isMatchFilter = (v: string | undefined): v is MatchFilter => MATCH_FILTERS.some(([k]) => k === v);

const kindOf = (m: PlayerMatch): Exclude<MatchFilter, 'all'> => {
  const k = matchTypeKey(m.matchtypeId);
  return k === 'ranked1v1' ? '1v1' : k === 'rankedTeam' ? 'team' : k === 'lobby' ? 'lobby' : 'other';
};

type Props = {
  profileId: number;
  locale: string;
  matches: PlayerMatch[];
  filter: MatchFilter;
  analyses: Map<number, string>;
  storedReplays: Set<number>;
  isMine: boolean;
};

/** Aba Partidas do perfil (protótipo v5): filtro por tipo e a lista das últimas partidas com replay e análise. */
export async function MatchesTab({ profileId, locale, matches, filter, analyses, storedReplays, isMine }: Props) {
  const t = await getTranslations('player');
  const trp = await getTranslations('replay');
  if (matches.length === 0) return <p className="italic text-parchment-400">{t('noMatches')}</p>;

  const shown = matches.filter((m) => filter === 'all' || kindOf(m) === filter);
  const replays = new Map(shown.map((m) => [m.id, replayKind(m.id, m.completedAt, storedReplays)]));
  const href = (k: MatchFilter) => `/players/${profileId}?tab=matches${k === 'all' ? '' : `&type=${k}`}`;
  const labels = {
    win: t('win'), loss: t('loss'), vs: t('vs'), team: t('team'), unknownMap: t('unknownMap'), type: (k: ReturnType<typeof matchTypeKey>) => t(`typeShort.${k}`),
    analyze: t('analyze'), viewAnalysis: t('viewAnalysis'), analysisPending: t('analysisPending'),
    replay: { link: trp('link'), title: trp('title'), titleStored: trp('titleStored') },
  };

  return (
    <section className="flex flex-col gap-3">
      <nav aria-label={t('filter.label')} className="flex flex-wrap gap-[0.4rem]">
        {MATCH_FILTERS.map(([k, key]) => (
          <Link key={k} href={href(k)} scroll={false} aria-current={k === filter ? 'true' : undefined} className={CHIP}>
            {t(`filter.${key}`)}
            <span className="font-body tracking-normal text-parchment-400">{k === 'all' ? matches.length : matches.filter((m) => kindOf(m) === k).length}</span>
          </Link>
        ))}
      </nav>
      {shown.length === 0 ? (
        <p className="italic text-parchment-400">{t('filter.empty', { n: matches.length })}</p>
      ) : (
        <ul className={`${CARD} overflow-hidden`}>
          {shown.map((m, i) => (
            <MatchLine
              key={m.id} match={m} me={profileId} locale={locale} first={i === 0} labels={labels}
              analysis={analyses.get(m.id) ?? null} canAnalyze={isMine} replay={replays.get(m.id) ?? null}
            />
          ))}
        </ul>
      )}
      {[...replays.values()].some(Boolean) && <p className="text-[0.8rem] text-parchment-400">{t('replayNote')}</p>}
    </section>
  );
}
