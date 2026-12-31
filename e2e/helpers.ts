import AxeBuilder from '@axe-core/playwright';
import { expect, type Page, type TestInfo } from '@playwright/test';

/** Full-page for plain pages; viewport-only when a sheet is open (fixed layers don't stitch). */
export async function snap(page: Page, info: TestInfo, name: string, fullPage = true) {
  const path = `e2e-artifacts/${info.project.name}/${name}.png`;
  await page.screenshot({ path, fullPage, animations: 'disabled' });
  await info.attach(name, { path, contentType: 'image/png' });
}

const describe = (violations: { id: string; nodes: { target: unknown[] }[] }[]) =>
  violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`);

/**
 * WCAG 2.1 AA with axe. The WhatsApp-green controls (white on #25D366, the owner's brand
 * choice) are left out of the colour-contrast rule only; every other rule still covers them.
 */
export async function expectAccessible(page: Page) {
  const tags = ['wcag2a', 'wcag2aa', 'wcag21aa'];
  const all = await new AxeBuilder({ page })
    .withTags(tags)
    .disableRules(['color-contrast'])
    .analyze();
  const contrast = await new AxeBuilder({ page })
    .withRules(['color-contrast'])
    .exclude('[data-brand-green]')
    .analyze();
  expect([...describe(all.violations), ...describe(contrast.violations)]).toEqual([]);
}

export async function expectNoHorizontalScroll(page: Page) {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
}
