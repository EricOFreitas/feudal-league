import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { Breadcrumbs } from '@/components/breadcrumbs';
import { HotkeyTrainer } from '@/components/hotkey-trainer';

type Props = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'hotkeys' });
  return { title: t('title'), description: t('intro') };
}

/** Treino de hotkeys no navegador: tudo roda no cliente, sem banco (lib/hotkeys.ts e components/hotkey-trainer.tsx). */
export default async function HotkeysPage({ params }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations('hotkeys');
  const tn = await getTranslations('nav');
  const how = t.raw('how') as string[];

  return (
    <div className="mx-auto max-w-4xl space-y-8">
      <Breadcrumbs items={[{ label: tn('training'), href: '/training' }, { label: tn('hotkeys') }]} />
      <header>
        <p className="kicker">{t('kicker')}</p>
        <h1 className="text-3xl font-semibold text-gold-300 sm:text-4xl">{t('title')}</h1>
        <p className="mt-3 max-w-2xl text-lg text-parchment-200">{t('intro')}</p>
        <p className="mt-2 text-sm text-parchment-400 md:hidden">{t('needsKeyboard')}</p>
      </header>

      <HotkeyTrainer />

      <section className="panel p-5">
        <div className="relative z-[1] text-sm">
          <p className="kicker mb-2">{t('howTitle')}</p>
          <ul className="list-disc space-y-1 pl-5 text-parchment-200">
            {how.map((h, i) => <li key={i}>{h}</li>)}
          </ul>
        </div>
      </section>
    </div>
  );
}
