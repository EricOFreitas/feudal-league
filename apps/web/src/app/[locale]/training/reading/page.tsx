import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { readingQuizPool } from '@aoe2/sync';
import { Breadcrumbs } from '@/components/breadcrumbs';
import { ReadingQuiz } from '@/components/reading-quiz';
import { langOf } from '@/lib/build-orders';

type Props = { params: Promise<{ locale: string }> };

export const dynamic = 'force-dynamic';

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'reading' });
  return { title: t('title'), description: t('intro') };
}

/** Quiz de leitura de jogo: perguntas montadas de partidas reais lidas pelo analyzer (packages/sync/src/reading-quiz.ts). */
export default async function ReadingPage({ params }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations('reading');
  const tn = await getTranslations('nav');
  const how = t.raw('how') as string[];
  const pool = await readingQuizPool().catch(() => []);

  return (
    <div className="mx-auto max-w-4xl space-y-8">
      <Breadcrumbs items={[{ label: tn('training'), href: '/training' }, { label: tn('reading') }]} />
      <header>
        <p className="kicker">{t('kicker')}</p>
        <h1 className="text-3xl font-semibold text-gold-300 sm:text-4xl">{t('title')}</h1>
        <p className="mt-3 max-w-2xl text-lg text-parchment-200">{t('intro')}</p>
      </header>

      <ReadingQuiz pool={pool} lang={langOf(locale)} />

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
