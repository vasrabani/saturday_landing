// Writes paddock/parade-ring/member/index.html: the Parade Ring as
// RaceReader, a made-up member, sees it (tools/parade-member.mjs).
//
// It is paddock/parade-ring/index.html with the boot data a Django view
// prints for a signed-in member: the member, a CSRF token, their badges,
// and their API (answered by tools/serve.mjs under /sr/member/). The
// conversations in the boot data are decorated as the live API decorates
// them for a member, so the page reads right before its first refresh.
// Run it after changing the Parade Ring page:
//   node tools/build-parade-member.mjs
// tests/parade-ring-member.spec.js fails if the page is out of date.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { BADGES, MEMBER, MEMBER_API, SAVED, decorate } from './parade-member.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
export const SOURCE = join(root, 'paddock', 'parade-ring', 'index.html');
export const TARGET = join(root, 'paddock', 'parade-ring', 'member', 'index.html');

export function buildMemberPage(html) {
  const boot = /(<script id="pr-data" type="application\/json">)([\s\S]*?)(<\/script>)/.exec(html);
  if (!boot) throw new Error('the Parade Ring page has no #pr-data');
  const data = JSON.parse(boot[2]);
  const saved = new Set(SAVED);
  Object.assign(data, {
    api: `${MEMBER_API}parade-ring/`,
    me: MEMBER,
    csrf: 'sandbox-member-preview',
    urls: { prefs: `${MEMBER_API}notifications/prefs/`, here: `${MEMBER_API}here/` },
    badges: BADGES,
    threads: data.threads.map((thread) => decorate(thread, saved)),
  });
  // One folder deeper: every relative address climbs one more step.
  const page = html.slice(0, boot.index) + boot[1] + JSON.stringify(data) + boot[3] + html.slice(boot.index + boot[0].length);
  return page
    .replaceAll('"../../', '"../../../')
    .replace('<title>The Parade Ring ·', '<title>Signed in · The Parade Ring ·')
    .replace(/\r?\n/, '\n<!-- Built by tools/build-parade-member.mjs from ../index.html: edit that, then run the build. -->\n');
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  mkdirSync(dirname(TARGET), { recursive: true });
  writeFileSync(TARGET, buildMemberPage(readFileSync(SOURCE, 'utf8')));
  console.log(`Wrote ${TARGET}`);
}
