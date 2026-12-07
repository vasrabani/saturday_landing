import { test, expect } from '@playwright/test';
import { openChannel } from './support/tipping-ring.js';

// The racing rail: today's racing in the Paddock's rail, drawn by the
// Django template paddock/_racing_rail.html (on the race channel page,
// paddock/c/thurles-2026-12-03-1130/) and run by
// static/paddock/js/racing-rail.js, with static/paddock/css/racing-rail.css.
// The page is opened half an hour before the 11:30 at Thurles.

// Below 860px the rail is a drawer the menu button opens.
async function showRail(page) {
  const menu = page.locator('[data-act="rail"][aria-controls="pd-rail"]').first();
  if (await menu.isVisible()) {
    await menu.click();
    await expect(page.locator('body')).toHaveClass(/is-rail-open/);
  }
  const rr = page.locator('[data-racing-rail]');
  await rr.scrollIntoViewIfNeeded();
  return rr;
}

test.describe('The racing rail', () => {
  test('next off: the next race, its countdown, its tips and the two after it', async ({ page }) => {
    await openChannel(page);
    const rr = await showRail(page);
    const next = rr.locator('.rr-next');
    await expect(next.locator('.rr-next__in')).toHaveText('in 30 min');
    await expect(next.locator('.rr-next__title')).toHaveText('11:30 Thurles');
    await expect(next.locator('.rr-next__name')).toHaveText('Beginners Steeplechase · 3 tips');
    await expect(next.locator('.rr-next__name')).toHaveAttribute('title', 'Thurles Racecourse Beginners Steeplechase');
    await expect(next.locator('.rr-chip')).toHaveText(['11:48 Market Rasen', '12:05 Thurles']);
  });

  test('every meeting is a pill; the race page shows its own meeting, one line a race', async ({ page }) => {
    await openChannel(page);
    const rr = await showRail(page);
    await expect(rr.locator('.rr-pill')).toHaveCount(6);
    const on = rr.locator('.rr-pill[aria-selected="true"]');
    await expect(on).toHaveCount(1);
    await expect(on).toContainText('Thurles');
    await expect(on).toHaveAttribute('data-current', '');
    const races = rr.locator('.rr-races:not([hidden]) .rr-race');
    await expect(races).toHaveCount(8);
    await expect(rr.locator('.rr-races:not([hidden])')).toHaveCount(1);
    const here = rr.locator('.rr-race.is-current');
    await expect(here).toHaveAttribute('aria-current', 'page');
    await expect(here.locator('.rr-race__time')).toHaveText('11:30');
    for (const box of await races.evaluateAll(rows => rows.map(r => r.getBoundingClientRect().height))) {
      expect(box).toBeLessThan(48);                  // no race name runs onto a second line
    }
  });

  test('race names lose the sponsor and the website; the full name is kept for a hover', async ({ page }) => {
    await openChannel(page);
    const rr = await showRail(page);
    const row = rr.locator('.rr-race', { hasText: '15:00' });
    await expect(row.locator('.rr-race__name')).toHaveText('Maiden Hurdle');
    await expect(row).toHaveAttribute('title', 'www.thurlesraces.ie Maiden Hurdle');
    await expect(rr.locator('.rr-race', { hasText: '13:50' }).locator('.rr-race__name')).toHaveText('Rated Novice Hurdle');
  });

  test('a pill shows its meeting, the arrow keys move along them, and the choice is kept for the day', async ({ page }) => {
    await openChannel(page);
    const rr = await showRail(page);
    const rasen = rr.locator('.rr-pill', { hasText: 'Market Rasen' });
    await rasen.click();
    await expect(rasen).toHaveAttribute('aria-selected', 'true');
    await expect(rr.locator('.rr-races:not([hidden])')).toHaveAttribute('data-meeting', 'market-rasen');
    await rasen.press('ArrowRight');
    const third = rr.locator('.rr-pill').nth(2);
    await expect(third).toHaveAttribute('aria-selected', 'true');
    await expect(third).toBeFocused();
    const kept = await page.evaluate(() => JSON.parse(localStorage.getItem('rr:meeting')));
    expect(kept.key).toBe(await third.getAttribute('data-meeting'));
    // A race page always opens on its own meeting.
    await page.reload();
    await page.locator('.pp-hero').waitFor();
    await expect((await showRail(page)).locator('.rr-pill[aria-selected="true"]')).toContainText('Thurles');
  });

  test('the rail’s search finds races in every meeting, and says when none match', async ({ page }) => {
    await openChannel(page);
    const rr = await showRail(page);
    const search = page.locator('[data-rail-filter]');
    await search.fill('maiden hurdle');
    await expect(rr).toHaveClass(/is-filtering/);
    const found = rr.locator('.rr-races:not([hidden]) li:not([hidden])');
    expect(await found.count()).toBeGreaterThan(1);
    expect(await rr.locator('.rr-races:not([hidden])').count()).toBeGreaterThan(1);
    for (const text of await found.allTextContents()) expect(text.toLowerCase()).toContain('maiden hurdle');
    await search.fill('no such race');
    await expect(rr.locator('.rr-none')).toBeVisible();
    await search.fill('');
    await expect(rr).not.toHaveClass(/is-filtering/);
    await expect(rr.locator('.rr-races:not([hidden])')).toHaveCount(1);
    await expect(rr.locator('.rr-races:not([hidden]) .rr-race')).toHaveCount(8);
  });

  test('the hero lists the meeting’s races from the rail, the race named short', async ({ page }) => {
    await openChannel(page);
    const times = page.locator('.pp-times a');
    await expect(times).toHaveCount(8);
    await expect(page.locator('.pp-times a.is-current')).toHaveText('11:30Beginners Chase');
  });

  test('nothing runs off the side of the window', async ({ page }) => {
    await openChannel(page);
    await showRail(page);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  });
});
