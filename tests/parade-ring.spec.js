import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { PARADE_RING, openParadeRing } from './support/parade-ring.js';

// The Paddock's Parade Ring, as on its Vercel prototype
// (https://saturday-racing-parade-ring.vercel.app/), fed by the recording
// in fixtures/parade-ring-live.json.
const RECORDING = JSON.parse(readFileSync(join(__dirname, '..', 'fixtures', 'parade-ring-live.json'), 'utf8'));
const API = '/sr/paddock/api/parade-ring/';
const LOGIN = 'https://saturday-racing.com/members/login/?next=/paddock/parade-ring/';
const recordedIds = (query) => RECORDING.conversations[query].threads.map((thread) => `t${thread.id}`);
const shownIds = (page) => page.locator('[data-feed] .pr-post').evaluateAll((posts) => posts.map((post) => post.id));
const asks = (page, query) => page.waitForRequest((request) => request.url().endsWith(`${API}${query}`));

test.describe('The Parade Ring', () => {
  test.describe('without JavaScript', () => {
    test.use({ javaScriptEnabled: false });

    test('reads from the page itself: the conversations, Racing today and the members', async ({ page }) => {
      await page.goto(PARADE_RING);
      await expect(page.locator('[data-feed] .pr-post')).toHaveCount(4);
      await expect(page.locator('.pr-meet')).toHaveCount(3);
      await expect(page.locator('[data-faces] .pr-member')).toHaveCount(3);
      await expect(page.locator('[data-live-text]')).toHaveText('4 conversations · 3 members');
    });
  });

  test('paints the live answer, with the next race off and its countdown', async ({ page }) => {
    await openParadeRing(page);
    await expect(page.locator('[data-fresh]')).toHaveText(/^Live from saturday-racing\.com/);
    await expect(page.locator('[data-live-text]')).toHaveText('4 conversations · 3 members');
    await expect(page.locator('[data-off-pill] [data-off-text]')).toHaveText('Next off 14:50 Southwell');
    await expect(page.locator('[data-off-pill] [data-off-in]')).toHaveText('· in 5 min');
    expect(await shownIds(page)).toEqual(recordedIds(''));
  });

  test('a topic asks for its conversations and shows what comes back', async ({ page }) => {
    await openParadeRing(page);
    const asked = asks(page, '?topic=tips');
    await page.locator('.pr-chip[data-topic="tips"]').click();
    await asked;
    await expect.poll(() => shownIds(page)).toEqual(recordedIds('topic=tips'));
    await expect(page.locator('.pr-chip[data-topic="tips"]')).toHaveAttribute('aria-pressed', 'true');
  });

  test('the sort asks for its order', async ({ page }) => {
    await openParadeRing(page);
    const asked = asks(page, '?sort=replies');
    await page.locator('[data-sort]').selectOption('replies');
    await asked;
    await expect.poll(() => shownIds(page)).toEqual(recordedIds('sort=replies'));
  });

  test('a search asks for what matches and lists it', async ({ page }) => {
    await openParadeRing(page);
    await page.locator('button[data-act="search"]').click();
    const asked = asks(page, '?q=winners');
    await page.locator('#pr-q').fill('winners');
    await page.locator('#pr-q').press('Enter');
    await asked;
    await expect.poll(() => shownIds(page)).toEqual(['t9']);
  });

  test('what only members can do offers the site’s sign in', async ({ page }) => {
    await openParadeRing(page);
    await page.locator('[data-feed] [data-act="like"]').first().click();
    const toast = page.locator('.pr-toast');
    await expect(toast).toBeVisible();
    await expect(toast.locator('[data-toast-text]')).toHaveText(/^Sign in to /);
    await expect(toast.locator('[data-toast-link]')).toHaveAttribute('href', LOGIN);
  });

  test('on phones and small tablets the New button is there from the top', async ({ page }) => {
    test.skip(page.viewportSize().width > 899, 'wider windows start the left column with New Conversation');
    await openParadeRing(page);
    const fab = page.locator('.pr-fab');
    await expect(fab).toBeInViewport();
    await expect(fab).toHaveAccessibleName('New conversation');
    await expect(fab).toHaveText(/New/);
  });

  test('members are shown by their initials on their own colour; no member is given a picture', async ({ page }) => {
    await openParadeRing(page);
    await expect(page.locator('img.pr-av, .pr-face--photo')).toHaveCount(0);
    const first = page.locator('#t639 .pr-av');
    await expect(first).toHaveText('GA');
    await expect(first).toHaveAttribute('style', '--av: #1a3a6b');
  });

  test('the bar at the foot of the feed opens the New conversation picker: every post needs a home', async ({ page }) => {
    await openParadeRing(page);
    await expect(page.locator('textarea')).toHaveCount(0);
    await page.locator('.pr-compose').click();
    await expect(page.locator('#pr-new')).toBeVisible();
    await expect(page.locator('#pr-new .pr-choice')).toHaveCount(3);
  });

  test('Horses & Trainers goes to the Form Room, not a staff-only page', async ({ page }) => {
    await page.goto(PARADE_RING);
    await expect(page.locator('.pr-channels a', { hasText: 'Horses & Trainers' })).toHaveAttribute('href', 'https://saturday-racing.com/paddock/form-room/');
  });

  test('nothing runs off the side of the window', async ({ page }) => {
    await openParadeRing(page);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  });
});
