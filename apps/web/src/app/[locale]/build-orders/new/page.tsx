import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { BoEditor } from '@/components/bo-editor';
import { Breadcrumbs } from '@/components/breadcrumbs';
import { redirect } from '@/i18n/navigation';
import { langOf, loadBuildOrder } from '@/lib/build-orders';
import { getSession } from '@/lib/session';
import { saveBuildOrderAction } from '../actions';

type Props = { params: Promise<{ locale: string }>; searchParams: Promise<{ from?: string; err?: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'buildOrders.editor' });
  return { title: t('titleNew') };
}

/** BO nova, do zero ou copiada (?from=<id>) de uma de referência ou de outra BO. */
export default async function NewBuildOrderPage({ params, searchParams }: Props) {
  const { locale } = await params;
  const sp = await searchParams;
  setRequestLocale(locale);
  const session = await getSession();
  if (!session) redirect({ href: '/login', locale });
  const t = await getTranslations('buildOrders');
  const tn = await getTranslations('nav');
  const src = sp.from ? await loadBuildOrder(sp.from, langOf(locale)) : null;
  const initial = src
    ? { name: t('editor.copyOf', { name: src.name }).slice(0, 60), description: src.summary ?? '', steps: src.steps, feudalAt: src.targets.feudal, castleAt: src.targets.castle }
    : { name: '', description: '', steps: [], feudalAt: null, castleAt: null };

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <Breadcrumbs items={[{ label: tn('training'), href: '/training' }, { label: tn('buildOrders'), href: '/build-orders' }, { label: t('editor.titleNew') }]} />
      <h1 className="text-3xl font-semibold text-gold-300">{t('editor.titleNew')}</h1>
      {sp.err === 'invalid' && <div className="panel border-crimson-500 p-4 text-parchment-50">{t('err.invalid')}</div>}
      <BoEditor action={saveBuildOrderAction} locale={locale} initial={initial} cancelHref={src ? `/build-orders/${src.id}` : '/build-orders'} />
    </div>
  );
}
