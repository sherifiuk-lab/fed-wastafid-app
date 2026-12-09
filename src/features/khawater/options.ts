import type { Visibility } from '@/api/posts';

export const VISIBILITIES: Visibility[] = ['public', 'followers', 'private'];
export const VIS_ICON = { public: '🌍', followers: '👥', private: '🔒' } as const;
export const REPORT_REASONS = ['abuse', 'spam', 'fake', 'other'] as const;
