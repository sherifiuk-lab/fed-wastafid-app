import { expect, test } from '@playwright/test';
import { mockApi } from './mockApi';

// Automated browsers skip the intro; this flag (src/features/intro/Intro.tsx) shows it.
const showIntro = () => {
  sessionStorage.setItem('fw_intro_test', '1');
};

test('the launch intro plays, then hands over to the app', async ({ page }, info) => {
  await mockApi(page);
  await page.addInitScript(showIntro);
  await page.goto('/');
  const intro = page.getByTestId('intro');
  await expect(intro).toBeVisible();
  await expect(intro.getByText('فيد واستفيد')).toBeAttached();
  for (const [at, wait] of [
    [300, 300],
    [1300, 1000],
    [2300, 1000],
  ] as const) {
    await page.waitForTimeout(wait);
    await page.screenshot({
      path: `e2e-artifacts/${info.project.name}/00-intro-${String(at)}ms.png`,
    });
  }
  await expect(intro).toBeHidden({ timeout: 4_000 });
  // A first-time visitor then lands on the app, which asks them to join.
  await expect(page.getByRole('dialog')).toBeVisible();
});

test('tapping skips the intro', async ({ page }) => {
  await mockApi(page);
  await page.addInitScript(showIntro);
  await page.goto('/');
  const intro = page.getByTestId('intro');
  await expect(intro).toBeVisible();
  // A plain tap on the screen (the artwork is still moving, so no element-stability wait).
  await page.mouse.click(40, 40);
  await expect(intro).toBeHidden({ timeout: 800 });
});
