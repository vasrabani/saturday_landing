// The Paddock's Parade Ring (paddock/parade-ring/), as on its Vercel
// prototype. Its two live addresses under /sr/ answer from the recording
// in fixtures/parade-ring-live.json (tools/serve.mjs): saturday-racing.com
// on 1 December 2026 at 14:48. The clock is pinned five minutes before the
// recording's next race off, Southwell's 14:50, so the countdown and the
// "x days ago" read the same on every run.
export const PARADE_RING = '/paddock/parade-ring/';
export const PARADE_RING_TIME = new Date('2026-12-01T14:45:00+00:00');

// Open the page, and unless told not to, wait for the script to paint the
// recorded live answer: the footer's freshness line turns live.
export async function openParadeRing(page, { live = true } = {}) {
  await page.clock.setFixedTime(PARADE_RING_TIME);
  await page.goto(PARADE_RING);
  if (live) await page.locator('[data-fresh].is-live').waitFor({ state: 'attached' });
}
