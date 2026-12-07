import { READY } from './parade-ring.js';

// The Tipping Ring's race channel in its premium dress
// (paddock/c/thurles-2026-12-03-1130/): the live page of 3 December 2026
// for Thurles 11:30, with static/paddock/css/paddock_premium.css and the
// script at the foot of the page. Everything the script shows comes from
// the page itself: the sample racecard figures, tips, the Fox's view and
// two made-up members' messages are in its markup and boot data, as the
// Django template will print them.
export const CHANNEL = '/paddock/c/thurles-2026-12-03-1130/';

// Half an hour before the off (tips open), and an hour after it (tips locked).
export const BEFORE_THE_OFF = new Date('2026-12-03T11:00:00+00:00');
export const AFTER_THE_OFF = new Date('2026-12-03T12:30:00+00:00');

// Open the channel at a time, and wait for the script to build the hero.
// With rest, the page opens with reduced motion, so nothing is caught
// half faded in (what the accessibility scan needs).
export async function openChannel(page, { at = BEFORE_THE_OFF, rest = false } = {}) {
  if (rest) await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.clock.setFixedTime(at);
  await page.goto(CHANNEL, READY);
  await page.locator('.pp-hero').waitFor();
}

// The same channel signed in as FormFinder, a made-up member who hasn't
// tipped yet (paddock/c/thurles-2026-12-03-1130/member/, built by
// tools/build-race-member.mjs). tools/serve.mjs answers its messages and
// its tip as the live API does; each test's tip is its own.
export const CHANNEL_MEMBER = `${CHANNEL}member/`;

export async function openChannelMember(page, { at = BEFORE_THE_OFF, rest = false } = {}) {
  if (rest) await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.clock.setFixedTime(at);
  await page.goto(CHANNEL_MEMBER, READY);
  await page.locator('.pp-hero').waitFor();
  // The hero is the page's own script; the tip and message buttons work
  // once the chat client (deferred) has drawn the room's messages.
  await page.locator('.pd-msg').first().waitFor({ state: 'attached' });
}
