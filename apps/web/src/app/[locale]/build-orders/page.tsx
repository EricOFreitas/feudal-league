import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { Plus } from 'lucide-react';
import { BUILD_ORDERS, buildOrdersOfUser, referenceSteps, referenceTargets } from '@aoe2/sync';
import { Breadcrumbs } from '@/components/breadcrumbs';
import { Link } from '@/i18n/navigation';
import { mmss } from '@/lib/bo-time';
import { langOf } from '@/lib/build-orders';
import { getSession } from '@/lib/session';

type Props = { params: Promise<{ locale: string }>; searchParams: Promise<{ ok?: string; err?: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'buildOrders' });
  return { title: t('title'), description: t('intro') };
}

/** Build orders: as de referência (código) e as do usuário logado. Cada uma abre a página com o treino. */
export default async function BuildOrdersPage({ params, searchParams }: Props) {
  const { locale } = await params;
  const sp = await searchParams;
  setRequestLocale(locale);
  const t = await getTranslations('buildOrders');
  const tn = await getTranslations('nav');
  const lang = langOf(locale);
  const session = await getSession();
  const mine = session ? await buildOrdersOfUser(session.uid) : [];
  const ok = sp.ok === 'deleted' ? sp.ok : null;
  const err = sp.err === 'limit' ? sp.err : null;
  const targetsLine = (feudal: number | null, castle: number | null) => [
    feudal != null ? t('targetFeudal', { time: mmss(feudal) }) : null,
    castle != null ? t('targetCastle', { time: mmss(castle) }) : null,
  ].filter(Boolean).join(' · ');

  return (
    <div className="mx-auto max-w-4xl space-y-10">
      <Breadcrumbs items={[{ label: tn('training'), href: '/training' }, { label: tn('buildOrders') }]} />
      {ok && <div className="panel border-moss-500 p-4 text-parchment-50">{t(`ok.${ok}`)}</div>}
      {err && <div className="panel border-crimson-500 p-4 text-parchment-50">{t(`err.${err}`)}</div>}
      <header>
        <p className="kicker">{t('kicker')}</p>
        <h1 className="text-3xl font-semibold text-gold-300 sm:text-4xl">{t('title')}</h1>
        <p className="mt-3 max-w-2xl text-lg text-parchment-200">{t('intro')}</p>
      </header>

      <section>
        <div className="rule mb-2"><span className="kicker">{t('reference')}</span></div>
        <p className="mb-4 text-sm text-parchment-400">{t('referenceHint')}</p>
        <ul className="grid gap-4 sm:grid-cols-2">
          {BUILD_ORDERS.map((b) => {
            const tg = referenceTargets(b);
            return (
              <li key={b.id}>
                <Link href={`/build-orders/${b.id}`} className="panel block h-full p-5 !text-parchment-200 hover:border-gold-500 hover:no-underline">
                  <span className="relative z-[1] block">
                    <span className="block font-display text-lg text-gold-300">{b.name[lang]}</span>
                    <span className="mt-1 block text-sm">{b.summary[lang]}</span>
                    <span className="mt-3 block text-xs text-parchment-400">{t('steps', { count: referenceSteps(b.id, lang).length })} · {targetsLine(tg.feudal, tg.castle)}</span>
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      </section>

      <section>
        <div className="rule mb-4"><span className="kicker">{t('mine')}</span></div>
        {!session ? (
          <div className="panel flex flex-wrap items-center justify-between gap-4 p-5">
            <p className="relative z-[1] text-parchment-300">{t('loginHint')}</p>
            <Link href="/login" className="btn relative z-[1] flex-none">{tn('login')}</Link>
          </div>
        ) : (
          <div className="space-y-4">
            {mine.length === 0 ? <p className="italic text-parchment-400">{t('mineEmpty')}</p> : (
              <ul className="divide-y divide-gold-700/40">
                {mine.map((b) => (
                  <li key={b.publicId} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-2">
                    <Link href={`/build-orders/${b.publicId}`} className="font-display text-gold-300">{b.name}</Link>
                    <span className="text-xs text-parchment-400">{t('steps', { count: b.steps.length })}{(b.feudalAt != null || b.castleAt != null) && <> · {targetsLine(b.feudalAt, b.castleAt)}</>}</span>
                  </li>
                ))}
              </ul>
            )}
            <Link href="/build-orders/new" className="btn btn-primary hover:no-underline"><Plus className="h-4 w-4" />{t('create')}</Link>
          </div>
        )}
      </section>
    </div>
  );
}
