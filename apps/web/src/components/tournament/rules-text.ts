/**
 * Lê a descrição livre do torneio pra aba Regras: cada linha vira um tópico e um trecho "Mapas: a, b, c e d." (ou
 * "Maps: a, b and c.") no começo de uma linha ou depois de um ponto vira a lista de mapas, e sai do tópico onde estava.
 * Sem esse trecho, `maps` fica vazio e a descrição sai inteira nos tópicos.
 */
export function rulesFromDescription(text: string | null): { topics: string[]; maps: string[] } {
  const topics: string[] = [];
  let maps: string[] = [];
  for (const raw of (text ?? '').split(/\r?\n/)) {
    let line = raw.trim();
    if (maps.length === 0) {
      const m = /(^|[.!?;]\s+)(mapas|maps)\s*:\s*/i.exec(line);
      if (m) {
        const start = m.index + m[1]!.length;
        const listStart = m.index + m[0].length;
        const dot = /\.(\s|$)/.exec(line.slice(listStart));
        const listEnd = dot ? listStart + dot.index : line.length;
        const found = splitList(line.slice(listStart, listEnd));
        if (found.length > 0) {
          maps = found;
          line = `${line.slice(0, start)}${line.slice(dot ? listEnd + 1 : listEnd)}`.replace(/\s{2,}/g, ' ').trim();
        }
      }
    }
    line = line.replace(/^[-–•*]\s+/, '');
    if (line && !/^[.,;:!?]+$/.test(line)) topics.push(line);
  }
  return { topics, maps };
}

/** "a, b, c e d" → [a, b, c, d]. Só o último item é separado pelo "e"/"and"/"&" (nome de mapa pode ter "e" no meio). */
function splitList(s: string): string[] {
  const parts = s.split(/\s*[,;]\s*/);
  const last = parts.pop() ?? '';
  const tail = /^(.*\S)\s+(?:e|and|&)\s+(\S.*)$/i.exec(last);
  if (tail) parts.push(tail[1]!, tail[2]!); else parts.push(last);
  return parts.map((p) => p.trim().replace(/\.$/, '')).filter(Boolean);
}

/** Primeira frase/linha da descrição pro cabeçalho, cortada numa palavra inteira (link nunca sai pela metade). */
export function leadOf(topics: string[], max = 180): string | null {
  const first = topics[0];
  if (!first) return null;
  if (first.length <= max) return first;
  const words = first.split(/\s+/);
  let out = '';
  for (const w of words) {
    if ((out ? out.length + 1 : 0) + w.length > max) break;
    out = out ? `${out} ${w}` : w;
  }
  return `${out.replace(/[.,;:]$/, '')}…`;
}
