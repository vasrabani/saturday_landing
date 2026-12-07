// The Paddock's Parade Ring (paddock/parade-ring/), as on its Vercel
// prototype. Its two live addresses under /sr/ answer from the recording
// in fixtures/parade-ring-live.json (tools/serve.mjs): saturday-racing.com
// on 1 December 2026 at 14:48. The clock is pinned five minutes before the
// recording's next race off, Southwell's 14:50, so the countdown and the
// "x days ago" read the same on every run.
export const PARADE_RING = '/paddock/parade-ring/';
export const PARADE_RING_TIME = new Date('2026-12-01T14:45:00+00:00');

// The Paddock's pages are ready when their own script says so, not when the
// last image and font have loaded: under two browsers at once the banner and
// the fonts can hold the load event past the test's timeout. So pages open
// at DOMContentLoaded and each opener waits for the script's own sign.
export const READY = { waitUntil: 'domcontentloaded' };

// Open the page, and unless told not to, wait for the script to paint the
// recorded live answer: the footer's freshness line turns live.
export async function openParadeRing(page, { live = true } = {}) {
  await page.clock.setFixedTime(PARADE_RING_TIME);
  await page.goto(PARADE_RING, READY);
  if (live) await page.locator('[data-fresh].is-live').waitFor({ state: 'attached' });
}

// The same page signed in as RaceReader, a made-up member
// (paddock/parade-ring/member/, built by tools/build-parade-member.mjs).
// Its API under /sr/member/ answers as the live API answers a member, and
// each test's browser has its own saves and deletions.
export const PARADE_RING_MEMBER = '/paddock/parade-ring/member/';

export async function openParadeRingMember(page) {
  await page.clock.setFixedTime(PARADE_RING_TIME);
  await page.goto(PARADE_RING_MEMBER, READY);
  await page.locator('[data-fresh].is-live').waitFor({ state: 'attached' });
}

// The views are in the left column, or in the menu drawer below 1200px.
export async function openView(page, show) {
  const view = page.locator(`.pr-view[data-show="${show}"]`);
  if (!(await view.isVisible())) await page.locator('button[data-act="side"]').click();
  await view.click();
}
