import { test, expect } from '@playwright/test';
import { AFTER_THE_OFF, CHANNEL, openChannel } from './support/tipping-ring.js';

// Under 1100px the field and the chat are two tabs, the chat first: press
// Field to see the runners.
async function showField(page) {
  const tab = page.locator('.pd-tab[data-view="runners"]');
  if (await tab.isVisible()) await tab.click();
}

// The Tipping Ring's race channel in its premium dress
// (paddock/c/thurles-2026-12-03-1130/): the hero, the racecard and the
// race chat, all built from what the page itself carries.

test.describe('The Tipping Ring channel, premium', () => {
  test('the race leads as a hero: the course, the off and the countdown to it', async ({ page }) => {
    await openChannel(page);
    const hero = page.locator('.pp-hero');
    await expect(hero).toBeVisible();
    await expect(hero).toContainText('Thurles');
    await expect(hero).toContainText('11:30');
    await expect(hero).toContainText('30:00');
  });

  test('the race facts come from the race line, fences and prize included', async ({ page }) => {
    await openChannel(page);
    await expect(page.locator('.pp-chips li')).toHaveText(['Chase', '2m 2f 65y', 'Going Good', 'Runners 11', 'Fences 12', '1st €8,835']);
  });

  test('the field is the page’s own eleven runners, with their figures from the rows', async ({ page }) => {
    await openChannel(page);
    await expect(page.locator('.pd-runner')).toHaveCount(11);
    const poniros = page.locator('.pd-runner[data-runner="83960"]');
    await expect(poniros.locator('.pd-runner__jt')).toHaveText('5yo · 11-12 | Paul Townend | W. P. Mullins');
    await expect(poniros.locator('.pp-form')).toHaveText('12/36-');
    await expect(poniros.locator('.pp-tips')).toHaveText('2 tips');
    await expect(page.locator('.pp-chat__tabs')).toContainText('Tips 3');
  });

  test('Mr Fox’s view is the Fox’s own pick and words, from the page', async ({ page }) => {
    await openChannel(page);
    await showField(page);
    const fox = page.locator('.pp-fox');
    await expect(fox).toHaveAccessibleName('Mr Fox’s view');
    await expect(fox.locator('.pp-fox__text')).toHaveText(/^Poniros won the Triumph Hurdle/);
    await expect(fox.locator('.pp-fox__pick small')).toHaveText('Fox’s pick · 2 tips');
    await expect(page.locator('.pp-badge--fox')).toHaveCount(1);
    await expect(page.locator('.pd-runner[data-runner="83960"] .pp-badge--fox')).toHaveCount(1);
  });

  test('with no pick from the Fox, the box is the market’s, under no one’s name', async ({ page }) => {
    // The same page without its .pd-foxview, as the template prints it for
    // a race the Fox hasn't picked.
    await page.route(`**${CHANNEL}`, async (route) => {
      const response = await route.fetch();
      const html = (await response.text()).replace(/<section class="pd-foxview"[\s\S]*?<\/section>/, '');
      await route.fulfill({ response, body: html });
    });
    await openChannel(page);
    await showField(page);
    const box = page.locator('.pp-fox');
    await expect(box).toHaveAccessibleName('The market');
    await expect(box).toHaveClass(/pp-fox--market/);
    await expect(box.locator('img')).toHaveCount(0);
    await expect(box.locator('.pp-fox__text')).toHaveText('Poniros is favourite at 11/10. Le Divin Enfant is next at 2/1.');
    await expect(page.locator('.pp-badge--fox')).toHaveCount(0);
    await expect(page.getByText('Mr Fox’s view')).toHaveCount(0);
  });

  test('the race chat holds the room’s own messages, through the site’s chat client', async ({ page }) => {
    await openChannel(page);
    await expect(page.locator('.pp-chat__head')).toContainText(/race chat/i);
    await expect(page.locator('#pd-msgs .pd-msg')).toHaveCount(4);
    await expect(page.locator('.pp-chat__tabs')).toContainText('Chat 4');
    await expect(page.locator('.pp-live')).toHaveText('Live room');
  });

  test('Chat, Threads and Tips each show what they say, and the room’s tips match the field’s', async ({ page }) => {
    await openChannel(page);
    const tabs = page.getByRole('group', { name: 'Show in the race chat' });
    const tab = (name) => tabs.getByRole('button', { name: new RegExp(`^${name}`) });
    const shown = page.locator('#pd-msgs .pd-msg:visible');
    await expect(tab('Chat')).toHaveAttribute('aria-pressed', 'true');
    await expect(tabs.getByRole('button')).toHaveText(['Chat 4', 'Threads 0', 'Tips 3']);
    await expect(shown).toHaveCount(4);
    await expect(page.locator('.pd-threads')).toBeHidden();
    // Tips: only the tip messages, as many as the field counts (Poniros 2, Le Divin Enfant 1).
    await tab('Tips').click();
    await expect(tab('Tips')).toHaveAttribute('aria-pressed', 'true');
    await expect(tab('Chat')).toHaveAttribute('aria-pressed', 'false');
    await expect(shown).toHaveCount(3);
    await expect(page.locator('[data-tipcount]')).toHaveText('3');
    // Threads: the room's threads, and the way to start one, in place of the messages.
    await tab('Threads').click();
    await expect(page.locator('.pd-threads')).toBeVisible();
    await expect(page.locator('#pd-stream')).toBeHidden();
    await expect(page.locator('.pd-threads')).toContainText('Give it a thread of its own.');
    await tab('Chat').click();
    await expect(shown).toHaveCount(4);
  });

  test('the ways to tip are there until the off, and gone once tips lock', async ({ page }) => {
    await openChannel(page);
    await showField(page);
    await expect(page.locator('.pp-btn--tip')).toBeVisible();
    await expect(page.locator('.pp-tipbtn').first()).toBeVisible();
    await page.clock.setFixedTime(AFTER_THE_OFF);
    await page.reload();
    await page.locator('.pp-hero').waitFor();
    await showField(page);
    await expect(page.locator('body')).not.toHaveAttribute('data-race', 'open');
    await expect(page.locator('.pp-btn--tip')).toBeHidden();
    await expect(page.locator('.pp-tipbtn')).toHaveCount(11);
    for (const button of await page.locator('.pp-tipbtn').all()) await expect(button).toBeHidden();
  });

  test('the messages keep their room: the talking points fold away on a shorter screen', async ({ page }) => {
    const { width } = page.viewportSize();
    await page.setViewportSize({ width, height: 900 });
    await openChannel(page);
    const toggle = page.getByRole('button', { name: /Talking points/ });
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await expect(page.locator('.pp-point')).toHaveCount(2);
    await expect(page.locator('.pp-point').first()).toBeHidden();
    expect((await page.locator('.pd-stream').boundingBox()).height).toBeGreaterThanOrEqual(260);
    await toggle.click();
    await expect(toggle).toHaveAttribute('aria-expanded', 'true');
    await expect(page.locator('.pp-point').first()).toBeVisible();
    // On a tall screen they start open.
    await page.setViewportSize({ width, height: 1080 });
    await page.reload();
    await page.locator('.pp-hero').waitFor();
    await expect(page.getByRole('button', { name: /Talking points/ })).toHaveAttribute('aria-expanded', 'true');
  });

  test('nothing runs off the side of the window', async ({ page }) => {
    await openChannel(page);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  });
});
