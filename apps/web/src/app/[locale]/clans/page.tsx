import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { listClans } from '@aoe2/sync';
import { Breadcrumbs } from '@/components/breadcrumbs';
import { Link } from '@/i18n/navigation';
import { addClanAction } from './actions';

type Props = { params: Promise<{ locale: string }>; searchParams: Promise<{ err?: string }> };

const ERRS = ['not_found', 'invalid', 'rate', 'api'] as const;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'clans' });
  return { title: t('title') };
}

/** Lista de clãs + adicionar pelo nome curto do jogo. */
export default async function ClansPage({ params, searchParams }: Props) {
  const { locale } = await params;
  const { err } = await searchParams;
  setRequestLocale(locale);
  const t = await getTranslations('clans');
  const tn = await getTranslations('nav');
  const list = await listClans();
  const error = (ERRS as readonly string[]).includes(err ?? '') ? err : null;

  return (
    <div className="space-y-10">
      <Breadcrumbs items={[{ label: tn('clans') }]} />
      {error && <div className="panel border-crimson-500 p-4 text-parchment-50">{t(`err.${error}`)}</div>}

      <header className="panel corners p-6">
        <p className="kicker">{t('kicker')}</p>
        <h1 className="text-3xl font-semibold text-gold-300 sm:text-4xl">{t('title')}</h1>
        <p className="mt-2 max-w-2xl text-parchment-200">{t('intro')}</p>
      </header>

      <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <section>
          <div className="rule mb-5"><span className="kicker">{t('title')}</span></div>
          {list.length === 0 ? <p className="italic text-parchment-400">{t('empty')}</p> : (
            <ul className="grid gap-3 sm:grid-cols-2">
              {list.map((c) => (
                <li key={c.id}>
                  <Link href={`/clans/${c.slug}`} className="panel flex items-center justify-between gap-3 p-4 no-underline hover:border-gold-400 hover:no-underline">
                    <span className="relative z-[1] min-w-0">
                      <span className="block font-display text-xl text-gold-300">{c.name}</span>
                      {c.fullName && <span className="block truncate text-sm text-parchment-300">{c.fullName}</span>}
                    </span>
                    <span className="relative z-[1] shrink-0 text-right text-sm text-parchment-400">
                      {t('members', { count: c.members })}
                      {c.missingSince && <span className="block text-crimson-500">{t('missing')}</span>}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>

        <aside>
          <form action={addClanAction} className="panel space-y-3 p-5">
            <div className="relative z-[1] space-y-3">
              <input type="hidden" name="locale" value={locale} />
              <p className="kicker">{t('add.title')}</p>
              <label htmlFor="clan-name" className="block text-sm text-parchment-200">{t('add.label')}</label>
              <input id="clan-name" name="name" required maxLength={40} placeholder={t('add.placeholder')} autoComplete="off"
                className="w-full rounded border border-gold-700/60 bg-stone-950/60 px-3 py-2 text-parchment-50" />
              <p className="text-xs text-parchment-400">{t('add.hint')}</p>
              <button type="submit" className="btn btn-primary w-full justify-center">{t('add.submit')}</button>
            </div>
          </form>
        </aside>
      </div>
    </div>
  );
}
