'use server';

import { cleanBuildOrder, createBuildOrder, deleteBuildOrder, updateBuildOrder } from '@aoe2/sync';
import { redirect } from '@/i18n/navigation';
import { getSession } from '@/lib/session';

const localeOf = (fd: FormData) => (fd.get('locale') === 'en' ? 'en' : 'pt');

/** Cria (sem `id`) ou salva (com `id`, só o dono) uma BO montada pelo usuário. */
export async function saveBuildOrderAction(fd: FormData) {
  const locale = localeOf(fd);
  const session = await getSession();
  if (!session) redirect({ href: '/login', locale });
  const id = String(fd.get('id') ?? '');
  let steps: unknown = null;
  try { steps = JSON.parse(String(fd.get('steps') ?? '[]')); } catch { steps = null; }
  const data = cleanBuildOrder({ name: fd.get('name'), description: fd.get('description'), steps, feudalAt: fd.get('feudalAt'), castleAt: fd.get('castleAt') });
  if (!data) redirect({ href: id ? `/build-orders/${id}/edit?err=invalid` : '/build-orders/new?err=invalid', locale });
  if (id) {
    const ok = await updateBuildOrder(id, session!.uid, data!);
    redirect({ href: `/build-orders/${id}?${ok ? 'ok=saved' : 'err=forbidden'}`, locale });
  }
  const created = await createBuildOrder(session!.uid, data!);
  redirect({ href: created ? `/build-orders/${created}?ok=created` : '/build-orders?err=limit', locale });
}

export async function deleteBuildOrderAction(fd: FormData) {
  const locale = localeOf(fd);
  const session = await getSession();
  if (!session) redirect({ href: '/login', locale });
  const id = String(fd.get('id') ?? '');
  const ok = await deleteBuildOrder(id, session!.uid);
  redirect({ href: ok ? '/build-orders?ok=deleted' : `/build-orders/${id}?err=forbidden`, locale });
}
