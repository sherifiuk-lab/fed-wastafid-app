import { Link } from 'react-router';
import { PersonIcon } from '@/components/icons';
import { Avatar, OnlineDot } from '@/components/ui/Avatar';
import { useIsOnline } from './online';

/** A member's photo, or a neutral silhouette when they have none; the green dot while online. */
export function MemberFace({
  card,
  size = 40,
  online: known = false,
}: {
  card: { id: string; name: string; avatar: string };
  size?: number;
  /** Already known to be online (the server said so), before the next ping. */
  online?: boolean;
}) {
  const online = useIsOnline(card.id) || known;
  return card.avatar ? (
    <Avatar name={card.name} seed={card.id} src={card.avatar} size={size} online={online} />
  ) : (
    <span className="relative inline-flex shrink-0 align-top">
      <span
        aria-hidden
        className="grid shrink-0 place-items-center rounded-full bg-chip text-sub"
        style={{ width: size, height: size }}
      >
        <PersonIcon size={Math.round(size * 0.55)} />
      </span>
      {online ? <OnlineDot size={size} /> : null}
    </span>
  );
}

/** Opens a member's page (photo and name are the tap target, like social apps). */
export function MemberLink({
  id,
  className,
  onClick,
  label,
  children,
}: {
  id: string;
  className?: string | undefined;
  /** For a photo-only link (the name is not inside it). */
  label?: string | undefined;
  onClick?: (() => void) | undefined;
  children: React.ReactNode;
}) {
  return (
    <Link to={`/u/${id}`} className={className} onClick={onClick} aria-label={label}>
      {children}
    </Link>
  );
}

const ROW = 'flex min-w-0 flex-1 items-center gap-3';

/** A row's photo and name: a link to the member's page when they are registered. */
export function MaybeMemberLink({
  id,
  onClick,
  children,
}: {
  id?: string | null | undefined;
  onClick?: (() => void) | undefined;
  children: React.ReactNode;
}) {
  return id ? (
    <MemberLink id={id} className={ROW} onClick={onClick}>
      {children}
    </MemberLink>
  ) : (
    <div className={ROW}>{children}</div>
  );
}
