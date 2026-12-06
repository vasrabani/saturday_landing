// Writes paddock/c/thurles-2026-12-03-1130/member/index.html: the race
// channel as FormFinder, a made-up member who hasn't tipped yet, sees it
// (tools/race-member.mjs).
//
// It is the channel page with the parts the Django templates print for a
// signed-in member put in place of the visitor's, word for word from
// channel.html and panels/_mytip.html:
//   - the member's initials in the bar, in place of Sign in;
//   - the message box, with Tip, in place of the sign-in panel;
//   - "Your tip" (not tipped yet) and the Post your tip sheet;
//   - the boot data's member, posting rights and API (served by
//     tools/serve.mjs under /sr/member/).
// Run it after changing the channel page:
//   node tools/build-race-member.mjs
// tests/tipping-ring.spec.js fails if the page is out of date.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { CHANNEL_DIR, EW_TERMS, MEMBER_API, RACE_MEMBER, readBoot, readField, readRaceId } from './race-member.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
export const SOURCE = join(root, CHANNEL_DIR, 'index.html');
export const TARGET = join(root, CHANNEL_DIR, 'member', 'index.html');

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function swap(html, from, to, what) {
  if (!from.test(html)) throw new Error(`the channel page has no ${what}`);
  return html.replace(from, to);
}

export function buildRaceMember(source) {
  const html = source.replace(/\r\n/g, '\n');
  const boot = readBoot(html);
  const field = readField(html);
  const raceId = readRaceId(html);
  const title = boot.channel.title;
  let page = html;

  // The bar: the member's initials (channel.html, {% if me %}).
  page = swap(page, /\n\s*<a class="pd-btn pd-btn--gold pd-btn--sm" href="[^"]*">Sign in<\/a>/,
    `\n      <span class="pd-me" title="Signed in as ${esc(RACE_MEMBER.name)}"><a href="${esc(RACE_MEMBER.url)}"><span class="pd-av pd-av--sm" style="--av:${RACE_MEMBER.colour}">${esc(RACE_MEMBER.initials)}</span></a></span>`,
    'Sign in button in the bar');

  // The message box, with Tip (channel.html, {% if posting.ok %}).
  page = swap(page, /<div class="pd-gate">[\s\S]*?<div class="pd-gate__acts">[\s\S]*?<\/div>\s*<\/div>/, `<form class="pd-compose__box" data-form="compose" novalidate>
          <ul class="pd-mentions" role="listbox" aria-label="Members" hidden></ul>
          <div class="pd-replying" hidden>
            <svg><use href="#i-reply"/></svg><span>Replying to <b data-reply-name></b></span>
            <button type="button" data-act="unreply" aria-label="Cancel reply"><svg><use href="#i-x"/></svg></button>
          </div>
          <div class="pd-compose__row">
            <button class="pd-compose__tip pd-when-open" type="button" data-act="tip" aria-label="Post a tip"><svg><use href="#i-flag"/></svg><span>Tip</span></button>
            <label class="pd-sr" for="pd-input">Message ${esc(title)}</label>
            <textarea id="pd-input" rows="1" maxlength="1000" placeholder="Say something about the ${esc(title.split(' ').pop())}…" autocomplete="off"></textarea>
            <button class="pd-compose__send" type="submit" aria-label="Send" disabled><svg><use href="#i-send"/></svg></button>
          </div>
          <p class="pd-compose__hint"><span>Enter to send · Shift + Enter for a new line</span><span class="pd-compose__count" data-count></span></p>
        </form>`, 'sign-in panel (.pd-gate)');

  // Your tip, not tipped yet, and the Post your tip sheet (panels/_mytip.html).
  const options = field.map((r) => `
          <div class="pd-pick__opt">
            <input type="radio" name="runner" id="pick-${r.id}" value="${r.id}" data-name="${esc(r.name)}" data-odds="${esc(r.odds)}"${r.nr ? ' disabled' : ''}>
            <label for="pick-${r.id}">
              ${r.silk ? `<img src="${esc(r.silk)}" alt="">` : '<span></span>'}
              <span><b>${esc(r.number)}. ${esc(r.name)}</b><small>${r.nr ? 'Non-runner' : `${esc(r.jockey)} · ${esc(r.trainer)}`}</small></span>
              <span>${r.nr ? '' : esc(r.odds)}</span>
            </label>
          </div>`).join('');
  page = swap(page, /<section class="pd-mytip" data-tip-url="[^"]*">[\s\S]*?<\/section>/, `<section class="pd-mytip" data-tip-url="${MEMBER_API}race/${raceId}/tip/">
    <div class="pd-mytip__none" data-mytip="none">
      <p class="pd-mytip__title">Your tip</p>
        <p class="pd-mytip__text">You haven't tipped this race. Tips lock at the off and can't be changed once posted.</p>
        <button class="pd-btn pd-btn--gold pd-btn--block pd-when-open" type="button" data-act="tip"><svg><use href="#i-flag"/></svg>Post a tip</button>
    </div>
    <div class="pd-mytip__done" data-mytip="done" hidden>
      <p class="pd-mytip__title">Your tip <span class="pd-mytip__stamp"><svg><use href="#i-lock"/></svg><span data-mytip-at></span></span></p>
      <div class="pd-mytip__horse"><img data-mytip-silk src="" alt="" hidden><span><b data-mytip-horse></b><small data-mytip-bet></small></span></div>
    </div>
</section>

<dialog class="pd-sheet" id="pd-tipsheet" aria-labelledby="pd-tipsheet-title">
  <form method="dialog" class="pd-sheet__form" data-form="tip">
    <header class="pd-sheet__head">
      <div>
        <p class="pd-kicker">${esc(title)} · Tips lock at the off</p>
        <h2 id="pd-tipsheet-title">Post your tip</h2>
      </div>
      <button class="pd-iconbtn" type="submit" value="cancel" formnovalidate aria-label="Close"><svg><use href="#i-x"/></svg></button>
    </header>
    <fieldset class="pd-pick">
      <legend class="pd-sr">Runner</legend>
      <div class="pd-pick__list">${options}
      </div>
    </fieldset>
    <fieldset class="pd-seg">
      <legend>Bet type</legend>
      <label><input type="radio" name="bet" value="win" checked><span>Win</span></label>
      <label><input type="radio" name="bet" value="each_way"><span>Each-way</span></label>
    </fieldset>
    <p class="pd-field__note" style="margin:6px 0 0">Each-way terms now: ${EW_TERMS}. They're fixed when you post.</p>
    <label class="pd-why">
      <span>Why? <small>Optional, shown with your tip</small></span>
      <textarea name="why" rows="2" maxlength="280" placeholder="What makes this one the pick?"></textarea>
    </label>
    <footer class="pd-sheet__foot">
      <p><svg><use href="#i-lock"/></svg>Once posted, a tip is timestamped and can't be changed.</p>
      <button class="pd-btn pd-btn--gold" type="submit" value="post" data-tip-submit disabled>Choose a runner</button>
    </footer>
  </form>
</dialog>`, '"Your tip" box (.pd-mytip)');

  // The boot data: the member, their posting rights, and the member API.
  const api = (url) => (url.startsWith('/paddock/api/') ? url.replace('/paddock/api/', MEMBER_API) : url);
  Object.assign(boot, {
    me: RACE_MEMBER,
    posting: { ok: true, code: '', message: '' },
    csrf: 'sandbox-member-preview',
    my_slug: 'formfinder',
    urls: Object.fromEntries(Object.entries(boot.urls).map(([k, v]) => [k, api(v)])),
  });
  page = page.replace(/(<script id="pd-boot" type="application\/json">)[\s\S]*?(<\/script>)/, (_, a, b) => a + JSON.stringify(boot) + b);

  return page
    .replace('data-auth="out"', 'data-auth="in"')
    .replaceAll('"../../../', '"../../../../')
    .replace(/<title>/, '<title>Signed in · ')
    .replace('\n', '\n<!-- Built by tools/build-race-member.mjs from ../index.html: edit that, then run the build. -->\n');
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  mkdirSync(dirname(TARGET), { recursive: true });
  writeFileSync(TARGET, buildRaceMember(readFileSync(SOURCE, 'utf8')));
  console.log(`Wrote ${TARGET}`);
}
