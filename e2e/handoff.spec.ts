import { expect, test } from '@playwright/test';
import { defaultState, mockApi, TOKEN } from './mockApi';

const encode = (o: unknown) =>
  Buffer.from(JSON.stringify(o), 'utf8').toString('base64').replace(/\+/g, '-').replace(/\//g, '_');

test('a member arriving from the old address stays signed in, and the fragment is removed', async ({
  page,
}) => {
  const state = defaultState();
  await mockApi(page, state);
  const session = {
    token: TOKEN,
    name: 'منى علي',
    phone: '01012345678',
    points: 12,
    invitedBy: null,
    avatar: 'data:image/jpeg;base64,/9j/4AAQ',
    governorate: 'الجيزة',
    registeredAt: null,
  };
  await page.goto(
    `/?r=gqq2xa&v=2#fw-handoff=${encode({ 'CapacitorStorage.fw_session_v1': JSON.stringify(session) })}`,
  );
  await expect(page.getByText('أهلاً منى، رصيدك')).toBeVisible();
  expect(page.url()).not.toContain('fw-handoff');
  expect(new URL(page.url()).search).toBe('?r=gqq2xa&v=2');
});
