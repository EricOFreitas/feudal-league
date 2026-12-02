import { getTranslations } from 'next-intl/server';
import { Link } from '@/i18n/navigation';
import { EvolutionChart } from '@/components/evolution-chart';
import { SITE_TZ } from '@/lib/format';
import { divisionName } from '@/lib/leagues';
import { leaguePositions, weekDeltaOf, type Membership } from './league-positions';
import { CARD, signed } from './ui';

/**
 * Aba Evolução do perfil: a "Evolução na temporada" (mesmo conteúdo do EvolutionSection), num cartão só, como no
 * protótipo v5. Um chip por inscrição ativa (`?evo=` = leagueId), 4 números e o gráfico.
 */
export async function EvolutionTab({ profileId, playerId, memberships, evo, locale, known }: {
  profileId: number;
  playerId: number;
  memberships: Membership[];
  evo: number | null;
  locale: string;
  /** Posições já buscadas pro cabeçalho (inscrição e série), pra não buscar de novo. */
  known: { id: number; positions: number[] } | null;
}) {
  if (memberships.length === 0) return null;
  const t = await getTranslations('player.evolution');
  const td = await getTranslations('division');
  const tlg = await getTranslations('leagues');

  const active = memberships.find((m) => m.leagueId === evo) ?? memberships.find((m) => m.league.isGlobal) ?? memberships[0]!;
  const positions = known?.id === active.id ? known.positions : await leaguePositions(playerId, active);
  const n = positions.length;

  const since = active.joinedAt > active.season.startedAt ? active.joinedAt : active.season.startedAt;
  const date = new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short', timeZone: SITE_TZ }).format(since);
  const pos = (x: number) => t('pos', { pos: x });
  // aqui o protótipo usa o verde e o vermelho fortes (moss/crimson), como o EvolutionSection
  const tone = (d: number | null) => (d == null || d === 0 ? 'text-gold-300' : d > 0 ? 'text-moss-500' : 'text-crimson-500');

  // variação positiva = subiu na tabela (posição menor)
  const seasonDelta = n >= 2 ? positions[0]! - positions[n - 1]! : null;
  const weekDelta = weekDeltaOf(positions);
  const stats = [
    { label: t('now'), value: active.position > 0 ? pos(active.position) : '—', cls: 'text-gold-300' },
    { label: t('best'), value: n > 0 ? pos(Math.min(...positions)) : '—', cls: 'text-gold-300' },
    { label: t('season'), value: seasonDelta == null ? '—' : t('seasonDelta', { n: Math.abs(seasonDelta), delta: signed(seasonDelta) }), cls: tone(seasonDelta) },
    { label: t('lastWeek'), value: weekDelta == null ? '—' : signed(weekDelta), cls: tone(weekDelta) },
  ];

  return (
    <section aria-label={t('title')} className={`${CARD} flex flex-col gap-4 p-5`}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <nav aria-label={t('tabs')} className="flex flex-wrap gap-2">
          {memberships.map((m) => (
            <Link
              key={m.id}
              href={`/players/${profileId}?tab=evolution&evo=${m.leagueId}`}
              scroll={false}
              aria-current={m.id === active.id ? 'true' : undefined}
              className="chip px-3 py-1.5 tracking-[0.15em]"
            >
              {t('tab', { league: m.league.isGlobal ? tlg('global') : m.league.name, division: divisionName(m.division, td) })}
            </Link>
          ))}
        </nav>
        <span className="text-sm text-parchment-400">{t('caption', { n: active.season.number, date, count: active.total })}</span>
      </div>

      <dl className="grid grid-cols-[repeat(auto-fill,minmax(130px,1fr))] gap-3">
        {stats.map((s) => (
          <div key={s.label}>
            <dt className="text-sm text-parchment-400">{s.label}</dt>
            <dd className={`font-display text-2xl tabular-nums ${s.cls}`}>{s.value}</dd>
          </div>
        ))}
      </dl>

      {n >= 2 ? (
        <EvolutionChart positions={positions} posLabel={pos} weekLabel={(w) => t('week', { n: w })} aria={t('aria')} />
      ) : (
        <p className="italic text-parchment-400">{t('empty')}</p>
      )}
      <p className="text-sm text-parchment-400">{t('note')}</p>
    </section>
  );
}
