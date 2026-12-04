import { test, expect } from '@playwright/test';

// The Tipping Ring's race channel in its premium dress
// (paddock/c/thurles-2026-12-03-1130/), as on
// https://paddock-tipping-ring.vercel.app/paddock/c/thurles-2026-12-03-1130/:
// the live page of 3 December 2026 with static/paddock/css/paddock_premium.css
// and the script at the foot of the page, which rebuilds the page's own data
// as a hero, a racecard and the race chat. The clock is pinned half an hour
// before the off.
const CHANNEL = '/paddock/c/thurles-2026-12-03-1130/';
const BEFORE_THE_OFF = new Date('2026-12-03T11:00:00+00:00');

async function openChannel(page) {
  await page.clock.setFixedTime(BEFORE_THE_OFF);
  await page.goto(CHANNEL);
  await page.locator('.pp-hero').waitFor();
}

test.describe('The Tipping Ring channel, premium', () => {
  test('the race leads as a hero: the course, the off and the countdown to it', async ({ page }) => {
    await openChannel(page);
    const hero = page.locator('.pp-hero');
    await expect(hero).toBeVisible();
    await expect(hero).toContainText('Thurles');
    await expect(hero).toContainText('11:30');
    await expect(hero).toContainText('30:00');
  });

  test('the field is the page’s own eleven runners', async ({ page }) => {
    await openChannel(page);
    await expect(page.locator('.pd-runner')).toHaveCount(11);
  });

  test('the race chat comes with the field, the site’s chat client under it', async ({ page }) => {
    await openChannel(page);
    await expect(page.locator('.pp-chat__head')).toBeVisible();
    await expect(page.locator('.pp-chat__head')).toContainText(/race chat/i);
    await expect(page.locator('#pd-stream')).toBeAttached();
  });

  test('nothing runs off the side of the window', async ({ page }) => {
    // The live site's top bar (static/paddock/live/paddock.css) runs its Sign in
    // 59px past a 1024px window, on the live page and the Vercel one alike; the
    // page is copied exactly, so it does here too, until the top bar is fixed.
    test.fail(page.viewportSize().width === 1024, 'Known issue on the live site: the top bar’s Sign in runs 59px past a 1024px window');
    await openChannel(page);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  });
});
