import { expect, it, vi } from 'vitest';
import { sharedLive } from './[id]';

const ID = '3f2504e0-4f89-11d3-9a0c-0305e82c3301';
const ENV = { SUPABASE_URL: 'https://db.example', SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_x' };
const db = (body: unknown) =>
  vi.fn<typeof fetch>(() => Promise.resolve(new Response(JSON.stringify(body))));
const page = async (id: string, body: unknown) =>
  (
    await sharedLive(new Request(`https://rontab.com/l/${id}?r=gqq2xa&v=2`), ENV, id, db(body))
  ).text();

it('a shared broadcast shows who is live and opens it with the referral', async () => {
  const card = {
    id: ID,
    name: 'متجر النور',
    title: 'عروض <3',
    image: 'https://m/a.jpg',
    live: true,
  };
  const html = await page(ID, card);
  expect(html).toContain('og:title" content="🔴 متجر النور على الهوا دلوقتي على فيد واستفيد"');
  expect(html).toContain('og:description" content="عروض &#60;3"');
  expect(html).toContain('og:image" content="https://m/a.jpg"');
  expect(html).toContain(`location.replace("https://rontab.com/?r=gqq2xa&v=2#/live/${ID}")`);
  expect(await page(ID, { ...card, live: false })).toContain('بث متجر النور على فيد واستفيد خلص');
});

it('unknown or a bad id: the site picture, and nothing from the address in the page', async () => {
  expect(await page(ID, null)).toContain('https://rontab.com/og-image-v3.jpg');
  const bad = await sharedLive(new Request('https://rontab.com/l/x'), ENV, '"><script>', db(null));
  const html = await bad.text();
  expect(html).toContain('#/khawater');
  expect(html).not.toContain('"><script>');
});
