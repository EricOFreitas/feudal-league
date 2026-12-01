'use client';

import { useState, type FormEvent } from 'react';
import { useTranslations } from 'next-intl';
import { ArrowDown, ArrowUp, Plus, X } from 'lucide-react';
import { Link } from '@/i18n/navigation';
import { estimateAt, mmss, parseMmss } from '@/lib/bo-time';

type Step = { vils: number | null; at: number | null; text: string };
type Row = { key: number; vils: string; at: string; text: string };
type Props = {
  action: (fd: FormData) => Promise<void>;
  locale: string;
  /** Id público ao editar; ausente = BO nova. */
  publicId?: string;
  initial: { name: string; description: string; steps: Step[]; feudalAt: number | null; castleAt: number | null };
  cancelHref: string;
};

const MAX_STEPS = 80;
let seq = 0;
const toRow = (s: Step): Row => ({ key: ++seq, vils: s.vils == null ? '' : String(s.vils), at: s.at == null ? '' : mmss(s.at), text: s.text });
const blank = (): Row => ({ key: ++seq, vils: '', at: '', text: '' });

/** Editor de BO: nome, metas de Feudal/Castelos e passos (aldeões, tempo m:ss, texto). Os passos vão em JSON num campo escondido. */
export function BoEditor({ action, locale, publicId, initial, cancelHref }: Props) {
  const t = useTranslations('buildOrders.editor');
  const [name, setName] = useState(initial.name);
  const [feudal, setFeudal] = useState(initial.feudalAt == null ? '' : mmss(initial.feudalAt));
  const [castle, setCastle] = useState(initial.castleAt == null ? '' : mmss(initial.castleAt));
  const [rows, setRows] = useState<Row[]>(() => (initial.steps.length ? initial.steps.map(toRow) : [blank(), blank(), blank()]));
  const [error, setError] = useState<string | null>(null);

  const set = (key: number, patch: Partial<Row>) => setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  const move = (i: number, d: number) => setRows((rs) => {
    const j = i + d;
    if (j < 0 || j >= rs.length) return rs;
    const c = [...rs];
    [c[i], c[j]] = [c[j]!, c[i]!];
    return c;
  });

  const bad = (v: string) => parseMmss(v) === undefined;
  const steps = rows
    .filter((r) => r.text.trim())
    .map((r) => ({ vils: r.vils.trim() ? Number(r.vils) : null, at: parseMmss(r.at) ?? null, text: r.text.trim() }));

  const onSubmit = (e: FormEvent) => {
    const msg = !name.trim() ? t('needName') : steps.length === 0 ? t('needStep') : bad(feudal) || bad(castle) || rows.some((r) => bad(r.at)) ? t('badTime') : null;
    if (msg) { e.preventDefault(); setError(msg); }
  };

  const field = 'w-full rounded border border-gold-700/60 bg-stone-950/60 px-2 py-1.5 text-parchment-50';
  const badCls = '!border-crimson-500';

  return (
    <form action={action} onSubmit={onSubmit} className="space-y-6">
      <input type="hidden" name="locale" value={locale} />
      {publicId && <input type="hidden" name="id" value={publicId} />}
      <input type="hidden" name="steps" value={JSON.stringify(steps)} />
      <input type="hidden" name="feudalAt" value={parseMmss(feudal) ?? ''} />
      <input type="hidden" name="castleAt" value={parseMmss(castle) ?? ''} />

      <div className="panel p-5">
        <div className="relative z-[1] grid gap-4 sm:grid-cols-2">
          <label className="block text-sm text-parchment-200 sm:col-span-2">
            {t('name')}
            <input name="name" value={name} onChange={(e) => setName(e.target.value)} maxLength={60} required className={`${field} mt-1`} />
          </label>
          <label className="block text-sm text-parchment-200 sm:col-span-2">
            {t('description')}
            <textarea name="description" defaultValue={initial.description} maxLength={500} rows={2} className={`${field} mt-1`} />
          </label>
          <label className="block text-sm text-parchment-200">
            {t('feudalAt')}
            <input value={feudal} onChange={(e) => setFeudal(e.target.value)} placeholder="10:55" inputMode="numeric" className={`${field} mt-1 ${bad(feudal) ? badCls : ''}`} />
          </label>
          <label className="block text-sm text-parchment-200">
            {t('castleAt')}
            <input value={castle} onChange={(e) => setCastle(e.target.value)} placeholder="20:00" inputMode="numeric" className={`${field} mt-1 ${bad(castle) ? badCls : ''}`} />
          </label>
          <p className="text-xs text-parchment-400 sm:col-span-2">{t('targetHint')}</p>
        </div>
      </div>

      <div className="panel p-5">
        <div className="relative z-[1] space-y-3">
          <p className="kicker">{t('steps')}</p>
          <p className="text-xs text-parchment-400">{t('stepsHint')}</p>
          <div className="hidden grid-cols-[4rem_5rem_minmax(0,1fr)_auto] gap-2 text-xs tracking-wider text-parchment-400 uppercase sm:grid">
            <span>{t('vils')}</span><span>{t('time')}</span><span>{t('text')}</span><span />
          </div>
          <ol className="space-y-2 text-sm">
            {rows.map((r, i) => {
              const v = Number(r.vils);
              const est = r.vils.trim() && Number.isInteger(v) && v > 0 ? `~${mmss(estimateAt(v))}` : 'm:ss';
              return (
                <li key={r.key} className="grid grid-cols-[4rem_5rem_minmax(0,1fr)] gap-2 border-t border-gold-700/30 pt-2 sm:grid-cols-[4rem_5rem_minmax(0,1fr)_auto] sm:border-0 sm:pt-0">
                  <input aria-label={t('vils')} value={r.vils} onChange={(e) => set(r.key, { vils: e.target.value.replace(/\D/g, '').slice(0, 3) })} inputMode="numeric" placeholder="–" className={field} />
                  <input aria-label={t('time')} value={r.at} onChange={(e) => set(r.key, { at: e.target.value })} placeholder={est} inputMode="numeric" className={`${field} ${bad(r.at) ? badCls : ''}`} />
                  <input aria-label={t('text')} value={r.text} onChange={(e) => set(r.key, { text: e.target.value })} maxLength={160} placeholder={i === 0 ? t('textPlaceholder') : ''} className={field} />
                  <span className="col-span-3 flex items-center justify-end gap-1 sm:col-span-1">
                    <button type="button" onClick={() => move(i, -1)} disabled={i === 0} aria-label={t('up')} title={t('up')} className="cursor-pointer p-1 text-parchment-400 hover:text-gold-300 disabled:cursor-default disabled:opacity-30"><ArrowUp className="h-4 w-4" /></button>
                    <button type="button" onClick={() => move(i, 1)} disabled={i === rows.length - 1} aria-label={t('down')} title={t('down')} className="cursor-pointer p-1 text-parchment-400 hover:text-gold-300 disabled:cursor-default disabled:opacity-30"><ArrowDown className="h-4 w-4" /></button>
                    <button type="button" onClick={() => setRows((rs) => rs.filter((x) => x.key !== r.key))} aria-label={t('remove')} title={t('remove')} className="cursor-pointer p-1 text-parchment-400 hover:text-crimson-500"><X className="h-4 w-4" /></button>
                  </span>
                </li>
              );
            })}
          </ol>
          {rows.length < MAX_STEPS && (
            <button type="button" onClick={() => setRows((rs) => [...rs, blank()])} className="btn btn-ghost !py-1.5 !text-xs"><Plus className="h-4 w-4" />{t('add')}</button>
          )}
        </div>
      </div>

      {error && <p className="panel border-crimson-500 p-3 text-sm text-parchment-50">{error}</p>}
      <div className="flex flex-wrap gap-3">
        <button type="submit" className="btn btn-primary">{t('save')}</button>
        <Link href={cancelHref} className="btn btn-ghost hover:no-underline">{t('cancel')}</Link>
      </div>
    </form>
  );
}
