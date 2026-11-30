import type { ReactNode } from 'react';
import { Check, ChevronDown } from 'lucide-react';
import { getTranslations } from 'next-intl/server';
import { PODIUM_MIN_GAMES, POINTS_LOSS, POINTS_WIN, replayLinkFresh, type LeagueMatchItem } from '@aoe2/sync';
import { Link } from '@/i18n/navigation';
import { divisionName } from '@/lib/leagues';
import { SITE_TZ, mapLabel, matchTypeKey } from '@/lib/format';
import { DivisionMark } from './division-mark';
import { ReplayLink } from './replay-links';

/**
 * Uma partida da liga: quem venceu quem, meta (mapa · tipo · data) e o expansor
 * "Por que contou?" feito com <details>/<summary> (sem JavaScript).
 * `admin` é o formulário de anular/restaurar, só pro dono (vem pronto da página).
 */
type Props = {
  lm: LeagueMatchItem; locale: string; admin?: ReactNode;
  /** Pontos da liga (vitória/derrota). */
  points?: { win: number; loss: number };
  /** profile_ids dos membros ativos: quem não está aqui é adversário de fora (regra da Liga Global). */
  memberProfileIds?: Set<number>;
  /** Liga mensal: nome do mês e partidas de cada jogador no mês, pro bloco "Pódio do mês". */
  podium?: { month: string; games: Map<number, number> };
};

export async function LeagueMatchRow({ lm, locale, admin, points, memberProfileIds, podium }: Props) {
  const t = await getTranslations('leagues');
  const tw = await getTranslations('leagues.detail.why');
  const tf = await getTranslations('leagues.detail.facts');
  const td = await getTranslations('division');
  const tp = await getTranslations('player');
  const tpo = await getTranslations('podium.why');
  const trp = await getTranslations('replay');
  const dtm = new Intl.DateTimeFormat(locale, { dateStyle: 'short', timeStyle: 'short', timeZone: SITE_TZ });

  const voided = lm.status === 'voided';
  const wm = lm.match.members.find((m) => m.profileId === lm.winner.profileId);
  const lmm = lm.match.members.find((m) => m.profileId === lm.loser.profileId);
  const typeKey = matchTypeKey(lm.match.matchtypeId);
  const division = divisionName(lm.division, td);
  const map = lm.match.mapName ? mapLabel(lm.match.mapName) : tp('unknownMap');

  const pw = points?.win ?? POINTS_WIN, pl = points?.loss ?? POINTS_LOSS;
  const outsider = memberProfileIds
    ? [lm.winner, lm.loser].find((p) => !memberProfileIds.has(p.profileId))
    : undefined;
  const outsiderRating = outsider ? lm.match.members.find((m) => m.profileId === outsider.profileId)?.oldRating : undefined;
  const checks: { text: string; bad?: boolean }[] = [
    { text: tw('twoPlayers') },
    outsider
      ? { text: tw('nonMember', { division, rating: outsiderRating ?? '–' }) }
      : { text: podium ? tpo('division', { division, month: podium.month }) : tw('sameDivision', { division }) },
    { text: tw('afterJoin') },
    { text: typeKey === 'lobby' ? tw('lobbyCounts') : typeKey === 'ranked1v1' ? tw('rankedCounts') : tw('otherCounts') },
    voided
      ? { text: lm.voidReason ? tw('voidedReason', { reason: lm.voidReason }) : tw('voided'), bad: true }
      : { text: tw('points', { winner: lm.winner.alias, loser: lm.loser.alias, w: pw, l: pl }) },
  ];
  const gamesLine = (playerId: number) => {
    const count = podium?.games.get(playerId) ?? 0;
    const left = PODIUM_MIN_GAMES - count;
    return left > 0 ? tpo('missing', { count, left, min: PODIUM_MIN_GAMES }) : tpo('eligible', { count });
  };
  const podiumLines = podium && (voided
    ? [{ k: tpo('label'), v: tpo('voided', { month: podium.month }) }]
    : [
      { k: tpo('label'), v: tpo('counts', { month: podium.month, division }) },
      { k: lm.winner.alias, v: gamesLine(lm.winner.id) },
      { k: lm.loser.alias, v: gamesLine(lm.loser.id) },
    ]);
  const facts: { k: string; v: string; mono?: boolean }[] = [
    { k: tf('match'), v: `#${lm.matchId}`, mono: true },
    { k: tf('type'), v: typeKey === 'lobby' ? tf('typeLobby', { n: lm.match.matchtypeId }) : typeKey === 'ranked1v1' ? tf('typeRanked', { n: lm.match.matchtypeId }) : tf('typeOther', { type: tp(`matchType.${typeKey}`), n: lm.match.matchtypeId }) },
    { k: tf('map'), v: map },
    { k: tf('ended'), v: dtm.format(lm.match.completedAt) },
    { k: tf('result'), v: tf('resultValue', { name: lm.winner.alias }) },
    { k: tf('ratingBefore'), v: tf('ratingValue', { winner: lm.winner.alias, wr: wm?.oldRating ?? '–', loser: lm.loser.alias, lr: lmm?.oldRating ?? '–' }) },
    { k: tf('detected'), v: dtm.format(lm.createdAt) },
  ];

  return (
    <li className={`panel p-4 ${voided ? 'opacity-60' : ''}`}>
      <div className="relative space-y-1 text-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <span className="tag"><DivisionMark nameKey={lm.division.nameKey} className="h-3.5 w-3.5" />{division}</span>
            <Link href={`/players/${lm.winner.profileId}`} className="font-display !text-parchment-50">{lm.winner.alias}</Link>
            <span className="text-parchment-400">({wm?.oldRating ?? '–'})</span>
            <span className="text-moss-500">{t('beat')}</span>
            <Link href={`/players/${lm.loser.profileId}`} className="font-display !text-parchment-50">{lm.loser.alias}</Link>
            <span className="text-parchment-400">({lmm?.oldRating ?? '–'})</span>
            {voided && <span className="text-crimson-500">{lm.voidReason ? t('voidedReason', { reason: lm.voidReason }) : t('voided')}</span>}
          </div>
          {(admin || replayLinkFresh(lm.match.completedAt)) && (
            <div className="flex items-center gap-3">
              {replayLinkFresh(lm.match.completedAt) && <ReplayLink matchId={lm.matchId} label={trp('link')} title={trp('title')} className="text-xs" />}
              {admin}
            </div>
          )}
        </div>

        <details className="group">
          <summary className="flex w-fit cursor-pointer list-none flex-wrap items-center gap-x-3 gap-y-1 text-parchment-300 [&::-webkit-details-marker]:hidden">
            <span>{map} · {tp(`matchType.${typeKey}`)} · {dtm.format(lm.playedAt)}</span>
            <span className="inline-flex items-center gap-1 text-gold-300 group-hover:text-gold-400 group-hover:underline">
              {voided ? tw('toggleVoided') : tw('toggle')}
              <ChevronDown className="h-3.5 w-3.5 transition-transform group-open:rotate-180" />
            </span>
          </summary>

          <div className="mt-2 flex flex-wrap gap-x-8 gap-y-4 border-t border-gold-700/50 pt-3.5">
            <div className="min-w-0 flex-[1_1_260px]">
              <p className="kicker mb-2">{voided ? tw('titleVoided') : tw('title')}</p>
              <ul className="flex flex-col gap-1.5">
                {checks.map((c, i) => (
                  <li key={i} className={`flex items-start gap-2 ${c.bad ? 'text-crimson-500' : 'text-moss-500'}`}>
                    <Check className="mt-0.5 h-4 w-4 flex-none" strokeWidth={2.2} />
                    <span className={c.bad ? 'text-crimson-500' : 'text-parchment-200'}>{c.text}</span>
                  </li>
                ))}
              </ul>
              {podiumLines && (
                <>
                  <p className="kicker mt-4 mb-2">{tpo('title')}</p>
                  <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-[0.85rem] gap-y-[0.3rem] text-sm">
                    {podiumLines.map((l) => (
                      <div key={l.k} className="contents">
                        <dt className="text-parchment-400">{l.k}</dt>
                        <dd className="text-parchment-200">{l.v}</dd>
                      </div>
                    ))}
                  </dl>
                  <details className="mt-[0.6rem] text-[0.85rem] leading-5 text-parchment-300">
                    <summary className="cursor-pointer text-gold-300">{tpo('rulesTitle')}</summary>
                    <ul className="mt-[0.4rem] flex flex-col gap-1 pl-1">
                      <li>{tpo('rule1', { min: PODIUM_MIN_GAMES })}</li>
                      <li>{tpo('rule2')}</li>
                      <li>{tpo('rule3')}</li>
                      <li>{tpo('rule4')}</li>
                    </ul>
                  </details>
                </>
              )}
            </div>
            <div className="min-w-0 flex-[1_1_220px]">
              <p className="kicker mb-2">{tf('title')}</p>
              <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3.5 gap-y-1">
                {facts.map((f) => (
                  <div key={f.k} className="contents">
                    <dt className="text-parchment-400">{f.k}</dt>
                    <dd className={`text-parchment-50 [overflow-wrap:anywhere] ${f.mono ? 'font-mono' : ''}`}>{f.v}</dd>
                  </div>
                ))}
              </dl>
              <p className="mt-2.5 text-[0.8rem] leading-[1.15rem] text-parchment-400">{tf('wrong')}</p>
            </div>
          </div>
        </details>
      </div>
    </li>
  );
}
