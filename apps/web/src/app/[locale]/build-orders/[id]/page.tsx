import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { Copy, Pencil } from 'lucide-react';
import { timeline } from '@aoe2/sync';
import { BoTrainer } from '@/components/bo-trainer';
import { Breadcrumbs } from '@/components/breadcrumbs';
import { Link } from '@/i18n/navigation';
import { mmss } from '@/lib/bo-time';
import { langOf, loadBuildOrder } from '@/lib/build-orders';
import { getSession } from '@/lib/session';
import { deleteBuildOrderAction } from '../actions';

type Props = { params: Promise<{ locale: string; id: string }>; searchParams: Promise<{ ok?: string; err?: string }> };

const OKS = ['created', 'saved'] as const;
const ERRS = ['forbidden'] as const;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale, id } = await params;
  const bo = await loadBuildOrder(id, langOf(locale));
  return { title: bo?.name ?? 'Build order', robots: bo?.kind === 'custom' ? { index: false } : undefined };
}

/** Uma BO: passos, treino com relógio do jogo (janela flutuante) e, pra quem montou, editar/apagar. */
export default async function BuildOrderPage({ params, searchParams }: Props) {
  const { locale, id } = await params;
  const sp = await searchParams;
  setRequestLocale(locale);
  const lang = langOf(locale);
  const bo = await loadBuildOrder(id, lang);
  if (!bo) notFound();
  const t = await getTranslations('buildOrders');
  const tn = await getTranslations('nav');
  const session = await getSession();
  const owner = bo.ownerUserId != null && session?.uid === bo.ownerUserId;
  const ok = (OKS as readonly string[]).includes(sp.ok ?? '') ? sp.ok : null;
  const err = (ERRS as readonly string[]).includes(sp.err ?? '') ? sp.err : null;
  const how = t.raw('how') as string[];

  return (
    <div className="mx-auto max-w-4xl space-y-8">
      <Breadcrumbs items={[{ label: tn('training'), href: '/training' }, { label: tn('buildOrders'), href: '/build-orders' }, { label: bo.name }]} />
      {ok && <div className="panel border-moss-500 p-4 text-parchment-50">{t(`ok.${ok}`)}</div>}
      {err && <div className="panel border-crimson-500 p-4 text-parchment-50">{t(`err.${err}`)}</div>}

      <header>
        <p className="kicker">{bo.kind === 'ref' ? t('reference') : t('custom')}</p>
        <h1 className="text-3xl font-semibold text-gold-300 sm:text-4xl">{bo.name}</h1>
        {bo.summary && <p className="mt-3 max-w-2xl whitespace-pre-line text-parchment-200">{bo.summary}</p>}
        <p className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-sm text-parchment-300">
          <span>{t('steps', { count: bo.steps.length })}</span>
          {bo.targets.feudal != null && <span>{t('targetFeudal', { time: mmss(bo.targets.feudal) })}</span>}
          {bo.targets.castle != null && <span>{t('targetCastle', { time: mmss(bo.targets.castle) })}</span>}
        </p>
        <div className="mt-4 flex flex-wrap items-center gap-3">
          {session
            ? <Link href={`/build-orders/new?from=${bo.id}`} className="btn btn-ghost hover:no-underline"><Copy className="h-4 w-4" />{t('copy')}</Link>
            : <Link href="/login" className="btn btn-ghost hover:no-underline">{tn('login')}</Link>}
          {owner && (
            <>
              <Link href={`/build-orders/${bo.id}/edit`} className="btn btn-ghost hover:no-underline"><Pencil className="h-4 w-4" />{t('edit')}</Link>
              <details className="relative">
                <summary className="btn btn-ghost cursor-pointer list-none">{t('delete')}</summary>
                <form action={deleteBuildOrderAction} className="absolute z-10 mt-2">
                  <input type="hidden" name="locale" value={locale} />
                  <input type="hidden" name="id" value={bo.id} />
                  <button type="submit" className="btn whitespace-nowrap border-crimson-500 !text-crimson-500">{t('deleteConfirm')}</button>
                </form>
              </details>
            </>
          )}
        </div>
        {owner && <p className="mt-2 text-xs text-parchment-400">{t('shareHint')}</p>}
      </header>

      <BoTrainer name={bo.name} steps={timeline(bo.steps)} targets={bo.targets} lang={lang} />

      <section className="panel p-5">
        <div className="relative z-[1] text-sm">
          <p className="kicker mb-2">{t('howTitle')}</p>
          <ul className="list-disc space-y-1 pl-5 text-parchment-200">{how.map((h, i) => <li key={i}>{h}</li>)}</ul>
          {bo.kind === 'ref' && <p className="mt-3 text-parchment-400">{t('checkHint')}</p>}
        </div>
      </section>
    </div>
  );
}
