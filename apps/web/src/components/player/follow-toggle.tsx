import { Link } from '@/i18n/navigation';
import { followAction, unfollowAction } from '@/app/[locale]/players/actions';
import { SMALL_BTN } from './ui';

type Props = {
  playerId: number; locale: string; logged: boolean; following: boolean; tab?: string;
  labels: { follow: string; following: string; unfollow: string };
};

/**
 * Seguir / deixar de seguir no cabeçalho do perfil (botão compacto do protótipo v5). Um botão só: seguindo, ele fica
 * marcado e, ao passar o mouse, troca pra "Deixar de seguir". Sem login, leva pra página que explica o login Steam.
 * Mesmas ações do FollowButton (voltam pro perfil).
 */
export function FollowToggle({ playerId, locale, logged, following, tab, labels }: Props) {
  if (!logged) return <Link href="/login" className={SMALL_BTN}>{labels.follow}</Link>;
  return (
    <form action={following ? unfollowAction : followAction}>
      <input type="hidden" name="playerId" value={playerId} />
      <input type="hidden" name="locale" value={locale} />
      <input type="hidden" name="back" value="player" />
      {tab && tab !== 'overview' && <input type="hidden" name="tab" value={tab} />}
      <button type="submit" aria-pressed={following} title={following ? labels.unfollow : undefined} className={`group ${SMALL_BTN} ${following ? 'bg-gold-600/30' : ''}`}>
        {following ? (
          <>
            <span className="group-hover:hidden group-focus-visible:hidden">{labels.following}</span>
            <span className="hidden group-hover:inline group-focus-visible:inline">{labels.unfollow}</span>
          </>
        ) : labels.follow}
      </button>
    </form>
  );
}
