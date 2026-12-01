'use server';

import { AoeApiError } from '@aoe2/aoe-api';
import { CLAN_ADDS_PER_HOUR, addClanByName, addManualClanMember, canManageClan, clanAddsByIp, clanBySlug, normalizeDiscordInvite, removeManualClanMember, setClanActivity, setClanDiscord, setClanMemberInactive } from '@aoe2/sync';
import { redirect } from '@/i18n/navigation';
import { checkAdditionLimit, recordAddition } from '@/lib/additions';
import { isBot } from '@/lib/bots';
import { ipHash } from '@/lib/ip';
import { getSession } from '@/lib/session';

const localeOf = (fd: FormData) => (fd.get('locale') === 'en' ? 'en' : 'pt');

/** Qualquer visitante adiciona um clã pelo nome curto do jogo (com limite por rede). */
export async function addClanAction(fd: FormData) {
  const locale = localeOf(fd);
  const name = String(fd.get('name') ?? '').slice(0, 60);
  const ip = await ipHash();
  if (await isBot() || !(await checkAdditionLimit()) || (await clanAddsByIp(ip)) >= CLAN_ADDS_PER_HOUR) redirect({ href: '/clans?err=rate', locale });
  let target: string;
  try {
    const r = await addClanByName(name, { ipHash: ip });
    target = r.ok ? `/clans/${r.slug}${r.created ? '?ok=created' : ''}` : `/clans?err=${r.reason}`;
  } catch (e) {
    if (!(e instanceof AoeApiError)) throw e;
    console.error(`[clans] API falhou ao adicionar "${name}": ${e.message}`);
    target = '/clans?err=api';
  }
  redirect({ href: target, locale });
}

/** Clã que a conta da sessão administra (líder ou oficial no jogo); null = sem permissão. */
async function managedClan(fd: FormData) {
  const session = await getSession();
  const clan = await clanBySlug(String(fd.get('slug') ?? ''));
  if (!session || !clan || !(await canManageClan(clan.id, session.uid))) return { clan, session: null };
  return { clan, session };
}

export async function clanActivityAction(fd: FormData) {
  const locale = localeOf(fd);
  const { clan, session } = await managedClan(fd);
  if (!clan) redirect({ href: '/clans', locale });
  if (!session) redirect({ href: `/clans/${clan!.slug}?err=forbidden`, locale });
  const raw = String(fd.get('days') ?? '');
  await setClanActivity(clan!.id, raw === 'all' ? null : Number(raw));
  redirect({ href: `/clans/${clan!.slug}?ok=activity`, locale });
}

/** Link do convite do Discord; vazio tira o link. */
export async function clanDiscordAction(fd: FormData) {
  const locale = localeOf(fd);
  const { clan, session } = await managedClan(fd);
  if (!clan) redirect({ href: '/clans', locale });
  if (!session) redirect({ href: `/clans/${clan!.slug}?err=forbidden`, locale });
  const url = normalizeDiscordInvite(String(fd.get('discord') ?? '').slice(0, 200));
  if (url === false) redirect({ href: `/clans/${clan!.slug}?err=discord#admin`, locale });
  await setClanDiscord(clan!.id, url || null);
  redirect({ href: `/clans/${clan!.slug}?ok=${url ? 'discord' : 'discordRemoved'}`, locale });
}

export async function clanAddMemberAction(fd: FormData) {
  const locale = localeOf(fd);
  const { clan, session } = await managedClan(fd);
  if (!clan) redirect({ href: '/clans', locale });
  if (!session) redirect({ href: `/clans/${clan!.slug}?err=forbidden`, locale });
  if (!(await checkAdditionLimit())) redirect({ href: `/clans/${clan!.slug}?err=rate`, locale });
  let qs: string;
  try {
    const r = await addManualClanMember(clan!.id, String(fd.get('player') ?? '').slice(0, 200), session!.uid);
    if (r.ok && r.profileId) await recordAddition(r.profileId);
    qs = r.ok ? `ok=added&name=${encodeURIComponent(r.alias)}` : `err=${r.reason === 'not_found' ? 'player_not_found' : r.reason}`;
  } catch (e) {
    if (!(e instanceof AoeApiError)) throw e;
    console.error(`[clans] API falhou ao incluir membro: ${e.message}`);
    qs = 'err=api';
  }
  redirect({ href: `/clans/${clan!.slug}?${qs}#admin`, locale });
}

export async function clanRemoveMemberAction(fd: FormData) {
  const locale = localeOf(fd);
  const { clan, session } = await managedClan(fd);
  if (!clan) redirect({ href: '/clans', locale });
  if (!session) redirect({ href: `/clans/${clan!.slug}?err=forbidden`, locale });
  await removeManualClanMember(clan!.id, Number(fd.get('playerId')));
  redirect({ href: `/clans/${clan!.slug}?ok=removed#admin`, locale });
}

/** Marca (op=mark) ou desmarca (op=unmark) um membro como inativo à mão. */
export async function clanMemberInactiveAction(fd: FormData) {
  const locale = localeOf(fd);
  const { clan, session } = await managedClan(fd);
  if (!clan) redirect({ href: '/clans', locale });
  if (!session) redirect({ href: `/clans/${clan!.slug}?err=forbidden`, locale });
  const mark = fd.get('op') === 'mark';
  await setClanMemberInactive(clan!.id, Number(fd.get('playerId')), mark, session!.uid);
  const mode = fd.get('mode') === '1v1' ? '&mode=1v1' : '';
  redirect({ href: `/clans/${clan!.slug}?ok=${mark ? 'marked' : 'unmarked'}${mode}`, locale });
}
