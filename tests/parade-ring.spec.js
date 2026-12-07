import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { PARADE_RING, PARADE_RING_TIME, READY, openParadeRing, openParadeRingMember, openView } from './support/parade-ring.js';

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
      await page.goto(PARADE_RING, READY);
      await expect(page.locator('[data-feed] .pr-post')).toHaveCount(4);
      await expect(page.locator('.pr-today .rr-pill')).toHaveCount(3);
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

  test('Racing Today is the Paddock’s racing rail: its meetings switch, its links go to the live site', async ({ page }) => {
    await openParadeRing(page);
    const rail = page.locator('.pr-today [data-racing-rail]');
    await expect(rail.locator('.rr-next__title')).toHaveText('14:50 Southwell');
    await expect(rail.locator('.rr-next__in')).toHaveText('in 5 min');
    await rail.locator('.rr-pill', { hasText: 'Clonmel' }).click();
    const clonmel = rail.locator('.rr-races[data-meeting="clonmel"]');
    await expect(clonmel).toBeVisible();
    await expect(rail.locator('.rr-races[data-meeting="southwell"]')).toBeHidden();
    expect(await clonmel.locator('a').first().getAttribute('href')).toMatch(/^https:\/\/saturday-racing\.com\/paddock\/race\/\d+\/$/);
  });

  test('a click anywhere on a conversation’s card opens the conversation; its buttons stay its own', async ({ page }) => {
    await openParadeRing(page);
    const card = page.locator('[data-feed] .pr-post').first();
    const url = new URL(await card.getAttribute('data-url'), page.url()).href;
    expect(url).toMatch(/\/paddock\//);
    await card.locator('.pr-like').click();                 // a button does its own thing
    await expect(page.locator('.pr-toast')).toBeVisible();
    expect(page.url()).toContain('/paddock/parade-ring/');
    const opened = page.waitForRequest((request) => request.url() === url && request.isNavigationRequest());
    await card.locator('.pr-post__text').click();
    await opened;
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
    await page.goto(PARADE_RING, READY);
    await expect(page.locator('.pr-channels a', { hasText: 'Horses & Trainers' })).toHaveAttribute('href', 'https://saturday-racing.com/paddock/form-room/');
  });

  test('nothing runs off the side of the window', async ({ page }) => {
    await openParadeRing(page);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  });

  test('Unanswered is for everyone: the threads nobody has replied to', async ({ page }) => {
    await openParadeRing(page);
    const asked = asks(page, '?show=unanswered');
    await openView(page, 'unanswered');
    await asked;
    await expect.poll(() => shownIds(page)).toEqual(['t9']);
    await expect(page.locator('.pr-view[data-show="unanswered"]')).toHaveAttribute('aria-current', 'true');
  });

  test('a member’s own views offer the site’s sign in', async ({ page }) => {
    await openParadeRing(page);
    await openView(page, 'saved');
    await expect(page.locator('.pr-toast [data-toast-text]')).toHaveText('Sign in to see your saved conversations.');
    await expect(page.locator('.pr-view[data-show=""]')).toHaveAttribute('aria-current', 'true');
  });

  test('the address follows the view: a view’s address opens it, and Back goes to the view before', async ({ page }) => {
    await openParadeRing(page);
    await page.locator('.pr-chip[data-topic="tips"]').click();
    await expect(page).toHaveURL(/\?topic=tips$/);
    await expect(page).toHaveTitle(/^Tips · /);
    await page.locator('[data-sort]').selectOption('replies');
    await expect(page).toHaveURL(/\?topic=tips&sort=replies$/);
    await page.goBack();
    await expect(page).toHaveURL(/\?topic=tips$/);
    await expect(page.locator('[data-sort]')).toHaveValue('active');
    await expect.poll(() => shownIds(page)).toEqual(recordedIds('topic=tips'));
    await page.goBack();
    await expect(page.locator('.pr-chip[data-topic="tips"]')).not.toHaveAttribute('aria-pressed', 'true');
    // Opened from its address, the view is there from the start.
    await page.goto(`${PARADE_RING}?topic=tips`, READY);
    await expect(page.locator('.pr-chip[data-topic="tips"]')).toHaveAttribute('aria-pressed', 'true');
    await expect.poll(() => shownIds(page)).toEqual(recordedIds('topic=tips'));
  });

  test('a member’s view in the address offers sign in, and the address drops it', async ({ page }) => {
    await page.clock.setFixedTime(PARADE_RING_TIME);
    await page.goto(`${PARADE_RING}?show=saved`, READY);
    await expect(page.locator('.pr-toast [data-toast-text]')).toHaveText('Sign in to see your saved conversations.');
    await expect(page).toHaveURL(new RegExp(`${PARADE_RING}$`));
  });

  test('the quieter conversations the list leaves out are counted, and Include older brings them in', async ({ page }) => {
    // The live API says how many it left out (hidden_older); the recording has none, so this answer adds two.
    await page.route(`**${API}*`, async (route) => {
      const older = new URL(route.request().url()).searchParams.has('older');
      await route.fulfill({ json: { ...RECORDING.conversations[''], hidden_older: older ? 0 : 2 } });
    });
    await openParadeRing(page);
    const row = page.locator('[data-older]');
    await expect(row).toBeVisible();
    await expect(row).toContainText('2 quieter conversations with nothing new in 30 days.');
    const asked = asks(page, '?older=1');
    await row.getByRole('button', { name: 'Include older' }).click();
    await asked;
    await expect(row).toBeHidden();
    await expect(page.locator('[data-count]')).toContainText('older included');
  });

  test('How tips settle is a Paddock channel link, as on the live site', async ({ page }) => {
    await page.goto(PARADE_RING, READY);
    await expect(page.locator('.pr-channels a', { hasText: 'How tips settle' })).toHaveAttribute('href', 'https://saturday-racing.com/paddock/how-tips-settle/');
  });
});

// Signed in, as the made-up member RaceReader: the same page with the
// member in its boot data, and the API's answers decorated for them.
test.describe('The Parade Ring, signed in', () => {
  const MEMBER_API = '/sr/member/paddock/api/';

  test('the member page is built from the Parade Ring page as it stands', async () => {
    const { buildMemberPage } = await import('../tools/build-parade-member.mjs');
    const root = join(__dirname, '..', 'paddock', 'parade-ring');
    const built = buildMemberPage(readFileSync(join(root, 'index.html'), 'utf8'));
    expect(readFileSync(join(root, 'member', 'index.html'), 'utf8').replace(/\r\n/g, '\n'),
      'run node tools/build-parade-member.mjs').toBe(built.replace(/\r\n/g, '\n'));
  });

  test('the member’s initials take Sign in’s place, and their views show what’s new', async ({ page }) => {
    await openParadeRingMember(page);
    await expect(page.locator('.pr-signin')).toHaveText(/RaceReader, your profile/);
    await expect(page.locator('.pr-signin')).toHaveAttribute('href', 'https://saturday-racing.com/cubs/racereader/');
    await expect(page.locator('.pr-view[data-show="mentions"] .pr-n--new')).toHaveText('1 with something new');
    await expect(page.locator('.pr-view[data-show="mine"]')).toHaveAttribute('href', '?show=mine');
    await expect(page.locator('#t639 .pr-newn')).toHaveText('2 new since you last looked');
    await expect(page.locator('#t639 [data-act="save"]')).toHaveAttribute('aria-pressed', 'true');
  });

  test('Save posts to the conversation, with the site’s token, and says what happened', async ({ page }) => {
    await openParadeRingMember(page);
    const sent = page.waitForRequest((request) => request.method() === 'POST' && request.url().endsWith(`${MEMBER_API}c/wolverhampton-aw-2026-11-24-1800/save/`));
    await page.locator('#t639 [data-act="save"]').click();
    const request = await sent;
    expect(request.postDataJSON()).toEqual({ on: false });
    expect(request.headers()['x-csrftoken']).toBe('sandbox-member-preview');
    await expect(page.locator('#t639 [data-act="save"]')).toHaveAttribute('aria-pressed', 'false');
    await expect(page.locator('.pr-toast [data-toast-text]')).toHaveText('Removed from Saved.');
    await openView(page, 'saved');
    await expect(page.locator('[data-empty-title]')).toHaveText('Nothing saved yet');
  });

  test('the thumb likes the card’s message at once, and a second press takes it back', async ({ page }) => {
    await openParadeRingMember(page);
    const thumb = page.locator('#t7 .pr-like');
    const before = Number(await thumb.locator('.pr-like__n').textContent());
    const liked = page.waitForRequest((request) => request.method() === 'POST' && request.url().endsWith(`${MEMBER_API}parade-ring/likes/7/`));
    await thumb.click();
    expect((await liked).headers()['x-csrftoken']).toBe('sandbox-member-preview');
    await expect(thumb).toHaveAttribute('aria-pressed', 'true');
    await expect(thumb).toHaveClass(/is-on/);
    await expect(thumb.locator('.pr-like__n')).toHaveText(String(before + 1));
    await expect(thumb).toHaveAttribute('aria-label', `Liked. ${before + 1} like${before + 1 === 1 ? '' : 's'}`);
    const unliked = page.waitForRequest((request) => request.method() === 'DELETE' && request.url().endsWith(`${MEMBER_API}parade-ring/likes/7/`));
    await thumb.click();
    await unliked;
    await expect(thumb).toHaveAttribute('aria-pressed', 'false');
    await expect(thumb.locator('.pr-like__n')).toHaveText(String(before));
  });

  test('their own conversation’s thumb says it’s theirs', async ({ page }) => {
    await openParadeRingMember(page);
    await openView(page, 'mine');
    await page.locator('[data-feed] .pr-post .pr-like[data-own]').first().click();
    await expect(page.locator('.pr-toast [data-toast-text]')).toHaveText('That’s your own message.');
  });

  test('My Messages holds their own thread; Delete warns as the live site does, then it goes', async ({ page }) => {
    await openParadeRingMember(page);
    await openView(page, 'mine');
    await expect.poll(() => shownIds(page)).toEqual(['t9']);
    await page.locator('#t9 [data-act="more"]').click();
    const menu = page.locator('#t9 .pr-menu');
    await expect(menu.getByRole('menuitem')).toHaveText(['Open the conversation', 'Copy link', 'Delete']);
    page.once('dialog', async (dialog) => {
      expect(dialog.message()).toBe('Delete your thread? It goes for everyone and can\'t be undone.');
      await dialog.accept();
    });
    await menu.getByRole('menuitem', { name: 'Delete' }).click();
    await expect(page.locator('.pr-toast [data-toast-text]')).toHaveText('Thread deleted.');
    await expect(page.locator('[data-feed] .pr-post')).toHaveCount(0);
    await expect(page.locator('[data-empty-title]')).toHaveText('Nothing from you yet');
  });

  test('anyone else’s conversation offers Report, which opens the conversation at that message', async ({ page }) => {
    await openParadeRingMember(page);
    await page.locator('#t7 [data-act="more"]').click();
    const report = page.locator('#t7 .pr-menu').getByRole('menuitem', { name: 'Report' });
    await expect(report).toHaveAttribute('href', /\/paddock\/c\/[^#]+#report-\d+$/);
  });

  test('Hide me takes the member out of Active Members, and Show me puts them back', async ({ page }) => {
    await openParadeRingMember(page);
    const line = page.locator('[data-me]');
    await expect(line).toContainText('You’re shown here while you’re in the Paddock.');
    await line.getByRole('button', { name: 'Hide me' }).click();
    await expect(line).toContainText('You’re hidden from this list.');
    await line.getByRole('button', { name: 'Show me' }).click();
    await expect(line).toContainText('You’re shown here while you’re in the Paddock.');
  });

  test('nothing runs off the side of the window', async ({ page }) => {
    await openParadeRingMember(page);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  });
});

// A race that's been run, as the live API answers once the result is in:
// the shown tip's outcome (tip_result) and the race's result (result).
test.describe('The Parade Ring, results on the cards', () => {
  const RESULTS = {
    639: {
      result: { state: 'result', label: 'Result', placings: [], tips: 1, on_winner: 1, tips_line: '1 of 1 tip on the winner' },
      tip_result: { key: 'won', label: 'Winning tip', pos: '1st', text: 'Won at 5/2', points: '+2.50 pts' },
    },
    7: {
      result: {
        state: 'result', label: 'Result', tips: 2, on_winner: 1, tips_line: '1 of 2 tips on the winner',
        placings: [{ pos: '1st', name: 'Jahami', sp: '4/5F' }, { pos: '2nd', name: 'Quiet Storm', sp: '9/2' }, { pos: '3rd', name: 'Northern Cross', sp: '16/1' }],
      },
    },
  };

  async function openWithResults(page, results = RESULTS) {
    await page.route(`**${API}*`, async (route) => {
      const answer = RECORDING.conversations[''];
      await route.fulfill({ json: { ...answer, threads: answer.threads.map((t) => ({ ...t, ...(results[t.id] || {}) })) } });
    });
    await openParadeRing(page);
  }

  test('a winning tip carries its place, how it won and the points, and its card is rimmed in gold', async ({ page }) => {
    await openWithResults(page);
    const card = page.locator('#t639');
    await expect(card).toHaveClass(/is-won/);
    await expect(card.locator('.pr-tag')).toHaveText('Wolverhampton (AW) 18:00 · Result');
    await expect(card.locator('.pr-tag')).toHaveClass(/pr-tag--done/);
    const badge = card.locator('.pr-result');
    await expect(badge).toHaveClass(/is-won/);
    await expect(badge.locator('.pr-result__pos')).toHaveText('1st');
    await expect(badge.locator('.pr-result__text')).toHaveText('Won at 5/2');
    await expect(badge.locator('.pr-result__pts')).toHaveText('+2.50 pts');
    await expect(card.locator('.pr-placings')).toHaveCount(0);
  });

  test('a beaten tip says where it finished, quietly', async ({ page }) => {
    await openWithResults(page, { 639: { ...RESULTS[639], tip_result: { key: 'lost', label: 'Lost', pos: '7th', text: 'Finished 7th of 12', points: '−1.00 pts' } } });
    const card = page.locator('#t639');
    await expect(card).not.toHaveClass(/is-won/);
    await expect(card.locator('.pr-result')).toHaveClass(/is-lost/);
    await expect(card.locator('.pr-result')).toContainText('7thFinished 7th of 12−1.00 pts');
  });

  test('any other post on a run race shows the first three home and the tips on the winner', async ({ page }) => {
    await openWithResults(page);
    const line = page.locator('#t7 .pr-placings');
    await expect(line.locator('.pr-placings__run')).toHaveText(['1st Jahami 4/5F', '2nd Quiet Storm 9/2', '3rd Northern Cross 16/1']);
    await expect(line.locator('.pr-placings__tips')).toHaveText('1 of 2 tips on the winner');
    await expect(page.locator('#t7 .pr-result')).toHaveCount(0);
  });

  test('nothing changes for a race still to be run', async ({ page }) => {
    await openParadeRing(page);
    await expect(page.locator('.pr-result, .pr-placings, .pr-tag--done')).toHaveCount(0);
  });

  test('the results fit the window', async ({ page }) => {
    await openWithResults(page);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  });
});
