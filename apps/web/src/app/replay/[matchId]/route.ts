import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { Readable } from 'node:stream';
import { REPLAY_PROBE_DAYS, findOfficialReplay, officialReplayUrl, replayCandidates, replayFile, storedReplayIds } from '@aoe2/sync';

/**
 * Replay de uma partida. Jogo de torneio com cópia no site: entrega o arquivo. Senão, descobre qual participante
 * subiu o replay no servidor oficial (cada jogador sobe o seu, nem todos sobem) e redireciona pra lá: o arquivo
 * não passa pelo nosso servidor. Fora do prazo do servidor oficial, ou sem replay de ninguém, responde 404.
 */
export const dynamic = 'force-dynamic';

const DAY_MS = 24 * 60 * 60 * 1000;
// partida → participante com replay (null = ninguém); evita perguntar de novo a cada clique
const cache = new Map<number, { profileId: number | null; at: number }>();
const TTL_FOUND = 60 * 60 * 1000;
const TTL_MISSING = 10 * 60 * 1000;
const CACHE_MAX = 2000;

function unavailable() {
  return new Response(
    'Replay indisponível: o servidor oficial do jogo não tem esta gravação (ele guarda por uns 2 meses).\n'
    + 'Replay unavailable: the official game server does not have this recording (it keeps them for about 2 months).\n',
    { status: 404, headers: { 'content-type': 'text/plain; charset=utf-8', 'x-robots-tag': 'noindex' } },
  );
}

export async function GET(_req: Request, { params }: { params: Promise<{ matchId: string }> }) {
  const { matchId: raw } = await params;
  if (!/^\d{1,12}$/.test(raw)) return unavailable();
  const id = Number(raw);

  if ((await storedReplayIds([id])).has(id)) {
    const file = replayFile(id);
    const info = await stat(file).catch(() => null);
    if (info?.isFile()) {
      return new Response(Readable.toWeb(createReadStream(file)) as ReadableStream, {
        headers: {
          'content-type': 'application/zip',
          'content-length': String(info.size),
          'content-disposition': `attachment; filename=AgeIIDE_Replay_${id}.zip`,
          'cache-control': 'public, max-age=86400',
          'x-robots-tag': 'noindex',
        },
      });
    }
  }

  const hit = cache.get(id);
  let profileId = hit && Date.now() - hit.at < (hit.profileId != null ? TTL_FOUND : TTL_MISSING) ? hit.profileId : undefined;
  if (profileId === undefined) {
    const m = await replayCandidates(id);
    if (!m || Date.now() - m.completedAt.getTime() > REPLAY_PROBE_DAYS * DAY_MS) return unavailable();
    profileId = await findOfficialReplay(id, m.profileIds);
    if (cache.size >= CACHE_MAX) cache.delete(cache.keys().next().value!);
    cache.set(id, { profileId, at: Date.now() });
  }
  if (profileId == null) return unavailable();
  return new Response(null, { status: 302, headers: { location: officialReplayUrl(id, profileId), 'cache-control': 'private, max-age=3600', 'x-robots-tag': 'noindex' } });
}
