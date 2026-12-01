import type { ReactNode } from 'react';
import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { notFound } from 'next/navigation';
import {
  CLAN_ACTIVITY_OPTIONS, CLAN_DUO_DAYS, CLAN_DUO_MIN_GAMES, canManageClan, clanBySlug, clanClosedWeeks, clanDuos, clanOfficers, clanRanking, clanWeekRanking, currentWeekKey, isoWeek, manualClanMembers,
  type ClanDuo, type ClanMode, type ClanRankRow,
} from '@aoe2/sync';
import { Breadcrumbs } from '@/components/breadcrumbs';
import { Flag } from '@/components/flag';
import { Link } from '@/i18n/navigation';
import { SITE_TZ, agoParts } from '@/lib/format';
import { getSession } from '@/lib/session';
import { clanActivityAction, clanAddMemberAction, clanDiscordAction, clanMemberInactiveAction, clanRemoveMemberAction } from '../actions';

type Props = {
  params: Promise<{ locale: string; slug: string }>;
  searchParams: Promise<{ mode?: string; week?: string; sort?: string; ok?: string; err?: string; name?: string }>;
};

const OKS = ['created', 'added', 'removed', 'activity', 'marked', 'unmarked', 'discord', 'discordRemoved'] as const;
const ERRS = ['invalid', 'rate', 'api', 'forbidden', 'ambiguous', 'already', 'player_not_found', 'discord'] as const;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const clan = await clanBySlug(slug);
  return { title: clan ? clan.name : 'Clã' };
}

/** Página do clã: ranking por modo (ao vivo ou de um fechamento semanal), inativos e administração do líder/oficiais. */
export default async function ClanPage({ params, searchParams }: Props) {
  const { locale, slug } = await params;
  const sp = await searchParams;
  setRequestLocale(locale);
  const t = await getTranslations('clans');
  const tn = await getTranslations('nav');
  const tc = await getTranslations('common');
  const clan = await clanBySlug(slug);
  if (!clan) notFound();

  const duosView = sp.mode === 'duos';
  const duoSort = sp.sort === 'games' ? 'games' : 'rate';
  const mode: ClanMode = sp.mode === '1v1' ? '1v1' : 'team';
  const modeLabel = t(`tabs.${mode === 'team' ? 'team' : 'solo'}`);
  const weeks = await clanClosedWeeks(clan.id);
  const week = sp.week && weeks.includes(sp.week) ? sp.week : null;
  const session = await getSession();
  const canManage = await canManageClan(clan.id, session?.uid);
  const live = week || duosView ? null : await clanRanking(clan, mode);
  const closedRows = week && !duosView ? await clanWeekRanking(clan.id, mode, week) : null;
  const duos = duosView ? await clanDuos(clan.id, duoSort) : null;
  const officers = await clanOfficers(clan.id);
  const manual = await manualClanMembers(clan.id);
  const manualCount = manual.length;
  const cur = isoWeek(currentWeekKey());
  const base = live?.baseWeek ? isoWeek(live.baseWeek) : null;
  const shown = week ? isoWeek(week) : null;
  const href = (q: { mode?: ClanMode; week?: string | null }) => {
    const m = q.mode ?? mode;
    const w = q.week === undefined ? week : q.week;
    const qs = new URLSearchParams({ ...(m === '1v1' ? { mode: '1v1' } : {}), ...(w ? { week: w } : {}) }).toString();
    return `/clans/${clan.slug}${qs ? `?${qs}` : ''}`;
  };
  const ok = (OKS as readonly string[]).includes(sp.ok ?? '') ? sp.ok : null;
  const err = (ERRS as readonly string[]).includes(sp.err ?? '') ? sp.err : null;
  const ago = agoParts(clan.rosterSyncedAt);
  const dDate = new Intl.DateTimeFormat(locale, { dateStyle: 'short', timeZone: SITE_TZ });
  const hidden = <><input type="hidden" name="locale" value={locale} /><input type="hidden" name="slug" value={clan.slug} /></>;
  const tab = 'rounded-[3px] border px-3 py-1.5 font-display text-[0.72rem] tracking-[0.15em] uppercase hover:border-gold-500 hover:!text-gold-300 hover:no-underline';
  const field = 'w-full rounded border border-gold-700/60 bg-stone-950/60 px-3 py-2 text-parchment-50';

  return (
    <div className="space-y-10">
      <Breadcrumbs items={[{ label: tn('clans'), href: '/clans' }, { label: clan.name }]} />
      {ok && <div className="panel border-moss-500 p-4 text-parchment-50">{t(`ok.${ok}`, { name: sp.name ?? '' })}</div>}
      {err && <div className="panel border-crimson-500 p-4 text-parchment-50">{t(`err.${err}`)}</div>}

      <header className="panel corners p-6">
        <p className="kicker">{t('detail.kicker')}</p>
        <h1 className="text-3xl font-semibold text-gold-300 sm:text-4xl">{clan.name}</h1>
        {clan.fullName && <p className="mt-1 text-parchment-300">{clan.fullName}</p>}
        {clan.description && <p className="mt-3 max-w-2xl whitespace-pre-line text-parchment-200">{clan.description}</p>}
        <p className="mt-3 flex flex-wrap gap-x-3 gap-y-1 text-sm text-parchment-300">
          <span>{t('detail.membersLine', { game: clan.gameMemberCount })}</span>
          {manualCount > 0 && <span>{t('detail.manualLine', { count: manualCount })}</span>}
          {ago && <span className="text-parchment-400">{t('detail.synced', { ago: tc(`ago.${ago.key}`, { n: ago.n }) })}</span>}
        </p>
        {clan.missingSince && <p className="mt-2 text-sm text-crimson-500">{t('detail.missing', { date: dDate.format(clan.missingSince) })}</p>}
        {clan.discordUrl && (
          <p className="mt-4">
            <a href={clan.discordUrl} target="_blank" rel="noopener noreferrer nofollow" className="btn btn-ghost hover:no-underline">{t('detail.discord')} ↗</a>
          </p>
        )}
      </header>

      <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_19rem]">
        <section className="panel p-4 sm:p-6">
          <div className="relative z-[1]">
            <nav aria-label={t('title')} className="mb-4 flex flex-wrap gap-2">
              {(['team', '1v1'] as const).map((m) => (
                <Link key={m} href={href({ mode: m, week: null })} scroll={false} aria-current={!duosView && m === mode ? 'page' : undefined}
                  className={`${tab} ${!duosView && m === mode ? 'border-gold-500 bg-gold-600/30 !text-gold-300' : 'border-gold-700 !text-parchment-400'}`}>
                  {t(`tabs.${m === 'team' ? 'team' : 'solo'}`)}
                </Link>
              ))}
              <Link href={`/clans/${clan.slug}?mode=duos`} scroll={false} aria-current={duosView ? 'page' : undefined}
                className={`${tab} ${duosView ? 'border-gold-500 bg-gold-600/30 !text-gold-300' : 'border-gold-700 !text-parchment-400'}`}>
                {t('tabs.duos')}
              </Link>
            </nav>

            {duos && <DuoSection duos={duos} sort={duoSort} slug={clan.slug} t={t} dDate={dDate} />}
            {!duos && <>

            <p className="font-display text-lg text-parchment-50">{shown ? t('closed', shown) : t('live', cur)}</p>
            <p className="text-sm text-parchment-300">
              {shown ? t('closedHint') : base ? t('liveHint', { week: base.week }) : t('liveNoBase')}
              {!shown && <> {clan.activityDays ? t('ruleDays', { mode: modeLabel, days: clan.activityDays }) : t('ruleAll', { mode: modeLabel })}</>}
            </p>
            {weeks.length > 0 && (
              <p className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-parchment-400">
                <span>{t('weeks')}:</span>
                <Link href={href({ week: null })} scroll={false} aria-current={!week ? 'page' : undefined} className={!week ? '!text-gold-300' : ''}>{t('weekLive')}</Link>
                {weeks.slice(0, 8).map((w) => (
                  <Link key={w} href={href({ week: w })} scroll={false} aria-current={w === week ? 'page' : undefined} className={w === week ? '!text-gold-300' : ''}>
                    {t('weekItem', { week: isoWeek(w).week })}
                  </Link>
                ))}
              </p>
            )}

            <div className="mt-4">
              {(live ? live.active : closedRows ?? []).length === 0
                ? <p className="italic text-parchment-400">{t('noActive', { mode: modeLabel })}</p>
                : <RankTable rows={live ? live.active : closedRows ?? []} t={t}
                    manage={canManage && live ? { hidden: <>{hidden}<input type="hidden" name="mode" value={mode} /></>, label: t('admin.mark'), title: (name) => t('admin.markTitle', { name }) } : undefined} />}
            </div>

            {live && live.inactive.length > 0 && (
              <details className="mt-5 text-sm">
                <summary className="cursor-pointer text-gold-300">{t('inactive', { count: live.inactive.length })}</summary>
                <p className="mt-2 text-xs text-parchment-400">{t('inactiveHint', { mode: modeLabel })}</p>
                <ul className="mt-2 divide-y divide-gold-700/40">
                  {live.inactive.map((r) => {
                    const last = agoParts(r.lastMatchAt);
                    return (
                      <li key={r.playerId} className="flex items-center justify-between gap-3 py-1.5">
                        <Link href={`/players/${r.profileId}`} className="flex min-w-0 items-center gap-2 !text-parchment-200">
                          <Flag code={r.country} /><span className="truncate">{r.alias}</span>
                        </Link>
                        <span className="flex shrink-0 items-center gap-2 text-right text-xs text-parchment-400">
                          {r.markedInactive && <span className="rounded-[2px] border border-gold-700/60 px-1.5 text-[0.7rem] text-parchment-300">{t('markedTag')}</span>}
                          <span>
                            {r.rating ? `${r.rating}` : t('noRating')}
                            {last && <> · {t('lastMatch', { ago: tc(`ago.${last.key}`, { n: last.n }) })}</>}
                          </span>
                          {canManage && r.markedInactive && (
                            <form action={clanMemberInactiveAction}>
                              {hidden}<input type="hidden" name="mode" value={mode} /><input type="hidden" name="playerId" value={r.playerId} /><input type="hidden" name="op" value="unmark" />
                              <button type="submit" title={t('admin.unmarkTitle', { name: r.alias })} className="cursor-pointer text-gold-300 hover:text-gold-400">{t('admin.unmark')}</button>
                            </form>
                          )}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              </details>
            )}
            </>}
          </div>
        </section>

        <aside id="admin" className="scroll-mt-24 space-y-4">
          <div className="panel space-y-3 p-5">
            <div className="relative z-[1] space-y-3 text-sm">
              <p className="kicker">{t('admin.title')}</p>
              <p className="text-parchment-300">{t('admin.who')}</p>
              {officers.length > 0 && (
                <div>
                  <p className="mb-1 text-xs text-parchment-400">{t('admin.officers')}</p>
                  <ul className="space-y-0.5">
                    {officers.map((o) => (
                      <li key={o.profileId} className="flex items-center justify-between gap-2">
                        <Link href={`/players/${o.profileId}`} className="truncate !text-parchment-100">{o.alias}</Link>
                        <span className="shrink-0 text-xs text-parchment-400">{t(`rank.${o.gameRank === 1 ? '1' : '2'}`)}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              {!canManage && <p className="text-xs text-parchment-400">{t('admin.loginHint')}</p>}
            </div>
          </div>

          {canManage && (
            <>
              <form action={clanActivityAction} className="panel p-5">
                <div className="relative z-[1] space-y-2 text-sm">
                  {hidden}
                  <label htmlFor="clan-days" className="block text-parchment-200">{t('admin.activity')}</label>
                  <div className="flex gap-2">
                    <select id="clan-days" name="days" defaultValue={clan.activityDays == null ? 'all' : String(clan.activityDays)} className={field}>
                      {CLAN_ACTIVITY_OPTIONS.map((d) => <option key={d} value={d}>{t('admin.activityDays', { n: d })}</option>)}
                      <option value="all">{t('admin.activityAll')}</option>
                    </select>
                    <button type="submit" className="btn btn-ghost shrink-0">{t('admin.save')}</button>
                  </div>
                </div>
              </form>

              <form action={clanDiscordAction} className="panel p-5">
                <div className="relative z-[1] space-y-2 text-sm">
                  {hidden}
                  <label htmlFor="clan-discord" className="block text-parchment-200">{t('admin.discord')}</label>
                  <div className="flex gap-2">
                    <input id="clan-discord" name="discord" type="text" inputMode="url" maxLength={200} defaultValue={clan.discordUrl ?? ''} placeholder="https://discord.gg/…" autoComplete="off" className={field} />
                    <button type="submit" className="btn btn-ghost shrink-0">{t('admin.save')}</button>
                  </div>
                  <p className="text-xs text-parchment-400">{t('admin.discordHint')}</p>
                </div>
              </form>

              <form action={clanAddMemberAction} className="panel p-5">
                <div className="relative z-[1] space-y-2 text-sm">
                  {hidden}
                  <label htmlFor="clan-player" className="block text-parchment-200">{t('admin.add')}</label>
                  <input id="clan-player" name="player" required maxLength={200} placeholder={t('admin.addPlaceholder')} autoComplete="off" className={field} />
                  <p className="text-xs text-parchment-400">{t('admin.addHint')}</p>
                  <button type="submit" className="btn btn-primary w-full justify-center">{t('admin.addSubmit')}</button>
                </div>
              </form>

              <div className="panel p-5">
                <div className="relative z-[1] space-y-2 text-sm">
                  <p className="text-parchment-200">{t('admin.manual')}</p>
                  {manual.length === 0 ? <p className="text-xs italic text-parchment-400">{t('admin.noManual')}</p> : (
                    <ul className="divide-y divide-gold-700/40">
                      {manual.map((m) => (
                        <li key={m.playerId} className="flex items-center justify-between gap-2 py-1.5">
                          <Link href={`/players/${m.profileId}`} className="flex min-w-0 items-center gap-2 !text-parchment-100"><Flag code={m.country} /><span className="truncate">{m.alias}</span></Link>
                          <form action={clanRemoveMemberAction}>
                            {hidden}<input type="hidden" name="playerId" value={m.playerId} />
                            <button type="submit" className="cursor-pointer text-xs text-parchment-400 hover:text-crimson-500">{t('admin.remove')}</button>
                          </form>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>
            </>
          )}
        </aside>
      </div>
    </div>
  );
}

type T = (key: string, values?: Record<string, string | number>) => string;

/** Tabela do ranking (mesma linguagem da tabela da liga). `manage`: botão de inativar por linha, só pro líder/oficial. */
function RankTable({ rows, t, manage }: { rows: ClanRankRow[]; t: T; manage?: { hidden: ReactNode; label: string; title: (name: string) => string } }) {
  return (
    <table className="w-full border-collapse text-sm">
      <thead className="text-xs uppercase tracking-wider text-parchment-400">
        <tr>
          <th className="w-11 py-1 pr-2 pl-2 text-left font-normal">{t('col.pos')}</th>
          <th className="py-1 text-left font-normal">{t('col.player')}</th>
          <th className="w-14 py-1 pl-2 text-right font-normal">{t('col.move')}</th>
          <th className="py-1 pl-3 text-right font-normal">{t('col.rating')}</th>
          <th className="py-1 pl-3 text-right font-normal whitespace-nowrap">{t('col.max')}</th>
          {manage && <th className="py-1 pl-3" aria-hidden />}
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => (
          <tr key={r.playerId} className="border-t border-gold-700/40">
            <td className="stat-num py-1.5 pr-2 pl-2">{r.pos}</td>
            <td className="w-full max-w-0 py-1.5">
              <Link href={`/players/${r.profileId}`} className="flex min-w-0 items-center gap-2 !text-parchment-50">
                <Flag code={r.country} />
                <span className="truncate">{r.alias}</span>
                {(r.gameRank === 1 || r.gameRank === 2) && (
                  <span className="hidden flex-none rounded-[2px] border border-gold-700 bg-black/25 px-1.5 text-[0.7rem] text-parchment-300 sm:inline">{t(`rank.${r.gameRank === 1 ? '1' : '2'}`)}</span>
                )}
                {r.source === 'manual' && (
                  <span className="hidden flex-none rounded-[2px] border border-gold-700/60 px-1.5 text-[0.7rem] text-parchment-400 sm:inline">{t('rank.manual')}</span>
                )}
              </Link>
            </td>
            <td className="py-1.5 pl-2 text-right"><Move move={r.move} t={t} /></td>
            <td className="stat-num py-1.5 pl-3 text-right text-lg">{r.rating ?? '–'}</td>
            <td className="py-1.5 pl-3 text-right text-parchment-300">{r.highestRating ?? '–'}</td>
            {manage && (
              <td className="py-1.5 pl-3 text-right">
                <form action={clanMemberInactiveAction}>
                  {manage.hidden}<input type="hidden" name="playerId" value={r.playerId} /><input type="hidden" name="op" value="mark" />
                  <button type="submit" title={manage.title(r.alias)} aria-label={manage.title(r.alias)} className="cursor-pointer text-xs text-parchment-400 hover:text-crimson-500">{manage.label}</button>
                </form>
              </td>
            )}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function Move({ move, t }: { move: ClanRankRow['move']; t: T }) {
  if (move == null) return <span className="text-parchment-400">–</span>;
  if (move === 'new') return <span className="text-xs text-gold-300">{t('moveNew')}</span>;
  if (move === 0) return <span className="text-parchment-400" title={t('moveSame')} aria-label={t('moveSame')}>•</span>;
  return move > 0
    ? <span className="whitespace-nowrap text-moss-500" title={t('moveUp', { n: move })} aria-label={t('moveUp', { n: move })}>▲{move}</span>
    : <span className="whitespace-nowrap text-crimson-500" title={t('moveDown', { n: -move })} aria-label={t('moveDown', { n: -move })}>▼{-move}</span>;
}

/** Aba de duplas: pares de membros que jogam juntos, por aproveitamento (com mínimo de jogos) ou por número de jogos. */
function DuoSection({ duos, sort, slug, t, dDate }: { duos: ClanDuo[]; sort: 'rate' | 'games'; slug: string; t: T; dDate: Intl.DateTimeFormat }) {
  const opt = 'rounded-[2px] border px-2 py-0.5 text-xs hover:no-underline';
  const Who = ({ p }: { p: ClanDuo['a'] }) => (
    <Link href={`/players/${p.profileId}`} className="inline-flex min-w-0 items-center gap-1.5 !text-parchment-50"><Flag code={p.country} /><span className="truncate">{p.alias}</span></Link>
  );
  return (
    <div>
      <p className="font-display text-lg text-parchment-50">{t('duos.title')}</p>
      <p className="text-sm text-parchment-300">{t('duos.hint', { days: CLAN_DUO_DAYS })}</p>
      <p className="mt-2 flex flex-wrap gap-2">
        {(['rate', 'games'] as const).map((k) => (
          <Link key={k} href={`/clans/${slug}?mode=duos${k === 'games' ? '&sort=games' : ''}`} scroll={false} aria-current={sort === k ? 'page' : undefined}
            className={`${opt} ${sort === k ? 'border-gold-500 !text-gold-300' : 'border-gold-700/60 !text-parchment-400'}`}>
            {k === 'rate' ? t('duos.sortRate', { min: CLAN_DUO_MIN_GAMES }) : t('duos.sortGames')}
          </Link>
        ))}
      </p>
      {duos.length === 0 ? <p className="mt-4 italic text-parchment-400">{sort === 'rate' ? t('duos.empty', { min: CLAN_DUO_MIN_GAMES, days: CLAN_DUO_DAYS }) : t('duos.emptyAny', { days: CLAN_DUO_DAYS })}</p> : (
        <table className="mt-4 w-full border-collapse text-sm">
          <thead className="text-xs uppercase tracking-wider text-parchment-400">
            <tr>
              <th className="w-9 py-1 pr-2 pl-2 text-left font-normal">#</th>
              <th className="py-1 text-left font-normal">{t('duos.col.duo')}</th>
              <th className="py-1 pl-3 text-right font-normal">{t('duos.col.games')}</th>
              <th className="py-1 pl-3 text-right font-normal">{t('duos.col.rate')}</th>
            </tr>
          </thead>
          <tbody>
            {duos.map((d, i) => (
              <tr key={`${d.a.profileId}-${d.b.profileId}`} className="border-t border-gold-700/40">
                <td className="stat-num py-1.5 pr-2 pl-2 align-top">{i + 1}</td>
                <td className="w-full max-w-0 py-1.5">
                  <span className="flex min-w-0 flex-wrap items-center gap-x-1.5"><Who p={d.a} /><span className="text-parchment-400">+</span><Who p={d.b} /></span>
                  <span className="block text-xs text-parchment-400">{t('duos.split', { ranked: d.ranked, lobby: d.lobby })} · {t('duos.last', { date: dDate.format(d.lastAt) })}</span>
                </td>
                <td className="py-1.5 pl-3 text-right align-top whitespace-nowrap text-parchment-200">{t('duos.record', { games: d.games, wins: d.wins })}</td>
                <td className="stat-num py-1.5 pl-3 text-right align-top text-lg">{Math.round((100 * d.wins) / d.games)}%</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}
