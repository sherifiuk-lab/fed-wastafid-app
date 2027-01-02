import type { Page, Route } from '@playwright/test';
import { API } from './mockApi';

const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': '*',
  'access-control-allow-methods': 'GET,POST,PATCH,DELETE,HEAD,OPTIONS',
  'access-control-expose-headers': 'content-range',
};

const b64 = (o: unknown) => Buffer.from(JSON.stringify(o)).toString('base64url');
const fakeJwt = (sub: string, email: string, aal: 'aal1' | 'aal2' = 'aal1') =>
  `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub, email, aal, role: 'authenticated', exp: Math.floor(Date.now() / 1000) + 3600 })}.sig`;

export const ADMIN = { email: 'admin@fed.test', password: 'secret123', id: 'adm-1' };
export const NOT_ADMIN = { email: 'other@fed.test', password: 'secret123', id: 'usr-2' };
// After the password (aal1) and after the authenticator code (aal2).
const ADMIN_TOKEN = fakeJwt(ADMIN.id, ADMIN.email);
const ADMIN_TOKEN_2 = fakeJwt(ADMIN.id, ADMIN.email, 'aal2');
const OTHER_TOKEN = fakeJwt(NOT_ADMIN.id, NOT_ADMIN.email);
const OTHER_TOKEN_2 = fakeJwt(NOT_ADMIN.id, NOT_ADMIN.email, 'aal2');
/** The code the mocked authenticator app shows. */
export const MFA_CODE = '123456';
const TOKENS: Partial<Record<string, { user: typeof ADMIN; aal2: boolean }>> = {
  [ADMIN_TOKEN]: { user: ADMIN, aal2: false },
  [ADMIN_TOKEN_2]: { user: ADMIN, aal2: true },
  [OTHER_TOKEN]: { user: NOT_ADMIN, aal2: false },
  [OTHER_TOKEN_2]: { user: NOT_ADMIN, aal2: true },
};
interface MockFactor {
  id: string;
  factor_type: 'totp';
  friendly_name: string;
  status: 'verified' | 'unverified';
  created_at: string;
  updated_at: string;
}
const verifiedFactor = (id: string): MockFactor => ({
  id,
  factor_type: 'totp',
  friendly_name: 'rontab-admin',
  status: 'verified',
  created_at: '2026-12-01T00:00:00Z',
  updated_at: '2026-12-01T00:00:00Z',
});

export interface AdminMock {
  /** Posts the admin pinned to the top of «الكل». */
  guard: { words_on: boolean; media_on: boolean; words: string[] };
  /** The browsers' sending key was already made. */
  webPushKey?: string;
  pinnedPosts?: string[];
  keptPosts?: string[];
  /** Stories the admin hid (the reported one starts hidden by its 3 reports). */
  hiddenStories?: string[];
  pinnedStories?: string[];
  storyHours?: number;
  /** «🎵 المقاطع». */
  sounds?: Record<string, unknown>[];
  /** «استلام الجوايز». */
  prizes?: Record<string, unknown>[];
  live?: { on: boolean; stopped?: string };
  /** Authenticator apps per auth user id (the admin starts without one). */
  factors: Partial<Record<string, MockFactor[]>>;
  calls: { method: string; path: string; query: string; body: unknown }[];
  questions: { id: string; body: string; active: boolean; show_on: string | null }[];
  payouts: Record<string, unknown>[];
  members: {
    id: string;
    name: string;
    phone: string;
    invited_by: string | null;
    is_new: boolean;
    created_at: string;
    registered_at: string | null;
    points: number;
  }[];
  registered: {
    name: string;
    phone: string;
    avatar: string;
    governorate: string;
    registered_at: string;
    points: number;
    invited_by: string | null;
    banned_until: string | null;
    ban_reason: string;
  }[];
  ads: Record<string, unknown>[];
  rewards: Record<string, unknown>[];
  settings: { key: string; value: unknown }[];
  notifications: { id: string; title: string; body: string; created_at: string }[];
  rewardRequests: Record<string, unknown>[];
  coupons: Record<string, unknown>[];
  redemptions: Record<string, unknown>[];
  categories: Record<string, unknown>[];
  advertiserRequests: Record<string, unknown>[];
  advertisers: Record<string, unknown>[];
}

const LEVELS = [
  { level: 1, name: 'مبتدئ', emoji: '🌱', min_hours: 0, min_followers: 0 },
  { level: 2, name: 'نشيط', emoji: '⚡', min_hours: 5, min_followers: 5 },
  { level: 3, name: 'متفاعل', emoji: '🔥', min_hours: 15, min_followers: 20 },
  { level: 4, name: 'مميز', emoji: '💎', min_hours: 30, min_followers: 50 },
  { level: 5, name: 'نجم', emoji: '⭐', min_hours: 50, min_followers: 100 },
  { level: 6, name: 'أسطورة', emoji: '👑', min_hours: 100, min_followers: 500 },
];

export function adminState(): AdminMock {
  const now = Date.now();
  const iso = (minAgo: number) => new Date(now - minAgo * 60_000).toISOString();
  return {
    factors: { [NOT_ADMIN.id]: [verifiedFactor('f-usr-2')] },
    guard: {
      words_on: true,
      media_on: true,
      words: ['ابن الكلب', 'خول', 'شرموط*', 'kosomak'],
    },
    calls: [],
    payouts: [
      {
        id: 'po-1',
        phone: '01010000003',
        name: 'كريم',
        full_name: 'كريم سامي عبد الله حسن',
        national_id: null,
        confirmed: true,
        prev_account: '01099999999',
        amount: 20_000,
        method: 'vodafone',
        account: '01012345678',
        status: 'pending',
        note: null,
        at: new Date(now - 3_600_000).toISOString(),
        joined_days: 12,
        hours: 140,
        capped_days: 9,
        paid_before: 0,
        same_name: 1,
        earned: { share: 14_000, link_open: 9_000, presence: 3_000 },
      },
      {
        id: 'po-2',
        phone: '01010000001',
        name: 'سعيد حسن',
        full_name: 'سعيد حسن محمود علي',
        national_id: '28512011234567',
        amount: 10_000,
        method: 'instapay',
        account: 'saeed@instapay',
        status: 'paid',
        note: null,
        at: new Date(now - 5 * 86_400_000).toISOString(),
        joined_days: 210,
        hours: 64,
        capped_days: 0,
        paid_before: 1,
        same_name: 0,
        earned: { share: 9_000 },
      },
    ],
    questions: [
      { id: 'q-1', body: 'إيه أحلى حاجة حصلتلك النهارده؟', active: true, show_on: null },
      { id: 'q-2', body: 'مين الشخص اللي نفسك تشكره النهارده؟', active: true, show_on: null },
    ],
    members: Array.from({ length: 7 }, (_, i) => ({
      id: `m${String(i)}`,
      name: ['منى علي', 'سعيد حسن', 'هالة', 'كريم', 'نور', 'ليلى', 'عمر'][i] ?? 'عضو',
      phone: `0101000000${String(i)}`,
      invited_by: i % 2 ? 'منى علي (01010000000)' : null,
      is_new: i < 3,
      created_at: iso(i * 60),
      registered_at: i < 4 ? iso(i * 60) : null,
      points: 10 - i,
    })),
    registered: [
      {
        name: 'منى علي',
        phone: '01010000000',
        avatar: '',
        governorate: 'الجيزة',
        registered_at: iso(30),
        points: 12,
        invited_by: null,
        banned_until: null,
        ban_reason: '',
      },
      {
        name: 'سعيد حسن',
        phone: '01010000001',
        avatar: '',
        governorate: 'القاهرة',
        registered_at: iso(90),
        points: 4,
        invited_by: 'منى علي (01010000000)',
        banned_until: null,
        ban_reason: '',
      },
    ],
    ads: [
      {
        id: 'ad-1',
        url: 'https://cdn.e2e.test/ad-1.svg',
        link: '',
        media_type: 'image',
        title: 'خصم 30% على الشحن',
        description: '',
        expires_at: null,
        sort_order: 1,
        status: 'published',
        created_at: iso(10),
      },
      {
        id: 'ad-2',
        url: 'https://cdn.e2e.test/ad-2.svg',
        link: '',
        media_type: 'image',
        title: 'كارت شحن ببلاش',
        description: '',
        expires_at: iso(60 * 24),
        sort_order: 2,
        status: 'published',
        created_at: iso(20),
      },
      {
        id: 'ad-3',
        url: 'https://cdn.e2e.test/ad-1.svg',
        link: 'https://shop.example/',
        media_type: 'image',
        title: 'عرض من معلن',
        description: 'خصم للأعضاء',
        expires_at: iso(-60 * 24 * 7),
        sort_order: 3,
        status: 'pending',
        owner_phone: '01010000001',
        review_note: '',
        created_at: iso(5),
      },
    ],
    coupons: [
      {
        id: 'cp-9',
        owner_phone: '01010000001',
        title: 'خصم 10% من سعيد',
        description: '',
        points_cost: 8,
        quantity: 30,
        remaining: 30,
        expires_at: iso(-60 * 24 * 7),
        status: 'pending',
        review_note: '',
        created_at: iso(2),
        round: 1,
        ad_id: null,
      },
      {
        id: 'cp-8',
        owner_phone: null,
        title: 'كارت شحن ٥٠',
        description: '',
        points_cost: 10,
        quantity: 50,
        remaining: 48,
        expires_at: iso(-60 * 24 * 7),
        status: 'published',
        review_note: '',
        created_at: iso(3),
      },
    ],
    redemptions: [
      {
        id: 'rd-1',
        coupon_id: 'cp-8',
        phone: '01010000000',
        code: 'FW-AB12',
        points: 10,
        created_at: iso(30),
        used_at: iso(5),
        round: 1,
      },
      {
        id: 'rd-2',
        coupon_id: 'cp-8',
        phone: '01010000001',
        code: 'FW-CD34',
        points: 10,
        created_at: iso(60),
        used_at: null,
        round: 1,
      },
    ],
    categories: [
      { id: 'cat-food', name: 'مطاعم', color: '#c2410c', sort_order: 1, status: 'active' },
      { id: 'cat-traders', name: 'تجار', color: '#0f766e', sort_order: 2, status: 'active' },
      { id: 'cat-sweets', name: 'حلويات', color: '#4f46e5', sort_order: 3, status: 'pending' },
    ],
    advertisers: [
      {
        id: 'adv-uuid-1',
        name: 'متجر النور',
        phone: '01012345678',
        avatar: '',
        governorate: 'أسوان',
        registered_at: iso(500),
        points: 40,
        invited_by: null,
        banned_until: null,
        ban_reason: '',
        ads_total: 4,
        ads_published: 2,
        ads_pending: 1,
        views: 1500,
        followers: 12,
        coupons: 3,
        rewards: 1,
      },
    ],
    advertiserRequests: [
      {
        id: 'ar-1',
        phone: '01010000003',
        name: 'مطعم كريم',
        contact_phone: '01155555555',
        category_id: 'cat-food',
        new_category: '',
        status: 'pending',
        review_note: '',
        created_at: iso(10),
        decided_at: null,
      },
    ],
    rewardRequests: [
      {
        id: 'rq-1',
        owner_phone: '01010000001',
        title: 'كارت 50 جنيه',
        description: 'من سعيد',
        points: 5,
        min_participants: 3,
        winners_count: 1,
        countdown_minutes: 90,
        deduct_points: true,
        sponsor_name: '',
        prize_codes: 'X-1',
        prize_link: '',
        status: 'pending',
        review_note: '',
        reward_id: null,
        created_at: iso(3),
        reviewed_at: null,
      },
    ],
    rewards: [
      {
        id: 'rw-1',
        title: 'قسيمة خصم 100 جنيه',
        description: '',
        points: 5,
        sort_order: 1,
        created_at: iso(100),
        min_participants: 10,
        winners_count: 1,
        sponsor_name: 'متجر النور',
        deduct_points: true,
        countdown_minutes: 59,
      },
    ],
    settings: [
      { key: 'admin_phone', value: '447440454592' },
      { key: 'public_url', value: '' },
      { key: 'points_per_contact', value: 1 },
      { key: 'points_per_open', value: 1 },
      { key: 'points_per_signup', value: 5 },
      { key: 'welcome_points', value: 100 },
      { key: 'daily_points_cap', value: 20 },
      { key: 'member_content_needs_approval', value: true },
      { key: 'advertiser_min_reward_points', value: 5 },
      { key: 'coupon_daily_limit', value: 5 },
      { key: 'points_per_checkin', value: 1 },
      { key: 'streak_bonus', value: 5 },
      { key: 'points_per_share', value: 1 },
      { key: 'leaderboard_prize', value: '' },
      { key: 'khawater_daily_points_cap', value: 150 },
    ],
    notifications: [
      {
        id: 'n1',
        title: 'عضو جديد',
        body: 'منى علي (01010000000) انضم للتطبيق',
        created_at: iso(5),
      },
    ],
  };
}

function json(route: Route, body: unknown, status = 200, extra: Record<string, string> = {}) {
  return route.fulfill({
    status,
    headers: { ...CORS, 'content-type': 'application/json', ...extra },
    body: JSON.stringify(body),
  });
}

/** Supabase Auth + admin tables/RPCs. Anything else falls through to mockApi(). */
export async function mockAdmin(page: Page, state: AdminMock = adminState()): Promise<AdminMock> {
  await page.route(`${API}/**`, async (route) => {
    const req = route.request();
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS });
    const url = new URL(req.url());
    const headers: Record<string, string | undefined> = await req.allHeaders();
    const auth = headers.authorization ?? '';
    const isAdmin = auth === `Bearer ${ADMIN_TOKEN}` || auth === `Bearer ${ADMIN_TOKEN_2}`;
    const me = TOKENS[auth.replace(/^Bearer /, '')];
    let body: unknown = null;
    try {
      body = req.postDataJSON();
    } catch {
      body = req.postData();
    }
    const record = () =>
      state.calls.push({ method: req.method(), path: url.pathname, query: url.search, body });

    // --- Auth ---
    const userJson = (who: typeof ADMIN) => ({
      id: who.id,
      aud: 'authenticated',
      role: 'authenticated',
      email: who.email,
      app_metadata: {},
      user_metadata: {},
      factors: state.factors[who.id] ?? [],
      created_at: new Date().toISOString(),
    });
    // Authenticator app (TOTP): add, challenge, verify, remove.
    if (url.pathname === '/auth/v1/factors' && req.method() === 'POST' && me) {
      record();
      const factor: MockFactor = {
        ...verifiedFactor(`f-${me.user.id}`),
        status: 'unverified',
      };
      state.factors[me.user.id] = [...(state.factors[me.user.id] ?? []), factor];
      return json(route, {
        id: factor.id,
        type: 'totp',
        friendly_name: factor.friendly_name,
        totp: {
          qr_code:
            '<svg xmlns="http://www.w3.org/2000/svg" width="180" height="180"><rect width="180" height="180" fill="black"/></svg>',
          secret: 'JBSWY3DPEHPK3PXP',
          uri: 'otpauth://totp/rontab:admin?secret=JBSWY3DPEHPK3PXP',
        },
      });
    }
    const factorPath = /^\/auth\/v1\/factors\/([^/]+)(?:\/(challenge|verify))?$/.exec(url.pathname);
    if (factorPath && me) {
      record();
      const [, id, action] = factorPath;
      const mine = state.factors[me.user.id] ?? [];
      if (!action && req.method() === 'DELETE') {
        state.factors[me.user.id] = mine.filter((f) => f.id !== id);
        return json(route, { id });
      }
      if (action === 'challenge')
        return json(route, {
          id: `ch-${id}`,
          type: 'totp',
          expires_at: Math.floor(Date.now() / 1000) + 300,
        });
      if (action === 'verify') {
        if ((body as { code?: string }).code !== MFA_CODE)
          return json(
            route,
            { code: 'mfa_verification_failed', message: 'Invalid TOTP code entered' },
            422,
          );
        state.factors[me.user.id] = mine.map((f) => (f.id === id ? verifiedFactor(f.id) : f));
        return json(route, {
          access_token: me.user === ADMIN ? ADMIN_TOKEN_2 : OTHER_TOKEN_2,
          token_type: 'bearer',
          expires_in: 3600,
          refresh_token: 'refresh',
          user: userJson(me.user),
        });
      }
    }
    if (url.pathname === '/auth/v1/token') {
      const { email, password } = body as { email: string; password: string };
      const who = [ADMIN, NOT_ADMIN].find((u) => u.email === email && u.password === password);
      if (!who)
        return json(
          route,
          { error: 'invalid_grant', error_description: 'Invalid login credentials' },
          400,
        );
      return json(route, {
        access_token: who === ADMIN ? ADMIN_TOKEN : OTHER_TOKEN,
        token_type: 'bearer',
        expires_in: 3600,
        expires_at: Math.floor(Date.now() / 1000) + 3600,
        refresh_token: 'refresh',
        user: userJson(who),
      });
    }
    if (url.pathname === '/auth/v1/logout') return route.fulfill({ status: 204, headers: CORS });
    if (url.pathname === '/auth/v1/user') return json(route, userJson(me?.user ?? ADMIN));

    // --- RPCs ---
    const fn = url.pathname.startsWith('/rest/v1/rpc/')
      ? url.pathname.slice('/rest/v1/rpc/'.length)
      : null;
    if (fn === 'is_admin') return json(route, isAdmin);
    if (fn?.startsWith('admin_')) {
      if (!isAdmin)
        return json(route, { code: 'P0001', message: 'لا تملك صلاحية تنفيذ هذه العملية' }, 400);
      record();
      const args = body as Record<string, unknown>;
      if (fn === 'admin_share_stats') {
        return json(route, {
          opens_total: 40,
          opens_today: 6,
          signups_total: 9,
          contacts_total: 120,
          points_given: 85,
          per_ad: { 'ad-1': { opens: 30, sharers: 7 } },
          top_sharers: [{ name: 'منى علي', phone: '01010000000', opens: 18, points: 12 }],
        });
      }
      if (fn === 'admin_birthday_stats') {
        return json(route, {
          enabled: true,
          members: 400,
          registered: 120,
          with_year: 30,
          counted_today: 45,
          active_7d: 80,
          active_30d: 95,
          sharing: 20,
          reminders: 33,
          gifts_this_year: 4,
          by_month: [10, 8, 12, 9, 11, 7, 14, 10, 9, 13, 11, 6],
          badges_on: 12,
          challenge_this_month: 7,
          wishes: ['موبايل جديد', 'رحلة للغردقة'],
          top_governorates: [
            { governorate: 'القليوبية', count: 40 },
            { governorate: 'الجيزة', count: 31 },
          ],
        });
      }
      if (fn === 'admin_reset_birthday') return json(route, { ok: true });
      if (fn === 'admin_online_members') {
        const ago = (s: number) => new Date(Date.now() - s * 1000).toISOString();
        return json(route, {
          members: state.registered.map((r, i) => ({
            ...r,
            id: `00000000-0000-4000-8000-00000000000${String(i)}`,
            has_avatar: i === 0,
            last_seen: ago(i === 0 ? 20 : 180),
          })),
          visitors: 3,
          minutes: 5,
        });
      }
      if (fn === 'admin_member_avatars')
        return json(route, {
          '00000000-0000-4000-8000-000000000000':
            'data:image/svg+xml;utf8,<svg xmlns=%22http://www.w3.org/2000/svg%22 width=%2210%22 height=%2210%22><rect width=%2210%22 height=%2210%22 fill=%22%2380cbc4%22/></svg>',
        });
      if (fn === 'admin_notify_member') return json(route, true);
      if (fn === 'admin_registered') {
        const q = typeof args.p_search === 'string' ? args.p_search : '';
        const rows = state.registered.filter(
          (r) => !q || r.name.includes(q) || r.phone.includes(q),
        );
        return json(route, {
          total: rows.length,
          banned: rows.filter((r) => r.banned_until).length,
          rows,
        });
      }
      if (fn === 'admin_advertisers') {
        const q = typeof args.p_search === 'string' ? args.p_search : '';
        const rows = state.advertisers.filter(
          (r) => !q || String(r.name).includes(q) || String(r.phone).includes(q),
        );
        return json(route, { total: rows.length, rows });
      }
      if (fn === 'admin_member_action') return json(route, { ok: true });
      if (fn === 'admin_adjust_points') return json(route, 150);
      if (fn === 'admin_broadcast' || fn === 'admin_broadcast_v2' || fn === 'admin_broadcast_v3')
        return json(route, 6);
      if (fn === 'admin_grant_permission' || fn === 'admin_revoke_permission')
        return json(route, null);
      if (fn === 'admin_draws') {
        return json(route, {
          now: new Date().toISOString(),
          items: [
            {
              reward_id: 'rw-1',
              status: 'open',
              joined: 4,
              min: 10,
              draw_at: null,
              drawn_at: null,
              codes: 'CODE-1',
              link: '',
              winners_full: [],
              entries: [{ name: 'منى علي', phone: '01010000000', at: new Date().toISOString() }],
            },
          ],
        });
      }
      if (fn === 'admin_draw_action') return json(route, { ok: true });
      if (fn === 'admin_set_member_roles' || fn === 'admin_set_member_roles_v2')
        return json(route, { advertiser: true, rewards: false, coupons: true });
      if (fn === 'admin_review_advertiser_request') {
        const r = state.advertiserRequests.find((x) => x.id === args.p_id);
        if (r) r.status = args.p_approve ? 'approved' : 'rejected';
        return json(route, null);
      }
      if (fn === 'admin_deliver_coupon') {
        const r = state.redemptions.find((x) => x.id === args.p_redemption_id);
        if (r) r.used_at = new Date().toISOString();
        return json(route, { id: args.p_redemption_id });
      }
      if (fn === 'admin_coupon_stats')
        return json(
          route,
          state.coupons.map((c) => {
            const mine = state.redemptions.filter((r) => r.coupon_id === c.id);
            return {
              id: c.id,
              round: c.round ?? 1,
              bought: mine.length,
              delivered: mine.filter((r) => r.used_at).length,
              pending_all: mine.filter((r) => !r.used_at).length,
            };
          }),
        );
      if (fn === 'admin_deliver_coupons') {
        const ids = args.p_redemption_ids as string[];
        for (const r of state.redemptions)
          if (ids.includes(String(r.id)) && !r.used_at) r.used_at = new Date().toISOString();
        return json(route, { ok: true, delivered: ids.length });
      }
      if (fn === 'admin_delete_coupon' || fn === 'admin_delete_coupon_v2') {
        state.coupons = state.coupons.filter((c) => c.id !== args.p_id);
        return json(route, { ok: true });
      }
      if (fn === 'admin_coupon_new_round') {
        const c = state.coupons.find((x) => x.id === args.p_id);
        if (c) {
          c.round = Number(c.round ?? 1) + 1;
          c.quantity = args.p_quantity;
          c.remaining = args.p_quantity;
          c.expires_at = args.p_expires_at;
        }
        return json(route, { ok: true });
      }
      if (fn === 'admin_review_reward_request') return json(route, { ok: true });
      if (fn === 'admin_posts') {
        const pinned = state.pinnedPosts ?? [];
        const posts = [
          {
            id: 'post-9',
            body: 'كلام مش لطيف',
            bg: null,
            visibility: 'public',
            created_at: new Date().toISOString(),
            hidden: false,
            author: 'سعيد حسن',
            phone: '01022222222',
            reports: 3,
            reasons: ['abuse'],
          },
          {
            id: 'post-8',
            body: 'صباح الخير على أحلى ناس 🌞',
            bg: 'g2',
            visibility: 'public',
            created_at: new Date().toISOString(),
            hidden: false,
            author: 'هالة محمود',
            phone: '01033333333',
            reports: 0,
            reasons: [],
          },
        ]
          .map((p) => ({ ...p, pinned: pinned.includes(p.id) }))
          .filter((p) =>
            args.p_filter === 'pinned'
              ? p.pinned
              : args.p_filter === 'recent'
                ? true
                : p.reports > 0,
          );
        return json(route, { posts, comments: [] });
      }
      if (fn === 'admin_pin_post') {
        const id = args.p_post as string;
        const pinned = (state.pinnedPosts ??= []);
        if (args.p_pin && !pinned.includes(id)) {
          if (pinned.length >= 3)
            return json(route, { message: 'فيه ٣ خواطر مثبّتة، شيل واحدة الأول' }, 400);
          pinned.push(id);
        }
        const now = args.p_pin ? pinned : pinned.filter((x) => x !== id);
        state.pinnedPosts = now;
        return json(route, { pinned: Boolean(args.p_pin), count: now.length });
      }
      if (fn === 'admin_guard')
        return json(route, {
          words_on: state.guard.words_on,
          media_on: state.guard.media_on,
          words: state.guard.words,
          refused: [
            {
              id: 1,
              kind: 'photo',
              at: new Date(Date.now() - 3_600_000).toISOString(),
              name: 'سامح فؤاد',
              phone: '01055555555',
            },
          ],
        });
      if (fn === 'admin_bad_words_add') {
        const fresh = String(args.p_words)
          .split(/[\n,،]+/)
          .map((w) => w.trim())
          .filter((w) => w && !state.guard.words.includes(w));
        state.guard.words.push(...fresh);
        return json(route, fresh.length);
      }
      if (fn === 'admin_bad_word_remove') {
        state.guard.words = state.guard.words.filter((w) => w !== args.p_word);
        return json(route, null);
      }
      if (fn === 'admin_bad_word_try')
        return json(
          route,
          state.guard.words.find((w) => String(args.p_text).includes(w.replace('*', ''))) ?? null,
        );
      if (fn === 'admin_post_info')
        return json(route, {
          pinned: (state.pinnedPosts ?? []).includes(args.p_post as string),
          kept: (state.keptPosts ?? []).includes(args.p_post as string),
          hidden: false,
          media: true,
          public: true,
          reports: 2,
          phone: '01033333333',
          name: 'هالة محمود',
        });
      if (fn === 'admin_keep_post') {
        state.keptPosts = args.p_keep ? [args.p_post as string] : [];
        return json(route, null);
      }
      if (fn === 'admin_delete_post') return json(route, null);
      if (fn === 'admin_hide_post' || fn === 'admin_hide_comment') return json(route, { ok: true });
      if (fn === 'admin_stories') {
        const hidden = (state.hiddenStories ??= ['story-9']);
        const all = [
          {
            id: 'story-9',
            url: 'https://cdn.e2e.test/story-9.svg',
            type: 'image',
            poster: '',
            caption: 'اشتري من هنا 💰',
            created_at: new Date(Date.now() - 3_600_000).toISOString(),
            expires_at: new Date(Date.now() + 20 * 3_600_000).toISOString(),
            author: 'حساب مزعج',
            phone: '01055555555',
            reports: 3,
            views: 40,
          },
          {
            id: 'story-8',
            url: 'https://cdn.e2e.test/story-8.svg',
            type: 'image',
            poster: '',
            caption: 'صباح الخير 🌞',
            created_at: new Date(Date.now() - 7_200_000).toISOString(),
            expires_at: new Date(Date.now() + 22 * 3_600_000).toISOString(),
            author: 'هالة محمود',
            phone: '01011111111',
            reports: 0,
            views: 12,
          },
        ].map((x) => ({
          ...x,
          hidden: hidden.includes(x.id),
          pinned: (state.pinnedStories ?? []).includes(x.id),
        }));
        const f = args.p_filter;
        return json(
          route,
          all.filter((x) =>
            f === 'recent'
              ? true
              : f === 'hidden'
                ? x.hidden
                : f === 'pinned'
                  ? x.pinned
                  : x.reports > 0,
          ),
        );
      }
      const storySettings = () => ({
        hours: state.storyHours ?? 24,
        pinned: (state.pinnedStories ?? []).length,
        max_pinned: 3,
      });
      if (fn === 'admin_live') {
        const live = (state.live ??= { on: false });
        return json(route, {
          on: live.on,
          minutes: 60,
          viewers: 100,
          month_used: 1240,
          month_max: 100_000,
          streams: [
            {
              id: 'live-1',
              title: 'عروض النهارده',
              host: 'متجر النور',
              phone: '01099999999',
              status: live.stopped ? 'ended' : 'live',
              created_at: new Date(Date.now() - 12 * 60_000).toISOString(),
              viewers: 24,
              peak: 31,
              length: 12,
              reports: 1,
            },
          ],
        });
      }
      if (fn === 'admin_live_set') {
        state.live = { ...state.live, on: args.p_on === true };
        return json(route, null);
      }
      if (fn === 'admin_live_stop') {
        state.live = { on: state.live?.on ?? false, stopped: args.p_stream as string };
        return json(route, 'ticket-close');
      }
      if (fn === 'admin_push_stats')
        return json(route, {
          android: 131,
          web: 210,
          ios: 64,
          key: Boolean(state.webPushKey),
          week: { digest: 300, digest_opened: 54, away: 80, away_opened: 9 },
        });
      if (fn === 'admin_return_stats')
        return json(route, {
          weeks: [
            {
              from: '2026-12-25',
              to: '2026-12-31',
              members: 212,
              next_of: 190,
              next_day: 61,
              later_of: 0,
              later: 0,
            },
            {
              from: '2026-12-18',
              to: '2026-12-24',
              members: 240,
              next_of: 240,
              next_day: 46,
              later_of: 215,
              later: 31,
            },
          ],
          members: 1310,
          push: 131,
          started: 402,
          finished: 57,
          active: 300,
          steps: { follow: 310, post: 201, comment: 160, story: 98, draw: 90, invite: 61 },
        });
      if (fn === 'admin_prizes') return json(route, state.prizes ?? []);
      if (fn === 'admin_prize_action') {
        const list = (state.prizes ??= []);
        const p = list.find((x) => x.phone === args.p_phone);
        if (!p) return json(route, {});
        if (args.p_action === 'approve') Object.assign(p, { status: 'ready', passed: true });
        if (args.p_action === 'paid') p.status = 'paid';
        if (args.p_action === 'reject')
          Object.assign(p, { status: 'rejected', reason: args.p_reason });
        if (args.p_action === 'replace') {
          list.push({
            ...p,
            name: 'نور سمير',
            phone: '01000000777',
            status: 'none',
            account: '',
            method: '',
            full_name: '',
            reason: '',
            links: [],
          });
          Object.assign(p, { replaced: true, rank: null });
        }
        return json(route, { ok: true, name: 'نور سمير' });
      }
      if (fn === 'admin_sounds') return json(route, (state.sounds ??= []));
      if (fn === 'admin_request_sound')
        return json(route, `admin/${crypto.randomUUID()}.${String(args.p_ext)}`);
      if (fn === 'admin_add_sound') {
        (state.sounds ??= []).unshift({
          id: `snd-${String(state.sounds.length + 1)}`,
          title: args.p_title,
          artist: args.p_artist,
          category: args.p_category,
          url: args.p_url,
          duration_ms: args.p_duration_ms,
          credit: args.p_credit,
          hidden: false,
          builtin: false,
        });
        return json(route, 'ok');
      }
      if (fn === 'admin_hide_sound' || fn === 'admin_delete_sound') {
        const all = (state.sounds ??= []);
        if (fn === 'admin_delete_sound') state.sounds = all.filter((x) => x.id !== args.p_sound);
        else for (const x of all) if (x.id === args.p_sound) x.hidden = args.p_hide;
        return json(route, null);
      }
      if (fn === 'admin_story_settings') return json(route, storySettings());
      if (fn === 'admin_set_story_hours') {
        const h = Number(args.p_hours);
        if (!(h >= 1 && h <= 720)) return json(route, { message: 'المدة من ساعة لحد ٣٠ يوم' }, 400);
        state.storyHours = h;
        return json(route, storySettings());
      }
      if (fn === 'admin_pin_story') {
        const id = args.p_story as string;
        const pinned = (state.pinnedStories ??= []);
        if (args.p_pin && !pinned.includes(id)) {
          if (pinned.length >= 3)
            return json(route, { message: 'فيه ٣ حالات مثبّتة، شيل واحدة الأول' }, 400);
          pinned.push(id);
        }
        if (!args.p_pin) state.pinnedStories = pinned.filter((x) => x !== id);
        return json(route, storySettings());
      }
      if (fn === 'admin_hide_story') {
        const id = args.p_story as string;
        const hidden = (state.hiddenStories ??= ['story-9']);
        state.hiddenStories = args.p_hide ? [...hidden, id] : hidden.filter((x) => x !== id);
        return json(route, { hidden: Boolean(args.p_hide) });
      }
      if (
        fn === 'admin_daily_questions' ||
        fn === 'admin_save_question' ||
        fn === 'admin_delete_question' ||
        fn === 'admin_skip_question'
      ) {
        const qs = state.questions;
        if (fn === 'admin_save_question') {
          const body = typeof args.p_body === 'string' ? args.p_body : '';
          const show = typeof args.p_show_on === 'string' ? args.p_show_on : null;
          const found = qs.find((x) => x.id === args.p_id);
          if (found) Object.assign(found, { body, active: args.p_active !== false, show_on: show });
          else qs.push({ id: `q-${String(qs.length + 1)}`, body, active: true, show_on: show });
        }
        if (fn === 'admin_delete_question') state.questions = qs.filter((x) => x.id !== args.p_id);
        if (fn === 'admin_skip_question') {
          const first = state.questions.shift();
          if (first) state.questions.push(first);
        }
        const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Africa/Cairo' });
        const list = state.questions;
        const shown =
          list.find((x) => x.active && x.show_on === today) ?? list.find((x) => x.active);
        return json(route, {
          today: shown ? { id: shown.id, body: shown.body, answers: 4 } : null,
          items: list.map((x, i) => ({ ...x, in_days: x.active ? i : null, answers: 0 })),
        });
      }
      if (fn === 'admin_two_devices') {
        const ago = (h: number) => new Date(Date.now() - h * 3600_000).toISOString();
        const freed = state.calls
          .filter((c) => c.path.endsWith('admin_reset_level_device'))
          .map((c) => (c.body as { p_phone: string }).p_phone);
        return json(
          route,
          [
            {
              phone: '01010000007',
              name: 'هدى سمير',
              governorate: 'القاهرة',
              stopped: true,
              counted_at: ago(50),
              bound_kind: 'web',
              other_kind: 'app',
              other_at: ago(2),
              until: ago(-100),
            },
            {
              phone: '01010000001',
              name: 'سعيد حسن',
              governorate: 'أسوان',
              stopped: false,
              counted_at: ago(1),
              bound_kind: 'app',
              other_kind: 'pwa',
              other_at: ago(5),
              until: ago(-60),
            },
          ].filter((x) => !freed.includes(x.phone)),
        );
      }
      if (fn === 'admin_app_usage') {
        const at = new Date(Date.now() - 2 * 3600_000).toISOString();
        const all = [
          { id: 'u1', name: 'منى علي', phone: '01010000000', kinds: ['app', 'web'] },
          { id: 'u2', name: 'سعيد حسن', phone: '01010000001', kinds: ['pwa'] },
          { id: 'u3', name: 'هدى سمير', phone: '01010000007', kinds: ['web'] },
        ];
        const search = typeof args.p_search === 'string' ? args.p_search : '';
        const kind = typeof args.p_kind === 'string' ? args.p_kind : '';
        const rows = all.filter(
          (m) =>
            (!kind || m.kinds.includes(kind)) &&
            (m.name.includes(search) || m.phone.includes(search)),
        );
        return json(route, {
          members: 3,
          kinds: {
            app: { members: 1, visitors: 2 },
            pwa: { members: 1, visitors: 0 },
            web: { members: 2, visitors: 40 },
          },
          total: rows.length,
          rows: rows.map(({ kinds, ...m }) => ({
            ...m,
            governorate: 'القاهرة',
            uses: kinds.map((kind) => ({
              kind,
              last_at: at,
              app: kind === 'app' ? '1.0.9-site' : '',
            })),
          })),
        });
      }
      if (fn === 'admin_levels')
        return json(route, {
          settings: { enabled: true, app_cap_minutes: 240, ad_cap_minutes: 120 },
          levels: LEVELS,
          active_today: 37,
          hours_today: 52.5,
          ad_hours_today: 11.2,
          top: [
            {
              phone: '01010000003',
              name: 'كريم',
              governorate: 'الجيزة',
              hours: 140,
              app_hours: 110,
              ad_hours: 30,
              capped_days: 9,
              days: 12,
              level: LEVELS[3],
            },
            {
              phone: '01010000001',
              name: 'سعيد حسن',
              governorate: 'أسوان',
              hours: 22.5,
              app_hours: 18,
              ad_hours: 4.5,
              capped_days: 0,
              days: 20,
              level: LEVELS[1],
            },
          ],
        });
      if (
        fn === 'admin_save_level' ||
        fn === 'admin_delete_level' ||
        fn === 'admin_level_settings' ||
        fn === 'admin_reset_level_device'
      )
        return json(route, null);
      if (
        fn === 'admin_monetize' ||
        fn === 'admin_monetize_settings' ||
        fn === 'admin_decide_payout'
      ) {
        if (fn === 'admin_decide_payout') {
          const r = state.payouts.find((x) => x.id === args.p_id);
          if (r)
            Object.assign(r, {
              status: args.p_paid ? 'paid' : 'rejected',
              note: args.p_note || null,
            });
        }
        return json(route, {
          rules: {
            enabled: true,
            block_points: 10_000,
            block_piasters: 10_000,
            min_points: 10_000,
            min_hours: 50,
            min_followers: 50,
            wait_days: 28,
            month_budget: 500_000,
          },
          month_converted: 180_000,
          month_paid: 60_000,
          wallets_total: 240_000,
          members: 14,
          requests: state.payouts,
        });
      }
      if (fn === 'admin_fraud_signals')
        return json(route, {
          same_network_signups: [
            { phone: '01010000003', name: 'كريم', count: 5, last_at: new Date().toISOString() },
          ],
          unanswered_contacts: [],
          capped_often: [],
          busy_networks: [],
        });
    }

    // --- Tables (admin JWT only) ---
    const table =
      url.pathname.startsWith('/rest/v1/') && !fn ? url.pathname.slice('/rest/v1/'.length) : null;
    if (table && isAdmin) {
      record();
      const method = req.method();
      const list = (name: string): Record<string, unknown>[] =>
        name === 'members'
          ? state.members
          : name === 'ads'
            ? state.ads
            : name === 'rewards'
              ? state.rewards
              : name === 'settings'
                ? state.settings
                : name === 'admin_notifications'
                  ? state.notifications
                  : name === 'reward_requests'
                    ? state.rewardRequests
                    : name === 'coupons'
                      ? state.coupons
                      : name === 'coupon_redemptions'
                        ? state.redemptions
                        : name === 'ad_categories'
                          ? state.categories
                          : name === 'advertiser_requests'
                            ? state.advertiserRequests
                            : [];
      if (method === 'HEAD') {
        let rows = list(table);
        if (url.searchParams.get('is_new') === 'eq.true') rows = rows.filter((r) => r.is_new);
        return route.fulfill({
          status: 200,
          headers: { ...CORS, 'content-range': `*/${String(rows.length)}` },
        });
      }
      if (method === 'GET') {
        let rows = list(table);
        if (table === 'members') {
          if (url.searchParams.get('is_new') === 'eq.true') rows = rows.filter((r) => r.is_new);
          const offset = Number(url.searchParams.get('offset') ?? 0);
          const limit = Number(url.searchParams.get('limit') ?? rows.length);
          const page = rows.slice(offset, offset + limit);
          return json(route, page, 200, {
            'content-range': `${String(offset)}-${String(offset + page.length - 1)}/${String(rows.length)}`,
          });
        }
        if (table === 'rewards' && url.searchParams.get('select') === 'id')
          return json(route, { id: 'rw-new' });
        return json(route, rows);
      }
      if (method === 'POST' && table === 'rewards') return json(route, { id: 'rw-new' }, 201);
      return json(route, null, method === 'POST' ? 201 : 200);
    }

    // --- Storage upload ---
    if (url.pathname.startsWith('/storage/v1/object/ads/') && isAdmin) {
      record();
      return json(route, { Key: url.pathname.replace('/storage/v1/object/', '') });
    }

    return route.fallback();
  });
  return state;
}

/** Opens the app with a valid admin session already stored. */
export async function adminSignedIn(page: Page) {
  await page.addInitScript(
    ({ token, email, id, factor }) => {
      localStorage.setItem(
        'fw-admin-auth',
        JSON.stringify({
          access_token: token,
          token_type: 'bearer',
          expires_in: 3600,
          expires_at: Math.floor(Date.now() / 1000) + 3600,
          refresh_token: 'refresh',
          user: {
            id,
            aud: 'authenticated',
            role: 'authenticated',
            email,
            app_metadata: {},
            user_metadata: {},
            factors: [factor],
            created_at: new Date().toISOString(),
          },
        }),
      );
      localStorage.setItem(
        'CapacitorStorage.fw_contacts_consent_v1',
        JSON.stringify({ value: 'accepted', at: Date.now() }),
      );
    },
    { token: ADMIN_TOKEN_2, email: ADMIN.email, id: ADMIN.id, factor: verifiedFactor('f-adm-1') },
  );
}
