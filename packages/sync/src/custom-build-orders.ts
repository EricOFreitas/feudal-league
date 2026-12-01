/**
 * Build orders montadas pelos usuários (/build-orders). Quem tem o link vê; só o dono edita e apaga.
 * Passos no mesmo formato das BOs de referência (bo-steps.ts).
 */
import { randomBytes } from 'node:crypto';
import { buildOrders, db } from '@aoe2/db';
import { and, count, desc, eq } from 'drizzle-orm';
import type { BoStep } from './bo-steps';

export const BO_LIMITS = { name: 60, description: 500, steps: 80, text: 160, perUser: 50, maxVils: 200, maxAt: 3 * 3600 } as const;

export type BuildOrderInput = { name: string; description: string | null; steps: BoStep[]; feudalAt: number | null; castleAt: number | null };

const intIn = (v: unknown, min: number, max: number): number | null => {
  const n = typeof v === 'number' ? v : typeof v === 'string' && v.trim() !== '' ? Number(v) : NaN;
  return Number.isInteger(n) && n >= min && n <= max ? n : null;
};
const oneLine = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '');

/** Valida o que veio do formulário. null = sem nome ou sem nenhum passo com texto. */
export function cleanBuildOrder(raw: { name: unknown; description: unknown; steps: unknown; feudalAt: unknown; castleAt: unknown }): BuildOrderInput | null {
  const name = oneLine(raw.name, BO_LIMITS.name);
  const description = typeof raw.description === 'string' ? raw.description.trim().slice(0, BO_LIMITS.description) || null : null;
  const list = Array.isArray(raw.steps) ? raw.steps.slice(0, BO_LIMITS.steps) : [];
  const steps: BoStep[] = [];
  for (const s of list) {
    if (!s || typeof s !== 'object') continue;
    const o = s as Record<string, unknown>;
    const text = oneLine(o.text, BO_LIMITS.text);
    if (!text) continue;
    steps.push({ vils: intIn(o.vils, 1, BO_LIMITS.maxVils), at: intIn(o.at, 0, BO_LIMITS.maxAt), text });
  }
  if (!name || steps.length === 0) return null;
  return { name, description, steps, feudalAt: intIn(raw.feudalAt, 1, BO_LIMITS.maxAt), castleAt: intIn(raw.castleAt, 1, BO_LIMITS.maxAt) };
}

export async function customBuildOrder(publicId: string) {
  if (!/^[\w-]{8}$/.test(publicId)) return null;
  return (await db.query.buildOrders.findFirst({ where: eq(buildOrders.publicId, publicId) })) ?? null;
}

export async function buildOrdersOfUser(userId: number) {
  return db.query.buildOrders.findMany({ where: eq(buildOrders.ownerUserId, userId), orderBy: [desc(buildOrders.updatedAt)] });
}

/** Cria e devolve o id público; null = passou do limite por usuário. */
export async function createBuildOrder(userId: number, data: BuildOrderInput): Promise<string | null> {
  const [row0] = await db.select({ n: count() }).from(buildOrders).where(eq(buildOrders.ownerUserId, userId));
  if ((row0?.n ?? 0) >= BO_LIMITS.perUser) return null;
  for (let i = 0; i < 5; i++) {
    const publicId = randomBytes(6).toString('base64url');
    const [row] = await db.insert(buildOrders).values({ publicId, ownerUserId: userId, ...data }).onConflictDoNothing().returning({ publicId: buildOrders.publicId });
    if (row) return row.publicId;
  }
  throw new Error('build order: não achei id livre');
}

export async function updateBuildOrder(publicId: string, userId: number, data: BuildOrderInput): Promise<boolean> {
  const r = await db.update(buildOrders).set({ ...data, updatedAt: new Date() })
    .where(and(eq(buildOrders.publicId, publicId), eq(buildOrders.ownerUserId, userId))).returning({ id: buildOrders.id });
  return r.length > 0;
}

export async function deleteBuildOrder(publicId: string, userId: number): Promise<boolean> {
  const r = await db.delete(buildOrders).where(and(eq(buildOrders.publicId, publicId), eq(buildOrders.ownerUserId, userId))).returning({ id: buildOrders.id });
  return r.length > 0;
}
