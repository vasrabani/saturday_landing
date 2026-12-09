import { test, expect } from '@playwright/test';
import { answers, ask, openDen, settled, type } from './support/den.js';

// The DEN (LLaMa Chat) in its premium dress (den/index.html): the live page
// and its chat client, with one layer on top (den_premium.css and
// den_premium.js) that gives the sidebar the cards' drawings, puts Start My
// Day and quick asks in reach, and rebuilds each answer as a card of its
// own. Every answer is the live DEN's, from the recording.

// Each free command in the sidebar, by its section, and the card it is
// answered with.
const SECTIONS = {
  "Today's Picks": { bet_of_day: 'srp--bod', horses_to_watch: 'srp--htw', top_rated: 'srp--tr', lay_of_day: 'srp--lod', pick_winner_picker: 'srp--pw' },
  "Today's Racing": { todays_card: 'srp--tc', race_countdown: 'srp--nx', yesterdays_results: 'srp--res', big_race: 'srp--big' },
  Market: { top_steamers: 'srp--stm', market_pulse: 'srp--mkt', signal_board: 'srp--sig', race_trace_pulse: 'srp--trc' },
  'Reading Room': { latest_letter: 'srp--let', latest_news: 'srp--news', race_explorer: 'srp--rx', pack_agreement: 'srp--pack' },
};

// The server's own cards, which the layer replaces as they land.
const AS_SENT = '.srp-kept, .den-bod, .den-htw, .den-tr, .den-lod, .pw--picker, .pw[data-den-embed], .pulse.tc, .pulse.nx, .pulse.res, '
  + '.pulse.big, .rx.rc, .pulse.steam, .pulse[data-den-embed="market_pulse"]:not(.srp), .pulse[data-den-embed="signal_board"]:not(.srp), '
  + '.pulse[data-den-embed="race_trace_pulse"]:not(.srp), .den-let, section.rx';

const sideways = (page) => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);

// How far each run of words in a ring's figure keeps clear of the ring's
// inside edge, by its ink: the font's own height for the words (from a
// canvas), their box across, and their baseline.
const ringClearance = (gauges) => gauges.flatMap((gauge) => {
  const svg = gauge.querySelector('svg');
  const figure = gauge.querySelector('.srp-gauge__v');
  const box = svg.getBoundingClientRect();
  const track = svg.querySelector('[class*="track"]');
  const inside = (27 - parseFloat(getComputedStyle(track).strokeWidth) / 2) * (box.width / 64);
  const centre = [box.left + box.width / 2, box.top + box.height / 2];
  const ctx = document.createElement('canvas').getContext('2d');
  const runs = [];
  const walk = document.createTreeWalker(figure, NodeFilter.SHOW_TEXT);
  for (let node = walk.nextNode(); node; node = walk.nextNode()) {
    const text = node.textContent.trim();
    if (!text) continue;
    const style = getComputedStyle(node.parentElement);
    ctx.font = `${style.fontStyle} ${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
    const ink = ctx.measureText(text);
    const range = document.createRange();
    range.selectNodeContents(node);
    const across = range.getBoundingClientRect();
    const mark = document.createElement('span');
    mark.style.cssText = 'display:inline-block;width:0;height:0;vertical-align:baseline';
    node.parentElement.insertBefore(mark, node);
    const baseline = mark.getBoundingClientRect().bottom;
    mark.remove();
    const top = baseline - ink.actualBoundingBoxAscent;
    const bottom = baseline + ink.actualBoundingBoxDescent;
    const far = Math.max(...[[across.left, top], [across.right, top], [across.left, bottom], [across.right, bottom]]
      .map(([x, y]) => Math.hypot(x - centre[0], y - centre[1])));
    runs.push({ text, clear: inside - far });
  }
  return runs;
});

test.describe('The DEN, premium', () => {
  test('loads without script errors or failed requests, and asks nothing of another site', async ({ page }) => {
    const { origin } = new URL(test.info().project.use.baseURL);
    const problems = [];
    page.on('pageerror', (error) => problems.push(`script error: ${error.message}`));
    page.on('response', (response) => {
      if (response.status() >= 400) problems.push(`${response.status()} ${response.url()}`);
    });
    page.on('request', (request) => {
      if (new URL(request.url()).origin !== origin) problems.push(`offsite: ${request.url()}`);
    });
    await openDen(page);
    await page.waitForLoadState('load');
    expect(problems).toEqual([]);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('The DEN');
  });

  test('each feature in the sidebar wears its gold drawing, the emoji kept out of sight and unread', async ({ page }) => {
    await openDen(page);
    const icons = page.locator('.den-sidebar__item-icon');
    await expect(icons).toHaveCount(30);
    const marks = await icons.evaluateAll((els) => els.map((el) => ({
      name: el.dataset.srIcon,
      hidden: el.getAttribute('aria-hidden'),
      size: getComputedStyle(el).fontSize,
      drawing: getComputedStyle(el, '::before').maskImage || getComputedStyle(el, '::before').webkitMaskImage,
    })));
    for (const mark of marks) {
      expect(mark.name).toMatch(/^[a-z0-9_]+$/);
      expect(mark.hidden).toBe('true');
      expect(mark.size).toBe('0px');
      expect(mark.drawing).toMatch(/^url\("data:image\/svg\+xml/);
    }
    // A free command's drawing is named by its command.
    const free = Object.values(SECTIONS).flatMap((section) => Object.keys(section));
    expect(marks.slice(0, free.length).map((mark) => mark.name)).toEqual(free);
  });

  test('Start My Day leads LLaMa’s welcome, and answers as the sidebar’s brief does', async ({ page }) => {
    await openDen(page);
    const start = page.locator('.sr-hero-cta');
    await expect(start).toBeVisible();
    await expect(start).toContainText('Start My Day');
    const before = await answers(page).count();
    await start.click();
    await expect(answers(page)).toHaveCount(before + 1);
    await expect(answers(page).last()).toContainText('Good morning, Cub.');
    await expect(answers(page).last()).toContainText('Bet of the Day: Eagle Storm');
  });

  test('the quick asks are the sidebar’s own free commands, each answered as its button is', async ({ page }) => {
    await openDen(page);
    const asks = page.getByRole('group', { name: 'Quick asks' }).locator('.sr-quick__chip');
    await expect(asks).toHaveText(["Today's Card", 'Next Off', 'Top Steamers', 'Market Pulse', 'Top Rated', "Yesterday's Results", "Today's Headlines"]);
    const before = await answers(page).count();
    await asks.filter({ hasText: 'Next Off' }).click();
    await expect(answers(page)).toHaveCount(before + 1);
    await expect(answers(page).last().locator('.srp--nx')).toContainText('15:15 Musselburgh');
  });

  for (const [section, commands] of Object.entries(SECTIONS)) {
    test(`${section}: every command is answered with a card of its own, rebuilt from the server’s, with no picture`, async ({ page }) => {
      await openDen(page, { rest: true });
      for (const [command, card] of Object.entries(commands)) {
        const answer = await ask(page, command);
        await expect(answer.locator('.srp'), command).toHaveCount(1);
        await expect(answer.locator(`.srp.${card}`), command).toHaveCount(1);
        await expect(answer.locator(AS_SENT), `${command}: the server’s card is left`).toHaveCount(0);
        // No pictures on an answer: nothing painted from an image file, and
        // no image bigger than a silk or a byline's face.
        const pictures = await answer.locator('.srp, .srp *').evaluateAll((els) => els.filter((el) => {
          const painted = getComputedStyle(el).backgroundImage;
          if (/url\(/.test(painted) && !/url\("?data:image\/svg/.test(painted)) return true;
          const { width, height } = el.getBoundingClientRect();
          return el.tagName === 'IMG' && (width > 64 || height > 64);
        }).map((el) => el.className.baseVal ?? el.className));
        expect(pictures, `${command}: a picture on the answer`).toEqual([]);
      }
      expect(await sideways(page)).toBeLessThanOrEqual(0);
    });
  }

  test('each card’s title is a heading a level under the page’s, its parts a level under that, so no level is skipped', async ({ page }) => {
    await openDen(page, { rest: true });
    // A card's headings, in order: its title (h2) first, then its parts (h3).
    const titled = async (card, name) => {
      const levels = await card.locator(':is(h1, h2, h3, h4, h5, h6)').evaluateAll((els) => els.map((el) => Number(el.tagName[1])));
      if (levels.length) expect(levels[0], `${name}: its first heading`).toBe(2);
      expect(levels.filter((level) => level < 2 || level > 3), `${name}: a heading that is not h2 or h3`).toEqual([]);
    };
    for (const [command, card] of Object.values(SECTIONS).flatMap((section) => Object.entries(section))) {
      await titled((await ask(page, command)).locator(`.srp.${card}`), command);
    }
    // Two answers a race opens, whose titles are made apart from the rest:
    // Pick Winner's answer for a race, and the result of yesterday's
    // biggest winner.
    for (const [race, card] of [[page.locator('.srp--pw .srp-slot[data-race-id="8380"]').first(), 'srp--pwr'], [page.locator('.srp--res .srp-shock').last(), 'srp--rr']]) {
      const before = await answers(page).count();
      await race.click();
      await settled(page, before);
      await titled(answers(page).last().locator(`.srp.${card}`), card);
    }
    // The whole conversation, as a screen reader lists its headings.
    const levels = await page
      .locator('main :is(h1, h2, h3, h4, h5, h6)')
      .evaluateAll((els) => els.filter((el) => el.getClientRects().length).map((el) => Number(el.tagName[1])));
    expect(levels.slice(1).filter((level, i) => level > levels[i] + 1)).toEqual([]);
  });

  test('Bet of the Day is a bet slip: its three keys on one line, the score clear of its ring', async ({ page }) => {
    await openDen(page, { rest: true });
    const card = (await ask(page, 'bet_of_day')).locator('.srp--bod');
    await expect(card.locator('.srp-poster__title')).toHaveText('Eagle Storm');
    await expect(card.locator('.srp-slip__k')).toHaveText(['Advised', 'Score', 'Conviction']);
    await expect(card.locator('.srp-slip__cell')).toHaveText([/Advised\s*11\/10/, /Score\s*6\.54\s*\/10/, /Conviction\s*Medium/]);
    const tops = await card.locator('.srp-slip__k').evaluateAll((keys) => keys.map((key) => key.getBoundingClientRect().top));
    expect(Math.max(...tops) - Math.min(...tops)).toBeLessThan(1);
    const runs = await card.locator('.srp-gauge').evaluateAll(ringClearance);
    expect(runs.map((run) => run.text)).toEqual(['6.54', '/10']);
    for (const run of runs) expect(run.clear, `"${run.text}" runs into its ring`).toBeGreaterThanOrEqual(2);
  });

  test('every figure in a ring keeps clear of it, on every card that has one', async ({ page }) => {
    await openDen(page, { rest: true });
    for (const command of ['bet_of_day', 'lay_of_day', 'top_steamers']) {
      const answer = await ask(page, command);
      const runs = await answer.locator('.srp-gauge').evaluateAll(ringClearance);
      expect(runs.length, `${command} has a ring`).toBeGreaterThan(0);
      for (const run of runs) expect(run.clear, `${command}: "${run.text}" runs into its ring`).toBeGreaterThanOrEqual(2);
    }
  });

  test('Top Rated is a ratings board: a tab for each way of rating, and the keys move between them', async ({ page }) => {
    await openDen(page, { rest: true });
    const card = (await ask(page, 'top_rated')).locator('.srp--tr');
    const tabs = card.getByRole('tab');
    await expect(tabs).toHaveCount(4);
    await expect(tabs.first()).toHaveAttribute('aria-selected', 'true');
    await tabs.first().focus();
    await page.keyboard.press('End');
    await expect(tabs.last()).toBeFocused();
    await expect(tabs.last()).toHaveAttribute('aria-selected', 'true');
    await page.keyboard.press('Home');
    await expect(tabs.first()).toBeFocused();
    await expect(tabs.first()).toHaveAttribute('aria-selected', 'true');
    await expect(card.locator('.srp-poster__kicker')).toContainText('No. 1');
  });

  test('Pick Winner: a race on its racecard answers with the race, the podium and how the pick did', async ({ page }) => {
    await openDen(page, { rest: true });
    const picker = (await ask(page, 'pick_winner_picker')).locator('.srp--pw');
    const before = await answers(page).count();
    await picker.locator('.srp-slot[data-race-id="8380"]').first().click();
    await expect(answers(page)).toHaveCount(before + 1);
    const card = answers(page).last().locator('.srp--pwr');
    await expect(card.locator('.srp-poster__title')).toHaveText('Kaiser Ball won it');
    await expect(card.locator('.srp-pwr__result--won')).toHaveText('Returned 4/9F');
    await expect(card.locator('.srp-podium__row.is-pick .srp-podium__name')).toHaveText('Kaiser Ball');
  });

  test('a free command typed in the composer is answered as its button is', async ({ page }) => {
    await openDen(page, { rest: true });
    const answer = await type(page, 'Bet of the day');
    await expect(answer.locator('.srp--bod .srp-poster__title')).toHaveText('Eagle Storm');
  });

  test('any other question meets the gate for visitors, and says the free tools stay open', async ({ page }) => {
    await openDen(page, { rest: true });
    const answer = await type(page, 'Who wins the 3:15?');
    await expect(answer).toHaveClass(/den__turn--upgrade/);
    await expect(answer).toContainText('Join the Cubs to ask LLaMa');
    await expect(answer.getByRole('link', { name: 'See plans →' })).toHaveAttribute('href', 'https://www.saturday-racing.com/members/register/');
  });

  test('on a phone the features are a sheet: Features brings it up, and a feature answers and puts it away', async ({ page }) => {
    await openDen(page, { rest: true });
    const features = page.locator('[data-den-sidebar-toggle]');
    test.skip(!(await features.isVisible()), 'the sidebar is beside the conversation at this width');
    const room = page.locator('#denApp');
    await features.click();
    await expect(room).toHaveClass(/is-sidebar-open/);
    const item = page.locator('.den-sidebar__item[data-quick-action="bet_of_day"]');
    await expect(item).toBeInViewport();
    const before = await answers(page).count();
    await item.click();
    await expect(room).not.toHaveClass(/is-sidebar-open/);
    await expect(answers(page)).toHaveCount(before + 1);
    await expect(answers(page).last().locator('.srp--bod')).toBeVisible();
  });

  test('the page fits the window, answers and all', async ({ page }) => {
    await openDen(page, { rest: true });
    expect(await sideways(page)).toBeLessThanOrEqual(0);
    for (const command of ['todays_card', 'top_rated', 'race_explorer']) await ask(page, command);
    expect(await sideways(page)).toBeLessThanOrEqual(0);
  });
});
