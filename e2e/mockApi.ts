import type { Page, Route } from '@playwright/test';

export const API = 'https://supabase.e2e.test';
export const TOKEN = 'e'.repeat(64);

export interface MockMember {
  name: string;
  phone: string;
  pin: string;
  points: number;
  governorate: string;
}

export interface MockState {
  member: MockMember;
  failedLogins: number;
  tree: { name: string; phone: string; registered: boolean; at: string }[];
  calls: { fn: string; args: Record<string, unknown>; token: string | null }[];
}

export function defaultState(): MockState {
  return {
    member: {
      name: 'منى علي',
      phone: '01012345678',
      pin: '1234',
      points: 12,
      governorate: 'الجيزة',
    },
    failedLogins: 0,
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
    avatar: '',
    governorate: m.governorate,
    registered_at: '2026-11-01T10:00:00Z',
  };
}

/** Mocks the Supabase REST API with the same contract as the real RPCs. */
export async function mockApi(page: Page, state: MockState = defaultState()): Promise<MockState> {
  await page.route(`${API}/**`, async (route) => {
    const req = route.request();
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS });
    const url = new URL(req.url());
    if (url.pathname === '/rest/v1/settings') {
      return json(route, [
        { key: 'admin_phone', value: '447440454592' },
        { key: 'public_url', value: '' },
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
      case 'get_my_points':
        if (!authed) return pgError(route, 'انتهت الجلسة، سجّل الدخول مرة أخرى', '28000');
        return json(route, m.points);
      case 'my_tree':
        if (!authed) return pgError(route, 'انتهت الجلسة، سجّل الدخول مرة أخرى', '28000');
        return json(route, state.tree);
      case 'logout_session':
        return json(route, null);
      default:
        return pgError(route, `unmocked rpc ${fn}`);
    }
  });
  return state;
}

/** Starts the app already signed in (as a returning member). */
export async function signedIn(page: Page, state: MockState) {
  const m = state.member;
  await page.addInitScript(
    (account) => {
      localStorage.setItem('CapacitorStorage.fw_session_v1', JSON.stringify(account));
    },
    {
      token: TOKEN,
      name: m.name,
      phone: m.phone,
      points: m.points,
      invitedBy: null,
      avatar: '',
      governorate: m.governorate,
      registeredAt: null,
    },
  );
}
