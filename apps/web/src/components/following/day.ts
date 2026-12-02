import { SITE_TZ } from '@/lib/format';

/** Dia (AAAA-MM-DD) no horário de Brasília. */
export function brasiliaDay(d: Date): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: SITE_TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
}

/** Quantos dias de calendário (em Brasília) separam `d` de agora. */
export function daysSince(d: Date, now = new Date()): number {
  const ms = (k: string) => Date.parse(`${k}T00:00:00Z`);
  return Math.round((ms(brasiliaDay(now)) - ms(brasiliaDay(d))) / 86400000);
}
