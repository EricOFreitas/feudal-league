import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { BUILD_ORDERS, referenceSteps, timeline } from '@aoe2/sync';
import { Breadcrumbs } from '@/components/breadcrumbs';
import { EcoScene, type SimBo } from '@/components/eco-scene';
import { langOf } from '@/lib/build-orders';

type Props = { params: Promise<{ locale: string }> };

/** Passos das build orders de referência mostrados ao lado: só os da Idade das Trevas (até 10 min de jogo). */
const DARK_AGE_S = 600;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'ecoSim' });
  return { title: t('title'), description: t('intro') };
}

/** Simulador de economia da Idade das Trevas: roda no cliente (lib/eco-world.ts e components/eco-scene.tsx), sem banco. */
export default async function EconomyPage({ params }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations('ecoSim');
  const tn = await getTranslations('nav');
  const lang = langOf(locale);
  const how = t.raw('how') as string[];
  const bos: SimBo[] = BUILD_ORDERS.map((b) => ({
    id: b.id,
    name: b.name[lang],
    steps: timeline(referenceSteps(b.id, lang)).filter((s) => s.at <= DARK_AGE_S).map((s) => ({ at: s.at, vils: s.vils, text: s.text })),
  }));

  return (
    <div className="mx-auto max-w-5xl space-y-8">
      <Breadcrumbs items={[{ label: tn('training'), href: '/training' }, { label: tn('economy') }]} />
      <header>
        <p className="kicker">{t('kicker')}</p>
        <h1 className="text-3xl font-semibold text-gold-300 sm:text-4xl">{t('title')}</h1>
        <p className="mt-3 max-w-2xl text-lg text-parchment-200">{t('intro')}</p>
      </header>

      <EcoScene bos={bos} />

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
