import { getTranslations } from 'next-intl/server';
import { ExternalLink, ShieldCheck } from 'lucide-react';
import type { Player, PlayerRating } from '@aoe2/db';
import type { BadgeKey, MedalItem, TrainingFocus } from '@aoe2/sync';
import { Link } from '@/i18n/navigation';
import { Flag } from '@/components/flag';
import { BadgeList } from '@/components/badge-list';
import { BestMedalIcon } from '@/components/medal';
import { agoParts } from '@/lib/format';
import { divisionName } from '@/lib/leagues';
import { METRIC_LABEL, fmtMetric } from '@/lib/metrics-format';
import { FollowToggle } from './follow-toggle';
import type { Membership } from './league-positions';
import { DOWN, SMALL_BTN, UP, signed, toneOf } from './ui';

type Props = {
  player: Pick<Player, 'id' | 'profileId' | 'alias' | 'country' | 'clan' | 'steamId64' | 'claimedByUserId' | 'lastSyncedAt' | 'lastSyncError'>;
  locale: string;
  /** Clã do jogo com página no site (o primeiro); sem ele, cai no clã cru do perfil ou no país. */
  clan: { slug: string; name: string } | null;
  apiError: string | null;
  isMine: boolean;
  canClaim: boolean;
  logged: boolean;
  following: boolean;
  myFollows: number;
  best: MedalItem | null;
  badges: BadgeKey[];
  rm1v1: PlayerRating | null;
  rmTeam: PlayerRating | null;
  /** Liga da faixa de números (Global, ou a primeira) e a variação da última semana. */
  home: Membership | null;
  weekDelta: number | null;
  focus: TrainingFocus | null;
  /** Link da aba Números (o foco de treino da faixa leva pra lá). */
  numbersHref: string;
  /** Aba aberta: seguir e deixar de seguir voltam pra ela. */
  tab: string;
};

/**
 * Cabeçalho compacto do perfil (protótipo v5): bandeira, nick, profile_id, Steam, sincronização, seguir/reivindicar,
 * badges e a faixa de números (RM 1v1, RM em time, liga, foco de treino). Aparece em todas as abas.
 */
export async function PlayerHeader(p: Props) {
  const { player, locale } = p;
  const t = await getTranslations('player');
  const tc = await getTranslations('common');
  const tf = await getTranslations('following');
  const tfo = await getTranslations('focus');
  const tlg = await getTranslations('leagues');
  const td = await getTranslations('division');

  const nf = new Intl.NumberFormat(locale);
  const ago = agoParts(player.lastSyncedAt);
  const countryName = player.country ? new Intl.DisplayNames([locale], { type: 'region' }).of(player.country.toUpperCase()) : null;
  const syncError = p.apiError ?? player.lastSyncError;

  // faixa de números: só o que o jogador tem
  type Item = { key: string; label: string; body: React.ReactNode };
  const items: Item[] = [];
  const ratingItem = (key: string, label: string, r: PlayerRating) => {
    const atPeak = r.highestRating > 0 && r.rating >= r.highestRating;
    const sub = r.highestRating <= 0 ? null
      : atPeak ? <span className={`text-[0.8rem] ${UP}`} title={t('strip.atPeakTitle', { streak: signed(r.streak) })}>{t('strip.atPeak')}{r.streak !== 0 && ` · ${signed(r.streak)}`}</span>
      : <span className="text-[0.8rem] text-parchment-400">{t('strip.peak', { n: r.highestRating })}</span>;
    items.push({ key, label, body: <dd className="flex items-baseline gap-2"><span className="stat-num text-[1.6rem] leading-[1.2]">{r.rating}</span>{sub}</dd> });
  };
  if (p.rm1v1) ratingItem('rm1v1', t('strip.rm1v1'), p.rm1v1);
  if (p.rmTeam) ratingItem('rmTeam', t('strip.rmTeam'), p.rmTeam);
  if (p.home) {
    const h = p.home;
    items.push({
      key: 'league',
      label: t('strip.league', { league: h.league.isGlobal ? tlg('global') : h.league.name, division: divisionName(h.division, td) }),
      body: (
        <dd className="flex items-baseline gap-2">
          <span className="stat-num text-[1.6rem] leading-[1.2]">{h.position > 0 ? t('evolution.pos', { pos: h.position }) : '—'}</span>
          {p.weekDelta != null
            ? <span className={`text-[0.8rem] ${toneOf(p.weekDelta)}`}>{t('strip.week', { delta: signed(p.weekDelta) })}</span>
            : h.position > 0 && <span className="text-[0.8rem] text-parchment-400">{t('of', { total: nf.format(h.total) })}</span>}
        </dd>
      ),
    });
  }
  const f = p.focus;
  if (f && (f.kind === 'focus' || f.kind === 'ahead')) {
    let goal: string, sub: React.ReactNode = null;
    if (f.kind === 'focus') {
      goal = t(`strip.goal.${METRIC_LABEL[f.key]}`);
      // com os dois tipos de mapa, os números do tipo com mais partidas
      const { open, closed } = f.byKind;
      const one = open && closed ? (closed.n > open.n ? closed : open) : (open ?? closed);
      if (one) sub = <span className={`text-[0.8rem] ${DOWN}`}>{t('strip.focusVs', { mine: fmtMetric(f.key, one.mine), target: fmtMetric(f.key, one.target), level: f.level })}</span>;
    } else {
      goal = t('strip.ahead');
    }
    items.push({
      key: 'focus',
      label: tfo('title'),
      body: (
        <dd>
          <Link href={p.numbersHref} scroll={false} className="inline-block leading-tight text-parchment-50 no-underline hover:text-gold-300 hover:no-underline">
            {goal}{sub && <><br />{sub}</>}
          </Link>
        </dd>
      ),
    });
  }

  return (
    <header className="panel px-6 py-5">
      <div className="relative z-[1] flex flex-wrap items-start justify-between gap-4">
        <div className="flex min-w-0 items-center gap-4">
          <Flag code={player.country} className="text-[2.75rem] leading-none" />
          <div className="min-w-0">
            <p className="kicker">
              {p.clan ? <Link href={`/clans/${p.clan.slug}`} className="text-gold-500">[{p.clan.name}]</Link>
                : player.clan ? `[${player.clan}]` : countryName ?? ''}
            </p>
            <h1 className="flex items-center gap-2 text-[length:clamp(1.75rem,4.5vw,2.125rem)] font-semibold leading-[1.15] text-gold-300">
              <span className="min-w-0 [overflow-wrap:anywhere]">{player.alias}</span>
              {p.best && <BestMedalIcon medal={p.best} locale={locale} />}
            </h1>
            <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-parchment-300">
              <span>{t('profileId')} <span className="font-mono text-parchment-200">{player.profileId}</span></span>
              {player.steamId64 && (
                <a href={`https://steamcommunity.com/profiles/${player.steamId64}`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1">
                  {t('steam')} <ExternalLink className="h-3 w-3" />
                </a>
              )}
              <span className="text-parchment-400">{ago ? t('synced', { ago: tc(`ago.${ago.key}`, { n: ago.n }) }) : t('neverSynced')}</span>
            </p>
            {syncError && <p className={`mt-1 text-sm ${DOWN}`}>{t('syncError', { error: syncError })}</p>}
            {p.badges.length > 0 && (
              <Link href="/supporters" className="mt-2 flex w-fit hover:no-underline"><BadgeList badges={p.badges} /></Link>
            )}
          </div>
        </div>
        <div className="flex flex-none flex-wrap items-center gap-2">
          {p.isMine ? (
            <span className="tag border-moss-500 text-parchment-50"><ShieldCheck className="h-3.5 w-3.5 text-moss-500" aria-hidden />{t('yours')}</span>
          ) : player.claimedByUserId ? (
            <span className="tag border-moss-500 text-parchment-50"><ShieldCheck className="h-3.5 w-3.5 text-moss-500" aria-hidden />{t('claimed')}</span>
          ) : p.canClaim ? (
            <a href={`/auth/steam?next=/${locale}/players/${player.profileId}?claimed=1`} className={SMALL_BTN}>{t('claim')}</a>
          ) : null}
          {p.isMine ? (
            <Link href="/following" className={SMALL_BTN}>{tf('mine', { n: p.myFollows })}</Link>
          ) : (
            <FollowToggle
              playerId={player.id} locale={locale} logged={p.logged} following={p.following} tab={p.tab}
              labels={{ follow: tf('follow'), following: tf('following'), unfollow: tf('unfollow') }}
            />
          )}
        </div>
      </div>
      {items.length > 0 && (
        <dl className="relative z-[1] mt-4 grid grid-cols-[repeat(auto-fit,minmax(150px,1fr))] gap-x-5 gap-y-3 border-t border-gold-700/50 pt-[0.9rem]">
          {items.map((it) => (
            <div key={it.key}>
              <dt className="text-[0.8rem] text-parchment-400">{it.label}</dt>
              {it.body}
            </div>
          ))}
        </dl>
      )}
    </header>
  );
}
