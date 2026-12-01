'use client';

import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useTranslations } from 'next-intl';
import { ChevronLeft, ChevronRight, Pause, PictureInPicture2, Play, RotateCcw, Volume2, VolumeX } from 'lucide-react';
import type { BoTargets, TimelineStep } from '@aoe2/sync';
import { mmss } from '@/lib/bo-time';

type Props = { name: string; steps: TimelineStep[]; targets: BoTargets; lang: 'pt' | 'en' };

const SPEEDS = [1, 1.5, 1.7, 2] as const;
/** Fala o próximo passo um pouco antes do tempo (segundos de jogo). */
const LEAD_S = 5;
const PREFS = 'feudal-bo-trainer';

type PipApi = { requestWindow(o: { width: number; height: number }): Promise<Window> };
/** Relógio: segundos de jogo acumulados (`base`) e instante real do último ▶ (`since`). */
type Clock = { base: number; since: number | null };
const gameOf = (c: Clock, at: number, speed: number) => c.base + (c.since != null ? ((at - c.since) / 1000) * speed : 0);

/* Preferências (velocidade e voz) no localStorage, lidas por useSyncExternalStore: o servidor renderiza o padrão e o
   cliente troca depois, sem setState em efeito. Sem armazenamento (aba anônima, bloqueio), fica só na memória. */
type Prefs = { speed: number; voice: boolean };
const prefListeners = new Set<() => void>();
let prefMem = '{}';
const readPrefs = () => { try { return localStorage.getItem(PREFS) ?? prefMem; } catch { return prefMem; } };
const subscribePrefs = (l: () => void) => { prefListeners.add(l); return () => { prefListeners.delete(l); }; };
function writePrefs(p: Prefs) {
  prefMem = JSON.stringify(p);
  try { localStorage.setItem(PREFS, prefMem); } catch { /* fica na memória */ }
  prefListeners.forEach((l) => l());
}
function usePrefs(): Prefs {
  const raw = useSyncExternalStore(subscribePrefs, readPrefs, () => '{}');
  return useMemo(() => {
    let p: { speed?: unknown; voice?: unknown } = {};
    try { p = JSON.parse(raw) as typeof p; } catch { /* padrão */ }
    return { speed: SPEEDS.includes(p.speed as (typeof SPEEDS)[number]) ? (p.speed as number) : 1.7, voice: p.voice === true };
  }, [raw]);
}

/**
 * Treino de BO: relógio no ritmo do jogo, passo atual e próximo, metas de Feudal/Castelos e voz opcional.
 * "Janela flutuante" usa o Document Picture-in-Picture (Chrome/Edge: fica por cima do jogo em tela cheia sem
 * bordas); sem ele, abre um popup comum. Nos dois casos o mesmo painel é renderizado lá por portal.
 */
export function BoTrainer({ name, steps, targets, lang }: Props) {
  const t = useTranslations('buildOrders.trainer');
  const prefs = usePrefs();
  const { speed, voice } = prefs;
  const [clk, setClk] = useState<Clock>({ base: 0, since: null });
  const [now, setNow] = useState(0);
  const [manual, setManual] = useState<number | null>(null);
  const [win, setWin] = useState<Window | null>(null);
  const spoken = useRef(-1);

  const { since } = clk;
  const running = since != null;
  const game = gameOf(clk, now, speed);
  const indexAt = (sec: number) => { let i = 0; for (let j = 0; j < steps.length; j++) if (steps[j]!.at <= sec) i = j; return i; };
  const autoIdx = useMemo(() => indexAt(game), [steps, game]); // eslint-disable-line react-hooks/exhaustive-deps
  const cur = Math.min(manual ?? autoIdx, steps.length - 1);
  const step = steps[cur];
  const next = steps[cur + 1] ?? null;

  // relógio: o intervalo roda na janela visível (a flutuante, se aberta), que o navegador não congela
  useEffect(() => {
    if (since == null) return;
    const host = win ?? window;
    const id = host.setInterval(() => setNow(Date.now()), 200);
    return () => { try { host.clearInterval(id); } catch { /* janela já fechada */ } };
  }, [since, win]);

  const say = (text: string) => {
    try {
      const synth = window.speechSynthesis;
      synth.cancel();
      const u = new SpeechSynthesisUtterance(text);
      u.lang = lang === 'en' ? 'en-US' : 'pt-BR';
      synth.speak(u);
    } catch { /* navegador sem voz */ }
  };

  // voz: o passo atual ao começar e o próximo LEAD_S antes
  useEffect(() => {
    if (!voice || !running || manual != null || steps.length === 0) return;
    let target = autoIdx;
    const n = steps[autoIdx + 1];
    if (n && n.at - game <= LEAD_S) target = autoIdx + 1;
    if (target > spoken.current) { spoken.current = target; say(steps[target]!.text); }
  });

  // fecha a janela flutuante ao sair da página
  useEffect(() => () => { try { win?.close(); } catch { /* ok */ } }, [win]);

  // atualizações funcionais: vários cliques seguidos somam certo
  const toggle = () => {
    const at = Date.now();
    if (!running && clk.base === 0) spoken.current = -1;
    setClk((c) => (c.since != null ? { base: gameOf(c, at, speed), since: null } : { ...c, since: at }));
    setNow(at);
  };
  const shift = (d: number) => {
    const at = Date.now();
    setClk((c) => ({ base: Math.max(0, gameOf(c, at, speed) + d), since: c.since != null ? at : null }));
    setNow(at);
    spoken.current = indexAt(Math.max(0, game + d));
  };
  const reset = () => { setClk({ base: 0, since: null }); setManual(null); spoken.current = -1; };
  const changeSpeed = (s: number) => {
    const at = Date.now();
    setClk((c) => ({ base: gameOf(c, at, speed), since: c.since != null ? at : null }));
    setNow(at);
    writePrefs({ ...prefs, speed: s });
  };
  const toggleVoice = () => {
    const on = !voice;
    writePrefs({ ...prefs, voice: on });
    if (on) { spoken.current = running ? autoIdx : -1; say(t('voiceTest')); } else { try { window.speechSynthesis.cancel(); } catch { /* ok */ } }
  };

  const openFloat = async () => {
    if (win) { win.focus(); return; }
    let w: Window | null = null;
    try {
      const pip = (window as unknown as { documentPictureInPicture?: PipApi }).documentPictureInPicture;
      w = pip ? await pip.requestWindow({ width: 380, height: 260 }) : window.open('', 'feudal-bo', 'popup,width=400,height=300');
    } catch { w = null; }
    if (!w) return;
    const d = w.document;
    d.head.replaceChildren();
    d.body.replaceChildren();
    for (const n of document.querySelectorAll('link[rel="stylesheet"], style')) {
      const c = n.cloneNode(true) as HTMLElement;
      if (n instanceof HTMLLinkElement) (c as HTMLLinkElement).href = n.href;
      d.head.appendChild(c);
    }
    d.title = name;
    d.documentElement.className = document.documentElement.className;
    d.documentElement.lang = document.documentElement.lang;
    d.body.className = 'p-3';
    w.addEventListener('pagehide', () => setWin(null));
    setWin(w);
  };
  const closeFloat = () => { try { win?.close(); } catch { /* ok */ } setWin(null); };

  if (!step) return null;

  const target = (label: string, at: number | null) => {
    if (at == null) return null;
    const diff = at - game;
    return (
      <span key={label} className="whitespace-nowrap">
        {label} {mmss(at)} · <span className={diff >= 0 ? 'text-parchment-300' : 'text-crimson-500'}>{diff >= 0 ? t('left', { time: mmss(diff) }) : t('over', { time: mmss(diff) })}</span>
      </span>
    );
  };

  const panel = (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="stat-num text-4xl leading-none text-gold-300 tabular-nums" aria-live="off">{mmss(game)}</span>
        <div className="flex items-center gap-1">
          <IconBtn onClick={toggle} label={running ? t('pause') : t('start')} primary>{running ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}</IconBtn>
          <IconBtn onClick={() => shift(-5)} label={t('back5')}><span className="text-xs">−5</span></IconBtn>
          <IconBtn onClick={() => shift(5)} label={t('fwd5')}><span className="text-xs">+5</span></IconBtn>
          <IconBtn onClick={reset} label={t('reset')}><RotateCcw className="h-4 w-4" /></IconBtn>
          <IconBtn onClick={toggleVoice} label={voice ? t('voiceOff') : t('voiceOn')} active={voice}>{voice ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}</IconBtn>
        </div>
      </div>
      <div>
        <p className="text-[0.7rem] tracking-[0.15em] text-gold-400 uppercase">{t('now')}{step.vils != null && <> · {t('vils', { n: step.vils })}</>}</p>
        <p className="text-lg leading-snug text-parchment-50">{step.text}</p>
      </div>
      {next ? (
        <div>
          <p className="text-[0.7rem] tracking-[0.15em] text-parchment-400 uppercase">
            {t('next')} · {mmss(next.at)}{next.vils != null && <> · {t('vils', { n: next.vils })}</>}{running && manual == null && <> · {t('in', { time: mmss(next.at - game) })}</>}
          </p>
          <p className="text-sm leading-snug text-parchment-300">{next.text}</p>
        </div>
      ) : <p className="text-sm text-parchment-400">{t('end')}</p>}
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-xs text-parchment-400">
        <span className="flex flex-wrap gap-x-3">{target('Feudal', targets.feudal)}{target(lang === 'en' ? 'Castle' : 'Castelos', targets.castle)}</span>
        <span className="flex items-center gap-1">
          <button type="button" onClick={() => setManual(Math.max(0, cur - 1))} aria-label={t('prev')} title={t('prev')} className="cursor-pointer p-0.5 hover:text-gold-300"><ChevronLeft className="h-4 w-4" /></button>
          <span className="tabular-nums">{cur + 1}/{steps.length}</span>
          <button type="button" onClick={() => setManual(Math.min(steps.length - 1, cur + 1))} aria-label={t('nextStep')} title={t('nextStep')} className="cursor-pointer p-0.5 hover:text-gold-300"><ChevronRight className="h-4 w-4" /></button>
        </span>
      </div>
      {manual != null && (
        <button type="button" onClick={() => { setManual(null); spoken.current = autoIdx; }} className="cursor-pointer text-xs text-gold-300 hover:text-gold-400">{t('follow')}</button>
      )}
    </div>
  );

  return (
    <div className="space-y-6">
      <div className="panel p-5">
        <div className="relative z-[1] space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="kicker">{t('title')}</p>
            <div className="flex flex-wrap items-center gap-3 text-sm">
              <label className="flex items-center gap-2 text-parchment-300">
                {t('speed')}
                <select value={String(speed)} onChange={(e) => changeSpeed(Number(e.target.value))} className="input !w-auto !py-1 !text-sm">
                  {SPEEDS.map((s) => <option key={s} value={String(s)}>{t(`speeds.${String(s).replace('.', '_')}`)}</option>)}
                </select>
              </label>
              {win
                ? <button type="button" onClick={closeFloat} className="btn btn-ghost !py-1.5 !text-xs">{t('floatClose')}</button>
                : <button type="button" onClick={openFloat} className="btn btn-primary !py-1.5 !text-xs"><PictureInPicture2 className="h-4 w-4" />{t('float')}</button>}
            </div>
          </div>
          {win ? <p className="text-sm italic text-parchment-300">{t('floatOpen')}</p> : panel}
        </div>
      </div>
      {win && createPortal(panel, win.document.body)}

      <section>
        <p className="kicker mb-2">{t('list')}</p>
        <table className="w-full border-collapse text-sm">
          <thead className="text-xs tracking-wider text-parchment-400 uppercase">
            <tr>
              <th className="w-16 py-1 pr-2 text-left font-normal">{t('col.time')}</th>
              <th className="w-14 py-1 pr-2 text-right font-normal">{t('col.vils')}</th>
              <th className="py-1 pl-2 text-left font-normal">{t('col.step')}</th>
            </tr>
          </thead>
          <tbody>
            {steps.map((s, i) => (
              <tr key={i} onClick={() => setManual(i)} className={`cursor-pointer border-t border-gold-700/40 ${i === cur ? 'bg-gold-600/15' : 'hover:bg-black/20'}`}>
                <td className={`stat-num py-1.5 pr-2 align-top ${i === cur ? 'text-gold-300' : 'text-parchment-200'}`} title={s.estimated ? t('estimated') : undefined}>{s.estimated ? '~' : ''}{mmss(s.at)}</td>
                <td className="py-1.5 pr-2 text-right align-top text-parchment-300">{s.vils ?? '–'}</td>
                <td className={`py-1.5 pl-2 ${i === cur ? 'text-parchment-50' : 'text-parchment-200'}`}>{s.text}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </div>
  );
}

function IconBtn({ onClick, label, children, primary, active }: { onClick: () => void; label: string; children: ReactNode; primary?: boolean; active?: boolean }) {
  const tone = primary ? 'border-gold-500 bg-gold-600/30 text-gold-300' : active ? 'border-gold-500 text-gold-300' : 'border-gold-700 text-parchment-300';
  return (
    <button type="button" onClick={onClick} aria-label={label} title={label}
      className={`inline-flex h-8 min-w-8 cursor-pointer items-center justify-center rounded-[3px] border px-1.5 hover:border-gold-400 hover:text-gold-300 ${tone}`}>
      {children}
    </button>
  );
}
