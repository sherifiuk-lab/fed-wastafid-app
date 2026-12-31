import type { MemberNotification } from '@/api/notifications';

export type GroupKind = 'follows' | 'likes' | 'ads' | 'points';
export interface NotificationGroup {
  /** Null: a single notification, shown as it is. */
  kind: GroupKind | null;
  items: MemberNotification[];
}

const kindOf = (n: MemberNotification): GroupKind | null => {
  if (n.actor && n.data?.follow) return 'follows';
  if (n.data?.reactions) return 'likes';
  if (n.kind === 'ad_new') return 'ads';
  // «هدية التسجيل» and the like have their own words.
  if (n.kind === 'points' && pointsOf(n) > 0) return 'points';
  return null;
};

export const pointsOf = (n: MemberNotification) =>
  Number(/^كسبت \+(\d+)/.exec(n.title)?.[1] ?? '0');

/** One line for the likes of each kind in a day, where the newest was; the rest stay in place. */
export function groupNotifications(items: MemberNotification[]): NotificationGroup[] {
  const out: NotificationGroup[] = [];
  const open = new Map<GroupKind, NotificationGroup>();
  for (const n of items) {
    const kind = kindOf(n);
    const into = kind ? open.get(kind) : undefined;
    if (into) {
      into.items.push(n);
      continue;
    }
    const g = { kind, items: [n] };
    out.push(g);
    if (kind) open.set(kind, g);
  }
  return out.map((g) => (g.items.length > 1 ? g : { ...g, kind: null }));
}
