import createMiddleware from 'next-intl/middleware';
import { routing } from './i18n/routing';

export default createMiddleware(routing);

export const config = {
  // tudo menos api, auth, replay (download), arquivos do Next e arquivos com extensão
  matcher: ['/((?!api|auth|replay|_next|_vercel|.*\\..*).*)'],
};
