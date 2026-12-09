import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { openDen } from './support/den.js';
import { openLanding } from './support/landing.js';
import { openIndex } from './support/llama.js';
import { openMeeting } from './support/meeting.js';
import { ARTICLES, LETTERS, SIGNAL_BOARD, WATCHLIST, openNews } from './support/news.js';
import { openParadeRing, openParadeRingMember } from './support/parade-ring.js';
import { openRaces } from './support/races.js';
import { openRaceResult } from './support/race-result.js';
import { openChannel, openChannelMember } from './support/tipping-ring.js';
import { openTrail } from './support/trail.js';

const WCAG_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'];
const BASELINE_FILE = join(__dirname, '..', 'tools', 'quality-baseline.json');
const knownViolations = JSON.parse(readFileSync(BASELINE_FILE, 'utf8')).axe;

// The trail brings its cards up as the reader scrolls down to them, so on
// load only the first screen of the board is showing. With reduced motion
// every card is on the board at once: it is opened that way here, so the
// scan sees the whole board and not just the top of it.
async function openWholeTrail(page) {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  return openTrail(page, { live: false });
}

// Horses to Watch and the Signal Board fade their parts in as they open,
// and axe reads colours as they are drawn at that moment, so a scan
// straight after load can catch one half faded in. They are scanned at
// rest: a frame for what is in view to light, then the end of every
// animation that ends (looping ones run forever; scroll-driven ones
// follow the scroll).
async function openNewsAtRest(page, path) {
  const opened = await openNews(page, { path });
  await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
  await page.waitForFunction(() => document.getAnimations().every((animation) =>
    animation.timeline !== document.timeline
    || animation.playState !== 'running'
    || animation.effect.getComputedTiming().iterations === Infinity));
  return opened;
}

// Every page the contractor works on, each with its own known list: a
// violation introduced on one must not be excused by another's.
const PAGES = [
  { file: 'index.html', open: (page) => openLanding(page) },
  // The hero's later states, on the landing's own known list (the rest
  // of the page is the same page).
  { file: 'index.html#hero-pick-made', baseline: 'index.html', open: (page) => openLanding(page, { hash: 'hero-pick-made' }) },
  { file: 'index.html#hero-race-result', baseline: 'index.html', open: (page) => openLanding(page, { hash: 'hero-race-result' }) },
  { file: 'trail.html', open: openWholeTrail },
  { file: 'meeting.html', open: (page) => openMeeting(page) },
  { file: 'meeting-upcoming.html', open: (page) => openMeeting(page, { day: 'upcoming' }) },
  { file: 'llama-index.html', open: (page) => openIndex(page) },
  { file: 'races.html', open: (page) => openRaces(page) },
  { file: 'races-tomorrow.html', open: (page) => openRaces(page, { day: 'tomorrow' }) },
  { file: 'races-yesterday.html', open: (page) => openRaces(page, { day: 'yesterday' }) },
  { file: 'results-race.html', open: (page) => openRaceResult(page, { waitUntil: 'load' }) },
  // The Fox's Wire: the front page, the article with the most parts
  // (tables, entries, side boxes) and a letter.
  { file: 'news/index.html', open: (page) => openNews(page) },
  { file: `${ARTICLES[3].slice(1)}index.html`, open: (page) => openNews(page, { path: ARTICLES[3] }) },
  { file: `${LETTERS[2].slice(1)}index.html`, open: (page) => openNews(page, { path: LETTERS[2] }) },
  // Horses to Watch: Your afternoon and the five cards, at rest.
  { file: `${WATCHLIST.slice(1)}index.html`, open: (page) => openNewsAtRest(page, WATCHLIST) },
  // Top Rated in its new dress: the Top Signal, the Signal Board and the
  // tiles, at rest.
  { file: `${SIGNAL_BOARD.slice(1)}index.html`, open: (page) => openNewsAtRest(page, SIGNAL_BOARD) },
  // The Paddock's Parade Ring, with the recorded live data painted.
  { file: 'paddock/parade-ring/index.html', open: (page) => openParadeRing(page) },
  // The same signed in, as a made-up member: their saves, own thread, badges.
  { file: 'paddock/parade-ring/member/index.html', open: (page) => openParadeRingMember(page) },
  // The Tipping Ring's race channel in its premium dress, at rest.
  { file: 'paddock/c/thurles-2026-12-03-1130/index.html', open: (page) => openChannel(page, { rest: true }) },
  // The same signed in, as a made-up member: the message box and Your tip.
  { file: 'paddock/c/thurles-2026-12-03-1130/member/index.html', open: (page) => openChannelMember(page, { rest: true }) },
  // The DEN (LLaMa Chat) in its premium dress: LLaMa's welcome, at rest.
  { file: 'den/index.html', open: (page) => openDen(page, { rest: true }) },
];

// Ratchet: a rule not on the known list fails the run, and a known rule
// that no longer fires must come off the list, so the list only shrinks.
for (const { file, open, baseline = file } of PAGES) {
  test(`${file} has no new WCAG 2.1 AA violations`, async ({ page }, testInfo) => {
    await open(page);
    const { violations } = await new AxeBuilder({ page }).withTags(WCAG_TAGS).analyze();
    const found = [...new Set(violations.map((violation) => violation.id))].sort();
    const viewport = testInfo.project.name.replace(/^features-/, '');
    const known = (knownViolations[baseline] ?? {})[viewport] ?? [];

    await testInfo.attach('axe-violations.json', {
      body: JSON.stringify(
        violations.map(({ id, impact, help, nodes }) => ({ id, impact, help, nodes: nodes.map((node) => node.target) })),
        null,
        2,
      ),
      contentType: 'application/json',
    });

    expect(found.filter((id) => !known.includes(id)), 'new violations').toEqual([]);
    expect(known.filter((id) => !found.includes(id)), 'fixed, so remove from tools/quality-baseline.json').toEqual([]);
  });
}

for (const { file, open } of PAGES) {
  test(`${file} headings never skip a level`, async ({ page }) => {
    await open(page);
    const levels = await page
      .locator('main :is(h1, h2, h3, h4, h5, h6)')
      .evaluateAll((els) => els.filter((el) => el.getClientRects().length).map((el) => Number(el.tagName[1])));
    const skips = levels.slice(1).filter((level, i) => level > levels[i] + 1);
    expect(skips).toEqual([]);
  });
}
