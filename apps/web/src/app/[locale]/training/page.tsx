import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { BarChart3, Binoculars, Calculator, ExternalLink, Keyboard, Shield, Wheat, Monitor, Sparkles, Swords } from 'lucide-react';
import { ANALYSIS_DAILY_LIMIT, CHALLENGE_MATCHES, benchmarksForLeague, challengeOf, challengeProgress, challengeTarget, findPlayerBySteamId, playerMetricRows, remainingToday, sparringFor, trainingFocusOf } from '@aoe2/sync';
import { Breadcrumbs } from '@/components/breadcrumbs';
import { ChallengeNow, FocusNow } from '@/components/training/now-cards';
import { Link } from '@/i18n/navigation';
import { divisionName } from '@/lib/leagues';
import { getSession } from '@/lib/session';

type SiteItem = { key: 'bo' | 'nums' | 'ai' | 'spar'; name: string; what: string; note?: string; href: string; link: string };
type SimItem = { key: 'hotkeys' | 'reading' | 'counters' | 'economy' | 'sustain'; name: string; what: string; href: string; link: string };
type ExtItem = { name: string; what: string; url: string | null };
type OrderItem = { title: string; text: string };
const EXT = ['bo', 'hotkeys', 'micro', 'review', 'qol'] as const;
type ExtCat = (typeof EXT)[number];
const SITE_ICON = { bo: Monitor, nums: BarChart3, ai: Sparkles, spar: Swords } as const;
const SIM_ICON = { hotkeys: Keyboard, reading: Binoculars, counters: Shield, economy: Wheat, sustain: Calculator } as const;
const RECENT_READ = 10;

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'training' });
  return { title: t('title'), description: t('intro') };
}

/** Título de seção com filete dourado dos dois lados. */
const SectionTitle = ({ children }: { children: string }) => (
  <div className="rule mb-4"><h2 className="kicker text-[0.8rem] font-normal">{children}</h2></div>
);

/** "Como treinar": o que o site mede, em que ordem treinar e ferramentas de fora (docs/TREINO.md §3). Texto em messages/parts/training.*.json. */
export default async function TrainingPage({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<{ cat?: string }> }) {
  const { locale } = await params;
  const { cat: catParam } = await searchParams;
  setRequestLocale(locale);
  const t = await getTranslations('training');
  const tn = await getTranslations('nav');
  const td = await getTranslations('division');
  const site = t.raw('site.items') as SiteItem[];
  const sim = t.raw('sim.items') as SimItem[];
  const order = t.raw('order.items') as OrderItem[];

  // filtro de ferramentas de fora pela URL (?cat=); padrão: build orders, como no protótipo
  const cat: ExtCat | 'all' = catParam === 'all' ? 'all' : EXT.find((c) => c === catParam) ?? 'bo';
  const ext = EXT.map((k) => ({ key: k, label: t(`outside.cat.${k}`), items: t.raw(`ext.${k}.items`) as ExtItem[] }));
  const extTotal = ext.reduce((n, e) => n + e.items.length, 0);
  const extRows = ext.filter((e) => cat === 'all' || e.key === cat).flatMap((e) => e.items.map((it) => ({ ...it, catLabel: e.label })));
  const chips = [{ key: 'all' as const, label: t('outside.all'), count: extTotal }, ...ext.map((e) => ({ key: e.key, label: e.label, count: e.items.length }))];

  // foco de treino e desafio da semana (T3, T4): alvo = mediana da divisão do jogador; progresso só pro logado
  const session = await getSession();
  const player = session ? await findPlayerBySteamId(session.sid) : null;
  const mine = player ? await trainingFocusOf(player) : null;
  const ch = challengeOf();
  const divLabel = mine?.division ? divisionName(mine.division, td) : null;
  const chTarget = mine?.division ? challengeTarget((await benchmarksForLeague(mine.division.leagueId)).get(mine.division.id), ch.metric) : null;
  const chProgress = player ? await challengeProgress(player.profileId, ch) : null;

  // linhas de dado dos cartões "No site", só pro logado e só com consultas que já existem (barato)
  const [read, left, trainers] = await Promise.all([
    player ? playerMetricRows(player.profileId, RECENT_READ).then((r) => r.length) : null,
    session ? remainingToday(session.uid) : null,
    mine?.division ? sparringFor(mine.division.leagueId, mine.division.id).then((s) => s.trainers.length) : null,
  ]);
  const status: Partial<Record<SiteItem['key'], { text: string; className: string }>> = {};
  if (read != null && read > 0) status.nums = { text: t('site.read', { n: read }), className: 'text-[#7fa865]' };
  status.ai = left != null
    ? { text: t('site.aiLeft', { left, limit: ANALYSIS_DAILY_LIMIT }), className: 'text-gold-300' }
    : { text: t('site.aiFree', { limit: ANALYSIS_DAILY_LIMIT }), className: 'text-parchment-400' };
  if (trainers != null && divLabel) status.spar = { text: t('site.sparring', { n: trainers, division: divLabel }), className: 'text-[#7fa865]' };

  return (
    <div className="mx-auto flex max-w-[60rem] flex-col gap-10">
      <Breadcrumbs items={[{ label: tn('training') }]} />
      <header>
        <p className="kicker">{t('kicker')}</p>
        <h1 className="text-3xl font-semibold text-gold-300 sm:text-4xl">{t('title')}</h1>
        <p className="mt-[0.6rem] max-w-[40rem] text-lg text-parchment-200 [text-wrap:pretty]">{t('intro')}</p>
      </header>

      <section id="now" className="scroll-mt-6">
        <SectionTitle>{t('now.title')}</SectionTitle>
        {session ? (
          <div className="grid gap-4 md:grid-cols-2">
            <FocusNow focus={mine?.focus ?? null} divisionLabel={divLabel} aboveLabel={mine?.above ? divisionName(mine.above, td) : null} profileId={player?.profileId ?? null} />
            <ChallengeNow ch={ch} locale={locale} target={chTarget} divisionLabel={divLabel} progress={chProgress} needed={CHALLENGE_MATCHES} />
          </div>
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-4 rounded-[4px] border border-gold-600 bg-stone-800 px-5 py-[1.1rem]">
            <div className="min-w-0 flex-[1_1_20rem]">
              <p className="font-display text-[1.1rem] text-parchment-50">{t('now.loginTitle')}</p>
              <p className="mt-1 text-[0.9rem] text-parchment-300">{t('now.loginText')}</p>
            </div>
            <Link href="/login" className="btn btn-primary flex-none">{t('now.loginBtn')}</Link>
          </div>
        )}
      </section>

      <section id="site" className="scroll-mt-6">
        <SectionTitle>{t('site.title')}</SectionTitle>
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {site.map((it) => {
            const Icon = SITE_ICON[it.key];
            const st = status[it.key];
            return (
              <li key={it.key} className="flex flex-col gap-[0.4rem] rounded-[4px] border border-gold-600 bg-stone-800 p-4">
                <div className="flex items-center gap-2">
                  <Icon className="h-5 w-5 flex-none text-gold-400" strokeWidth={1.6} aria-hidden />
                  <span className="font-display text-base leading-tight text-gold-300">{it.name}</span>
                </div>
                <p className="flex-1 text-sm leading-[1.3rem] text-parchment-200">{it.what}</p>
                {it.note && <p className="text-[0.8rem] text-parchment-400">{it.note}</p>}
                {st && <p className={`text-[0.8rem] ${st.className}`}>{st.text}</p>}
                <p className="text-sm"><Link href={it.href}>{it.link} →</Link></p>
              </li>
            );
          })}
        </ul>
      </section>

      <section id="sim" className="scroll-mt-6">
        <SectionTitle>{t('sim.title')}</SectionTitle>
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {sim.map((it) => {
            const Icon = SIM_ICON[it.key];
            return (
              <li key={it.key} className="flex flex-col gap-[0.4rem] rounded-[4px] border border-gold-600 bg-stone-800 p-4">
                <div className="flex items-center gap-2">
                  <Icon className="h-5 w-5 flex-none text-gold-400" strokeWidth={1.6} aria-hidden />
                  <span className="font-display text-base leading-tight text-gold-300">{it.name}</span>
                </div>
                <p className="flex-1 text-sm leading-[1.3rem] text-parchment-200">{it.what}</p>
                <p className="text-sm"><Link href={it.href}>{it.link} →</Link></p>
              </li>
            );
          })}
        </ul>
      </section>

      <section id="order" className="scroll-mt-6">
        <SectionTitle>{t('order.title')}</SectionTitle>
        <ol className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {order.map((s, i) => (
            <li key={i} className="flex flex-col gap-[0.35rem] border-t-2 border-gold-600 pt-3">
              <div className="flex items-center gap-2">
                <span className="inline-flex h-[1.6rem] w-[1.6rem] flex-none items-center justify-center rounded-full border border-gold-500 font-display text-[0.85rem] text-gold-300">{i + 1}</span>
                <span className="font-display text-[0.95rem] leading-tight text-parchment-50">{s.title}</span>
              </div>
              <p className="text-sm leading-[1.3rem] text-parchment-300">{s.text}</p>
            </li>
          ))}
        </ol>
      </section>

      <section id="outside" className="scroll-mt-6">
        <SectionTitle>{t('outside.title')}</SectionTitle>
        <nav aria-label={t('outside.filter')} className="mb-3 flex flex-wrap gap-[0.4rem]">
          {chips.map((c) => (
            <Link key={c.key} href={`/training?cat=${c.key}#outside`} scroll={false} aria-current={c.key === cat ? 'true' : undefined} className="chip">
              {c.label}<span className="font-body normal-case tracking-normal text-parchment-400">{c.count}</span>
            </Link>
          ))}
        </nav>
        {cat === 'qol' && <p className="mb-[0.6rem] text-sm text-parchment-300">{t('ext.qol.intro')}</p>}
        <ul className="rounded-[4px] border border-gold-600 bg-stone-800">
          {extRows.map((it, i) => (
            <li key={it.name} className={`flex flex-wrap items-baseline gap-x-4 gap-y-1 px-4 py-[0.7rem] ${i > 0 ? 'border-t border-gold-700' : ''}`}>
              <div className="min-w-0 flex-[1_1_22rem]">
                <div className="flex flex-wrap items-baseline gap-x-[0.6rem] gap-y-1">
                  <span className="font-display text-gold-300">{it.name}</span>
                  {cat === 'all' && <span className="text-xs text-parchment-400">{it.catLabel}</span>}
                </div>
                <p className="text-sm leading-[1.3rem] text-parchment-200">{it.what}</p>
              </div>
              {it.url ? (
                <a href={it.url} target="_blank" rel="noreferrer" className="inline-flex flex-none items-center gap-1 text-sm">
                  {t('open')} <ExternalLink className="h-[13px] w-[13px]" aria-hidden />
                  <span className="sr-only"> {it.name} {t('outside.newTab')}</span>
                </a>
              ) : (
                <span className="flex-none rounded-[2px] border border-gold-700 px-[0.45rem] py-[0.1rem] text-[0.72rem] tracking-[0.04em] text-parchment-300">{t('inGame')}</span>
              )}
            </li>
          ))}
        </ul>
      </section>

      <p className="text-sm text-parchment-400">{t('roadmap')}</p>
    </div>
  );
}
