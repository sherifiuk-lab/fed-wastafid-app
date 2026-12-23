/**
 * Buttons the admin can put on a Home card (admin_broadcast_v3 checks the same keys).
 * A `to` opens that page; the rest run something on Home itself.
 */
export const HOME_BUTTONS = [
  { key: 'contacts', icon: '📇' },
  { key: 'share', icon: '🔗' },
  { key: 'coupons', icon: '🎟️', to: '/rewards/coupons' },
  { key: 'draw', icon: '🎰', to: '/rewards/draw' },
  { key: 'prizes', icon: '🎁', to: '/rewards' },
  { key: 'leaders', icon: '🏆', to: '/rewards/leaders' },
  { key: 'points', icon: '⭐', to: '/points' },
  { key: 'level', icon: '📈', to: '/budget?tab=level' },
  { key: 'wallet', icon: '💰', to: '/budget?tab=wallet' },
  { key: 'khawater', icon: '✍️', to: '/khawater' },
  { key: 'tree', icon: '🌳', to: '/tree' },
  { key: 'follow_back', icon: '🤝', to: '/follow-back' },
  { key: 'advertiser', icon: '🏪' },
  { key: 'link', icon: '🌐' },
  // Website: «حمّل التطبيق»; already in the app: «حدّث التطبيق» (HomeNoticeCard picks).
  { key: 'app', icon: '📲' },
] as const;

export type HomeButtonKey = (typeof HOME_BUTTONS)[number]['key'];

export function homeButton(key: string) {
  return HOME_BUTTONS.find((b) => b.key === key);
}
