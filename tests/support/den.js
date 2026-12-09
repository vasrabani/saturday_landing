// The DEN (LLaMa Chat) in its premium dress (den/index.html), as on its
// Vercel prototype, https://saturday-racing-den.vercel.app/den/: the live
// page with den_premium.css and den_premium.js on top. Its chat client
// (den.js, unchanged) asks /den/api/; tools/serve.mjs answers from the
// recording in fixtures/den-live.json, the live DEN on 7 December 2026 at
// 15:08 UTC. The clock is pinned just after it, so the page's next-off
// clock and the cards' races-to-run read the same on every run.
export const DEN = '/den/';
export const RECORDED_AT = new Date('2026-12-07T15:10:00+00:00');

// The page is ready when the premium script has run (Start My Day in the
// welcome is its own), not when every image and font has loaded.
// With rest, the page opens with reduced motion, so nothing is caught
// half risen (what the accessibility scan needs).
export async function openDen(page, { rest = false } = {}) {
  if (rest) await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.clock.setFixedTime(RECORDED_AT);
  await page.goto(DEN, { waitUntil: 'domcontentloaded' });
  await page.locator('.sr-hero-cta').waitFor({ state: 'attached' });
}

// LLaMa's answers, in order; the last is the newest.
export const answers = (page) => page.locator('.den__turn--assistant');

// Wait for the answer after `count` answers to land: den.js has drawn it
// and it is no longer fetching or typing.
export async function settled(page, count) {
  await page.waitForFunction((n) => {
    const all = document.querySelectorAll('.den__turn--assistant');
    const last = all[all.length - 1];
    return all.length > n && !last.classList.contains('den__turn--pending') && !last.classList.contains('den__turn--typing');
  }, count);
}

// Ask a free command as its sidebar button does (the sidebar is a sheet on
// phones, so the button is pressed where it is), and wait for the answer.
export async function ask(page, action) {
  const before = await answers(page).count();
  await page.locator(`.den-sidebar__item[data-quick-action="${action}"]`).dispatchEvent('click');
  await settled(page, before);
  return answers(page).last();
}

// Type into the composer and send, as a reader does.
export async function type(page, words) {
  const before = await answers(page).count();
  await page.locator('#denInput').fill(words);
  await page.locator('#denInput').press('Enter');
  await settled(page, before);
  return answers(page).last();
}
