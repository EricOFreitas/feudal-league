import { buildOrderById, customBuildOrder, referenceSteps, referenceTargets, type BoStep, type BoTargets } from '@aoe2/sync';

/** BO pra página e pro treino: de referência (código) ou montada por um usuário (banco). */
export type BoView = {
  kind: 'ref' | 'custom';
  id: string;
  name: string;
  summary: string | null;
  steps: BoStep[];
  targets: BoTargets;
  ownerUserId: number | null;
};

export async function loadBuildOrder(id: string, lang: 'pt' | 'en'): Promise<BoView | null> {
  const ref = buildOrderById(id);
  if (ref) return { kind: 'ref', id, name: ref.name[lang], summary: ref.summary[lang], steps: referenceSteps(id, lang), targets: referenceTargets(ref), ownerUserId: null };
  const c = await customBuildOrder(id);
  if (!c) return null;
  return { kind: 'custom', id: c.publicId, name: c.name, summary: c.description, steps: c.steps, targets: { feudal: c.feudalAt, castle: c.castleAt }, ownerUserId: c.ownerUserId };
}

export const langOf = (locale: string): 'pt' | 'en' => (locale.startsWith('en') ? 'en' : 'pt');
