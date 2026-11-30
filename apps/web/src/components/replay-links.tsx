import { Download } from 'lucide-react';
import { replayPath } from '@aoe2/sync';

/**
 * Links de replay. Apontam pra rota /replay/<partida> (fora do prefixo de idioma, por isso <a> e não o Link do
 * next-intl): ela entrega a cópia do site ou redireciona pro servidor oficial do jogo.
 */
export function ReplayLink({ matchId, label, title, className = '' }: { matchId: number; label: string; title: string; className?: string }) {
  return (
    <a href={replayPath(matchId)} rel="nofollow" title={title} className={`inline-flex items-center gap-1 text-gold-400 ${className}`}>
      <Download className="h-3.5 w-3.5" aria-hidden />{label}
    </a>
  );
}

/**
 * Um link por jogo do confronto (ícone de download + "1 2 3"), só dos jogos com replay disponível; nada se nenhum
 * tiver. `label` ("Replays") fica só pra leitor de tela: a linha precisa caber numa coluna estreita.
 */
export function ReplayGameLinks({ games, available, label, gameTitle, className = '' }: {
  games: { matchId: number | null }[];
  /** Partidas com replay disponível (cópia no site ou dentro do prazo do servidor oficial). */
  available: Set<number>;
  label: string;
  gameTitle: (n: number) => string;
  className?: string;
}) {
  const links = games.flatMap((g, i) => (g.matchId != null && available.has(g.matchId) ? [{ n: i + 1, id: g.matchId }] : []));
  if (links.length === 0) return null;
  return (
    <span className={`inline-flex flex-wrap items-center gap-1.5 ${className}`}>
      <Download className="h-3.5 w-3.5 text-parchment-400" aria-hidden /><span className="sr-only">{label}</span>
      {links.map((l) => (
        <a key={l.id} href={replayPath(l.id)} rel="nofollow" title={gameTitle(l.n)} aria-label={gameTitle(l.n)}
          className="min-w-[1.15rem] rounded-[2px] border border-gold-700/60 px-1 text-center leading-[0.9rem] text-gold-300 no-underline hover:bg-gold-700/25 hover:no-underline">{l.n}</a>
      ))}
    </span>
  );
}
