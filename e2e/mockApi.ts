import type { Page, Route } from '@playwright/test';
import { STATIONS } from '../src/features/khawater/radio/stations';

export const API = 'https://supabase.e2e.test';
export const TOKEN = 'e'.repeat(64);
export const CDN = 'https://cdn.e2e.test';

function adSvg(label: string, color: string) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="360" viewBox="0 0 640 360"><rect width="640" height="360" fill="${color}"/><circle cx="520" cy="80" r="120" fill="#ffffff22"/><text x="320" y="200" font-size="64" font-family="sans-serif" font-weight="700" fill="#fff" text-anchor="middle">${label}</text></svg>`;
}

export interface MockMember {
  name: string;
  phone: string;
  pin: string;
  points: number;
  governorate: string;
  /** The profile photo (a data URL); empty = none. */
  avatar?: string;
  /** The optional «المركز/المدينة/الحي». */
  area?: string;
}

export interface MockAd {
  id: string;
  url: string;
  link: string;
  media_type: string;
  title: string;
  description: string;
  expires_at: string | null;
  advertiser?: { name: string; avatar: string; governorate: string } | null;
  category_id?: string | null;
  reward_id?: string | null;
  coupon_id?: string | null;
  /** '' = all of Egypt. */
  governorate?: string;
  created_at?: string;
}

export const CATEGORIES = [
  { id: 'cat-companies', name: 'شركات', color: '#2563eb' },
  { id: 'cat-food', name: 'مطاعم', color: '#c2410c' },
  { id: 'cat-traders', name: 'تجار', color: '#0f766e' },
  { id: 'cat-drama', name: 'دراما', color: '#9333ea' },
  { id: 'cat-marketing', name: 'تسويق', color: '#db2777' },
  { id: 'cat-stars', name: 'مشاهير', color: '#b45309' },
];

export interface MockMyAd {
  id: string;
  url: string;
  link: string;
  media_type: string;
  title: string;
  description: string;
  expires_at: string | null;
  status: 'pending' | 'published' | 'rejected';
  review_note: string;
  created_at: string;
  views: number;
  opens: number;
  category_id?: string | null;
  governorate?: string;
  new_category?: string;
  reward_id?: string | null;
  coupon_id?: string | null;
}

export interface MockDraw {
  reward_id: string;
  title: string;
  desc: string;
  points: number;
  sponsor: string;
  winners_count: number;
  min: number;
  deduct: boolean;
  round_id: string;
  status: 'open' | 'counting' | 'drawn' | 'cancelled';
  /** Minutes from "now" on the server side. */
  drawAtMin: number | null;
  drawnAtMin: number | null;
  joined: number;
  me_joined: boolean;
  live_only?: boolean;
  /** False once the number is reached (20270312000000). */
  takes?: boolean;
  live_id?: string | null;
  wheel: { n: string; k: string }[];
  winners: { rank: number; name: string; phone_hint: string; k: string; me: boolean }[];
}

export interface MockNotification {
  id: string;
  kind: string;
  title: string;
  body: string;
  data: Record<string, unknown>;
  minutesAgo: number;
  read: boolean;
}

/** Comments are written now, one after the other, and keep their time. */
const LOADED = Date.now();

export interface MockPost {
  id: string;
  author: string;
  body: string;
  bg: string | null;
  mood: string | null;
  visibility: 'public' | 'followers' | 'private';
  minutesAgo: number;
  /** Who reacted, and how (one reaction per member). */
  reactions: Record<string, string>;
  reads: string[];
  question?: string;
  image?: { url: string; w: number; h: number };
  /** A video on another site. */
  link?: string;
  /** A story posted as a reel. */
  reel?: { url: string; type: 'image' | 'video'; poster: string };
  /** «شاهدها». */
  views?: number;
  /** Will be deleted for its age in so many hours. */
  goesInHours?: number;
  /** Cut from a broadcast: its numbers then. */
  live?: { viewers: number; taps: number; comments: number; shares: number };
  /** How many members shared it. */
  shares?: number;
  /** Pinned by the admin: minutes since the pin (smaller = newer pin). */
  pinnedAgo?: number;
  comments: {
    id: string;
    parent: string | null;
    author: string;
    body: string;
    reactions: Record<string, string>;
    edited?: boolean;
    /** «رد خاص»: the member it is for. */
    privateTo?: string;
  }[];
}

/** One «حالة» (mine when the author id is the member's phone). */
export interface MockStory {
  id: string;
  author: { id: string; name: string; avatar: string };
  type: 'image' | 'video';
  url: string;
  caption: string;
  seen: boolean;
  /** Minutes since it went up. */
  ago: number;
  viewers?: string[];
  hidden?: boolean;
  /** Pinned by the admin: minutes since the pin. */
  pinnedAgo?: number;
  postId?: string;
}

export interface MockState {
  /** «🎵 أضف صوت». */
  sounds?: Record<string, unknown>[];
  member: MockMember;
  notifications: MockNotification[];
  /** Null: notifications on the site were never set up. */
  webPushKey: string | null;
  notificationPrefs: { muted: string[]; quiet_on: boolean; quiet_from: number; quiet_to: number };
  posts: MockPost[];
  draws: MockDraw[];
  /** «جايزة واحدة لكل شخص» agreed to. */
  drawRule?: boolean;
  cashPrizes?: Record<string, unknown>[];
  prize: { code: string; link: string };
  ads: MockAd[];
  rewards: { id: string; title: string; points: number }[];
  /** Numbers the admin already has. */
  adminPhones: Set<string>;
  /** Crash reports the app sent (log_client_error). */
  clientErrors: string[];
  /** Points the daily cap still leaves for new numbers (unset = no cap). */
  contactRoom?: number;
  stats: {
    opens_total: number;
    signups: number;
    points_today: number;
    per_ad: Record<string, number>;
  };
  failedLogins: number;
  tree: { name: string; phone: string; registered: boolean; at: string }[];
  calls: { fn: string; args: Record<string, unknown>; token: string | null }[];
  roles: { advertiser: boolean; rewards: boolean; needs_approval: boolean; delegate?: boolean };
  adViews: Record<string, number>;
  myAds: MockMyAd[];
  myRewards: {
    id: string;
    title: string;
    description: string;
    points: number;
    min: number;
    winners: number;
    countdown: number;
    codes: string;
    link: string;
    email: string;
    ad_id: string | null;
    live_only?: boolean;
    reward_id: string | null;
    locked: boolean;
    status: 'pending' | 'approved' | 'rejected';
    review_note: string;
    created_at: string;
  }[];
  /** The advertiser's own coupons (my_coupon_offers_v2). */
  couponOffers: Record<string, unknown>[];
  /** Files uploaded through advertiser tickets. */
  uploads: string[];
  /** What each upload sent (the request body), by path. */
  uploadBodies: Record<string, Buffer>;
  /** Link-preview pictures saved for words-only posts. */
  /** Set: today's posts are used up, with this reason. */
  postLimit?: string;
  sharePictures: Record<string, string>;
  stories: MockStory[];
  /** «البث المباشر»: who is on air and what this member may do. */
  live?: {
    canHost: boolean;
    streams: { id: string; name: string; title: string }[];
    comments: { id: number; body: string; name: string; mine?: boolean }[];
    status: 'live' | 'ended' | 'kicked';
    viewers: number;
    rev?: number;
    open?: boolean;
    note?: string;
    reactions?: Record<string, number>;
    coupon?: Record<string, unknown> | null;
    prize?: { id: string; show: boolean; ready: boolean } | null;
    newest?: string[];
    plans?: { id: string; name: string; title: string; reminded: boolean; mine: boolean }[];
    fans?: { id: string; name: string; taps: number; mine: boolean }[];
    couponLeft?: number | null;
    goal?: { n: number; now: number; done: boolean; title: string } | null;
    poll?: {
      id: string;
      question: string;
      options: string[];
      votes: number[];
      mine: number | null;
      open: boolean;
    } | null;
    again?: boolean;
    second?: boolean;
    sold?: number;
    gifted?: boolean;
    mine?: { taps: number; points: number };
    speak?: 'asked' | 'allowed' | 'invited' | 'on' | null;
    speakers?: { id: string; name: string; rev: number; mine: boolean }[];
    guests?: { id: string; name: string; status: string }[];
  };
  /** delete_my_account succeeded. */
  accountDeleted?: boolean;
  /** The day's line on «الرئيسية» (my_day). */
  day: Record<string, unknown>;
  checkin: { already: boolean; streak: number; awarded: number; bonus?: boolean; frozen?: boolean };
  /** Member ids the one time ping says are online (the green dot). */
  onlineIds: string[];
  /** «حدّث صورتك»: my photo predates the sharp copy. */
  photoIsOld?: boolean;
  /** My photo is still base64 on the server (my_photo_data gives it to move). */
  oldPhoto?: { small: string; big: string };
  /** «✨ صورة بالذكاء الاصطناعي» left today (3 by default). */
  aiLeft?: number;
  /** home_faces: the strip above the ads. */
  homeFaces: {
    kind: 'online' | 'admin' | 'author' | 'comment' | 'react';
    id: string;
    name: string;
    avatar: string;
    post: string | null;
  }[];
  showOnline: boolean;
  /** «ميلادي»: the member's birthday (null = not set yet) and today's counted seconds. */
  birthday: { day: number; month: number; year: number | null } | null;
  presence: { seconds: number; counted: boolean; streak: number };
  birthdayPrefs: { share: boolean; reminder: boolean };
  /** settings.birthday_enabled. */
  birthdayEnabled: boolean;
  birthdayDaysLeft: number;
  /** Member follows: cards by id, and who follows whom (my side only). */
  people: {
    id: string;
    name: string;
    avatar: string;
    governorate: string;
    following: boolean;
    follows_me: boolean;
    source?: string;
    /** Follower badge: sprout / gem / fire / crown / star. */
    badge?: string | null;
  }[];
  bornToday: number | null;
  /** «مستواك»: today's seconds, and why the server refuses this device (if it does). */
  activity: { app: number; ad: number };
  levelBlocked: string | null;
  /** «تحقيق الربح». */
  wallet: {
    enabled: boolean;
    points: number;
    converted: { points: number; amount: number; at: string; available_at: string }[];
    /** What my_wallet() says instead of the usual (newer servers add the round). */
    extra?: Record<string, unknown>;
    payouts: { status: string; amount: number; method: string; note: string | null; at: string }[];
    profile: {
      full_name: string;
      method: string;
      account: string;
      national_id: string | null;
    } | null;
  };
  wish: string;
  badge: boolean;
  coupons: Record<string, unknown>[];
  myCoupons: Record<string, unknown>[];
  helpers: { phone: string; name: string; created_at: string }[];
  shared: Set<string>;
  following: boolean;
  /** The member's latest «أعلن معانا» request. */
  advertiserRequest: { id: string; status: string; review_note: string; created_at: string } | null;
  /** Buyers of the advertiser's coupons. */
  couponBuyers: {
    id: string;
    name: string;
    phone_end: string;
    code: string;
    created_at: string;
    used_at: string | null;
  }[];
}

/** Signed-in test members have a profile photo, so the «كمّل بياناتك» gate stays out of the way. */
export const PHOTO = 'data:image/jpeg;base64,/9j/4AAQ';

const LEVELS = [
  { level: 1, name: 'مبتدئ', emoji: '🌱', min_hours: 0, min_followers: 0 },
  { level: 2, name: 'نشيط', emoji: '⚡', min_hours: 5, min_followers: 5 },
  { level: 3, name: 'متفاعل', emoji: '🔥', min_hours: 15, min_followers: 20 },
  { level: 4, name: 'مميز', emoji: '💎', min_hours: 30, min_followers: 50 },
  { level: 5, name: 'نجم', emoji: '⭐', min_hours: 50, min_followers: 100 },
  { level: 6, name: 'أسطورة', emoji: '👑', min_hours: 100, min_followers: 500 },
];

/** Level 2 «نشيط», 11.4 hours in 30 days, 9 followers: on the way to «متفاعل». */
function levelSummary(state: MockState) {
  const extra = (state.activity.app + state.activity.ad) / 3600;
  return {
    level: LEVELS[1],
    next: LEVELS[2],
    hours: Math.round((10.9 + extra) * 10) / 10,
    app_hours: Math.round((8.7 + state.activity.app / 3600) * 10) / 10,
    ad_hours: Math.round((2.2 + state.activity.ad / 3600) * 10) / 10,
    followers: 9,
  };
}

export function defaultState(): MockState {
  return {
    clientErrors: [],
    member: {
      name: 'منى علي',
      phone: '01012345678',
      pin: '1234',
      points: 12,
      governorate: 'الجيزة',
      avatar: PHOTO,
    },
    birthday: null,
    presence: { seconds: 0, counted: false, streak: 3 },
    birthdayPrefs: { share: false, reminder: false },
    birthdayEnabled: true,
    birthdayDaysLeft: 38,
    people: [
      {
        id: 'p-1',
        name: 'سعيد حسن',
        avatar: '',
        governorate: 'الجيزة',
        following: false,
        follows_me: true,
        source: 'tree',
        badge: 'sprout',
      },
      {
        id: 'p-2',
        name: 'كريم سامي',
        avatar: '',
        governorate: 'أسوان',
        following: false,
        follows_me: false,
        source: 'contact',
      },
      {
        id: 'p-3',
        name: 'هالة محمود',
        avatar: '',
        governorate: 'الجيزة',
        following: true,
        follows_me: true,
        source: 'tree',
        badge: 'gem',
      },
    ],
    bornToday: null,
    activity: { app: 1500, ad: 420 },
    levelBlocked: null,
    wallet: {
      enabled: true,
      points: 23_400,
      converted: [
        {
          points: 10_000,
          amount: 10_000,
          at: new Date(Date.now() - 40 * 86_400_000).toISOString(),
          available_at: new Date(Date.now() - 12 * 86_400_000).toISOString(),
        },
      ],
      payouts: [],
      profile: null,
    },
    wish: '',
    badge: false,
    failedLogins: 0,
    notifications: [
      {
        id: 'n-win',
        kind: 'draw_win',
        title: '🎉 مبروك! كسبت',
        body: 'كسبت «هدية خاصة من الإدارة». افتح الجوايز ← السحب وحمّل جايزتك.',
        data: { route: '/rewards/draw/aaaaaaaa-0000-4000-8000-000000000003' },
        minutesAgo: 3,
        read: false,
      },
      {
        id: 'n-countdown',
        kind: 'draw_countdown',
        title: '⏳ بدأ العد التنازلي',
        body: 'العدد اكتمل في سحب «باقة عروض VIP شهرية». السحب بعد 59 دقيقة، تابع العجلة!',
        data: { route: '/rewards/draw/aaaaaaaa-0000-4000-8000-000000000002' },
        minutesAgo: 40,
        read: false,
      },
      {
        id: 'n-points',
        kind: 'points',
        title: 'كسبت +1 نقطة',
        body: 'حد فتح الرابط اللي بعته لشجرتك.',
        data: { route: '/' },
        minutesAgo: 60 * 26,
        read: true,
      },
      {
        id: 'n-follow',
        kind: 'system',
        title: 'متابع جديد: سعيد حسن',
        body: 'افتح صفحته وتابعه برضه علشان تبقوا أصحاب.',
        data: { route: '/u/p-1', follow: 'p-1' },
        minutesAgo: 90,
        read: true,
      },
    ],
    webPushKey: null,
    notificationPrefs: { muted: [], quiet_on: false, quiet_from: 1380, quiet_to: 480 },
    posts: [
      {
        id: 'post-1',
        author: 'p-3',
        body: 'الصبح بدري وكوباية شاي وصوت العصافير 🤍',
        bg: 'g1',
        mood: 'calm',
        visibility: 'public',
        minutesAgo: 10,
        reactions: { 'p-1': 'love', 'p-2': 'like' },
        reads: ['p-1', 'p-2'],
        views: 25,
        comments: [
          {
            id: 'c-1',
            parent: null,
            author: 'p-1',
            body: 'ربنا يديمها عليك 🌸',
            reactions: { 'p-3': 'love' },
          },
          { id: 'c-2', parent: 'c-1', author: 'p-3', body: 'ويديمها عليك 🙏', reactions: {} },
          { id: 'c-3', parent: 'c-1', author: 'p-2', body: 'آمين يارب', reactions: {} },
        ],
      },
      {
        id: 'post-2',
        author: 'p-2',
        body: 'اللي بيصبر على حاجة بيحبها، ربنا بيعوّضه بأحلى منها… وأنا شايف ده بعيني كل يوم 🙏',
        bg: null,
        mood: null,
        visibility: 'public',
        minutesAgo: 60,
        reactions: { 'p-1': 'love' },
        reads: [],
        comments: [],
      },
      {
        id: 'post-3',
        author: 'me',
        body: 'حاجات عايزة أعملها الشهر ده: أقرا كتاب وأمشي كل يوم 📝',
        bg: null,
        mood: null,
        visibility: 'private',
        minutesAgo: 60 * 26,
        reactions: {},
        reads: [],
        comments: [],
      },
    ],
    draws: [
      {
        reward_id: 'aaaaaaaa-0000-4000-8000-000000000001',
        title: 'قسيمة خصم 100 جنيه',
        desc: 'خصم فوري على عروض مجتمع فيد واستفيد',
        points: 5,
        sponsor: 'متجر النور',
        winners_count: 1,
        min: 10,
        deduct: true,
        round_id: 'bbbbbbbb-0000-4000-8000-000000000001',
        status: 'open',
        drawAtMin: null,
        drawnAtMin: null,
        joined: 4,
        me_joined: false,
        wheel: [
          { n: 'أحمد سمير', k: 'a1' },
          { n: 'دينا', k: 'a2' },
          { n: 'كريم السيد', k: 'a3' },
          { n: 'هالة', k: 'a4' },
        ],
        winners: [],
      },
      {
        reward_id: 'aaaaaaaa-0000-4000-8000-000000000002',
        title: 'باقة عروض VIP شهرية',
        desc: 'أولوية الحصول على أقوى الخصومات الحصرية',
        points: 15,
        sponsor: '',
        winners_count: 1,
        min: 10,
        deduct: true,
        round_id: 'bbbbbbbb-0000-4000-8000-000000000002',
        status: 'counting',
        drawAtMin: 10,
        drawnAtMin: null,
        joined: 10,
        me_joined: true,
        wheel: Array.from({ length: 10 }, (_, i) => ({
          n: `مشترك ${String(i + 1)}`,
          k: `v${String(i)}`,
        })),
        winners: [],
      },
      {
        reward_id: 'aaaaaaaa-0000-4000-8000-000000000003',
        title: 'هدية خاصة من الإدارة',
        desc: 'هدية مجانية تصلك عند جمع 20 نقطة',
        points: 20,
        sponsor: 'فيد واستفيد',
        winners_count: 2,
        min: 6,
        deduct: true,
        round_id: 'bbbbbbbb-0000-4000-8000-000000000003',
        status: 'drawn',
        drawAtMin: -2,
        drawnAtMin: -2,
        joined: 6,
        me_joined: true,
        wheel: [
          { n: 'منى علي', k: 'w1' },
          { n: 'سعيد حسن', k: 'w2' },
          { n: 'نور', k: 'w3' },
          { n: 'كريم عبد', k: 'w4' },
          { n: 'ليلى', k: 'w5' },
          { n: 'عمر', k: 'w6' },
        ],
        winners: [
          { rank: 1, name: 'منى علي', phone_hint: '010•••••678', k: 'w1', me: true },
          { rank: 2, name: 'سعيد حسن', phone_hint: '010•••••222', k: 'w2', me: false },
        ],
      },
    ],
    prize: { code: 'FW-7788', link: 'https://prize.example/claim' },
    ads: [
      {
        id: '11111111-1111-4111-8111-111111111111',
        url: `${CDN}/ad-1.svg`,
        link: 'https://www.noon.com/egypt-ar/offer',
        media_type: 'image',
        title: 'خصم 30% على الشحن',
        description: 'اشحن رصيدك بخصم لحد آخر الأسبوع.',
        expires_at: null,
      },
      {
        id: '22222222-2222-4222-8222-222222222222',
        url: `${CDN}/ad-2.svg`,
        link: '',
        media_type: 'image',
        title: 'كارت شحن ببلاش',
        description: '',
        expires_at: null,
      },
    ],
    rewards: [
      { id: 'r1', title: 'قسيمة خصم 100 جنيه', points: 5 },
      { id: 'r2', title: 'باقة عروض VIP شهرية', points: 15 },
      { id: 'r3', title: 'هدية خاصة من الإدارة', points: 20 },
    ],
    adminPhones: new Set(['01022222222', '01133333333', '01244444444']),
    roles: { advertiser: false, rewards: false, needs_approval: true },
    adViews: { '11111111-1111-4111-8111-111111111111': 1234 },
    myAds: [],
    myRewards: [],
    couponOffers: [],
    uploads: [],
    uploadBodies: {},
    sharePictures: {},
    stories: [],
    day: { mode: 'off' },
    checkin: { already: true, streak: 3, awarded: 0 },
    onlineIds: [],
    homeFaces: [],
    showOnline: true,
    coupons: [
      {
        id: 'cp-1',
        title: 'خصم 20% على أي شاحن',
        description: 'في كل فروع متجر النور',
        points_cost: 10,
        quantity: 50,
        remaining: 12,
        expires_at: null,
        mine: false,
        advertiser: { id: 'adv-1', name: 'متجر النور', avatar: '', governorate: 'أسوان' },
      },
    ],
    myCoupons: [],
    helpers: [],
    shared: new Set<string>(),
    following: false,
    advertiserRequest: null,
    couponBuyers: [],
    stats: {
      opens_total: 9,
      signups: 2,
      points_today: 3,
      per_ad: { '11111111-1111-4111-8111-111111111111': 4 },
    },
    tree: [
      { name: 'سعيد حسن', phone: '01022222222', registered: true, at: '2026-11-28T10:00:00Z' },
      { name: 'هالة محمود', phone: '01133333333', registered: true, at: '2026-11-27T10:00:00Z' },
      {
        name: 'كريم عبد الرحمن السيد',
        phone: '01244444444',
        registered: false,
        at: '2026-11-20T10:00:00Z',
      },
      { name: 'نور', phone: '01555555555', registered: false, at: '2026-11-19T10:00:00Z' },
    ],
    calls: [],
  };
}

/** A 1×1 picture for uploaded post photos (Supabase Storage public addresses). */
const PIXEL = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==',
  'base64',
);

const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': '*',
  'access-control-allow-methods': 'GET,POST,PATCH,DELETE,OPTIONS',
};

function json(route: Route, body: unknown, status = 200) {
  return route.fulfill({
    status,
    headers: { ...CORS, 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
}

function pgError(route: Route, message: string, code = 'P0001') {
  return json(route, { code, message, details: null, hint: null }, 400);
}

function payload(m: MockMember) {
  return {
    token: TOKEN,
    name: m.name,
    phone: m.phone,
    points: m.points,
    invited_by: null,
    avatar: m.avatar ?? '',
    governorate: m.governorate,
    registered_at: '2026-11-01T10:00:00Z',
  };
}

/** Mocks the Supabase REST API with the same contract as the real RPCs. */
/** A minute of quiet as a WAV file: stands in for every radio stream (no test pulls a real one). */
export function quiet(): Buffer {
  const rate = 8000;
  const data = Buffer.alloc(rate * 60, 128);
  const head = Buffer.alloc(44);
  head.write('RIFF', 0);
  head.writeUInt32LE(36 + data.length, 4);
  head.write('WAVEfmt ', 8);
  head.writeUInt32LE(16, 16);
  head.writeUInt16LE(1, 20);
  head.writeUInt16LE(1, 22);
  head.writeUInt32LE(rate, 24);
  head.writeUInt32LE(rate, 28);
  head.writeUInt16LE(1, 32);
  head.writeUInt16LE(8, 34);
  head.write('data', 36);
  head.writeUInt32LE(data.length, 40);
  return Buffer.concat([head, data]);
}

const STATION_URLS = new Set(STATIONS.map((s) => s.url));

export async function mockApi(page: Page, state: MockState = defaultState()): Promise<MockState> {
  // «إذاعاتي» starts with «خواطر»: quiet instead of the real stations.
  await page.route(
    (url) => STATION_URLS.has(url.href),
    (route) => route.fulfill({ status: 200, contentType: 'audio/wav', body: quiet() }),
  );
  await page.route(`${CDN}/**`, (route) =>
    route.fulfill({
      status: 200,
      headers: { 'content-type': 'image/svg+xml' },
      body: route.request().url().endsWith('ad-1.svg')
        ? adSvg('OFFER 30%', '#6C4AB6')
        : adSvg('FREE CARD', '#E4572E'),
    }),
  );
  await page.route(`${API}/**`, async (route) => {
    const req = route.request();
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS });
    const url = new URL(req.url());
    if (url.pathname === '/rest/v1/ads') return json(route, state.ads);
    if (url.pathname === '/rest/v1/ad_stats') {
      return json(
        route,
        Object.entries(state.adViews).map(([ad_id, views]) => ({ ad_id, views })),
      );
    }
    if (url.pathname.startsWith('/storage/v1/object/ads/members/')) {
      const path = url.pathname.replace('/storage/v1/object/ads/', '');
      state.uploads.push(path);
      const body = route.request().postDataBuffer();
      if (body) state.uploadBodies[path] = body;
      return json(route, { Key: url.pathname.replace('/storage/v1/object/', '') });
    }
    if (url.pathname.startsWith('/storage/v1/object/public/ads/')) {
      return route.fulfill({ status: 200, contentType: 'image/png', body: PIXEL, headers: CORS });
    }
    if (url.pathname === '/rest/v1/rewards') return json(route, state.rewards);
    if (url.pathname === '/rest/v1/ad_categories') return json(route, CATEGORIES);
    if (url.pathname === '/rest/v1/settings') {
      return json(route, [
        { key: 'admin_phone', value: '447440454592' },
        { key: 'public_url', value: '' },
        { key: 'welcome_points', value: 100 },
      ]);
    }
    const fn = url.pathname.replace('/rest/v1/rpc/', '');
    const args = (req.postDataJSON() ?? {}) as Record<string, unknown>;
    const token = (await req.allHeaders())['x-fw-token'] ?? null;
    state.calls.push({ fn, args, token });
    const m = state.member;
    const authed = token === TOKEN;

    switch (fn) {
      case 'account_status':
        return json(route, { exists: args.p_phone === m.phone, has_pin: args.p_phone === m.phone });
      case 'login_account': {
        if (args.p_phone !== m.phone) return pgError(route, 'هذا الرقم غير مسجل، أنشئ حساباً جديداً');
        if (args.p_pin !== m.pin) {
          state.failedLogins += 1;
          return json(route, {
            error: `الكود السري غير صحيح (متبقي ${String(5 - state.failedLogins)} محاولات)`,
          });
        }
        return json(route, payload(m));
      }
      case 'register_account':
        state.member = {
          ...m,
          name: String(args.p_name),
          phone: String(args.p_phone),
          pin: String(args.p_pin),
          points: 1,
          governorate: '',
          avatar: '',
        };
        return json(route, payload(state.member));
      case 'update_my_profile':
        if (!authed) return pgError(route, 'انتهت الجلسة، سجّل الدخول مرة أخرى', '28000');
        state.member = {
          ...state.member,
          name: String(args.p_name),
          governorate: String(args.p_governorate),
        };
        return json(route, { ok: true });
      case 'request_avatar_upload':
        return json(route, `members/${crypto.randomUUID()}.${String(args.p_ext)}`);
      case 'my_photo_data':
        return json(route, state.oldPhoto ?? null);
      case 'set_my_avatar_v3':
        if (!authed) return pgError(route, 'انتهت الجلسة، سجّل الدخول مرة أخرى', '28000');
        state.oldPhoto = undefined;
        state.photoIsOld = false;
        state.member = { ...state.member, avatar: String(args.p_url) };
        return json(route, { ok: true });
      case 'set_my_avatar':
      case 'set_my_avatar_v2':
        if (!authed) return pgError(route, 'انتهت الجلسة، سجّل الدخول مرة أخرى', '28000');
        state.member = { ...state.member, avatar: String(args.p_avatar) };
        return json(route, { ok: true });
      case 'set_my_area':
        if (!authed) return pgError(route, 'انتهت الجلسة، سجّل الدخول مرة أخرى', '28000');
        state.member = { ...state.member, area: String(args.p_area) };
        return json(route, null);
      case 'get_my_points':
        if (!authed) return pgError(route, 'انتهت الجلسة، سجّل الدخول مرة أخرى', '28000');
        return json(route, m.points);
      case 'my_tree':
        if (!authed) return pgError(route, 'انتهت الجلسة، سجّل الدخول مرة أخرى', '28000');
        return json(
          route,
          state.tree.map((t) => {
            const p = state.people.find((x) => x.name === t.name);
            return p ? { ...t, id: p.id, following: p.following, follows_me: p.follows_me } : t;
          }),
        );
      case 'my_follows': {
        const card = (p: (typeof state.people)[number]) => {
          const c: Record<string, unknown> = { ...p };
          delete c.source;
          return c;
        };
        return json(route, {
          followers_count: state.people.filter((p) => p.follows_me).length,
          following_count: state.people.filter((p) => p.following).length,
          friends_count: state.people.filter((p) => p.following && p.follows_me).length,
          followers: state.people.filter((p) => p.follows_me).map(card),
          following: state.people.filter((p) => p.following).map(card),
        });
      }
      case 'follow_suggestions':
        return json(
          route,
          state.people.filter((p) => !p.following),
        );
      case 'follow_many': {
        const ids = (args.p_targets as string[] | undefined) ?? [];
        let n = 0;
        for (const p of state.people)
          if (ids.includes(p.id) && !p.following) {
            p.following = true;
            n += 1;
          }
        return json(route, { followed: n });
      }
      case 'my_followback':
        if (!authed) return pgError(route, 'انتهت الجلسة، سجّل الدخول مرة أخرى', '28000');
        return json(
          route,
          state.people
            .filter((p) => p.follows_me && !p.following)
            .map((p) => ({ ...p, since: '2026-12-01T10:00:00Z' })),
        );
      case 'ai_image_quota':
        return json(route, { left: state.aiLeft ?? 3, limit: 3 });
      case 'ai_image_ticket': {
        const left = state.aiLeft ?? 3;
        if (left <= 0) return pgError(route, 'خلصت صورك النهارده (3 في اليوم)، جرّب بكرة');
        state.aiLeft = left - 1;
        return json(route, { ticket: crypto.randomUUID(), left: left - 1 });
      }
      case 'my_photo_is_old':
        return json(route, Boolean(state.photoIsOld));
      case 'member_photo':
        return json(route, state.people.find((x) => x.id === args.p_id)?.avatar ?? '');
      case 'public_member_card':
      case 'my_share_card': {
        const p =
          fn === 'my_share_card'
            ? { id: 'me', name: m.name, avatar: '', governorate: m.governorate, badge: 'sprout' }
            : state.people.find((x) => x.id === args.p_id);
        if (!p) return json(route, null);
        return json(route, {
          id: p.id,
          name: p.name,
          avatar: p.avatar,
          governorate: p.governorate,
          badge: p.badge ?? null,
          followers_count: 12,
          posts_count: 3,
          tree_count: 5,
        });
      }
      case 'follow_leaderboard': {
        const country = args.p_scope === 'country';
        const top = [
          { id: 'p-3', rank: 1, gained: 38, followers: 61, badge: 'star' },
          { id: 'p-1', rank: 2, gained: 21, followers: 33, badge: 'sprout' },
          { id: 'p-2', rank: 3, gained: 9, followers: 12, badge: null },
        ].map((r) => {
          const p = state.people.find((x) => x.id === r.id);
          return { ...p, ...r, source: undefined, me: false };
        });
        return json(route, {
          scope: country ? 'country' : 'governorate',
          governorate: m.governorate || 'الجيزة',
          top,
          me: { rank: 7, gained: 4, followers: 9, badge: null, next: 1 },
        });
      }
      case 'follow_member': {
        const p = state.people.find((x) => x.id === args.p_target);
        if (!p) return pgError(route, 'العضو ده مش متاح');
        p.following = args.p_on !== false;
        return json(route, p);
      }
      case 'member_profile': {
        const p = state.people.find((x) => x.id === args.p_target);
        if (!p) return pgError(route, 'العضو ده مش متاح');
        const card = (x: (typeof state.people)[number]) => {
          const c: Record<string, unknown> = { ...x, me: false };
          delete c.source;
          return c;
        };
        return json(route, {
          ...card(p),
          joined_at: '2026-11-02T10:00:00Z',
          posts_count: state.posts.filter((x) => x.author === p.id && x.visibility === 'public')
            .length,
          birthday: false,
          followers_count: 12,
          following_count: 7,
          tree: [
            {
              id: 'me',
              name: 'منى علي',
              avatar: '',
              governorate: 'الجيزة',
              following: false,
              follows_me: false,
              me: true,
            },
            ...state.people.filter((x) => x.id !== p.id).map(card),
          ],
        });
      }
      case 'post_share_award_v2': {
        const p = state.posts.find((x) => x.id === args.p_post);
        if (p) p.shares = (p.shares ?? 0) + 1;
        return json(route, { awarded: 0, on: true, shares: p?.shares ?? 0 });
      }
      case 'post_views_add': {
        const out: Record<string, number> = {};
        for (const [id, n] of Object.entries(args.p_views as Record<string, number>)) {
          const p = state.posts.find((x) => x.id === id);
          if (!p) continue;
          if (p.author !== 'me') p.views = (p.views ?? 0) + Math.min(n, 10);
          out[id] = p.views ?? 0;
        }
        return json(route, out);
      }
      case 'posts_feed':
      case 'posts_pinned':
      case 'post_create':
      case 'post_create_v2':
      case 'post_create_link':
      case 'post_update':
      case 'post_delete':
      case 'post_react':
      case 'post_mark_read':
      case 'post_detail':
      case 'post_comment':
      case 'post_comment_v2':
      case 'comment_delete':
      case 'comment_like':
      case 'comment_react':
      case 'comment_update':
      case 'post_people':
      case 'post_report':
      case 'daily_question': {
        const me = 'me';
        const who = (id: string) => {
          if (id === me)
            return {
              id: me,
              name: state.member.name,
              avatar: state.member.avatar ?? '',
              governorate: state.member.governorate,
              following: false,
              follows_me: false,
            };
          const x = state.people.find((p) => p.id === id);
          return {
            id,
            name: x?.name ?? '؟',
            avatar: x?.avatar ?? '',
            governorate: x?.governorate ?? '',
            following: x?.following ?? false,
            follows_me: x?.follows_me ?? false,
          };
        };
        const visible = (p: MockPost) =>
          p.author === me ||
          p.visibility === 'public' ||
          (p.visibility === 'followers' && who(p.author).following);
        const counts = (rx: Record<string, string>) => {
          const c: Record<string, number | undefined> = {};
          for (const k of Object.values(rx)) c[k] = (c[k] ?? 0) + 1;
          return c;
        };
        const card = (p: MockPost) => {
          const reactors = Object.keys(p.reactions);
          const c = counts(p.reactions);
          const top = p.comments.find((c) => !c.parent);
          return {
            id: p.id,
            body: p.body,
            bg: p.bg,
            mood: p.mood,
            visibility: p.visibility,
            image: p.image?.url ?? '',
            views: p.views ?? 0,
            goes_at:
              p.goesInHours && p.author === me
                ? new Date(Date.now() + p.goesInHours * 3_600_000).toISOString()
                : null,
            live: p.live ?? null,
            shares: p.shares ?? 0,
            image_w: p.image?.w ?? 0,
            image_h: p.image?.h ?? 0,
            link: p.link ?? '',
            reel: p.reel ?? null,
            created_at: new Date(Date.now() - p.minutesAgo * 60_000).toISOString(),
            edited: false,
            mine: p.author === me,
            hidden: false,
            question: p.question ?? null,
            author: { ...who(p.author), advertiser: p.author === 'p-2' },
            likes: c.like ?? 0,
            loves: c.love ?? 0,
            reads: p.reads.length,
            comments: p.comments.length,
            liked: p.reactions[me] === 'like',
            loved: p.reactions[me] === 'love',
            read: p.reads.includes(me),
            my_reaction: p.reactions[me] ?? null,
            reaction_counts: c,
            reactors_count: reactors.length,
            reactors: reactors
              .filter((x) => x !== me)
              .slice(0, 2)
              .map((x) => who(x).name),
            top_comment: top
              ? {
                  id: top.id,
                  body: top.body,
                  author: who(top.author).name,
                  author_id: top.author,
                  avatar: '',
                }
              : null,
          };
        };
        const find = () => state.posts.find((x) => x.id === args.p_post && visible(x));
        const detail = (p: MockPost) => ({
          ...card(p),
          thread: p.comments.map((c, i) => ({
            id: c.id,
            parent_id: c.parent,
            body: c.body,
            created_at: new Date(LOADED + i).toISOString(),
            author: who(c.author),
            is_author: c.author === p.author,
            mine: c.author === me,
            can_delete: c.author === me || p.author === me,
            likes: Object.keys(c.reactions).length,
            liked: c.reactions[me] === 'like',
            my_reaction: c.reactions[me] ?? null,
            kinds: Object.keys(counts(c.reactions)),
            edited: c.edited ?? false,
            private: Boolean(c.privateTo),
          })),
        });
        const toggle = (list: string[], on: boolean) =>
          on ? [...new Set([...list, me])] : list.filter((x) => x !== me);
        if (fn === 'daily_question')
          return json(route, {
            id: 'q-1',
            body: 'إيه أحلى حاجة حصلتلك النهارده؟',
            answers: 2,
            answered: state.posts.some((p) => p.author === me && p.question),
            faces: [who('p-1'), who('p-2')],
          });
        if (fn === 'posts_pinned')
          return json(
            route,
            state.posts
              .filter((p) => visible(p) && p.visibility === 'public' && p.pinnedAgo !== undefined)
              .sort((a, b) => (a.pinnedAgo ?? 0) - (b.pinnedAgo ?? 0))
              .slice(0, 3)
              .map(card),
          );
        if (fn === 'posts_feed') {
          const scope = (args.p_scope as string | undefined) ?? 'all';
          const author = args.p_author as string | undefined;
          const items = state.posts
            .filter(visible)
            .filter((p) =>
              author
                ? p.author === author
                : scope === 'mine'
                  ? p.author === me
                  : scope === 'following'
                    ? who(p.author).following
                    : p.visibility === 'public',
            )
            .sort((a, b) => a.minutesAgo - b.minutesAgo)
            .map(card);
          return json(route, { today: 2, items: args.p_before ? [] : items });
        }
        if (['post_create', 'post_create_v2', 'post_create_link'].includes(fn)) {
          const body = typeof args.p_body === 'string' ? args.p_body.trim() : '';
          const image = typeof args.p_image === 'string' ? args.p_image : '';
          const link = typeof args.p_link === 'string' ? args.p_link : '';
          if (!body && !image && !link) return pgError(route, 'اكتب حاجة الأول');
          const p: MockPost = {
            id: `post-${String(state.posts.length + 1)}-${String(Date.now())}`,
            author: me,
            body,
            bg: (args.p_bg as string | undefined) ?? null,
            mood: (args.p_mood as string | undefined) ?? null,
            visibility: (args.p_visibility as MockPost['visibility'] | undefined) ?? 'public',
            minutesAgo: 0,
            reactions: {},
            reads: [],
            comments: [],
            ...(link ? { link } : {}),
            ...(args.p_question ? { question: 'إيه أحلى حاجة حصلتلك النهارده؟' } : {}),
            ...(image
              ? { image: { url: image, w: Number(args.p_image_w), h: Number(args.p_image_h) } }
              : {}),
          };
          state.posts.unshift(p);
          return json(route, card(p));
        }
        if (fn === 'post_delete') {
          state.posts = state.posts.filter((x) => !(x.id === args.p_post && x.author === me));
          return json(route, { ok: true });
        }
        if (fn === 'comment_delete') {
          for (const p of state.posts)
            p.comments = p.comments.filter(
              (c) => c.id !== args.p_comment && c.parent !== args.p_comment,
            );
          return json(route, { ok: true });
        }
        if (fn === 'comment_like' || fn === 'comment_react') {
          for (const p of state.posts)
            for (const c of p.comments)
              if (c.id === args.p_comment) {
                if (args.p_on === false)
                  c.reactions = Object.fromEntries(
                    Object.entries(c.reactions).filter(([k]) => k !== me),
                  );
                else c.reactions[me] = (args.p_kind as string | undefined) ?? 'like';
              }
          return json(route, { ok: true });
        }
        if (fn === 'comment_update') {
          const owner = state.posts.find((x) => x.comments.some((c) => c.id === args.p_comment));
          const c = owner?.comments.find((x) => x.id === args.p_comment && x.author === me);
          if (!owner || !c) return pgError(route, 'التعليق ده مش موجود');
          c.body = typeof args.p_body === 'string' ? args.p_body : '';
          c.edited = true;
          return json(route, detail(owner));
        }
        const p = find();
        if (!p) return pgError(route, 'الخاطرة دي مش متاحة');
        if (fn === 'post_update') {
          p.body = String(args.p_body);
          p.visibility = args.p_visibility as MockPost['visibility'];
          p.bg = (args.p_bg as string | undefined) ?? null;
          p.mood = (args.p_mood as string | undefined) ?? null;
          return json(route, card(p));
        }
        if (fn === 'post_react') {
          if (args.p_on === false)
            p.reactions = Object.fromEntries(Object.entries(p.reactions).filter(([k]) => k !== me));
          else p.reactions[me] = typeof args.p_kind === 'string' ? args.p_kind : 'like';
          return json(route, card(p));
        }
        if (fn === 'post_mark_read') {
          if (p.author !== me) p.reads = toggle(p.reads, true);
          return json(route, card(p));
        }
        if (fn === 'post_comment' || fn === 'post_comment_v2') {
          const parent = (args.p_parent as string | undefined) ?? null;
          const to = p.comments.find((c) => c.id === parent);
          p.comments.push({
            id: `c-${String(Date.now())}`,
            parent: parent ? (to?.parent ?? parent) : null,
            author: me,
            body: String(args.p_body),
            reactions: {},
            ...(args.p_private === true && to ? { privateTo: to.author } : {}),
          });
          return json(route, detail(p));
        }
        if (fn === 'post_people') {
          if (args.p_kind === 'reads') {
            if (p.author !== me) return pgError(route, 'قايمة اللي قرأوا بيشوفها صاحب الخاطرة بس');
            return json(route, p.reads.map(who));
          }
          if (args.p_kind === 'shares')
            return json(
              route,
              state.people.slice(0, p.shares ?? 0).map((x) => ({
                ...who(x.id),
                me: false,
                times: 3,
                last_at: new Date().toISOString(),
                apps: { whatsapp: 2, unknown: 1 },
              })),
            );
          return json(
            route,
            Object.entries(p.reactions).map(([x, k]) => ({ ...who(x), me: x === me, kinds: [k] })),
          );
        }
        if (fn === 'post_report') return json(route, { ok: true });
        return json(route, detail(p));
      }
      case 'remove_follower': {
        const p = state.people.find((x) => x.id === args.p_target);
        if (p) p.follows_me = false;
        return json(route, { ok: true });
      }
      case 'block_member': {
        state.people = state.people.filter((x) => x.id !== args.p_target);
        return json(route, { ok: true });
      }
      case 'my_points_ledger': {
        const all = [
          { id: 45, delta: 1, balance: 12, reason: 'presence', at: new Date().toISOString() },
          { id: 44, delta: 1, balance: 11, reason: 'link_open', at: new Date().toISOString() },
          {
            id: 43,
            delta: -5,
            balance: 10,
            reason: 'draw_join',
            at: new Date(Date.now() - 86_400_000).toISOString(),
          },
          {
            id: 42,
            delta: 5,
            balance: 15,
            reason: 'referral',
            at: new Date(Date.now() - 86_400_000).toISOString(),
          },
          ...Array.from({ length: 30 }, (_, i) => ({
            id: 41 - i,
            delta: 1,
            balance: 10 - i,
            reason: i % 2 ? 'checkin' : 'mystery',
            at: new Date(Date.now() - (3 + i) * 86_400_000).toISOString(),
          })),
        ];
        const before = typeof args.p_before === 'number' ? args.p_before : Infinity;
        return json(route, {
          balance: state.member.points,
          month_in: 86,
          month_out: 40,
          by_reason: [
            { reason: 'referral', points: 25 },
            { reason: 'presence', points: 12 },
            { reason: 'link_open', points: 9 },
          ],
          opening: { balance: 7, at: '2026-12-01T10:00:00Z' },
          items: all.filter((x) => x.id < before).slice(0, 30),
        });
      }
      case 'home_faces':
        if (!authed) return pgError(route, 'انتهت الجلسة، سجّل الدخول مرة أخرى', '28000');
        return json(route, state.homeFaces);
      case 'my_share_stats':
        if (!authed) return pgError(route, 'انتهت الجلسة، سجّل الدخول مرة أخرى', '28000');
        return json(route, {
          ...state.stats,
          opens_today: 1,
          open_points: 4,
          signup_points: 10,
          daily_cap: 20,
          contacts: 0,
        });
      case 'my_contacts_sent':
        if (!authed) return pgError(route, 'انتهت الجلسة، سجّل الدخول مرة أخرى', '28000');
        return json(route, { sent: 5, per_contact: 1 });
      case 'check_phones':
        return json(
          route,
          (args.p_phones as string[]).filter((p) => state.adminPhones.has(p)),
        );
      case 'add_members': {
        if (!authed) return pgError(route, 'انتهت الجلسة، سجّل الدخول مرة أخرى', '28000');
        const list = args.p_contacts as { name: string; phone: string }[];
        const known = list.filter((c) => state.adminPhones.has(c.phone)).map((c) => c.phone);
        const added = list.length - known.length;
        list.forEach((c) => state.adminPhones.add(c.phone));
        const earned = Math.min(added, state.contactRoom ?? added);
        state.member.points += earned;
        return json(route, {
          added,
          earned,
          points: state.member.points,
          known,
          capped: earned < added,
        });
      }
      case 'draws_overview': {
        const now = Date.now();
        const at = (min: number | null) =>
          min === null ? null : new Date(now + min * 60_000).toISOString();
        return json(route, {
          now: new Date(now).toISOString(),
          points: authed ? state.member.points : null,
          items: state.draws.map(({ drawAtMin, drawnAtMin, ...d }) => ({
            ...d,
            me_joined: authed && d.me_joined,
            winners: d.winners.map((w) => ({ ...w, me: authed && w.me })),
            draw_at: at(drawAtMin),
            drawn_at: at(drawnAtMin),
            results_until: drawnAtMin === null ? null : at(drawnAtMin + 3 * 24 * 60),
          })),
        });
      }
      case 'draw_join_v2':
      case 'draw_join': {
        if (!authed) return pgError(route, 'انتهت الجلسة، سجّل الدخول مرة أخرى', '28000');
        const d = state.draws.find((x) => x.reward_id === args.p_reward_id);
        if (!d) return pgError(route, 'الجايزة دي مش موجودة');
        if (state.member.points < d.points) {
          return pgError(
            route,
            `نقاطك مش كفاية: محتاج ${String(d.points)} نقطة ومعاك ${String(state.member.points)}`,
          );
        }
        if (d.deduct) state.member.points -= d.points;
        d.me_joined = true;
        d.joined += 1;
        d.wheel = [...d.wheel, { n: 'منى علي', k: 'me' }];
        const { drawAtMin, drawnAtMin, ...rest } = d;
        return json(route, {
          ok: true,
          points: state.member.points,
          item: { ...rest, draw_at: drawAtMin, drawn_at: drawnAtMin, results_until: null },
        });
      }
      case 'draw_rule':
        if (args.p_agree) state.drawRule = true;
        return json(route, state.drawRule ?? true);
      case 'my_cash_prizes':
        return json(route, state.cashPrizes ?? []);
      case 'prize_send': {
        const c = (state.cashPrizes ?? []).find((x) => x.round_id === args.p_round_id);
        if (!c) return pgError(route, 'الجايزة دي للفايز بس');
        if (!/^01\d{9}$/.test(String(args.p_account)))
          return pgError(route, 'اكتب رقم إنستاباي أو العنوان (مثلاً name@instapay)');
        Object.assign(c, {
          status: 'sent',
          method: args.p_method,
          tail: String(args.p_account).slice(-4),
        });
        return json(route, state.cashPrizes);
      }
      case 'my_prize': {
        if (!authed) return pgError(route, 'انتهت الجلسة، سجّل الدخول مرة أخرى', '28000');
        const d = state.draws.find((x) => x.round_id === args.p_round_id);
        const w = d?.winners.find((x) => x.me);
        if (!d || !w) return pgError(route, 'الجايزة دي للفايز بس');
        return json(route, {
          title: d.title,
          sponsor: d.sponsor,
          rank: w.rank,
          name: state.member.name,
          phone: state.member.phone,
          code: state.prize.code,
          link: state.prize.link,
          drawn_at: new Date().toISOString(),
          round_id: d.round_id,
        });
      }
      case 'my_draws':
        if (!authed) return pgError(route, 'انتهت الجلسة، سجّل الدخول مرة أخرى', '28000');
        return json(
          route,
          state.draws
            .filter((d) => d.me_joined)
            .map((d) => ({
              round_id: d.round_id,
              title: d.title,
              status: d.status,
              joined_at: new Date(Date.now() - 86_400_000).toISOString(),
              drawn_at: null,
              points_paid: d.deduct ? d.points : 0,
              won: d.winners.some((w) => w.me),
            })),
        );
      case 'my_notifications':
        if (!authed) return pgError(route, 'انتهت الجلسة، سجّل الدخول مرة أخرى', '28000');
        return json(route, {
          unread: state.notifications.filter((n) => !n.read).length,
          items: state.notifications.map(({ minutesAgo, ...n }) => {
            const actor =
              typeof n.data.follow === 'string'
                ? state.people.find((p) => p.id === n.data.follow)
                : undefined;
            return {
              ...n,
              created_at: new Date(Date.now() - minutesAgo * 60_000).toISOString(),
              category: actor
                ? 'follows'
                : n.kind === 'draw_win'
                  ? 'system'
                  : n.kind.startsWith('draw_')
                    ? 'draws'
                    : n.kind === 'points'
                      ? 'points'
                      : 'system',
              actor: actor
                ? {
                    id: actor.id,
                    name: actor.name,
                    avatar: actor.avatar,
                    governorate: actor.governorate,
                    following: actor.following,
                    follows_me: actor.follows_me,
                  }
                : null,
            };
          }),
        });
      case 'web_push_key':
        return json(route, state.webPushKey);
      case 'push_opened':
      case 'register_push_token':
      case 'unregister_push_token':
        return json(route, null);
      case 'my_notification_prefs':
        return json(route, state.notificationPrefs);
      case 'set_notification_prefs':
        state.notificationPrefs = {
          muted: (args.p_muted as string[] | undefined) ?? [],
          quiet_on: Boolean(args.p_quiet_on),
          quiet_from: Number(args.p_quiet_from),
          quiet_to: Number(args.p_quiet_to),
        };
        return json(route, state.notificationPrefs);
      case 'mark_notifications_read': {
        if (!authed) return pgError(route, 'انتهت الجلسة، سجّل الدخول مرة أخرى', '28000');
        const ids = args.p_ids as string[] | undefined;
        const marked = state.notifications.filter((n) => !n.read && (!ids || ids.includes(n.id)));
        marked.forEach((n) => {
          n.read = true;
        });
        return json(route, marked.length);
      }
      case 'track_open':
        return json(route, { counted: true, awarded: 1 });
      case 'ads_feed':
        return json(
          route,
          state.ads.map((a) => ({ ...a, advertiser: a.advertiser ?? null })),
        );
      case 'ads_feed_v2':
        // The light feed: advertisers without their photo (it comes from advertiser_avatars).
        return json(
          route,
          state.ads.map((a) => ({
            ...a,
            advertiser: a.advertiser
              ? {
                  id: (a.advertiser as { id?: string }).id ?? `adv-${a.advertiser.name}`,
                  name: a.advertiser.name,
                  governorate: a.advertiser.governorate,
                  has_avatar: a.advertiser.avatar !== '',
                }
              : null,
          })),
        );
      case 'ads_feed_v4':
      case 'ads_feed_v3':
        // With categories, governorate and creation time.
        return json(route, {
          ads: state.ads.map((a) => ({
            ...a,
            created_at: a.created_at ?? '2026-01-01T00:00:00Z',
            category_id: a.category_id ?? null,
            governorate: a.governorate ?? '',
            reward_id: fn === 'ads_feed_v4' ? (a.reward_id ?? null) : undefined,
            coupon_id: fn === 'ads_feed_v4' ? (a.coupon_id ?? null) : undefined,
            advertiser: a.advertiser
              ? {
                  id: (a.advertiser as { id?: string }).id ?? `adv-${a.advertiser.name}`,
                  name: a.advertiser.name,
                  governorate: a.advertiser.governorate,
                  has_avatar: a.advertiser.avatar !== '',
                }
              : null,
          })),
          categories: CATEGORIES,
        });
      case 'advertiser_avatars': {
        const ids = (args.p_ids as string[] | undefined) ?? [];
        const found: Record<string, string> = {};
        for (const a of state.ads) {
          const id = a.advertiser
            ? ((a.advertiser as { id?: string }).id ?? `adv-${a.advertiser.name}`)
            : '';
          if (a.advertiser?.avatar && ids.includes(id)) found[id] = a.advertiser.avatar;
        }
        return json(route, found);
      }
      case 'ping_online':
        return json(route, null);
      case 'log_client_error':
        state.clientErrors.push(String(args.p_message));
        return json(route, null);
      case 'record_visit':
      case 'record_ad_view':
      case 'log_app_open':
        return json(route, null);
      case 'my_roles':
        return authed
          ? json(route, {
              ...state.roles,
              min_reward_points: 5,
              coupons: state.roles.advertiser,
              category_id: null,
            })
          : pgError(route, 'expired', '28000');
      case 'delegate_coupons':
        return json(route, [
          { id: 'cp-9', title: 'كوبون الأخ', advertiser: 'متجر النور', redeemed: 3, used: 1 },
        ]);
      case 'advertiser_list_delegates':
        return json(route, state.helpers);
      case 'advertiser_grant_delegate':
        state.helpers.push({
          phone: String(args.p_target),
          name: 'مساعد',
          created_at: new Date().toISOString(),
        });
        return json(route, null);
      case 'advertiser_revoke_delegate':
        state.helpers = state.helpers.filter((h) => h.phone !== args.p_target);
        return json(route, null);
      case 'share_item':
        return json(
          route,
          state.shared.has(String(args.p_id))
            ? { awarded: 0, already: true }
            : (state.shared.add(String(args.p_id)), { awarded: 2, already: false }),
        );
      case 'draw_participants':
        return json(route, {
          total: 2,
          items: [
            { name: 'منى أحمد', avatar: '', joined_at: '2026-12-01T10:30:00Z', me: false },
            {
              name: 'كريم',
              avatar: `${CDN}/ad-1.svg`,
              joined_at: '2026-12-01T11:00:00Z',
              me: true,
            },
          ],
        });
      case 'activity_ping':
      case 'activity_ping_v2': {
        if (!authed) return pgError(route, 'انتهت الجلسة، سجّل الدخول مرة أخرى', '28000');
        // v2: «ميلادي» gets the seconds the level accepted (activity_ping_v2 on the server).
        const presence = (credited: number) => {
          if (fn !== 'activity_ping_v2') return {};
          if (!state.birthdayEnabled) return { presence: { ok: false, reason: 'disabled' } };
          if (!state.birthday) return { presence: { ok: false, reason: 'no_birthday' } };
          state.presence.seconds += credited;
          return {
            presence: {
              ok: true,
              seconds: state.presence.seconds,
              required: 1800,
              counted: state.presence.counted,
              newly: false,
              streak: state.presence.streak,
              awarded: 0,
            },
          };
        };
        if (state.levelBlocked)
          return json(route, {
            ok: false,
            reason: state.levelBlocked,
            ...(fn === 'activity_ping_v2' ? { presence: { ok: false, reason: 'device' } } : {}),
          });
        state.activity.app += Number(args.p_app ?? 0);
        state.activity.ad += Number(args.p_ad ?? 0);
        return json(route, {
          ok: true,
          app: state.activity.app,
          ad: state.activity.ad,
          app_cap: 14400,
          ad_cap: 7200,
          credited: Number(args.p_app ?? 0),
          level_up: false,
          ...levelSummary(state),
          ...presence(Number(args.p_app ?? 0)),
          ...(fn === 'activity_ping_v2' ? { online: state.onlineIds } : {}),
        });
      }
      case 'my_level':
        if (!authed) return pgError(route, 'انتهت الجلسة، سجّل الدخول مرة أخرى', '28000');
        return json(route, {
          ...levelSummary(state),
          enabled: true,
          today: { app: state.activity.app, ad: state.activity.ad },
          app_cap: 14400,
          ad_cap: 7200,
          device_since: '2026-12-01T10:00:00Z',
          week: Array.from({ length: 7 }, (_, i) => {
            const d = new Date(Date.now() - (6 - i) * 86_400_000);
            return {
              day: d.toISOString().slice(0, 10),
              app: i === 6 ? state.activity.app : ([2400, 3600, 1200, 5400, 0, 4200][i] ?? 0),
              ad: i === 6 ? state.activity.ad : ([600, 900, 300, 1800, 0, 1200][i] ?? 0),
            };
          }),
          levels: LEVELS,
        });
      case 'budget_board': {
        if (!authed) return pgError(route, 'انتهت الجلسة، سجّل الدخول مرة أخرى', '28000');
        const ago = (h: number) => new Date(Date.now() - h * 3_600_000).toISOString();
        return json(route, {
          enabled: state.wallet.enabled,
          month: '2026-12-01',
          base: 500_000,
          carried_in: 32_000,
          budget: 532_000,
          converted: 305_000,
          paid: 185_000,
          pending: 40_000,
          wallet: 80_000,
          left: 227_000,
          paid_members: 38,
          pending_members: 7,
          wallet_members: 22,
          day: 20,
          days: 31,
          today_share: 17_161,
          from_yesterday: 21_139,
          today_left: 38_300,
          converted_today: 0,
          next_base: 500_000,
          recent: [
            { name: 'أحمد م.', method: 'vodafone', amount: 10_000, status: 'paid', at: ago(3) },
            { name: 'سارة ع.', method: 'instapay', amount: 6_000, status: 'pending', at: ago(5) },
            { name: 'محمود ش.', method: 'vodafone', amount: 10_000, status: 'paid', at: ago(26) },
          ],
        });
      }
      case 'my_wallet':
      case 'wallet_convert':
      case 'wallet_withdraw': {
        if (!authed) return pgError(route, 'انتهت الجلسة، سجّل الدخول مرة أخرى', '28000');
        const w = state.wallet;
        const rules = {
          enabled: w.enabled,
          block_points: 10_000,
          block_piasters: 10_000,
          min_points: 10_000,
          min_hours: 50,
          min_followers: 50,
          wait_days: 28,
          month_budget: 500_000,
        };
        const sum = (xs: { amount: number }[]) => xs.reduce((a, x) => a + x.amount, 0);
        const now = Date.now();
        if (fn === 'wallet_convert') {
          const blocks = Math.floor(w.points / 10_000);
          w.points -= blocks * 10_000;
          w.converted.push({
            points: blocks * 10_000,
            amount: blocks * 10_000,
            at: new Date().toISOString(),
            available_at: new Date(now + 28 * 86_400_000).toISOString(),
          });
        }
        const paid = sum(w.payouts.filter((x) => x.status === 'paid'));
        const pending = sum(w.payouts.filter((x) => x.status === 'pending'));
        const ready = sum(w.converted.filter((x) => Date.parse(x.available_at) <= now));
        if (fn === 'wallet_withdraw') {
          if (!w.profile && args.p_confirm !== true)
            return pgError(route, 'علّم على الإقرار إن المحفظة باسمك');
          w.profile ??= {
            full_name: String(args.p_full_name),
            method: String(args.p_method),
            account: String(args.p_account),
            national_id: null,
          };
          w.payouts.push({
            status: 'pending',
            amount: ready - paid - pending,
            method: String(args.p_method),
            note: null,
            at: new Date().toISOString(),
          });
        }
        const pendingNow = sum(w.payouts.filter((x) => x.status === 'pending'));
        return json(route, {
          rules,
          points: w.points,
          balance_points: w.points + 500,
          hours: 62.5,
          followers: 64,
          level: { level: 5, name: 'نجم', emoji: '⭐', min_hours: 50, min_followers: 100 },
          eligible: true,
          blocks: Math.floor(w.points / 10_000),
          budget_left: 300_000,
          balance: sum(w.converted) - paid,
          available: Math.max(0, ready - paid - pendingNow),
          pending: pendingNow,
          locked: w.converted
            .filter((x) => Date.parse(x.available_at) > now)
            .map((x) => ({ amount: x.amount, at: x.available_at })),
          profile: w.profile,
          history: [
            ...w.converted.map((x) => ({ kind: 'convert', ...x })),
            ...w.payouts.map((x) => ({ kind: 'payout', ...x })),
          ].sort((a, b) => b.at.localeCompare(a.at)),
          ...w.extra,
        });
      }
      case 'my_day':
        return json(route, state.day);
      case 'journey_gift':
        state.day = { mode: 'week', total: 7, fruits: 7, gift: 300, tip: null };
        return json(route, { awarded: 300 });
      case 'daily_checkin':
        return json(route, state.checkin);
      case 'my_birthday':
        return json(route, {
          enabled: state.birthdayEnabled,
          set: state.birthday !== null,
          day: state.birthday?.day ?? null,
          month: state.birthday?.month ?? null,
          year: state.birthday?.year ?? null,
          days_left: state.birthday ? state.birthdayDaysLeft : null,
          seconds: state.presence.seconds,
          required: 1800,
          counted: state.presence.counted,
          streak: state.presence.streak,
          total_days: 12,
          gift_claimed: false,
          month_days: 8,
          challenge_target: 20,
          challenge_done: false,
          challenge_months: 1,
          freeze_available: true,
          wish: state.wish,
          show_badge: state.badge,
          born_today: state.bornToday,
          cheers_today: 5,
          cheered: false,
          share_birthday: state.birthdayPrefs.share,
          reminder: state.birthdayPrefs.reminder,
          week: [-6, -5, -4, -3, -2, -1, 0].map((n) => ({
            day: new Date(Date.UTC(2026, 11, 7 + n)).toISOString().slice(0, 10),
            counted: n < -1,
            frozen: n === -1,
          })),
        });
      case 'set_birthday_prefs_v2':
        if (args.p_badge !== undefined) state.badge = Boolean(args.p_badge);
      // falls through
      case 'set_birthday_prefs':
        state.birthdayPrefs = {
          share: args.p_share === undefined ? state.birthdayPrefs.share : Boolean(args.p_share),
          reminder:
            args.p_reminder === undefined ? state.birthdayPrefs.reminder : Boolean(args.p_reminder),
        };
        return json(route, { ok: true });
      case 'cheer_birthdays':
        return json(route, { ok: true, cheers: 6 });
      case 'set_birthday_wish':
        state.wish = String(args.p_wish).trim();
        return json(route, { ok: true, wish: state.wish });
      case 'claim_birthday_gift':
        return json(route, { claimed: false, reason: 'not_today' });
      case 'presence_leaderboard_v2':
        return json(route, {
          scope: args.p_scope === 'country' ? 'country' : 'governorate',
          governorate: args.p_scope === 'country' ? '' : 'الجيزة',
          top:
            args.p_scope === 'country'
              ? [
                  {
                    rank: 1,
                    days: 9,
                    name: 'كريم سامي',
                    governorate: 'أسوان',
                    avatar: '',
                    me: false,
                  },
                  {
                    rank: 2,
                    days: 6,
                    name: 'بسمة زكي',
                    governorate: 'الجيزة',
                    avatar: '',
                    me: false,
                  },
                  {
                    rank: 3,
                    days: 4,
                    name: 'منى علي',
                    governorate: 'الجيزة',
                    avatar: PHOTO,
                    me: true,
                  },
                ]
              : [
                  {
                    rank: 1,
                    days: 6,
                    name: 'بسمة زكي',
                    governorate: 'الجيزة',
                    avatar: '',
                    me: false,
                    birthday: true,
                  },
                  {
                    rank: 2,
                    days: 4,
                    name: 'منى علي',
                    governorate: 'الجيزة',
                    avatar: PHOTO,
                    me: true,
                  },
                ],
          me: { rank: args.p_scope === 'country' ? 3 : 2, days: 4 },
        });
      case 'presence_leaderboard':
        return json(route, {
          governorate: 'الجيزة',
          top: [
            { rank: 1, days: 6, name: 'بسمة', avatar: '', me: false },
            { rank: 2, days: 4, name: 'منى', avatar: '', me: true },
          ],
          me: { rank: 2, days: 4 },
        });
      case 'friends_birthdays':
        return json(route, [
          { name: 'كريم سامي', phone: '01011112222', day: 9, month: 12, days_left: 2 },
        ]);
      case 'set_my_birthday':
        if (state.birthday) return pgError(route, 'تاريخ ميلادك اتسجّل قبل كده ومبيتغيّرش');
        state.birthday = {
          day: Number(args.p_day),
          month: Number(args.p_month),
          year: args.p_year ? Number(args.p_year) : null,
        };
        state.member = { ...state.member, points: state.member.points + 5 };
        return json(route, { ok: true, awarded: 5, points: state.member.points });
      case 'presence_ping':
        state.presence.seconds += Number(args.p_seconds);
        return json(route, {
          ok: true,
          seconds: state.presence.seconds,
          required: 1800,
          counted: state.presence.counted,
          newly: false,
          streak: state.presence.streak,
          awarded: 0,
        });
      case 'birthday_stats':
        return json(route, {
          registered: 1240,
          counted_today: 310,
          my_date_count: null,
          top_dates: [
            { day: 14, month: 11, count: 64 },
            { day: 3, month: 3, count: 38 },
          ],
          governorate_top: [{ day: 9, month: 8, count: 17 }],
        });
      case 'leaderboard':
        return json(route, {
          month_start: new Date().toISOString(),
          prize: 'كارت شحن 100 جنيه',
          top: [
            { rank: 1, score: 42, name: 'بسمة', governorate: 'القاهرة', avatar: '', me: false },
            { rank: 2, score: 30, name: 'منى', governorate: 'الجيزة', avatar: '', me: true },
            { rank: 3, score: 12, name: 'كريم', governorate: 'أسوان', avatar: '', me: false },
          ].filter((r) => !args.p_governorate || r.governorate === args.p_governorate),
          me: { rank: 2, score: 30 },
        });
      case 'advertiser_profile':
      case 'advertiser_profile_v3':
        return json(route, {
          id: String(args.p_id),
          name: 'متجر النور',
          avatar: '',
          governorate: 'أسوان',
          followers: state.following ? 8 : 7,
          following: state.following,
          ads: [
            {
              id: 'ad-x',
              url: `${CDN}/ad-1.svg`,
              media_type: 'image',
              title: 'عرض الشتا',
              description: 'خصم على الشواحن',
              link: '',
              views: 1500,
            },
          ],
          rewards: [{ id: 'r1', title: 'كارت 50', points: 5 }],
          coupons: [{ id: 'cp-1', title: 'خصم 20% على أي شاحن', points_cost: 10, remaining: 12 }],
        });
      case 'follow_advertiser':
        state.following = Boolean(args.p_follow);
        return json(route, { following: state.following, followers: state.following ? 8 : 7 });
      case 'coupons_feed':
        return json(route, state.coupons);
      case 'redeem_coupon_v2':
      case 'redeem_coupon': {
        const code = 'FW-7K2D-9QXA';
        state.coupons = state.coupons.map((c) =>
          c.id === args.p_coupon_id ? { ...c, mine: true, remaining: Number(c.remaining) - 1 } : c,
        );
        state.member.points -= 10;
        state.myCoupons.unshift({
          code,
          created_at: new Date().toISOString(),
          used_at: null,
          points: 10,
          title: 'خصم 20% على أي شاحن',
          description: '',
          expires_at: null,
          advertiser: 'متجر النور',
        });
        return json(route, { code, points: state.member.points });
      }
      case 'my_coupons':
        return json(route, state.myCoupons);
      case 'my_coupons_v2':
        return json(route, state.myCoupons);
      case 'rate_coupon':
        state.myCoupons = state.myCoupons.map((c) =>
          c.id === args.p_redemption_id ? { ...c, rating: args.p_good ? 1 : -1 } : c,
        );
        return json(route, { ok: true });
      case 'my_coupon_report':
        return json(route, []);
      case 'my_profile':
        return json(route, {
          contact_whatsapp: '',
          hide_phone: false,
          links: ['https://facebook.com/shop'],
          show_online: state.showOnline,
        });
      case 'set_show_online':
        state.showOnline = Boolean(args.p_on);
        return json(route, state.showOnline);
      case 'advertiser_submit_coupon':
      case 'advertiser_submit_coupon_v3':
        return json(route, {
          id: 'cp-new',
          status: state.roles.needs_approval ? 'pending' : 'published',
        });
      case 'my_coupon_offers_v2':
        return json(route, state.couponOffers);
      case 'advertiser_edit_coupon': {
        const c = state.couponOffers.find((x) => x.id === args.p_id);
        const words = c?.title !== args.p_title || c?.description !== args.p_description;
        if (c)
          Object.assign(c, {
            title: args.p_title,
            description: args.p_description,
            points_cost: args.p_points,
            quantity: args.p_quantity,
            status: words ? 'pending' : 'published',
          });
        return json(route, { id: args.p_id, status: c?.status });
      }
      case 'member_edit_reward_v2': {
        const r = state.myRewards.find((x) => x.id === args.p_id);
        if (r)
          Object.assign(r, {
            title: args.p_title,
            winners: args.p_winners,
            live_only: args.p_live_only,
            status: 'pending',
          });
        return json(route, { id: args.p_id, status: 'pending' });
      }
      case 'confirm_coupon_code':
        return String(args.p_code) === 'FW-7K2D-9QXA'
          ? json(route, {
              ok: true,
              title: 'خصم 20% على أي شاحن',
              member: 'أحمد',
              name: 'أحمد سمير',
              phone: '01012345678',
              code: 'FW-7K2D-9QXA',
            })
          : pgError(route, 'الكود ده مش صحيح أو مش لكوبوناتك');
      case 'peek_coupon_code':
        return String(args.p_code) === 'FW-7K2D-9QXA'
          ? json(route, {
              code: 'FW-7K2D-9QXA',
              title: 'خصم 20% على أي شاحن',
              name: 'أحمد سمير',
              phone: '01012345678',
              used_at: null,
              delivered_by_name: null,
            })
          : pgError(route, 'الكود ده مش صحيح أو مش لكوبوناتك');
      case 'my_reward_results':
        return json(route, []);
      case 'prize_contact':
        return json(route, {
          kind: 'owner',
          name: 'متجر النور',
          phone: '01099999999',
          email: 'shop@example.com',
        });
      case 'request_ad_upload':
        return json(route, `members/${crypto.randomUUID()}.${String(args.p_ext)}`);
      case 'live_now':
        return json(route, {
          can_host: state.live?.canHost ?? false,
          minutes: 60,
          open: state.live?.open ?? true,
          plans: (state.live?.plans ?? []).map((p) => ({
            id: p.id,
            title: p.title,
            starts_at: '2027-01-08T18:00:00Z',
            host: { id: 'p-21', name: p.name, avatar: '' },
            mine: p.mine,
            can_cancel: p.mine,
            reminded: p.reminded,
            waiting: p.reminded ? 13 : 12,
          })),
          streams: (state.live?.streams ?? []).map((s) => ({
            id: s.id,
            title: s.title,
            viewers: state.live?.viewers ?? 0,
            host: { id: 'p-20', name: s.name, avatar: '' },
          })),
        });
      case 'live_start':
        return json(route, { id: 'live-9', ticket: 'ticket-host' });
      case 'live_host_ticket':
        return json(route, 'ticket-host');
      case 'live_join': {
        const s = state.live?.streams[0];
        if (!s) return pgError(route, 'البث ده خلص');
        return json(route, {
          ticket: 'ticket-watch',
          title: s.title,
          rev: state.live?.rev ?? 1,
          host: { id: 'p-20', name: s.name, avatar: '' },
        });
      }
      case 'live_state':
        return json(route, {
          status: state.live?.status ?? 'ended',
          rev: state.live?.rev ?? 1,
          viewers: state.live?.viewers ?? 0,
          peak: state.live?.viewers ?? 0,
          left: 3540,
          note: state.live?.note ?? '',
          reactions: { ...state.live?.reactions },
          coupon: state.live?.coupon ?? null,
          coupon_left: state.live?.couponLeft ?? null,
          goal: state.live?.goal ?? null,
          poll: state.live?.poll ?? null,
          again: state.live?.again ?? false,
          second: state.live?.second ?? false,
          sold: state.live?.sold ?? 0,
          gifted: state.live?.gifted ?? false,
          prize: state.live?.prize
            ? {
                ...state.live.prize,
                mark: state.draws
                  .filter((d) => d.reward_id === state.live?.prize?.id)
                  .map((d) => `${d.status} ${String(d.joined)} ${String(d.drawAtMin)}`)[0],
              }
            : null,
          fans: (state.live?.fans ?? []).slice(0, 3),
          mine: state.live?.mine ?? { taps: 0, points: 0 },
          speak_max: 2,
          speak: state.live?.speak ?? null,
          speakers: state.live?.speakers ?? [],
          asks: (state.live?.guests ?? []).filter((g) => g.status === 'asked').length,
          comments: (state.live?.comments ?? [])
            .filter((c) => c.id > Number(args.p_after))
            .map((c) => ({ member: `m-${c.name}`, host: false, mine: false, ...c })),
          hidden: [],
        });
      case 'live_comment':
        state.live?.comments.push({
          id: 100 + state.live.comments.length,
          body: String(args.p_body),
          name: m.name,
          mine: true,
        });
        return json(route, null);
      case 'live_pin_note':
        if (state.live) state.live.note = String(args.p_text);
        return json(route, null);
      case 'live_pin_coupon': {
        const c = state.couponOffers.find((x) => x.id === args.p_coupon);
        if (state.live) state.live.coupon = c ? { ...c, mine: false } : null;
        return json(route, null);
      }
      case 'live_coupon_timer':
        if (state.live)
          state.live.couponLeft = args.p_minutes === null ? null : Number(args.p_minutes) * 60;
        return json(route, null);
      case 'live_goal':
        if (state.live)
          state.live.goal =
            args.p_n === null
              ? null
              : {
                  n: Number(args.p_n),
                  now: 0,
                  done: false,
                  title: String(state.couponOffers.find((x) => x.id === args.p_coupon)?.title),
                };
        return json(route, null);
      case 'live_poll':
        if (state.live) {
          const options = args.p_options as string[];
          state.live.poll = {
            id: 'poll-9',
            question: String(args.p_question),
            options,
            votes: options.map(() => 0),
            mine: null,
            open: true,
          };
        }
        return json(route, 'poll-9');
      case 'live_poll_remove':
        if (state.live) state.live.poll = null;
        return json(route, null);
      case 'live_shared':
      case 'live_look_ticket':
        return json(route, null);
      case 'live_clip_comments':
        return json(route, [
          { id: 1, member: 'p-2', name: 'كريم سعد', avatar: '', body: 'السعر كام؟' },
          { id: 2, member: 'p-3', name: 'منى علي', avatar: '', body: 'مبروك للفايز 🎉' },
        ]);
      case 'live_poll_close':
        if (state.live?.poll) state.live.poll.open = false;
        return json(route, null);
      case 'live_poll_vote': {
        const p = state.live?.poll;
        const n = Number(args.p_choice);
        if (p && p.mine === null) {
          p.mine = n;
          p.votes = p.votes.map((v, i) => (i === n - 1 ? v + 1 : v));
        }
        return json(route, null);
      }
      case 'live_again': {
        const d = state.draws.find((x) => x.reward_id === state.live?.prize?.id);
        if (d)
          Object.assign(d, {
            round_id: 'round-second',
            status: 'counting',
            joined: d.joined - d.winners.length,
            drawAtMin: 1,
            drawnAtMin: null,
            winners: [],
          });
        if (state.live) Object.assign(state.live, { again: false, second: true });
        return json(route, null);
      }
      case 'live_gift':
        if (state.live) state.live.gifted = true;
        return json(route, Number(args.p_n));
      case 'live_history':
      case 'live_summary': {
        const past = {
          id: 'live-7',
          title: 'عروض الجمعة',
          started_at: '2026-09-18T18:30:00Z',
          seconds: 2700,
          peak: 64,
          taps: 1840,
          viewers: 210,
          sold: 7,
          winners: [{ title: 'خلاط كهربائي', names: ['منى علي', 'كريم سعد'] }],
        };
        if (fn === 'live_history')
          return json(
            route,
            state.live?.canHost
              ? [past, { ...past, id: 'live-6', title: '', sold: 0, winners: [] }]
              : [],
          );
        if (args.p_stream !== 'live-7') return pgError(route, 'البث غير موجود');
        return json(route, {
          ...past,
          reactions: { heart: 1200, like: 300, laugh: 140, wow: 80, fire: 120 },
          fans: ['منى علي', 'كريم سعد', 'هدى سامي'].map((name, i) => ({
            id: `f-${String(i)}`,
            name,
            avatar: '',
            taps: 300 - i * 90,
            mine: false,
          })),
          can_gift: !state.live?.gifted,
          sales: Array.from({ length: 7 }, (_, i) => ({
            id: `s-${String(i)}`,
            name: `عضو ${String(i + 1)}`,
            coupon: 'خصم 20% على أي طلب',
            points: 10,
            gift: i === 0,
            at: '2026-09-18T18:40:00Z',
            used: i % 2 === 0,
          })),
          talked: ['منى علي'],
          polls: [{ question: 'نفتح أنهي صندوق؟', options: ['الأحمر', 'الأزرق'], votes: [40, 24] }],
          comments_n: 2,
          comments: [
            { id: 1, name: 'منى علي', body: 'السعر كام؟' },
            { id: 2, name: 'كريم سعد', body: 'عايز الأزرق' },
          ],
        });
      }
      case 'my_live_activity':
        return json(route, {
          streams: 4,
          seconds: 7200,
          taps: 640,
          points: 18,
          items: [
            {
              id: 'live-7',
              title: 'عروض الجمعة',
              at: '2026-09-18T18:30:00Z',
              seconds: 2400,
              taps: 420,
              points: 12,
              host: { id: 'p-20', name: 'متجر النور', avatar: '' },
              coupons: ['خصم 20%'],
              won: ['خلاط كهربائي'],
            },
          ],
        });
      case 'live_my_rewards':
        return json(
          route,
          state.draws.slice(0, 2).map((d) => ({
            id: d.reward_id,
            title: d.title,
            points: d.points,
            status: d.status,
            joined: d.joined,
            min: d.min,
            live_only: d.live_only ?? false,
            draw_at: null,
          })),
        );
      case 'live_pin_reward': {
        const d = state.draws.find((x) => x.reward_id === args.p_reward);
        if (state.live)
          state.live.prize = d
            ? { id: d.reward_id, show: false, ready: d.status === 'counting' }
            : null;
        return json(route, null);
      }
      case 'live_draw': {
        const d = state.draws.find((x) => x.reward_id === state.live?.prize?.id);
        if (!d) return json(route, null);
        const { drawAtMin, drawnAtMin, ...rest } = d;
        const at = (min: number | null) =>
          min === null ? null : new Date(Date.now() + min * 60_000).toISOString();
        return json(route, {
          now: new Date().toISOString(),
          points: state.member.points,
          newest: state.live?.newest ?? [],
          item: { ...rest, draw_at: at(drawAtMin), drawn_at: at(drawnAtMin), results_until: null },
        });
      }
      case 'live_draw_now': {
        const d = state.draws.find((x) => x.reward_id === state.live?.prize?.id);
        if (d) Object.assign(d, { status: 'counting', drawAtMin: 1 / 6 });
        return json(route, null);
      }
      case 'live_show_draw':
        if (state.live?.prize) state.live.prize.show = args.p_on === true;
        return json(route, null);
      case 'live_plan_create':
        state.live?.plans?.push({
          id: 'plan-9',
          name: m.name,
          title: String(args.p_title),
          reminded: false,
          mine: true,
        });
        return json(route, 'plan-9');
      case 'live_plan_cancel':
        if (state.live) state.live.plans = state.live.plans?.filter((p) => p.id !== args.p_plan);
        return json(route, null);
      case 'live_remind':
        state.live?.plans?.forEach((p) => {
          if (p.id === args.p_plan) p.reminded = args.p_on === true;
        });
        return json(route, null);
      case 'live_fans':
        return json(route, {
          fans: state.live?.fans ?? [],
          ...(state.live?.mine ?? { taps: 0, points: 0 }),
          today: state.live?.mine?.points ?? 0,
          cap: 10,
          like: 1,
          per_taps: 100,
          watch: 1,
          per_minutes: 10,
        });
      case 'live_speak_ask':
        if (state.live) {
          state.live.speak = args.p_on === true ? 'asked' : null;
          state.live.speakers = state.live.speakers?.filter((s) => !s.mine) ?? [];
        }
        return json(route, null);
      case 'live_speak_list':
        return json(route, state.live?.guests ?? []);
      case 'live_speak_host': {
        const g = state.live?.guests?.find((x) => x.id === args.p_member);
        if (g)
          g.status = args.p_yes !== true ? 'off' : g.status === 'asked' ? 'allowed' : 'invited';
        if (state.live && args.p_yes !== true)
          state.live.speakers = state.live.speakers?.filter((s) => s.id !== args.p_member) ?? [];
        return json(route, null);
      }
      case 'live_speak_ticket':
        // The function would tell the database; the fake one can't.
        if (state.live) {
          state.live.speak = 'on';
          state.live.speakers = [
            ...(state.live.speakers ?? []),
            { id: 'me', name: m.name, rev: 1, mine: true },
          ];
        }
        return json(route, 'ticket-speak');
      case 'live_hear_ticket':
        return json(route, 'ticket-hear');
      case 'live_react':
        return json(route, null);
      case 'live_clip':
        return json(route, 'post-clip');
      case 'live_kick':
      case 'live_hide_comment':
      case 'live_report':
      case 'live_end':
        return json(route, null);
      case 'stories_feed': {
        if (!authed) return pgError(route, 'انتهت الجلسة، سجّل الدخول مرة أخرى', '28000');
        const item = (x: MockStory) => {
          const mine = x.author.id === m.phone;
          return {
            id: x.id,
            url: x.url,
            type: x.type,
            poster: '',
            w: 1080,
            h: 1920,
            caption: x.caption,
            created_at: new Date(Date.now() - x.ago * 60_000).toISOString(),
            expires_at: new Date(Date.now() + (1440 - x.ago) * 60_000).toISOString(),
            seen: mine || x.seen,
            pinned: x.pinnedAgo !== undefined,
            post_id: x.postId ?? null,
            views: mine ? (x.viewers ?? []).length : null,
          };
        };
        const pins = state.stories
          .filter((x) => !x.hidden && x.pinnedAgo !== undefined)
          .sort((a, b) => (a.pinnedAgo ?? 0) - (b.pinnedAgo ?? 0))
          .slice(0, 3)
          .map((x) => ({
            key: `pin-${x.id}`,
            pinned: true,
            author: x.author,
            mine: x.author.id === m.phone,
            all_seen: x.author.id === m.phone || x.seen,
            items: [item(x)],
          }));
        const live = state.stories.filter((x) => !x.hidden && x.pinnedAgo === undefined);
        const authors = [...new Set(live.map((x) => x.author.id))];
        const cards = authors.map((id) => {
          const items = live
            .filter((x) => x.author.id === id)
            .sort((a, b) => b.ago - a.ago)
            .map(item);
          const first = live.find((x) => x.author.id === id);
          return {
            author: first?.author ?? { id, name: '', avatar: '' },
            mine: id === m.phone,
            all_seen: items.every((i) => i.seen),
            items,
            latest: Math.min(...live.filter((x) => x.author.id === id).map((x) => x.ago)),
          };
        });
        cards.sort(
          (a, b) =>
            Number(b.mine) - Number(a.mine) ||
            Number(a.all_seen) - Number(b.all_seen) ||
            a.latest - b.latest,
        );
        return json(route, [
          ...pins,
          ...cards.map((c) => ({
            key: `m-${c.author.id}`,
            pinned: false,
            author: c.author,
            mine: c.mine,
            all_seen: c.all_seen,
            items: c.items,
          })),
        ]);
      }
      case 'khawater_can':
        return state.postLimit ? json(route, { message: state.postLimit }, 400) : json(route, null);
      case 'sounds_list':
        return json(route, state.sounds ?? []);
      case 'request_story_media':
        return json(route, `members/${crypto.randomUUID()}.${String(args.p_ext)}`);
      case 'story_create': {
        const story: MockStory = {
          id: crypto.randomUUID(),
          author: { id: m.phone, name: m.name, avatar: '' },
          type: args.p_type === 'video' ? 'video' : 'image',
          url: String(args.p_url),
          caption: typeof args.p_caption === 'string' ? args.p_caption : '',
          seen: true,
          ago: 0,
          viewers: [],
        };
        if (args.p_post !== false) {
          story.postId = `reel-${story.id}`;
          state.posts.unshift({
            id: story.postId,
            author: 'me',
            body: story.caption,
            bg: null,
            mood: null,
            visibility: 'public',
            minutesAgo: 0,
            reactions: {},
            reads: [],
            comments: [],
            // Like the database: the story's size is also the post's picture size.
            image: { url: story.url, w: Number(args.p_w) || 0, h: Number(args.p_h) || 0 },
            reel: { url: story.url, type: story.type, poster: '' },
          });
        }
        state.stories.push(story);
        return json(route, {
          id: story.id,
          url: story.url,
          type: story.type,
          poster: '',
          w: 0,
          h: 0,
          caption: story.caption,
          created_at: new Date().toISOString(),
          expires_at: new Date(Date.now() + 86_400_000).toISOString(),
          seen: true,
          pinned: false,
          post_id: story.postId ?? null,
          views: 0,
        });
      }
      case 'story_seen': {
        const story = state.stories.find((x) => x.id === args.p_story);
        if (story) story.seen = true;
        return json(route, null);
      }
      case 'story_viewers': {
        const story = state.stories.find((x) => x.id === args.p_story);
        if (story?.author.id !== m.phone) return pgError(route, 'الحالة دي مش بتاعتك');
        const people = (story.viewers ?? []).map((name, i) => ({
          id: `viewer-${String(i)}`,
          name,
          avatar: '',
          seen_at: new Date(Date.now() - (i + 1) * 60_000).toISOString(),
        }));
        return json(route, { count: people.length, people });
      }
      case 'story_delete':
        state.stories = state.stories.filter((x) => x.id !== args.p_story);
        return json(route, null);
      case 'story_report': {
        const story = state.stories.find((x) => x.id === args.p_story);
        if (story?.author.id === m.phone) return pgError(route, 'دي حالتك إنت');
        return json(route, null);
      }
      case 'post_share_card':
        return json(route, { image: state.sharePictures[String(args.p_post)] ?? '' });
      case 'post_set_share_image':
        state.sharePictures[String(args.p_post)] = String(args.p_url);
        return json(route, null);
      case 'request_post_photo':
        return json(route, `members/${crypto.randomUUID()}.jpg`);
      case 'advertiser_save_ad':
      case 'advertiser_save_ad_v2':
      case 'advertiser_save_ad_v3': {
        const id = (args.p_id as string | null) ?? crypto.randomUUID();
        const status = state.roles.needs_approval ? 'pending' : 'published';
        state.myAds = [
          {
            id,
            url: String(args.p_url),
            link: String(args.p_link),
            media_type: String(args.p_media_type),
            title: String(args.p_title),
            description: String(args.p_description),
            expires_at: String(args.p_expires_at),
            status,
            review_note: '',
            created_at: new Date().toISOString(),
            views: 0,
            opens: 0,
            ...(fn === 'advertiser_save_ad_v3' ? { poster_url: String(args.p_poster_url) } : {}),
            ...(fn !== 'advertiser_save_ad'
              ? {
                  category_id: (args.p_category_id as string | null) ?? null,
                  governorate: String(args.p_governorate),
                  new_category: String(args.p_new_category),
                }
              : {}),
          },
          ...state.myAds.filter((a) => a.id !== id),
        ];
        return json(route, { id, status });
      }
      case 'advertiser_delete_ad':
        state.myAds = state.myAds.filter((a) => a.id !== args.p_id);
        return json(route, null);
      case 'my_ads':
      case 'my_ads_v2':
      case 'my_follower_count':
        return json(route, 12);
      case 'my_ad_followers':
        return json(route, {
          total: 12,
          new_week: 3,
          by_governorate: [
            { name: 'الفيوم', count: 6 },
            { name: 'القاهرة', count: 3 },
            { name: 'الجيزة', count: 2 },
            { name: 'الإسكندرية', count: 1 },
          ],
          followers: [
            {
              id: 'f1',
              name: 'منى أحمد',
              avatar: '',
              governorate: 'الفيوم',
              since: '2026-12-07T10:00:00Z',
            },
            {
              id: 'f2',
              name: 'محمد اشرف',
              avatar: '',
              governorate: 'القاهرة',
              since: '2026-12-05T10:00:00Z',
            },
            {
              id: 'f3',
              name: 'حبيبه حبيبه',
              avatar: '',
              governorate: 'الفيوم',
              since: '2026-11-20T10:00:00Z',
            },
          ],
        });
      case 'my_ads_v3':
        return json(route, state.myAds);
      case 'request_advertiser':
        state.advertiserRequest = {
          id: 'req-1',
          status: 'pending',
          review_note: '',
          created_at: new Date().toISOString(),
        };
        return json(route, { id: 'req-1', status: 'pending' });
      case 'my_advertiser_request':
        return json(route, state.advertiserRequest);
      case 'my_coupon_buyers':
        return json(route, state.couponBuyers);
      case 'deliver_coupon': {
        const b = state.couponBuyers.find((x) => x.id === args.p_redemption_id);
        if (b) b.used_at = new Date().toISOString();
        return json(route, { id: args.p_redemption_id, used_at: b?.used_at });
      }
      case 'member_submit_reward_v3': {
        const status = state.roles.needs_approval ? 'pending' : 'approved';
        state.myRewards.unshift({
          id: crypto.randomUUID(),
          title: String(args.p_title),
          description: String(args.p_description),
          points: Number(args.p_points),
          min: Number(args.p_min),
          winners: Number(args.p_winners),
          countdown: Number(args.p_countdown),
          codes: String(args.p_codes),
          link: String(args.p_link),
          email: String(args.p_email),
          ad_id: null,
          reward_id: null,
          live_only: args.p_live_only === true,
          locked: false,
          status,
          review_note: '',
          created_at: new Date().toISOString(),
        });
        return json(route, { id: 'rq', status });
      }
      case 'my_reward_requests_v2':
        return json(route, state.myRewards);
      case 'community_stats':
        return json(route, { members: 999, registered: 855, visitors: 1234, online: 7 });
      case 'logout_session':
        return json(route, null);
      case 'delete_my_account': {
        if (args.p_pin !== m.pin) {
          state.failedLogins += 1;
          return json(route, {
            error: `الكود السري غير صحيح (متبقي ${String(5 - state.failedLogins)} محاولات)`,
          });
        }
        state.accountDeleted = true;
        return json(route, { ok: true });
      }
      default:
        return pgError(route, `unmocked rpc ${fn}`);
    }
  });
  return state;
}

/** Starts the app already signed in (as a returning member). */
export async function signedIn(
  page: Page,
  state: MockState,
  opts: { consent?: boolean; tree?: unknown[]; looks?: boolean } = {},
) {
  const m = state.member;
  await page.addInitScript(
    ({ account, consent, tree, looks }) => {
      // The weekly strips (look, typeface) had their turn yesterday: the day's line is on top.
      const before = new Date(Date.now() - 86_400_000).toLocaleDateString('en-CA', {
        timeZone: 'Africa/Cairo',
      });
      if (!looks)
        localStorage.setItem('fw_look_strips', JSON.stringify({ theme: before, font: before }));
      localStorage.setItem('CapacitorStorage.fw_session_v1', JSON.stringify(account));
      if (consent) {
        localStorage.setItem(
          'CapacitorStorage.fw_contacts_consent_v1',
          JSON.stringify({ value: 'accepted', at: Date.now() }),
        );
      }
      if (tree)
        localStorage.setItem(`CapacitorStorage.fw_tree_v1:${account.phone}`, JSON.stringify(tree));
    },
    {
      account: {
        token: TOKEN,
        name: m.name,
        phone: m.phone,
        points: m.points,
        invitedBy: null,
        avatar: m.avatar ?? '',
        governorate: m.governorate,
        registeredAt: null,
      },
      consent: opts.consent ?? true,
      tree: opts.tree ?? null,
      looks: opts.looks ?? false,
    },
  );
}

/** Records WhatsApp links the app opens instead of leaving the page. */
export async function catchWhatsApp(page: Page): Promise<string[]> {
  const opened: string[] = [];
  const handler = (route: Route) => {
    opened.push(route.request().url());
    return route.fulfill({ status: 200, body: 'ok' });
  };
  await page.context().route('https://wa.me/**', handler);
  await page.context().route('https://api.whatsapp.com/**', handler);
  return opened;
}

export const waText = (url: string) => new URL(url).searchParams.get('text') ?? '';
