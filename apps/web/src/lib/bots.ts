import 'server-only';
import { headers } from 'next/headers';

/**
 * Robôs que se identificam no user-agent: buscadores, IAs, SEO, prévias de link e clientes de linha de comando.
 * Medido em 30/11/2026: 148 mil jogadores "vistos" em 30 dias, quase tudo robô percorrendo páginas de jogador.
 * Robô disfarçado de navegador passa; os grandes se identificam.
 */
const BOT_UA = /bot\b|bot\/|crawl|spider|slurp|preview|facebookexternalhit|meta-externalagent|whatsapp|embedly|headless|python|curl|wget|httpclient|go-http-client|okhttp|axios|node-fetch|scrapy|bytespider|ahrefs|semrush|mj12|dataforseo|serpstat|yandex|baidu|petal|gptbot|chatgpt|claude|anthropic|perplexity|ccbot|amazonbot|applebot/i;

/** Visita de robô: a página mostra o que já está no banco, sem sincronizar, importar nem marcar o jogador como visto. */
export async function isBot(): Promise<boolean> {
  const ua = (await headers()).get('user-agent') ?? '';
  return ua.trim() === '' || BOT_UA.test(ua);
}
