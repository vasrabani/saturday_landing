// The Tipping Ring race channel as a signed-in member sees it, for the
// sandbox (paddock/c/thurles-2026-12-03-1130/member/).
//
// The Django channel template prints the same page for everyone, with the
// member's parts in place of the visitor's: their initials in the bar, the
// message box (with Tip) in place of the sign-in panel, "Your tip" and the
// Post your tip sheet (panels/_mytip.html), and the member in the boot
// data. The sandbox has no members, so this module plays one: FormFinder,
// made up, who hasn't tipped this race yet. tools/build-race-member.mjs
// writes the page with it; tools/serve.mjs answers the page's API under
// /sr/member/ as the live API answers a member. Nothing reaches the live site.

export const CHANNEL_DIR = 'paddock/c/thurles-2026-12-03-1130';

export const RACE_MEMBER = {
  id: 9004, name: 'FormFinder', initials: 'FO', colour: '#5b2a6e', url: '/cubs/formfinder/', staff: false, fox: false,
};

export const MEMBER_API = '/sr/member/paddock/api/';

// Each-way terms for an 11-runner chase, as the site shows them.
export const EW_TERMS = '1/5 odds, 3 places';

const NAMED = { amp: '&', quot: '"', apos: "'", lt: '<', gt: '>', nbsp: ' ' };
const decode = (s) => s.replace(/&(?:#x([0-9a-f]+)|#(\d+)|([a-z]+));/gi, (all, hex, dec, name) => (
  hex ? String.fromCodePoint(parseInt(hex, 16)) : dec ? String.fromCodePoint(Number(dec)) : NAMED[name.toLowerCase()] ?? all));

// The field as the page prints it: one entry per runner row.
export function readField(html) {
  const rows = [...html.matchAll(/<li class="pd-runner([^"]*)" data-runner="(\d+)" data-tips="(\d+)"[^>]*>([\s\S]*?)<\/li>/g)];
  return rows.map(([, cls, id, tips, row]) => {
    const pick = (re) => (re.exec(row) || [])[1] || '';
    const [jockey = '', trainer = ''] = decode(pick(/class="pd-runner__jt">([^<]*)</)).split(' · ');
    return {
      id: Number(id), tips: Number(tips), nr: cls.includes('is-nr'),
      number: pick(/class="pd-runner__no">([^<]*)</),
      silk: decode(pick(/class="pd-runner__silk" src="([^"]*)"/)),
      name: decode(pick(/class="pd-runner__name"[^>]*>([^<]*)</)),
      url: decode(pick(/class="pd-runner__name" href="([^"]*)"/)),
      jockey, trainer,
      odds: decode(pick(/class="pd-runner__price">([^<]*)</)),
    };
  });
}

// The race's own id, from the tip address the page carries.
export function readRaceId(html) {
  return Number((/data-tip-url="\/paddock\/api\/race\/(\d+)\/tip\/"/.exec(html) || [])[1] || 0);
}

// The boot data's messages (for their likes).
export function readBoot(html) {
  const found = /<script id="pd-boot" type="application\/json">([\s\S]*?)<\/script>/.exec(html);
  if (!found) throw new Error('the channel page has no #pd-boot');
  return JSON.parse(found[1]);
}

// A tip as tips.serialize_tip gives it, and its message as messages.serialize does.
export function tipFor(runner, { bet, why, at }) {
  const time = at.toISOString().slice(11, 16);
  const ew = bet === 'each_way';
  const tip = {
    id: 1, runner: runner.id, number: runner.number, horse: runner.name, horse_url: runner.url, silk: runner.silk,
    jockey: runner.jockey, trainer: runner.trainer, bet: ew ? 'each_way' : 'win', bet_label: ew ? 'Each way' : 'Win',
    bet_short: ew ? 'Each-way' : 'Win', odds: runner.odds || 'SP', terms: ew ? EW_TERMS : '',
    why: String(why || '').slice(0, 280), at: at.toISOString(), time, stamp: at.toISOString().slice(11, 19),
  };
  const message = {
    id: 990000 + Math.floor(Math.random() * 9999), kind: 'tip', state: 'published', author: RACE_MEMBER, html: '', body: '',
    tip, at: at.toISOString(), time, day: at.toISOString().slice(0, 10), likes: 0, liked: false, edited: false, parent: null, mine: true,
  };
  return { tip, message };
}

export function messageFor(body, at) {
  const esc = (s) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const text = String(body || '').trim().slice(0, 1000);
  return {
    id: 980000 + Math.floor(Math.random() * 9999), kind: 'text', state: 'published', author: RACE_MEMBER,
    html: text.split(/\n{2,}/).map((p) => `<p class="pd-msg__text">${esc(p).replace(/\n/g, '<br>')}</p>`).join(''),
    body: text, at: at.toISOString(), time: at.toISOString().slice(11, 16), day: at.toISOString().slice(0, 10),
    likes: 0, liked: false, edited: false, parent: null, mine: true,
    edit_until: new Date(at.getTime() + 5 * 60000).toISOString(),
  };
}
