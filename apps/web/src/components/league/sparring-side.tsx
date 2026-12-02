import { getTranslations } from 'next-intl/server';
import { Gamepad2, KeyRound, Swords } from 'lucide-react';
import { SPARRING_HOURS, type SparringEntry } from '@aoe2/sync';
import { Flag } from '@/components/flag';
import { Link } from '@/i18n/navigation';
import { clearSparringAction, setSparringAction } from '@/app/[locale]/leagues/actions';
import { SITE_TZ } from '@/lib/format';

type Me = {
  /** O jogador logado pode se marcar nesta divisão (é membro dela) e/ou como mentor (é da divisão de cima). */
  canTrain: boolean;
  canMentor: boolean;
  /** Disponibilidade ativa dele nesta liga (em qualquer divisão). */
  mine: { kind: string; expiresAt: Date } | null;
};

type Props = {
  locale: string;
  league: { id: number; slug: string };
  division: { id: number; label: string };
  aboveLabel: string | null;
  trainers: SparringEntry[];
  mentors: SparringEntry[];
  /** null = não logado. */
  me: Me | null;
  myPlayerId: number | null;
  flash: string | null;
};

const btn = 'btn btn-ghost !px-3 !py-[0.4rem] !text-[0.72rem] !tracking-[0.06em]';

/** "Treino" da divisão na lateral da liga, versão compacta: quem está disponível, entrar no lobby, ficar disponível e mentoria. */
export async function SparringSide({ locale, league, division, aboveLabel, trainers, mentors, me, myPlayerId, flash }: Props) {
  const t = await getTranslations('sparring');
  const ts = await getTranslations('leagues.detail.side');
  const hm = new Intl.DateTimeFormat(locale, { hour: '2-digit', minute: '2-digit', timeZone: SITE_TZ });
  const hidden = (
    <>
      <input type="hidden" name="locale" value={locale} />
      <input type="hidden" name="slug" value={league.slug} />
      <input type="hidden" name="leagueId" value={league.id} />
      <input type="hidden" name="div" value={division.id} />
    </>
  );

  /** Nomes em linha (link pro perfil, "você" e Steam quando não há lobby). */
  const names = (list: SparringEntry[]) => (
    <>
      {list.map((e, i) => (
        <span key={e.playerId} title={e.note ?? undefined}>
          {i > 0 && ', '}
          <Flag code={e.country} /> <Link href={`/players/${e.profileId}`} className="text-parchment-50">{e.alias}</Link>
          {e.playerId === myPlayerId && <span className="text-xs text-parchment-400"> ({t('you')})</span>}
          {!e.lobby && e.steamId64 && <> <a href={`https://steamcommunity.com/profiles/${e.steamId64}`} target="_blank" rel="noreferrer" className="text-xs" aria-label={`${t('steam')}: ${e.alias}`}>{t('steam')} ↗</a></>}
        </span>
      ))}
    </>
  );

  /** Botão de entrar no lobby de quem já criou um. */
  const lobbies = (list: SparringEntry[]) => (
    <>
      {list.filter((e) => e.lobby).map((e) => (
        <li key={e.playerId} className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
          <span className="min-w-0 truncate text-[0.85rem] text-parchment-50">{e.alias} <span className="text-xs text-parchment-400">{t('until', { time: hm.format(e.expiresAt) })}</span></span>
          <a href={`aoe2de://0/${e.lobby!.id}`} className="btn btn-primary !px-3 !py-1 !text-[0.72rem]" title={e.lobby!.description ? t('lobbyName', { name: e.lobby!.description }) : undefined}>
            <Gamepad2 className="h-3.5 w-3.5" />{t('join')} {e.lobby!.players}/{e.lobby!.maxPlayers}
            {e.lobby!.passwordProtected && <KeyRound className="h-3 w-3" aria-label={t('password')} />}
          </a>
        </li>
      ))}
    </>
  );

  const shownMentors = aboveLabel ? mentors : [];
  const lobbyRows = [...trainers, ...shownMentors].some((e) => e.lobby);
  return (
    <div className="relative flex flex-col gap-[0.4rem] rounded-[4px] border border-gold-600 bg-stone-800 px-[1.1rem] py-4">
      <p className="kicker">{t('title', { division: division.label })}</p>
      {flash && flash !== 'ok' && <p className="rounded border border-crimson-500/60 bg-crimson-500/10 p-2 text-[0.85rem] text-parchment-50">{t(`err.${flash === 'not_member' ? 'not_member' : 'no_division_below'}`)}</p>}

      {trainers.length + shownMentors.length === 0 ? (
        <p className="text-[0.85rem] italic text-parchment-400">{t('empty')}</p>
      ) : (
        <>
          {trainers.length > 0 && (
            <p className="text-[0.85rem] text-parchment-300">{ts('availableNow', { count: trainers.length })}{names(trainers)}</p>
          )}
          {shownMentors.length > 0 && aboveLabel && (
            <p className="text-[0.85rem] text-parchment-300">{ts('mentorsNow', { division: aboveLabel })}{names(shownMentors)}</p>
          )}
          {lobbyRows && <ul className="flex flex-col gap-1.5">{lobbies(trainers)}{lobbies(shownMentors)}</ul>}
        </>
      )}

      {me == null ? (
        <a href={`/auth/steam?next=/${locale}/leagues/${league.slug}?div=${division.id}`} className={`${btn} self-start`}>{t('login')}</a>
      ) : me.mine ? (
        <form action={clearSparringAction} className="flex flex-wrap items-center gap-x-3 gap-y-1">
          {hidden}
          <span className="text-[0.85rem] text-parchment-50">{me.mine.kind === 'mentor' ? t('mineMentor', { time: hm.format(me.mine.expiresAt) }) : t('mine', { time: hm.format(me.mine.expiresAt) })}</span>
          <button className={btn}>{t('leave')}</button>
        </form>
      ) : me.canTrain || me.canMentor ? (
        <form action={setSparringAction} className="flex flex-col gap-1.5">
          {hidden}
          <div className="flex flex-wrap gap-2">
            {me.canTrain && <button name="kind" value="train" className={btn}>{t('train')}</button>}
            {me.canMentor && <button name="kind" value="mentor" className={btn}>{t('mentor', { division: division.label })}</button>}
          </div>
          <details>
            <summary className="cursor-pointer text-[0.85rem] text-gold-300">{ts('addNote')}</summary>
            <input name="note" maxLength={80} placeholder={t('note')} aria-label={t('note')} className="input mt-1.5 !py-1.5 !text-sm" />
            <p className="mt-1 text-xs text-parchment-400">{t('hours', { h: SPARRING_HOURS })}</p>
          </details>
        </form>
      ) : (
        <p className="text-xs text-parchment-400">{t('notMember')}</p>
      )}

      <details>
        <summary className="cursor-pointer text-xs text-parchment-400">{ts('howTraining')}</summary>
        <p className="mt-1 text-xs text-parchment-300">{t('intro')}</p>
      </details>
    </div>
  );
}
