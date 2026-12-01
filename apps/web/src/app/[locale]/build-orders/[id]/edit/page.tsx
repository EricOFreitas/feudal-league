import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { customBuildOrder } from '@aoe2/sync';
import { BoEditor } from '@/components/bo-editor';
import { Breadcrumbs } from '@/components/breadcrumbs';
import { redirect } from '@/i18n/navigation';
import { getSession } from '@/lib/session';
import { saveBuildOrderAction } from '../../actions';

type Props = { params: Promise<{ locale: string; id: string }>; searchParams: Promise<{ err?: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'buildOrders.editor' });
  return { title: t('titleEdit') };
}

/** Editar uma BO montada pelo usuário: só o dono. */
export default async function EditBuildOrderPage({ params, searchParams }: Props) {
  const { locale, id } = await params;
  const sp = await searchParams;
  setRequestLocale(locale);
  const session = await getSession();
  if (!session) redirect({ href: '/login', locale });
  const bo = await customBuildOrder(id);
  if (!bo) notFound();
  if (bo.ownerUserId !== session!.uid) redirect({ href: `/build-orders/${id}?err=forbidden`, locale });
  const t = await getTranslations('buildOrders');
  const tn = await getTranslations('nav');

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <Breadcrumbs items={[{ label: tn('training'), href: '/training' }, { label: tn('buildOrders'), href: '/build-orders' }, { label: bo.name, href: `/build-orders/${id}` }, { label: t('editor.titleEdit') }]} />
      <h1 className="text-3xl font-semibold text-gold-300">{t('editor.titleEdit')}</h1>
      {sp.err === 'invalid' && <div className="panel border-crimson-500 p-4 text-parchment-50">{t('err.invalid')}</div>}
      <BoEditor action={saveBuildOrderAction} locale={locale} publicId={bo.publicId}
        initial={{ name: bo.name, description: bo.description ?? '', steps: bo.steps, feudalAt: bo.feudalAt, castleAt: bo.castleAt }}
        cancelHref={`/build-orders/${id}`} />
    </div>
  );
}
