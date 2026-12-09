// Zero-dependency static server for the sandbox. Playwright starts it for
// every test run; `npm run serve` starts it for manual previews.
import { createServer } from 'node:http';
import { createReadStream, readFileSync, statSync } from 'node:fs';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as member from './parade-member.mjs';
import * as raceMember from './race-member.mjs';

const DEFAULT_PORT = 8080;
const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.avif': 'image/avif',
  '.gif': 'image/gif',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
};

export function startServer({ root, port = DEFAULT_PORT } = {}) {
  const siteRoot = resolve(root ?? join(fileURLToPath(import.meta.url), '..', '..'));

  // The trail's live feed, replayed. trail_live.js polls /trail/live/ and
  // paints what comes back: races settling, the fox marker moving, the
  // counter and tier record ticking. A static snapshot has nothing to
  // poll, so the page would sit frozen. Each request returns the next
  // frame of fixtures/trail-live-timeline.json (a recorded day, built
  // from the app's own figures) and holds on the last one.
  // `?sim=reset` starts the day again, `?sim=last` jumps to the finished
  // day, `?sim=N` to one frame.
  // Each viewer walks the recording at their own pace, tracked by a
  // cookie: one browser watching the day settle must not fast-forward
  // another's, and every test gets its own fresh day.
  const timelinePath = join(siteRoot, 'fixtures', 'trail-live-timeline.json');
  const positions = new Map();
  let frames = null;

  function viewerId(req, res) {
    const found = /(?:^|;\s*)trail_sim=([a-z0-9]+)/.exec(req.headers.cookie ?? '');
    if (found) return found[1];
    const id = Math.random().toString(36).slice(2, 10);
    res.setHeader('Set-Cookie', `trail_sim=${id}; Path=/; SameSite=Lax`);
    return id;
  }

  function serveLiveFrame(url, req, res) {
    const id = viewerId(req, res);
    let frame = positions.get(id) ?? 0;
    if (frames === null) {
      try {
        frames = JSON.parse(readFileSync(timelinePath, 'utf8')).frames;
      } catch {
        frames = [];
      }
    }
    if (!frames.length) {
      res.writeHead(503, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'fixtures/trail-live-timeline.json is missing' }));
      return;
    }
    const sim = url.searchParams.get('sim');
    if (sim === 'reset') frame = 0;
    else if (sim === 'last') frame = frames.length - 1;
    else if (sim !== null && Number.isInteger(Number(sim))) frame = Number(sim);
    else if (frame < frames.length - 1) frame += 1;
    frame = Math.min(Math.max(frame, 0), frames.length - 1);
    positions.set(id, frame);
    res.writeHead(200, {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      // Which frame of the recording this is, for anyone watching the
      // network panel while they work on the live states.
      'X-Trail-Frame': `${frame + 1}/${frames.length}`,
    });
    res.end(JSON.stringify(frames[frame]));
  }

  // The Wire's search: up to 12 stories whose title, summary, desk or
  // date contain what was typed, in the order the fixture lists them.
  const searchPath = join(siteRoot, 'fixtures', 'news-search.json');
  const SEARCH_LIMIT = 12;

  function serveNewsSearch(url, res) {
    let stories = [];
    try {
      stories = JSON.parse(readFileSync(searchPath, 'utf8')).stories;
    } catch {
      res.writeHead(503, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ error: 'fixtures/news-search.json is missing' }));
      return;
    }
    const query = (url.searchParams.get('q') ?? '').trim();
    const needle = query.toLowerCase();
    const results = needle
      ? stories
        .filter((story) => [story.title, story.summary, story.desk, story.when].join(' ').toLowerCase().includes(needle))
        .slice(0, SEARCH_LIMIT)
        .map(({ title, desk, when, url: link }) => ({ title, desk, when, url: link }))
      : [];
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(JSON.stringify({ query, results }));
  }

  // The Card's form posts the address (and the CSRF token Django checks)
  // as a normal form. wire_card.js asks for JSON and shows the message;
  // without JavaScript the browser follows the redirect back to the Card.
  const SIGNUP_BODY_LIMIT = 4096;
  const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

  function serveCardSignup(req, res) {
    if (req.method !== 'POST') {
      res.writeHead(405, { Allow: 'POST' }).end();
      return;
    }
    let body = '';
    req.setEncoding('utf8');
    req.on('data', (chunk) => {
      body += chunk;
      if (body.length > SIGNUP_BODY_LIMIT) {
        res.writeHead(413).end();
        req.destroy();
      }
    });
    req.on('end', () => {
      if (res.writableEnded) return;
      const email = (new URLSearchParams(body).get('email') ?? '').trim();
      const valid = EMAIL.test(email);
      if (!/application\/json/.test(req.headers.accept ?? '')) {
        res.writeHead(303, { Location: '/news/#card' }).end();
        return;
      }
      res.writeHead(valid ? 200 : 400, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end(JSON.stringify(valid
        ? { ok: true, message: `You're on the list. The next Card comes to ${email} at 10:00 on the next race day.` }
        : { ok: false, error: 'That email address does not look right. Check it and try again.' }));
    });
  }

  // The Parade Ring's live site, recorded. fixtures/parade-ring-live.json
  // holds what saturday-racing.com answered on 1 December 2026 at 14:48:
  // the conversation list with no query and with each topic, area and sort,
  // keyed by the query, and the Racing today section of the Parade Ring
  // page. A query it doesn't hold (a search, a topic with a sort, a second
  // page) is worked out from it, as the live API would answer.
  const paradeRingPath = join(siteRoot, 'fixtures', 'parade-ring-live.json');

  function paradeRingRecording(res) {
    try {
      return JSON.parse(readFileSync(paradeRingPath, 'utf8'));
    } catch {
      res.writeHead(503, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ error: 'fixtures/parade-ring-live.json is missing' }));
      return null;
    }
  }

  function sendJson(res, status, body) {
    res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(JSON.stringify(body));
  }

  // The list for a query, held or worked out. show=unanswered is the
  // threads nobody has replied to (parade_ring.browse); a member's view
  // (keep) narrows it further. older=1 changes nothing: the recording has
  // no conversation quiet for 30 days.
  function paradeRingAnswer(recording, searchParams, keep = null) {
    const answers = recording.conversations;
    const params = new URLSearchParams(searchParams);
    const show = params.get('show') ?? '';
    params.delete('show');
    params.delete('older');
    let answer = answers[[...params].map(([key, value]) => `${key}=${value}`).join('&')];
    if (!answer || show || keep) {
      const topic = params.get('topic') ? `topic=${params.get('topic')}` : params.get('area') ? `area=${params.get('area')}` : '';
      const order = (answers[`sort=${params.get('sort')}`] ?? answers['']).threads.map((thread) => thread.id);
      const words = (params.get('q') ?? '').toLowerCase().split(/\s+/).filter(Boolean);
      const page = Math.max(1, Number(params.get('page')) || 1);
      const threads = page > 1 ? [] : (answers[topic]?.threads ?? [])
        .filter((thread) => {
          const text = [thread.title, thread.excerpt, thread.author?.name, thread.chip, thread.where?.label].join(' ').toLowerCase();
          return words.every((word) => text.includes(word));
        })
        .filter((thread) => show !== 'unanswered' || (!thread.room && !thread.replies))
        .filter((thread) => !keep || keep(show, thread))
        .sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));
      answer = { ...answers[''], threads, total: threads.length, has_more: false, page, pages: 1, query: Object.fromEntries(searchParams) };
    }
    return answer;
  }

  function serveParadeRingConversations(url, res) {
    const recording = paradeRingRecording(res);
    if (!recording) return;
    sendJson(res, 200, paradeRingAnswer(recording, url.searchParams));
  }

  // The same page signed in as RaceReader (paddock/parade-ring/member/,
  // tools/parade-member.mjs): the list decorated as the live API decorates
  // it for a member, and what a member posts (save, delete their own
  // thread, show or hide themselves, the still-here beat) answered as the
  // live API answers. Each viewer's saves and deletions are their own,
  // tracked by the same cookie as the trail, so tests don't share them.
  const members = new Map();
  function memberOf(req, res) {
    const id = viewerId(req, res);
    if (!members.has(id)) members.set(id, { saved: new Set(member.SAVED), deleted: new Set(), shown: member.MEMBER.shown, likes: new Set() });
    return members.get(id);
  }

  function readJson(req) {
    return new Promise((done) => {
      let body = '';
      req.on('data', (chunk) => { body += chunk; if (body.length > 10000) req.destroy(); });
      req.on('end', () => { try { done(JSON.parse(body || '{}')); } catch { done(null); } });
    });
  }

  // The Tipping Ring race channel signed in as FormFinder
  // (paddock/c/<race>/member/, tools/race-member.mjs): the messages a
  // member posts, their one tip, and likes, answered as the live API
  // answers them. The field comes from the channel page itself, so a tip
  // carries the runner's real silk and odds. Each viewer's tip is their
  // own, by the same cookie, so every test starts untipped.
  // A page opened with ?at= (below) keeps that clock here too, so what the
  // member posts is stamped at the page's time.
  const raceViewers = new Map();
  const clocks = new Map();
  async function serveRaceMember(rest, req, res) {
    const id = viewerId(req, res);
    if (!raceViewers.has(id)) raceViewers.set(id, { tip: null, likes: new Map() });
    const me = raceViewers.get(id);
    const now = new Date(Date.now() + (clocks.get(id) ?? 0));
    const channel = raceMember.CHANNEL_DIR.split('/').pop();
    if (req.method === 'GET') {
      if (rest === `c/${channel}/messages/`) { sendJson(res, 200, { messages: [], has_more: false }); return true; }
      if (rest === 'notifications/') { sendJson(res, 200, { items: [], unread: 0 }); return true; }
      if (rest.startsWith('members/') || rest.startsWith('search/')) { sendJson(res, 200, { members: [], results: [] }); return true; }
      return false;
    }
    if (!['POST', 'DELETE'].includes(req.method)) return false;
    // Only the race page's own addresses: anything else (the Parade Ring
    // member's) is left unread for serveParadeRingMember.
    const ours = [`c/${channel}/messages/`, `c/${channel}/follow/`, 'notifications/read/'].includes(rest)
      || /^(race\/\d+\/tip|messages\/\d+\/(like|report))\/$/.test(rest);
    if (!ours) return false;
    if (!req.headers['x-csrftoken']) { sendJson(res, 403, { error: 'Refresh the page and try again.' }); return true; }
    const body = await readJson(req);
    if (body === null) { sendJson(res, 400, { error: 'That request could not be read.' }); return true; }
    if (rest === `c/${channel}/messages/` && req.method === 'POST') {
      if (!String(body.body || '').trim()) { sendJson(res, 400, { error: 'Write something first.' }); return true; }
      sendJson(res, 201, { ok: true, created: true, message: raceMember.messageFor(body.body, now) });
      return true;
    }
    let found = /^race\/(\d+)\/tip\/$/.exec(rest);
    if (found && req.method === 'POST') {
      const page = readFileSync(join(siteRoot, raceMember.CHANNEL_DIR, 'index.html'), 'utf8');
      if (Number(found[1]) !== raceMember.readRaceId(page)) { sendJson(res, 404, { error: 'That race has gone.' }); return true; }
      if (me.tip) { sendJson(res, 409, { error: "You've tipped this race. Tips can't be changed." }); return true; }
      const field = raceMember.readField(page);
      const runner = field.find((r) => r.id === Number(body.runner));
      if (!runner || runner.nr) { sendJson(res, 400, { error: 'Pick a runner in this race.' }); return true; }
      const answer = raceMember.tipFor(runner, { bet: body.bet, why: body.why, at: now });
      me.tip = answer.tip;
      const counts = Object.fromEntries(field.map((r) => [r.id, r.tips + (r.id === runner.id ? 1 : 0)]));
      sendJson(res, 201, { ok: true, ...answer, counts });
      return true;
    }
    found = /^messages\/(\d+)\/like\/$/.exec(rest);
    if (found) {
      const boot = raceMember.readBoot(readFileSync(join(siteRoot, raceMember.CHANNEL_DIR, 'index.html'), 'utf8'));
      const base = boot.messages.find((m) => m.id === Number(found[1]))?.likes ?? 0;
      if (req.method === 'POST') me.likes.set(found[1], true); else me.likes.delete(found[1]);
      sendJson(res, 200, { ok: true, likes: base + (me.likes.has(found[1]) ? 1 : 0), liked: me.likes.has(found[1]) });
      return true;
    }
    // Follow, mark read, report: taken, as the live API takes them.
    sendJson(res, 200, { ok: true });
    return true;
  }

  async function serveParadeRingMember(urlPath, url, req, res) {
    const rest = urlPath.slice(member.MEMBER_API.length);
    if (await serveRaceMember(rest, req, res)) return;
    const me = memberOf(req, res);
    if (rest === 'parade-ring/') {
      const recording = paradeRingRecording(res);
      if (!recording) return;
      const keep = (show, thread) => !me.deleted.has(thread.slug) && member.inView(show, thread, me.saved);
      const answer = paradeRingAnswer(recording, url.searchParams, keep);
      sendJson(res, 200, { ...answer, threads: answer.threads.map((thread) => member.decorate(thread, me.saved)) });
      return;
    }
    // A card's Like, as the live API's messages/<id>/like/ answers it:
    // POST likes, DELETE takes it back.
    let liking = /^parade-ring\/likes\/(\d+)\/$/.exec(rest);
    if (liking && ['POST', 'DELETE'].includes(req.method)) {
      if (!req.headers['x-csrftoken']) { sendJson(res, 403, { error: 'Refresh the page and try again.' }); return; }
      const recording = paradeRingRecording(res);
      if (!recording) return;
      const thread = recording.conversations[''].threads.find((t) => String(t.id) === liking[1]);
      if (!thread) { sendJson(res, 404, { error: 'That message is no longer up.' }); return; }
      if (req.method === 'POST') me.likes.add(thread.id); else me.likes.delete(thread.id);
      sendJson(res, 200, { ok: true, likes: (thread.likes || 0) + (me.likes.has(thread.id) ? 1 : 0), liked: me.likes.has(thread.id) });
      return;
    }
    if (req.method !== 'POST') { res.writeHead(405, { Allow: 'POST' }).end(); return; }
    if (!req.headers['x-csrftoken']) { sendJson(res, 403, { error: 'Refresh the page and try again.' }); return; }
    const body = await readJson(req);
    if (body === null) { sendJson(res, 400, { error: 'That request could not be read.' }); return; }
    let found = /^c\/([a-z0-9-]+)\/save\/$/.exec(rest);
    if (found) {
      const recording = paradeRingRecording(res);
      if (!recording) return;
      const thread = recording.conversations[''].threads.find((t) => t.slug === found[1]);
      if (!thread) { sendJson(res, 404, { error: 'That conversation has gone.' }); return; }
      if (body.on) me.saved.add(thread.id); else me.saved.delete(thread.id);
      sendJson(res, 200, { ok: true, saved: me.saved.has(thread.id) });
      return;
    }
    found = /^threads\/([a-z0-9-]+)\/delete\/$/.exec(rest);
    if (found) {
      const recording = paradeRingRecording(res);
      if (!recording) return;
      const thread = recording.conversations[''].threads.find((t) => t.slug === found[1]);
      if (!thread || thread.room || thread.author?.id !== member.MEMBER.id) { sendJson(res, 403, { error: 'You can only delete your own thread.' }); return; }
      me.deleted.add(thread.slug);
      sendJson(res, 200, { ok: true, outcome: thread.replies ? 'opening' : 'thread', redirect: '/paddock/parade-ring/' });
      return;
    }
    if (rest === 'notifications/prefs/') {
      if (typeof body.show_online === 'boolean') me.shown = body.show_online;
      sendJson(res, 200, { ok: true, show_online: me.shown });
      return;
    }
    if (rest === 'here/') { sendJson(res, 200, { ok: true }); return; }
    sendJson(res, 404, { error: 'Not found' });
  }

  function serveParadeRingPage(res) {
    const recording = paradeRingRecording(res);
    if (!recording) return;
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(`<!doctype html>\n<html lang="en-GB"><head><meta charset="utf-8"><title>The Parade Ring</title></head>\n<body>${recording.racing_rail}</body></html>\n`);
  }

  // The DEN's answers, recorded. fixtures/den-live.json holds what
  // saturday-racing.com answered a visitor who is not signed in on
  // 7 December 2026: each free command (quick, by its action), the answer
  // for each race the cards' race buttons name (race, by action and race
  // id), "Honest Record" (a starter the page sends as a question, streamed)
  // and the gate any other question meets ("Join the Cubs to ask LLaMa…"),
  // so the page never reaches the live site or spends its AI. A free
  // command typed or picked from the "/" palette (typed, by its words) is
  // answered like its button, streamed as the live site streams it.
  const denPath = join(siteRoot, 'fixtures', 'den-live.json');
  let denRecording = null;

  function denAnswer(res) {
    if (denRecording) return denRecording;
    try {
      denRecording = JSON.parse(readFileSync(denPath, 'utf8'));
    } catch {
      sendJson(res, 503, { error: 'fixtures/den-live.json is missing' });
    }
    return denRecording;
  }

  async function serveDen(endpoint, req, res) {
    if (req.method !== 'POST') { sendJson(res, 405, { error: 'method_not_allowed' }); return; }
    // The thumbs and the page's events are taken and dropped.
    if (endpoint === 'feedback' || endpoint === 'event') {
      req.resume();
      req.on('end', () => sendJson(res, 200, { ok: true }));
      return;
    }
    const recording = denAnswer(res);
    if (!recording) return;
    const body = (await readJson(req)) ?? {};
    const held = (answers, key) => (Object.hasOwn(answers, key) ? answers[key] : undefined);
    if (endpoint === 'quick') {
      const raceId = body.action_args?.race_id;
      const answer = raceId != null ? held(recording.race, `${body.action}:${raceId}`) : held(recording.quick, String(body.action ?? ''));
      if (!answer) { sendJson(res, 404, { error: raceId != null ? 'unknown_race' : 'unknown_action' }); return; }
      sendJson(res, answer.status, body.conversation_id ? { ...answer.body, conversation_id: body.conversation_id } : answer.body);
      return;
    }
    if (endpoint === 'ask/stream' || endpoint === 'ask') {
      const question = String(body.question ?? '').trim().toLowerCase().replace(/[.!?\s]+$/, '');
      const honest = recording.ask.honest_record;
      const typed = held(recording.quick, held(recording.typed, question));
      let stream = null;
      if (endpoint === 'ask/stream' && question === honest.question.toLowerCase()) stream = honest.stream;
      else if (endpoint === 'ask/stream' && typed?.status === 200) {
        // as den.js reads the live stream: the words, then the finished card
        stream = [
          { type: 'text_delta', text: typed.body.reply ?? '' },
          { type: 'done', ...typed.body, conversation_id: body.conversation_id || typed.body.conversation_id },
        ].map((frame) => `data: ${JSON.stringify(frame)}\n\n`).join('');
      }
      if (stream) {
        res.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-store' });
        res.end(stream);
        return;
      }
      sendJson(res, recording.ask.gate.status, recording.ask.gate.body);
      return;
    }
    sendJson(res, 404, { error: 'not_found' });
  }

  const server = createServer((req, res) => {
    const url = new URL(req.url, 'http://localhost');
    const urlPath = decodeURIComponent(url.pathname);
    if (urlPath === '/trail/live/' || urlPath === '/trail/live') {
      serveLiveFrame(url, req, res);
      return;
    }
    // Fox Signals. A race page asks for its race's live.json once a
    // minute and repaints from it. fixtures/fox-race-live.json (written
    // by tools/build-fox-signals.py) holds the recorded answer for each
    // race that has a page here, by the race's id, so a page stays
    // "live" and still.
    const liveRace = /^\/fox-signals\/race\/(\d+)\/live\.json$/.exec(urlPath);
    if (liveRace) {
      let feeds = {};
      try {
        feeds = JSON.parse(readFileSync(join(siteRoot, 'fixtures', 'fox-race-live.json'), 'utf8'));
      } catch {
        // No recording: every race answers 404, below.
      }
      const feed = feeds[liveRace[1]];
      res.writeHead(feed ? 200 : 404, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end(JSON.stringify(feed ?? { error: 'no recorded live.json for this race' }));
      return;
    }
    // Starring a race posts here. There is no Stable to save to, so the
    // answer says only that it arrived, and board_star.js keeps the star
    // as the press left it.
    if (urlPath === '/fox-signals/api/stable/toggle/') {
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end(JSON.stringify({ ok: true }));
      return;
    }
    // The Fox's Wire. The search panel on the news pages asks here as the
    // reader types, and lists what comes back. fixtures/news-search.json
    // holds the stories of the recorded day (31 October 2026); in the
    // Django site the view searches the published articles and letters.
    if (urlPath === '/news/search/') {
      serveNewsSearch(url, res);
      return;
    }
    // The 10:00 Card's sign-up. Nothing is stored: the answer says the
    // address was taken, or why it was not, as the Django view will.
    if (urlPath === '/news/card/subscribe/') {
      serveCardSignup(req, res);
      return;
    }
    // The Parade Ring (paddock/parade-ring/). Its script reads the live
    // site through two addresses under /sr/: the conversation list, with
    // the topic, area, sort, search and page the reader picks, and the
    // Parade Ring page itself, for Racing today. On the Vercel prototype
    // both pass through to saturday-racing.com; here they answer from the
    // recording above, so the page and its tests never reach the live
    // site. In the Django site the script reads /paddock/api/parade-ring/
    // and the page renders Racing today itself.
    if (urlPath === '/sr/paddock/api/parade-ring/') {
      serveParadeRingConversations(url, res);
      return;
    }
    if (urlPath === '/sr/paddock/parade-ring/') {
      serveParadeRingPage(res);
      return;
    }
    if (urlPath.startsWith(member.MEMBER_API)) {
      serveParadeRingMember(urlPath, url, req, res);
      return;
    }
    // The DEN (den/). den.js asks LLaMa at the addresses in #denApp's
    // data-*-url, all under /den/api/; they answer from the recording above.
    // In the Django site they are the DEN's own views.
    const denApi = /^\/den\/api\/(.+?)\/?$/.exec(urlPath);
    if (denApi) {
      serveDen(denApi[1], req, res);
      return;
    }
    let filePath = normalize(join(siteRoot, urlPath));
    if (filePath !== siteRoot && !filePath.startsWith(siteRoot + sep)) {
      res.writeHead(403).end();
      return;
    }
    try {
      if (statSync(filePath).isDirectory()) filePath = join(filePath, 'index.html');
      statSync(filePath);
    } catch {
      res.writeHead(404).end('Not found');
      return;
    }
    // ?at=<ISO time> sets the page's clock, so a race page recorded on a
    // past day can be seen before its off (tips open). The server adds a
    // small script to the page it sends; the page files never carry it.
    const at = Date.parse(url.searchParams.get('at') ?? '');
    if (extname(filePath).toLowerCase() === '.html' && !Number.isFinite(at) && /(?:^|;\s*)trail_sim=/.test(req.headers.cookie ?? '')) {
      clocks.delete(viewerId(req, res));
    }
    if (extname(filePath).toLowerCase() === '.html' && Number.isFinite(at)) {
      clocks.set(viewerId(req, res), at - Date.now());
      const shim = `<script>(function(){var d=${at}-Date.now(),N=Date.now,R=Date;function D(){var a=[].slice.call(arguments);return a.length?new (Function.prototype.bind.apply(R,[null].concat(a)))():new R(N()+d);}D.prototype=R.prototype;D.now=function(){return N()+d;};D.parse=R.parse;D.UTC=R.UTC;window.Date=D;})();</script>`;
      const html = readFileSync(filePath, 'utf8').replace(/<head[^>]*>/i, (open) => open + shim);
      res.writeHead(200, { 'Content-Type': MIME_TYPES['.html'], 'Cache-Control': 'no-store' });
      res.end(html);
      return;
    }
    res.writeHead(200, {
      'Content-Type': MIME_TYPES[extname(filePath).toLowerCase()] ?? 'application/octet-stream',
      'Cache-Control': 'no-store',
    });
    createReadStream(filePath).pipe(res);
  });

  return new Promise((done) => server.listen(port, () => done(server)));
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT) || DEFAULT_PORT;
  const root = process.argv[2];
  startServer({ root, port }).then(() => console.log(`Serving on http://localhost:${port}/`));
}
