/** Tempo das build orders no cliente (o pacote sync puxa o banco e não entra no bundle do navegador). */

/** Segundos de jogo → m:ss (valor absoluto, arredondado pra baixo). */
export const mmss = (s: number) => {
  const a = Math.floor(Math.abs(s));
  return `${Math.floor(a / 60)}:${String(a % 60).padStart(2, '0')}`;
};

/** "16:40" ou "16" (minutos) → segundos; vazio → null; inválido → undefined. */
export function parseMmss(v: string): number | null | undefined {
  const s = v.trim();
  if (!s) return null;
  const m = /^(\d{1,3})(?::([0-5]\d))?$/.exec(s);
  if (!m) return undefined;
  return Number(m[1]) * 60 + Number(m[2] ?? 0);
}

/** Igual a estimateAt de packages/sync/src/bo-steps.ts: um aldeão a cada 25 s, 3 iniciais. */
export const estimateAt = (vils: number) => Math.max(0, (vils - 3) * 25);
