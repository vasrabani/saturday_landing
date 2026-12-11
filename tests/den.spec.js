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

// What the recording never caught: the visitor's afternoon is all it holds.
// These tests change the server's answer (or the page) as the Django
// templates would print it for a signed-in Cub, an empty day, the evening.
test.describe('The DEN, premium, beyond the recording', () => {
  test('a Cub’s Race Explorer: each runner opens in depth, as den.js asks for it', async ({ page }) => {
    await answerAs(page, (body) => body.action === 'race_explorer_race', cubsField);
    await openDen(page, { rest: true });
    await ask(page, 'race_explorer');
    const before = await answers(page).count();
    await page.locator('.srp--rx [data-race-id="8380"]').first().dispatchEvent('click');
    await settled(page, before);
    const field = answers(page).last().locator('.srp--rxr');
    const runner = field.getByRole('button', { name: 'Open Kaiser Ball in depth' });
    await expect(runner).toHaveText('Kaiser Ball');
    await expect(runner).toHaveAttribute('data-race-action', 'race_explorer_runner');
    await expect(field.locator('a.srp-explore__horse')).toHaveCount(0);
    const runnerId = await runner.getAttribute('data-runner-id');
    const asked = page.waitForRequest((r) => r.url().endsWith('/den/api/quick/') && r.postDataJSON().action === 'race_explorer_runner');
    await runner.click();
    const { action_args: args } = (await asked).postDataJSON();
    expect(String(args.race_id)).toBe('8380');
    expect(String(args.runner_id)).toBe(runnerId);
  });

  test('Top Rated leads with the day’s lead and its article, whichever tab is open', async ({ page }) => {
    await answerAs(page, (body) => body.action === 'top_rated', withLead);
    await openDen(page, { rest: true });
    const card = (await ask(page, 'top_rated')).locator('.srp--tr');
    await expect(card.locator('.srp-poster__kicker')).toContainText('Lead signal');
    await expect(card.locator('.srp-poster__title').first()).toHaveText('Lead Horse');
    await card.getByRole('tab').last().click();
    await expect(card.locator('.srp-poster__title').first()).toHaveText('Lead Horse');
    await expect(card.getByRole('link', { name: /Read Sly Man.s Top Rated Today/ })).toHaveAttribute('href', '/news/top-rated-today/');
  });

  test('a card with nothing in it today says why, as the server sent it', async ({ page }) => {
    await answerAs(page, (body) => body.action === 'top_rated', () => NOTHING_RATED);
    await answerAs(page, (body) => body.action === 'pick_winner_picker', () => NOTHING_PICKED);
    await openDen(page, { rest: true });
    const rated = await ask(page, 'top_rated');
    await expect(rated.locator('.srp')).toHaveCount(0);
    await expect(rated).toContainText('Nothing rated yet today');
    const picked = await ask(page, 'pick_winner_picker');
    await expect(picked.locator('.srp')).toHaveCount(0);
    await expect(picked).toContainText('Nothing published today');
  });

  test('a Pick Winner card kept as sent stays readable on a phone set to dark', async ({ page }) => {
    await answerAs(page, (body) => body.action === 'pick_winner_picker', () => NOTHING_PICKED);
    await page.emulateMedia({ colorScheme: 'dark' });
    await openDen(page, { rest: true });
    const card = (await ask(page, 'pick_winner_picker')).locator('.pulse.pw');
    const low = await card.evaluate(lowContrast);
    expect(low).toEqual([]);
  });

  test('after the last race the day bar says racing is done, and can be read', async ({ page }) => {
    await page.route('**/den/', async (route) => {
      const response = await route.fetch();
      const html = (await response.text()).replace(/<a class="den-day__next"[\s\S]*?<\/a>/, RACING_DONE);
      await route.fulfill({ response, body: html });
    });
    await openDen(page, { rest: true });
    const done = page.locator('.den-day__done');
    await expect(done).toContainText('Racing is done');
    expect(await done.evaluate(lowContrast)).toEqual([]);
  });

  test('a Cub’s own words stay as LLaMa wrote them, even when they read like a house card', async ({ page }) => {
    await openDen(page, { rest: true });
    // a turn as den.js draws an answer to a typed question, after one that asked something else
    const dressed = await page.evaluate(async () => {
      const thread = document.getElementById('denThread');
      const turn = (role, html) => {
        const a = document.createElement('article');
        a.className = `den__turn den__turn--${role}`;
        const body = document.createElement('div');
        body.className = 'den__turn-body';
        body.innerHTML = html;
        a.append(body);
        thread.append(a);
        return a;
      };
      turn('user', 'What are the headlines on the gallops?');
      const answer = turn('assistant', '<p><strong>Gallops headlines</strong></p><ul><li><strong>One</strong> two</li></ul>');
      await new Promise((r) => setTimeout(r, 50));
      return answer.querySelector('.srp') !== null;
    });
    expect(dressed).toBe(false);
  });
});

test.describe('The DEN, premium, kept in shape', () => {
  test('New chat brings back LLaMa’s welcome with Start My Day, and it still answers', async ({ page }) => {
    await openDen(page, { rest: true });
    await ask(page, 'bet_of_day');
    await page.locator('[data-den-new]').first().dispatchEvent('click');
    const start = page.locator('.den__welcome .sr-hero-cta');
    await expect(start).toHaveCount(1);
    await expect(page.locator('.den__welcome .den__hero-img')).toHaveCount(1);
    const before = await answers(page).count();
    await start.dispatchEvent('click');
    await settled(page, before);
    await expect(answers(page).last()).toContainText('Good morning, Cub.');
  });

  test('a quiet week’s Big Race names no Saturday it has no race for', async ({ page }) => {
    await openDen(page, { rest: true });
    const card = (await ask(page, 'big_race')).locator('.srp--big');
    await expect(card.locator('.srp-poster__bar .srp__count')).toHaveCount(0);
    await expect(card).not.toContainText(/in \d+ days|tomorrow/);
  });

  test('a meeting’s races the server left off its row are counted, not lost', async ({ page }) => {
    await answerAs(page, (body) => body.action === 'race_explorer', (html) => html.replace(/(<span class="meet__course">[^<]*<\/span>)/, '$1<span class="meet__overflow">+3</span>'));
    await openDen(page, { rest: true });
    const card = (await ask(page, 'race_explorer')).locator('.srp--rx');
    await expect(card.locator('.srp-meet__count').first()).toContainText('(3 not listed)');
  });

  test('a runner with no picture of its silks wears the colours the server paints', async ({ page }) => {
    await answerAs(page, (body) => body.action === 'race_explorer_race', (html) => html.replace(/<img class="rx__silk rx__silk--img"[^>]*>/,
      '<span class="rx__silk" style="--silk: #1f4fa8; --silk2: #f5c400;" aria-hidden="true"></span>'));
    await openDen(page, { rest: true });
    await ask(page, 'race_explorer');
    const before = await answers(page).count();
    await page.locator('.srp--rx [data-race-id="8380"]').first().dispatchEvent('click');
    await settled(page, before);
    const swatch = answers(page).last().locator('.srp-silk--swatch');
    await expect(swatch).toHaveCount(1);
    expect(await swatch.evaluate((el) => getComputedStyle(el).backgroundImage)).toMatch(/rgb\(31, 79, 168\)/);
  });

  // A template change the layer was not told of: each card's own name (its horse, its title)
  // moved to a class the layer does not read. The card stays as sent and is reported, once.
  const MOVED = {
    bet_of_day: ['den-bod__horse', 'den-bod__runner'],
    horses_to_watch: ['den-htw__horse', 'den-htw__runner'],
    lay_of_day: ['den-lod__horse', 'den-lod__runner'],
    todays_card: ['meet__row', 'meet__line'],
    market_pulse: ['pulse__row', 'pulse__line'],
  };
  test('a card the layer can no longer read stays as sent, and is reported once, naming it', async ({ page }) => {
    const reports = [];
    page.on('request', (r) => {
      if (r.url().endsWith('/den/api/event/') && r.postDataJSON()?.type === 'premium.kept') reports.push(r.postDataJSON().payload.card);
    });
    for (const [action, [from, to]] of Object.entries(MOVED)) {
      await answerAs(page, (body) => body.action === action, (html) => html.split(from).join(to));
    }
    await answerAs(page, (body) => body.action === 'top_rated', () => NOTHING_RATED);
    await openDen(page, { rest: true });
    for (const action of Object.keys(MOVED)) {
      const answer = await ask(page, action);
      await expect(answer.locator('.srp'), `${action} was rebuilt from a card it could not read`).toHaveCount(0);
      await expect(answer.locator('.srp-kept'), action).toHaveCount(1);
    }
    await ask(page, 'bet_of_day');
    // an empty card is the server's own on purpose, and is not reported
    await ask(page, 'top_rated');
    await expect.poll(() => reports.slice().sort()).toEqual(Object.keys(MOVED).sort());
  });
});

// Answer a quick command with the recording, changed by `change` (its card's HTML in, out).
async function answerAs(page, matches, change) {
  await page.route('**/den/api/quick/', async (route) => {
    if (!matches(route.request().postDataJSON() || {})) return route.fallback();
    const response = await route.fetch();
    const json = await response.json();
    json.reply_html = change(json.reply_html);
    return route.fulfill({ response, json });
  });
}

// _race_explorer_field.html for a Cub (d.can_deep): each row is den.js's button into the runner.
const cubsField = (html) => html.replace(/<a class="rx__row rx__row--locked"[^>]*>([\s\S]*?)<\/a>/g, (row, inner, at) => {
  const horse = /<span class="rx__horse"><span class="rx__num">\d+<\/span>\s*([^<]+)/.exec(inner)[1].trim();
  return `<button type="button" class="rx__row" role="row" data-race-id="8380" data-runner-id="${90000 + at}" `
    + `data-race-action="race_explorer_runner" data-race-verb="Explore" data-race-label="${horse}" aria-label="Open ${horse} in depth">${inner}</button>`;
});

// _top_rated_lead_card.html with its lead and its article link.
const withLead = (html) => html
  .replace(/(<\/header>)/, `$1
    <div class="den-tr__lead"><div class="den-tr__rail den-tr__rail--lead"></div>
      <div class="den-tr__lead-body">
        <p class="den-tr__lead-eyebrow">Lead signal &middot; <span class="den-tr__lead-value">SR 161</span></p>
        <h2 class="den-tr__horse">Lead Horse</h2>
        <p class="den-tr__meta">16:30 Wolverhampton &middot; The Lead Handicap</p>
        <p class="den-tr__sources">Saturday Rating &middot; Official Rating</p>
      </div>
      <div class="den-tr__price"><span class="den-tr__price-lbl">Best price</span><span class="den-tr__price-val">7/2</span>
        <span class="den-tr__result den-tr__result--pending">Awaiting result</span></div>
    </div>`)
  .replace(/<\/section>\s*$/, `<a class="den-tr__cta" href="/news/top-rated-today/">Read Sly Man's Top Rated Today <span class="den-tr__cta-arrow">&rarr;</span></a></section>`);

const NOTHING_RATED = `<section class="den-tr"><header class="den-tr__hdr"><span class="den-tr__eyebrow">Top Rated &middot; Mon 7 Dec</span>
  <span class="den-tr__brand">Sly Man</span></header><div class="den-tr__empty"><h2 class="den-tr__title">Nothing rated yet today</h2>
  <p>Either the card's thin or the ratings haven't published yet.</p></div></section>`;

// _pick_winner_picker_card.html on a day with nothing published yet.
const NOTHING_PICKED = `<div class="pulse pw pw--picker meet" data-den-embed="pick_winner_picker"><header class="pw__header pw__header--picker">
  <div class="pw__head-main"><div class="pw__eyebrow"><span class="pw__eyebrow-mark" aria-hidden="true"></span>Pick Winner</div>
  <h2 class="pw__title">Nothing published today</h2></div></header>
  <div class="pulse__empty">Pick Winner publishes each morning once the day's cards confirm. Try again after morning declarations.</div></div>`;

// chat.html's day bar once the day's racing is over.
const RACING_DONE = `<span class="den-day__done"><span class="den-day__lbl">Today</span><span class="den-day__race">Racing is done</span>
  <span class="den-day__meta">30 races run &middot; favourites 9/30</span></span>`;

// Text in `root` that falls under AA against what is behind it (4.5:1; 3:1 from 24px, or 18.66px bold).
function lowContrast(root) {
  const rgb = (c) => (c.match(/[\d.]+/g) || []).map(Number);
  const lum = ([r, g, b]) => {
    const f = (v) => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; };
    return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
  };
  const behind = (el) => {
    for (let n = el; n; n = n.parentElement) {
      const style = getComputedStyle(n);
      // a painted surface: its gradient's lightest stop (the worst case for light text)
      const stops = [...style.backgroundImage.matchAll(/rgba?\([^)]*\)/g)].map((m) => rgb(m[0])).filter((c) => (c[3] ?? 1) > 0.5);
      if (/gradient/.test(style.backgroundImage) && stops.length) return stops.reduce((x, y) => (lum(y) > lum(x) ? y : x)).slice(0, 3);
      const [r, g, b, a = 1] = rgb(style.backgroundColor);
      if (a > 0.5) return [r, g, b];
    }
    return [255, 255, 255];
  };
  const low = [];
  const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let node = walk.nextNode(); node; node = walk.nextNode()) {
    const el = node.parentElement;
    if (!node.textContent.trim() || !el.getClientRects().length) continue;
    const style = getComputedStyle(el);
    if (style.visibility === 'hidden' || Number(style.opacity) === 0) continue;
    const [a, b] = [lum(rgb(style.color)), lum(behind(el))];
    const ratio = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
    const size = parseFloat(style.fontSize);
    const large = size >= 24 || (size >= 18.66 && Number(style.fontWeight) >= 700);
    if (ratio < (large ? 3 : 4.5)) low.push(`${node.textContent.trim().slice(0, 30)}: ${ratio.toFixed(2)}`);
  }
  return low;
}
