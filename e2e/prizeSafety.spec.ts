import { expect, test } from '@playwright/test';
import { expectAccessible, expectNoHorizontalScroll, snap } from './helpers';
import { adminSignedIn, mockAdmin } from './mockAdmin';
import { defaultState, mockApi, PHOTO, signedIn, type MockState } from './mockApi';
import type { Page } from '@playwright/test';

const ROUND = 'bbbbbbbb-0000-4000-8000-000000000003';
const cash = (over: Record<string, unknown> = {}) => ({
  round_id: ROUND,
  title: 'سحب على ٥٠٠ جنيه',
  drawn_at: new Date().toISOString(),
  status: 'none',
  method: '',
  tail: '',
  reason: '',
  at: new Date().toISOString(),
  ...over,
});

async function open(page: Page, path: string, tweak: (s: MockState) => void) {
  const state = defaultState();
  state.member.avatar = PHOTO;
  tweak(state);
  await mockApi(page, state);
  await signedIn(page, state);
  await page.addInitScript((r) => {
    localStorage.setItem(`fw_draw_seen_${r}`, '1');
  }, ROUND);
  await page.goto(path);
  return state;
}

test('«جايزة واحدة لكل شخص» is agreed to once before a draw', async ({ page }, info) => {
  const state = await open(page, '/#/rewards', (s) => {
    s.drawRule = false;
    for (const d of s.draws) Object.assign(d, { cash: true });
  });
  await page.getByRole('button', { name: 'انضم للسحب' }).click();
  const sheet = page.getByRole('dialog');
  await expect(sheet).toContainText('جايزة واحدة لكل شخص');
  await expect(sheet).toContainText('الجايزة بتتحوّل على رقم باسم الفايز.');
  const join = sheet.getByRole('button', { name: 'انضم', exact: true });
  await expect(join).toBeDisabled();
  await sheet.getByRole('checkbox', { name: 'فاهم، وداخل بحساب واحد بس' }).check();
  await snap(page, info, '110-draw-rule', false);
  await expectAccessible(page);
  await join.click();
  await expect(page.getByText('انضميت للسحب ✓ بالتوفيق!')).toBeVisible();
  expect(state.drawRule).toBe(true);
});

test('the winner writes where the money goes, then follows it', async ({ page }, info) => {
  const state = await open(page, '/#/rewards', (s) => {
    s.cashPrizes = [cash()];
  });
  await page.getByRole('list', { name: 'جوايزي' }).getByRole('button').click();
  const sheet = page.getByRole('dialog');
  await sheet.getByLabel('اسمك زي ما هو في إنستاباي').fill('منى علي حسن');
  const number = sheet.getByLabel('رقم أو عنوان إنستاباي');
  await number.fill('123');
  const send = sheet.getByRole('button', { name: 'ابعت بيانات الاستلام' });
  await expect(send).toBeDisabled();
  await sheet.getByRole('checkbox', { name: 'الرقم ده باسمي أنا' }).check();
  await send.click();
  await expect(sheet.getByRole('alert')).toContainText('اكتب رقم إنستاباي');
  await number.fill('01012345678');
  await snap(page, info, '111-prize-form', false);
  await expectNoHorizontalScroll(page);
  await expectAccessible(page);
  await send.click();
  await expect(sheet.getByRole('status')).toContainText('بياناتك وصلت');
  await expect(send).toHaveCount(0);
  expect(state.cashPrizes?.[0]?.tail).toBe('5678');
});

test('a held, a paid and a rejected prize say so, without accusing', async ({ page }, info) => {
  await open(page, '/#/rewards', (s) => {
    s.cashPrizes = [
      cash({ status: 'review', method: 'instapay', tail: '1234' }),
      cash({ round_id: 'r-paid', title: 'سحب الخميس', status: 'paid' }),
      cash({ round_id: 'r-no', title: 'سحب الجمعة', status: 'rejected', reason: 'الفايز مابيردش' }),
    ];
  });
  const mine = page.getByRole('list', { name: 'جوايزي' });
  await expect(mine.getByRole('listitem')).toHaveCount(3);
  await expect(mine).toContainText('جايزتك بتتراجع');
  await snap(page, info, '112-my-prizes', false);
  await mine.getByRole('button', { name: /سحب الجمعة/ }).click();
  const sheet = page.getByRole('dialog', { name: 'سحب الجمعة' });
  await expect(sheet.getByRole('status')).toContainText('السبب: الفايز مابيردش');
  await expect(sheet.getByRole('link', { name: 'واتساب' })).toBeVisible();
  await expectAccessible(page);
});

test('the admin reviews a held prize, rejects it and draws a substitute', async ({
  page,
}, info) => {
  const state = defaultState();
  await mockApi(page, state);
  const admin = await mockAdmin(page);
  const base = {
    round_id: 'rr',
    title: 'سحب على ٥٠٠ جنيه',
    drawn_at: new Date().toISOString(),
    governorate: 'أسيوط',
    registered_at: '2026-12-10T10:00:00Z',
    method: 'instapay',
    account: '01055551234',
    full_name: 'محمود السيد علي',
    reason: '',
    passed: false,
    replaced: false,
    links: [],
  };
  admin.prizes = [
    {
      ...base,
      rank: 1,
      name: 'محمود السيد',
      phone: '01000000111',
      status: 'review',
      links: [
        {
          phone: '01000000222',
          name: 'Hoda M',
          governorate: 'القاهرة',
          registered_at: '2027-01-01T10:00:00Z',
          score: 6,
          why: [
            { kind: 'same_account', weight: 3 },
            { kind: 'opened_link', weight: 2 },
            { kind: 'same_network', weight: 1 },
          ],
        },
      ],
    },
    { ...base, rank: 2, name: 'كريم حسن', phone: '01000000333', status: 'ready' },
  ];
  await signedIn(page, state);
  await adminSignedIn(page);
  await page.goto('/#/admin/prizes');
  const row = (name: string) => page.getByRole('listitem', { name });
  await expect(row('محمود السيد')).toContainText('نفس رقم التحويل على حساب تاني');
  await expect(row('محمود السيد').getByRole('button', { name: 'اتحوّلت ✓' })).toHaveCount(0);
  await snap(page, info, '113-admin-prizes', false);
  await expectNoHorizontalScroll(page);
  await expectAccessible(page);

  await row('محمود السيد').getByRole('button', { name: 'راجع' }).click();
  const review = page.getByRole('dialog', { name: 'جايزة محمود السيد' });
  await expect(review).toContainText('Hoda M');
  await expect(review).toContainText('نفس الشبكة');
  await snap(page, info, '114-admin-prize-review', false);
  await expectAccessible(page);
  await review.getByRole('button', { name: 'ارفض بسبب' }).click();
  const no = page.getByRole('dialog', { name: 'ترفض جايزة محمود السيد؟' });
  await no.getByRole('button', { name: 'أكتر من حساب لنفس الشخص' }).click();
  await no.getByRole('button', { name: 'ارفض بسبب' }).click();
  await row('محمود السيد')
    .getByRole('button', { name: /اسحب فايز بديل/ })
    .click();
  await page
    .getByRole('dialog', { name: 'تسحب فايز بديل؟' })
    .getByRole('button', { name: /اسحب فايز بديل/ })
    .click();
  await expect(page.getByText(/الفايز الجديد: نور سمير/)).toBeVisible();

  await page.getByRole('button', { name: /^جاهز/ }).click();
  await row('كريم حسن').getByRole('button', { name: 'اتحوّلت ✓' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'اتحوّلت ✓' }).click();
  await expect.poll(() => admin.prizes?.find((p) => p.name === 'كريم حسن')?.status).toBe('paid');
});
