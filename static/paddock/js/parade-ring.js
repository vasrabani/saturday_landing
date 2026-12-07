/* The Parade Ring, in Saturday Racing's theme, with the live site's data
   (the final design, round 8).
   The page arrives filled from a capture of saturday-racing.com, so it reads
   without scripts. This script then loads the live conversations and today's
   racing through the /sr/ rewrites (vercel.json, or serve.py locally) and
   keeps them fresh every minute. Topic chips, sort and search ask the live
   site; Share and Copy link give the live addresses; what only members can
   do (like, save, post, report, their own messages) offers the site's sign
   in. If the live site can't be reached, the page keeps working from the
   capture and says so in the footer. */
(() => {
  'use strict';

  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  window.prReady = true; /* the head script's guard: the cards may wait to rise into view */
  const DATA = JSON.parse($('#pr-data').textContent);
  const LIVE = DATA.live;
  /* the signed-in member, as the Django view prints them ({id, name, initials,
     colour, url, shown}); null for a reader who isn't signed in */
  const ME = DATA.me || null;
  const URLS = DATA.urls || {};
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  const icon = (name, cls = '') => `<svg${cls ? ` class="${cls}"` : ''} aria-hidden="true" focusable="false"><use href="#${name}"/></svg>`;
  /* every address the live site gives is a path on it; anything else is dropped */
  const live = path => {
    const p = String(path || '');
    if (/^\/(?!\/)/.test(p)) return LIVE + p;
    if (p.startsWith(`${LIVE}/`)) return p;
    return '#';
  };
  /* what members do (save, delete) is posted to a path on this site, never elsewhere */
  const here = path => (/^\/(?!\/)/.test(String(path || '')) ? String(path) : '');

  /* ── time, the UK way ──────────────────────────────────────────────── */
  const UK_TIME = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', hour: '2-digit', minute: '2-digit' });
  const UK_DAY = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', day: 'numeric', month: 'short' });
  const UK_DATE = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/London' });
  function ago(iso) {
    const t = Date.parse(iso);
    if (!t) return '';
    const m = Math.floor(Math.max(0, Date.now() - t) / 60000);
    const h = Math.floor(m / 60);
    const d = Math.floor(h / 24);
    const say = (n, unit) => `${n} ${unit}${n === 1 ? '' : 's'} ago`;
    if (m < 1) return 'just now';
    if (m < 60) return say(m, 'minute');
    if (h < 24) return say(h, 'hour');
    if (d < 7) return say(d, 'day');
    if (d < 35) return say(Math.floor(d / 7), 'week');
    return UK_DAY.format(t);
  }

  /* ── toast ─────────────────────────────────────────────────────────── */
  const toastEl = $('.pr-toast');
  const toastText = $('[data-toast-text]', toastEl);
  const toastLink = $('[data-toast-link]', toastEl);
  function toast(msg, link) {
    toastText.textContent = msg;
    if (link) { toastLink.href = link.href; toastLink.textContent = link.label; toastLink.hidden = false; } else toastLink.hidden = true;
    toastEl.hidden = false;
    clearTimeout(toast.t);
    toast.t = setTimeout(() => { toastEl.hidden = true; }, link ? 6000 : 2800);
  }
  const signIn = what => toast(`Sign in to ${what}.`, { href: DATA.login, label: 'Sign in' });

  /* ── reading the live site ─────────────────────────────────────────── */
  async function fetchWithin(url, as, ms = 15000) {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), ms);
    try {
      /* same-origin: on the Django site the member's session comes with it */
      const r = await fetch(url, { signal: ctrl.signal, credentials: 'same-origin', headers: { Accept: as === 'json' ? 'application/json' : 'text/html' } });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return as === 'json' ? await r.json() : await r.text();
    } finally { clearTimeout(t); }
  }

  /* a member's change, posted as the site's API takes it (JSON, the CSRF token) */
  async function post(url, body, method = 'POST') {
    try {
      const res = await fetch(url, {
        method, credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json', 'X-CSRFToken': DATA.csrf || '' },
        body: JSON.stringify(body || {}),
      });
      let data = {};
      try { data = await res.json(); } catch (err) { /* an answer with no body */ }
      return { res, data };
    } catch (err) {
      return { res: null, data: { error: 'Couldn’t reach the Paddock. Check your connection.' } };
    }
  }
  const failed = data => toast(data.error || 'Something went wrong. Try again.');

  const FILTER_NAME = { today: 'Races Today', tips: 'Tips', form: 'Analysis', results: 'Results', commons: 'General' };
  const SHOW_NAME = { mine: 'My Messages', mentions: 'Mentions', following: 'Following', saved: 'Saved', unanswered: 'Unanswered' };
  /* channel: one channel's threads, from a channel's "See them all" link (the live site only) */
  const state = { filter: '', sort: 'active', q: '', show: '', older: false, channel: '' };
  const EVERYTHING = { filter: '', sort: 'active', q: '', show: '', older: false, channel: '' };
  const CHANNEL = DATA.channel || null;
  let mode = 'snapshot';
  let lastLive = 0;
  const plain = s => !s.filter && !s.q && !s.show && !s.older && !s.channel && s.sort === 'active';

  /* the query for a view: the same words the live page's address and API use */
  function paramsOf(s) {
    const p = new URLSearchParams();
    if (['today', 'tips', 'results'].includes(s.filter)) p.set('topic', s.filter);
    if (['form', 'commons'].includes(s.filter)) p.set('area', s.filter);
    if (s.show) p.set('show', s.show);
    if (s.older) p.set('older', '1');
    if (s.sort !== 'active') p.set('sort', s.sort);
    if (s.q) p.set('q', s.q);
    if (s.channel) p.set('channel', s.channel);
    return p;
  }
  function query(s, page) {
    const p = paramsOf(s);
    if (page > 1) p.set('page', String(page));
    const qs = p.toString();
    return `${DATA.api}${qs ? `?${qs}` : ''}`;
  }

  /* …and back again: the view an address asks for. A member's own views
     open only for a member; anything the page doesn't know is left out. */
  const MEMBER_SHOWS = ['mine', 'mentions', 'following', 'saved'];
  function stateFrom(search) {
    const p = new URLSearchParams(search);
    const topic = p.get('topic') || p.get('area') || '';
    const show = p.get('show') || '';
    return {
      filter: Object.prototype.hasOwnProperty.call(FILTER_NAME, topic) ? topic : '',
      sort: ['active', 'new', 'replies'].includes(p.get('sort')) ? p.get('sort') : 'active',
      q: (p.get('q') || '').trim().replace(/\s+/g, ' ').slice(0, 80),
      show: SHOW_NAME[show] && (ME || !MEMBER_SHOWS.includes(show)) ? show : '',
      older: p.get('older') === '1',
      channel: CHANNEL && p.get('channel') === CHANNEL.slug ? CHANNEL.slug : '',
    };
  }

  /* the address bar follows the view, so it can be shared, and Back steps through views */
  const BASE_TITLE = document.title;
  function syncAddress(push) {
    const qs = paramsOf(state).toString();
    const url = `${location.pathname}${qs ? `?${qs}` : ''}`;
    if (url !== `${location.pathname}${location.search}`) history[push ? 'pushState' : 'replaceState'](null, '', url);
    const named = [state.q && `“${state.q}”`, SHOW_NAME[state.show], state.filter && FILTER_NAME[state.filter],
      state.channel && CHANNEL.label].filter(Boolean);
    document.title = named.length ? `${named.join(' · ')} · ${BASE_TITLE}` : BASE_TITLE;
  }

  /* On the Django site the page is drawn for its own address (DATA.query):
     for that view the page's list is the answer as it stands. */
  function fromCapture(s) {
    if (DATA.query != null) {
      const at = stateFrom(DATA.query);
      if (['filter', 'sort', 'q', 'show', 'older', 'channel'].every(k => at[k] === s[k])) {
        return { threads: DATA.threads.slice(), total: Number(DATA.total) || DATA.threads.length, page: 1,
          more: Boolean(DATA.more), older: Number(DATA.older) || 0, live: false };
      }
    }
    const filters = DATA.filters || {};
    let list = DATA.threads.slice();
    if (s.filter) { const ids = filters[s.filter] || []; list = list.filter(t => ids.includes(t.id)); }
    /* the views the capture can answer; mentions and following need the live site */
    if (s.show === 'unanswered') { const ids = filters.unanswered || []; list = list.filter(t => ids.includes(t.id)); }
    else if (s.show === 'mine') list = list.filter(t => t.mine);
    else if (s.show === 'saved') list = list.filter(t => t.saved);
    else if (s.show) list = [];
    if (s.q) {
      const words = s.q.toLowerCase().split(/\s+/);
      list = list.filter(t => {
        const hay = [t.title, t.excerpt, t.author && t.author.name, t.chip, t.where && t.where.label].join(' ').toLowerCase();
        return words.every(w => hay.includes(w));
      });
    }
    const sorts = DATA.sorts || {};
    const order = sorts[s.sort] || sorts.active || [];
    const at = id => { const i = order.indexOf(id); return i < 0 ? order.length : i; };
    list.sort((a, b) => at(a.id) - at(b.id));
    return { threads: list, total: list.length, page: 1, more: false, older: 0, live: false };
  }

  /* keep: on a missed refresh, null (keep the live list on screen) rather than the capture */
  async function load(s, page = 1, keep = false) {
    try {
      const j = await fetchWithin(query(s, page), 'json');
      if (!j || !Array.isArray(j.threads)) throw new Error('not the conversation list');
      mode = 'live';
      lastLive = Date.now();
      return { threads: j.threads, total: typeof j.total === 'number' ? j.total : j.threads.length, page, more: Boolean(j.has_more), older: Number(j.hidden_older) || 0, live: true };
    } catch (err) {
      if (page > 1) throw err;
      if (keep && lastLive) return null;
      mode = 'snapshot';
      return fromCapture(s);
    }
  }

  /* ── writing it (the same markup tools/build.py writes) ─────────────── */
  const messagesIn = t => (t.room ? t.replies : t.replies + 1) || 0;

  /* A member is shown by their initials on their own colour, as the live
     site does; only the Fox has a picture. No member is given a picture
     they didn't choose. */
  const AV = DATA.avatars;
  const avatarOf = a => (a.fox ? AV.dir + AV.fox : '');
  const colourOf = a => (/^#[0-9a-f]{3,8}$/i.test(a.colour || '') ? ` style="--av: ${a.colour}"` : '');

  function postHTML(t, selected) {
    const a = t.author || {};
    const w = t.where || {};
    const id = Number(t.id) || 0;
    const name = a.name || 'Former member';
    const url = live(t.url);
    const staff = a.staff ? `<span class="pr-verified" title="Saturday Racing staff">${icon('m-verified')}<span class="pr-sr">Staff</span></span>` : '';
    const when = (mode === 'live' && t.last) || ago(t.at) || t.last || '';
    let tag = '';
    if (t.chip) {
      tag = w.area === 'ring'
        ? `<a class="pr-tag" href="${url}">${icon('m-horse')}${esc(t.chip)}</a>`
        : `<a class="pr-tag pr-tag--chan" href="${live(w.url || t.url)}">${esc(t.chip)}</a>`;
    }
    const text = t.room ? esc(t.excerpt) : `<b>${esc(t.title)}</b> ${esc(t.excerpt)}`;
    const n = Number(t.replies) || 0;
    const likes = Number(t.likes) || 0;
    const pic = avatarOf(a);
    /* what's new since the member last opened it (the live site's t.new) */
    const fresh = Number(t.new) || 0;
    const newPill = fresh ? `<span class="pr-newn">${fresh} new<span class="pr-sr"> since you last looked</span></span>` : '';
    const saveUrl = ME ? here(t.save_url) : '';
    const save = saveUrl ? saveHTML(saveUrl, Boolean(t.saved))
      : `<button class="pr-act" type="button" data-act="save">${icon('m-bookmark')}<span>Save</span></button>`;
    /* a member's own conversation: Edit (while the site allows it) and Delete; anyone else's: Report */
    const mine = Boolean(ME && t.mine);
    const delUrl = mine ? here(t.delete_url) : '';
    const own = mine ? `${t.can_edit ? `<a role="menuitem" href="${url}#edit">${icon('m-edit')}Edit</a>` : ''}`
      + `${delUrl ? `<button role="menuitem" class="is-danger" type="button" data-act="delete" data-url="${delUrl}" data-replies="${n}">${icon('m-trash')}Delete</button>` : ''}`
      : ME && t.report_url
        ? `<a role="menuitem" href="${live(t.report_url)}">${icon('m-alert')}Report</a>`
        : `<button role="menuitem" type="button" data-act="report" data-url="${url}">${icon('m-alert')}Report</button>`;
    return `
      <li class="pr-post${selected ? ' is-selected' : ''}${mine ? ' is-mine' : ''}${fresh ? ' is-new' : ''}" id="t${id}" data-id="${id}" data-author="${esc(name)}" data-url="${url}">
        <article class="pr-post__in" aria-labelledby="t${id}-name">
          ${pic ? `<img class="pr-av pr-av--photo" src="${pic}" alt="" width="54" height="54" decoding="async">` : `<span class="pr-av"${colourOf(a)} aria-hidden="true">${esc(a.initials || '?')}</span>`}
          <div class="pr-post__main">
            <p class="pr-post__head" id="t${id}-name"><a class="pr-post__name" href="${live(a.url)}">${esc(name)}</a>${staff}<span class="pr-post__when"><span aria-hidden="true">·</span> ${esc(when)}</span>${tag}${newPill}</p>
            <p class="pr-post__text">${text}</p>
            <div class="pr-post__acts">
              ${likeHTML(t, url, likes)}
              <a class="pr-act" href="${url}">${icon('m-comment')}<span>${esc(n ? t.replies_label : 'Reply')}</span></a>
              ${save}
              <button class="pr-act pr-act--share" type="button" data-act="share" data-url="${url}" data-title="${esc(t.title)}">${icon('m-share')}<span>Share</span></button>
            </div>
          </div>
          <div class="pr-more">
            <button class="pr-more__btn" type="button" data-act="more" aria-haspopup="menu" aria-expanded="false" aria-label="More for ${mine ? 'your' : `${esc(name)}’s`} conversation">${icon('m-dots')}</button>
            <div class="pr-menu" role="menu" hidden>
              <a role="menuitem" href="${url}">${icon('m-message')}Open the conversation</a>
              <button role="menuitem" type="button" data-act="copy" data-url="${url}">${icon('m-copy')}Copy link</button>
              ${own}
            </div>
          </div>
        </article>
      </li>`;
  }

  /* the thumb: the card's message (a thread's opening post, a room's latest),
     liked or not; like_url is where a Like goes (POST, and DELETE to take it back) */
  function likeHTML(t, url, likes) {
    const on = Boolean(ME && t.liked);
    const to = here(t.like_url);
    return `<button class="pr-like${on ? ' is-on' : ''}" type="button" data-act="like" data-url="${url}"${to ? ` data-like="${to}"` : ''}${ME && t.like_own ? ' data-own' : ''} `
      + `aria-pressed="${on}" aria-label="${on ? 'Liked' : 'Like'}. ${likes} like${likes === 1 ? '' : 's'}">${icon('m-thumb')}<span class="pr-like__n">${likes}</span></button>`;
  }
  function paintLike(btn, on, likes) {
    btn.classList.toggle('is-on', on);
    btn.setAttribute('aria-pressed', String(on));
    btn.setAttribute('aria-label', `${on ? 'Liked' : 'Like'}. ${likes} like${likes === 1 ? '' : 's'}`);
    $('.pr-like__n', btn).textContent = likes;
  }

  /* the bookmark, pressed or not: the live site's labels */
  function saveHTML(url, saved) {
    return `<button class="pr-act pr-save${saved ? ' is-on' : ''}" type="button" data-act="save" data-save="${url}" aria-pressed="${saved}" `
      + `aria-label="${saved ? 'Saved. Remove from Saved' : 'Save for later'}">${icon(saved ? 'm-bookmark-f' : 'm-bookmark')}<span>${saved ? 'Saved' : 'Save'}</span></button>`;
  }

  function facesHTML(people) {
    const shown = people.length > 8 ? people.slice(0, 7) : people;
    return shown.map(a => {
      const pic = avatarOf(a);
      const face = pic ? `<img src="${pic}" alt="" width="46" height="46" decoding="async">` : `<span aria-hidden="true">${esc(a.initials || '?')}</span>`;
      return `<li class="pr-member"><a href="${live(a.url)}" title="${esc(a.name)}"><span class="pr-face${pic ? ' pr-face--photo' : ''}"${pic ? '' : colourOf(a)}>${face}</span>`
        + `<span class="pr-member__name">${esc(a.name)}</span></a></li>`;
    }).join('')
      + (people.length > shown.length ? `<li class="pr-faces__more">+${people.length - shown.length}<span class="pr-sr"> more</span></li>` : '');
  }

  function trendHTML(list) {
    return [...list].sort((a, b) => (messagesIn(b) - messagesIn(a)) || (Date.parse(b.at) - Date.parse(a.at))).slice(0, 4)
      .map((t, i) => `<li><a href="${live(t.url)}"><span class="pr-trend__rank" aria-hidden="true">${i + 1}</span><span class="pr-trend__name">${esc(t.title)}</span>`
        + `<span class="pr-trend__n">${icon('m-comment')}${messagesIn(t)}<span class="pr-sr"> messages</span></span></a></li>`).join('');
  }

  /* a meeting's crest, by the same rule as tools/build.py (course_mark) */
  function courseMark(name) {
    const words = (String(name).split('(')[0].match(/[A-Za-z]+/g) || []).filter(w => !['on', 'the', 'of', 'upon'].includes(w.toLowerCase()));
    if (!words.length) return '?';
    return (words.length > 1 ? words[0][0] + words[1][0] : words[0].slice(0, 2)).toUpperCase();
  }

  /* the Paddock's Racing today card, read from the live page */
  function readToday(doc) {
    const sec = doc.querySelector('section.pd-racetoday');
    if (!sec) return { meetings: [], finished: [], more: null };
    const meetings = $$('.pd-racetoday__meeting', sec).map(m => ({
      course: ($('.pd-racetoday__course b', m) || {}).textContent || '',
      live: Boolean($('.pd-racetoday__live', m)),
      small: (($('small', m) || {}).textContent || '').replace(/\s+/g, ' ').trim(),
      times: $$('a.pd-racetoday__t', m).map(a => {
        const c = a.classList;
        return { time: (a.textContent.match(/\d\d:\d\d/) || [''])[0], href: a.getAttribute('href'), title: a.getAttribute('title') || '',
          state: c.contains('is-done') ? 'done' : c.contains('is-live') ? 'live' : c.contains('is-next') ? 'next' : '' };
      }).filter(t => t.time),
    })).filter(m => m.course);
    const finished = $$('.pd-racetoday__finished a', sec).map(a => [a.textContent.trim(), a.getAttribute('href')]);
    const more = $('a.pd-pcard__more', sec);
    return { meetings, finished, more: more ? [more.childNodes[0].textContent.trim(), more.getAttribute('href')] : null };
  }

  const STATE_SR = { done: ', finished', live: ', running now', next: ', next off' };
  function todayHTML(rt) {
    const out = rt.meetings.slice(0, 3).map(m => {
      const liveNow = m.live || m.times.some(t => t.state === 'live');
      const next = m.times.find(t => t.state === 'next');
      const badge = liveNow ? '<span class="pr-live">Live</span>'
        : next ? `<span class="pr-live pr-live--next">Next ${esc(next.time)}</span>`
          : '<span class="pr-live pr-live--done">Finished</span>';
      const races = (m.small.match(/(\d+) races/) || [])[1] || m.times.length;
      const first = (m.small.match(/first (\d\d:\d\d)/) || [])[1] || (m.times[0] ? m.times[0].time : '');
      const run = m.times.length ? Math.round(100 * m.times.filter(t => t.state === 'done').length / m.times.length) : 0;
      const chips = m.times.map(t => `<li><a class="pr-race${t.state ? ` is-${t.state}` : ''}" href="${live(t.href)}" title="${esc(t.title)}">`
        + `<span>${esc(t.time)}</span>${t.state === 'done' ? icon('m-check') : t.state === 'live' ? icon('m-play') : ''}`
        + `<span class="pr-sr">${STATE_SR[t.state] || ''}</span></a></li>`).join('');
      return `
      <div class="pr-meet">
        <span class="pr-meet__mark" aria-hidden="true">${esc(courseMark(m.course))}</span>
        <p class="pr-meet__name"><b>${esc(m.course)}</b><span>${esc(races)} races · First: ${esc(first)}</span></p>
        ${badge}
        <span class="pr-meet__run" aria-hidden="true"><i style="width: ${run}%"></i></span>
      </div>
      <ol class="pr-races" aria-label="${esc(m.course)} races">${chips}</ol>`;
    });
    const extra = rt.meetings.slice(3);
    if (extra.length) {
      out.push(`<p class="pr-today__done">Also racing: ${extra.map(m => {
        const t = m.times.find(x => x.state !== 'done') || m.times[0];
        return `<a href="${t ? live(t.href) : `${LIVE}/races/`}">${esc(m.course)}</a>`;
      }).join(', ')}</p>`);
    }
    if (!rt.meetings.length) out.push('<p class="pr-today__none">No more racing today. The next card is on the racecard page.</p>');
    if (rt.finished.length) out.push(`<p class="pr-today__done">Finished: ${rt.finished.map(([n, h]) => `<a href="${live(h)}">${esc(n)}</a>`).join(', ')}</p>`);
    if (rt.more) out.push(`<a class="pr-card__link pr-today__more" href="${live(rt.more[1])}">${esc(rt.more[0])} <span aria-hidden="true">→</span></a>`);
    return out.join('');
  }

  /* ── painting the page ─────────────────────────────────────────────── */
  const feed = $('[data-feed]');
  const empty = $('[data-empty]');
  const caught = $('[data-caught]');
  const countEl = $('[data-count]');
  const moreBox = $('[data-more]');
  const moreBtn = $('button', moreBox);
  const sortSel = $('[data-sort]');
  const sortLabel = $('[data-sort-label]');
  const input = $('#pr-q');
  const result = $('[data-search-result]');
  const todayBox = $('[data-today]');
  const freshEl = $('[data-fresh]');
  let shown = { threads: [], page: 1, more: false, sig: '' };

  const busyHere = () => openMenu || (feed.contains(document.activeElement) && document.activeElement !== feed);

  /* a new list of conversations comes in one after another (the CSS staggers them) */
  let animT = 0;
  function enter() {
    clearTimeout(animT);
    feed.setAttribute('data-anim', '');
    animT = setTimeout(() => feed.removeAttribute('data-anim'), 1200);
  }

  function paintFeed(res, quiet) {
    const sig = JSON.stringify(res.threads.map(t => [t.id, t.replies, t.likes, t.at, t.excerpt]));
    if (quiet && sig === shown.sig) {
      /* nothing new: only the times move on */
      res.threads.forEach(t => {
        const el = $(`#t${Number(t.id)} .pr-post__when`);
        if (el) el.innerHTML = `<span aria-hidden="true">·</span> ${esc((mode === 'live' && t.last) || ago(t.at) || t.last || '')}`;
      });
      return;
    }
    if (quiet && busyHere()) return;
    /* on a refresh, what's new or has moved on glows gold for a moment */
    const was = new Map(shown.threads.map(t => [t.id, `${t.replies}|${t.likes}|${t.at}`]));
    if (quiet) { clearTimeout(animT); feed.removeAttribute('data-anim'); } else enter();
    feed.innerHTML = res.threads.map((t, i) => postHTML(t, i === 0)).join('\n');
    if (quiet && was.size) {
      res.threads.forEach(t => {
        if (was.get(t.id) !== `${t.replies}|${t.likes}|${t.at}`) $(`#t${Number(t.id)}`)?.classList.add('is-fresh');
      });
    }
    shown = { threads: res.threads.slice(), page: res.page, more: res.more, sig };
    paintCountAndEmpty(res);
  }

  const olderEl = $('[data-older]');
  function paintCountAndEmpty({ total, older: hidden = 0 }) {
    $$('.pr-chip').forEach(c => {
      const on = (c.dataset.topic || c.dataset.area) === state.filter;
      c.classList.toggle('is-on', on);
      c.setAttribute('aria-pressed', String(on));
    });
    $$('.pr-view[data-show]').forEach(v => {
      const on = v.dataset.show === state.show;
      v.classList.toggle('is-on', on);
      if (on) v.setAttribute('aria-current', 'true'); else v.removeAttribute('aria-current');
    });
    /* the live site leaves out conversations with nothing new in 30 days, and says how many */
    olderEl.hidden = !hidden || state.older;
    $('[data-older-n]', olderEl).textContent = hidden;
    $('[data-older-s]', olderEl).textContent = hidden === 1 ? '' : 's';
    sortSel.value = state.sort;
    sortLabel.textContent = sortSel.options[sortSel.selectedIndex].text;
    const bits = [SHOW_NAME[state.show], state.filter && FILTER_NAME[state.filter], state.channel && `in ${CHANNEL.label}`,
      state.q && `matching “${state.q}”`, state.older && 'older included'].filter(Boolean);
    countEl.hidden = !bits.length;
    countEl.innerHTML = bits.length
      ? `<b>${total}</b> conversation${total === 1 ? '' : 's'} · ${esc(bits.join(' · '))}<button type="button" data-act="clear">Show everything</button>` : '';
    moreBox.hidden = !shown.more;
    const none = !shown.threads.length;
    empty.hidden = !none;
    caught.hidden = none || shown.more;
    if (none) {
      /* a member's views first, in the live site's words */
      const [title, text] = state.q ? [`Nothing matches “${state.q}”`, 'Try a horse, a jockey or a course.']
        : ({
          mine: ['Nothing from you yet', 'You haven’t posted yet. Start a thread or post a tip and it shows up here.'],
          mentions: ['No mentions yet', 'Nobody has mentioned you yet. When a Cub writes @ and your name, it shows up here.'],
          following: ['Nothing followed yet', 'You don’t follow any conversations yet. Follow one from its page and it shows up here.'],
          saved: ['Nothing saved yet', 'Tap Save on any conversation to keep it here.'],
          unanswered: ['Every thread has a reply', 'Nice work, Cubs.'],
        })[state.show] || ({
          today: ['No race talk today yet', 'Conversations about today’s races show here. Open a race in Racing Today to start one.'],
          tips: ['No tips yet', 'Tips posted in the Tipping Ring show here.'],
          form: ['Nothing in the Form Room yet', 'Talk about a horse, a jockey or a course and it shows here.'],
          results: ['No results talk yet', 'Results conversations show here after each race.'],
          commons: ['Nothing in the Commons yet', 'General chat from the Commons shows here.'],
        })[state.filter] || ['Nothing here yet', 'Be the first to start the conversation.'];
      $('[data-empty-title]').textContent = title;
      $('[data-empty-text]').textContent = text;
    }
    if (state.q) result.innerHTML = total ? `<b>${total}</b> conversation${total === 1 ? '' : 's'} found.` : `Nothing matches “${esc(state.q)}”.`;
    else result.textContent = '';
  }

  const liveText = $('[data-live-text]');
  function paintAround(list, total) {
    $$('[data-total]').forEach(el => { el.textContent = total; });
    $('[data-stat="conversations"]').textContent = total;
    $('[data-stat="messages"]').textContent = list.reduce((s, t) => s + messagesIn(t), 0);
    const people = new Map();
    list.forEach(t => { const a = t.author || {}; if (a.name && !people.has(a.name)) people.set(a.name, a); });
    $$('[data-stat="members"]').forEach(el => { el.textContent = people.size; });
    liveText.innerHTML = `<b>${total}</b> conversation${total === 1 ? '' : 's'} · <b>${people.size}</b> member${people.size === 1 ? '' : 's'}`;
    $('[data-faces]').innerHTML = facesHTML([...people.values()]);
    $('[data-trend]').innerHTML = trendHTML(list);
  }

  /* LIVE is empty on the Django site itself: the page is the live site */
  function paintFresh() {
    $('[data-live-pill]').classList.toggle('is-saved', mode !== 'live');
    if (mode === 'live') {
      freshEl.classList.add('is-live');
      freshEl.textContent = LIVE ? `Live from saturday-racing.com · updated ${UK_TIME.format(new Date(lastLive))}`
        : `Updated ${UK_TIME.format(new Date(lastLive))}`;
    } else {
      const at = new Date(DATA.captured);
      freshEl.classList.remove('is-live');
      freshEl.textContent = LIVE ? `Saved from saturday-racing.com at ${UK_TIME.format(at)}, ${UK_DAY.format(at)}. The live site can’t be reached just now.`
        : `Couldn’t refresh just now. Showing the conversations from ${UK_TIME.format(at)}.`;
    }
  }

  /* ── loading ───────────────────────────────────────────────────────── */
  /* the newest request paints; the minute's refresh never overtakes a click */
  let asked = 0;
  let clicked = 0;
  async function show(quiet = false, push = true) {
    if (quiet && clicked) return;
    if (!quiet) syncAddress(push);
    const mine = ++asked;
    if (!quiet) { clicked += 1; feed.setAttribute('aria-busy', 'true'); }
    const wantAll = plain(state);
    let all; let res;
    try {
      [all, res] = await Promise.all([load({ ...EVERYTHING }, 1, quiet), wantAll ? null : load({ ...state }, 1, quiet)]);
    } finally { if (!quiet) clicked -= 1; }
    if (mine !== asked) return;
    feed.setAttribute('aria-busy', 'false');
    if (!all || (!wantAll && !res)) return;
    paintAround(all.threads, all.total);
    paintFeed(res || all, quiet);
    paintFresh();
  }

  let todayLive = false;
  /* today's racing: the live page's once it answers; until then the capture's, if it's from today */
  let todayData = UK_DATE.format(new Date(DATA.captured)) === UK_DATE.format(new Date()) ? DATA.today : null;
  async function showToday() {
    try {
      const html = await fetchWithin(DATA.page, 'html');
      const doc = new DOMParser().parseFromString(html, 'text/html');
      if (!doc.querySelector('.pd-pcard')) throw new Error('not the Paddock page');
      todayData = readToday(doc);
      todayBox.innerHTML = todayHTML(todayData);
      todayLive = true;
    } catch (err) {
      /* keep a live card already shown; the capture's card is only right on the day it was taken */
      if (!todayLive && UK_DATE.format(new Date(DATA.captured)) !== UK_DATE.format(new Date())) {
        todayBox.innerHTML = '<p class="pr-today__none">Today’s meetings and times are on the racecard page.</p>';
      }
    }
    paintOff();
  }

  /* ── the next race off, on the clock ───────────────────────────────── */
  const UK_NOW = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', year: 'numeric', month: 'numeric', day: 'numeric',
    hour: 'numeric', minute: 'numeric', second: 'numeric', hourCycle: 'h23' });
  /* the moment a race at HH:MM, UK time, goes off today */
  function offAt(hhmm) {
    const now = Date.now();
    const p = Object.fromEntries(UK_NOW.formatToParts(now).map(x => [x.type, Number(x.value)]));
    const shift = Math.round((Date.UTC(p.year, p.month - 1, p.day, p.hour % 24, p.minute, p.second) - now) / 60000) * 60000;
    const [h, m] = hhmm.split(':').map(Number);
    return Date.UTC(p.year, p.month - 1, p.day, h, m) - shift;
  }
  function nextOff(rt) {
    const races = rt.meetings.flatMap(m => m.times.map(t => ({ ...t, course: m.course })));
    const next = races.filter(t => t.state === 'next').sort((a, b) => a.time.localeCompare(b.time));
    const now = races.filter(t => t.state === 'live').sort((a, b) => b.time.localeCompare(a.time));
    return next[0] || now[0] || null;
  }
  const two = n => String(n).padStart(2, '0');
  const clockOf = ms => {
    const s = Math.max(0, Math.ceil(ms / 1000));
    const h = Math.floor(s / 3600);
    return h ? `${h}:${two(Math.floor((s % 3600) / 60))}:${two(s % 60)}` : `${two(Math.floor(s / 60))}:${two(s % 60)}`;
  };
  const wordsOf = ms => {
    const m = Math.max(1, Math.ceil(ms / 60000));
    if (m < 60) return `in ${m} min`;
    return m % 60 ? `in ${Math.floor(m / 60)} h ${m % 60} min` : `in ${m / 60} h`;
  };
  const offPill = $('[data-off-pill]');
  const offBox = $('[data-off]');
  const setText = (el, text) => { if (el && el.textContent !== text) el.textContent = text; };
  const setHTML = (el, html) => { if (el && el.innerHTML !== html) el.innerHTML = html; };
  function paintOff() {
    let n = todayData ? nextOff(todayData) : null;
    let ms = n ? offAt(n.time) - Date.now() : 0;
    /* the capture can't know a race has gone off since; a long-past "next" waits for the live page */
    if (n && !todayLive && n.state === 'next' && ms < -10 * 60000) n = null;
    if (!n) {
      offPill.href = `${LIVE}/races/`;
      setHTML($('[data-off-text]', offPill), 'Today’s racecard');
      setText($('[data-off-in]', offPill), '');
      offBox.hidden = true;
      return;
    }
    const next = n.state === 'next';
    const due = next && ms <= 0;
    offPill.href = live(n.href);
    setHTML($('[data-off-text]', offPill), `${next ? 'Next off' : 'Racing now'} <b>${esc(n.time)}</b> ${esc(n.course)}`);
    setText($('[data-off-in]', offPill), next ? (due ? '· due off' : `· ${wordsOf(ms)}`) : '');
    offBox.hidden = false;
    offBox.href = live(n.href);
    offBox.classList.toggle('is-running', !next);
    setText($('[data-off-k]', offBox), next ? 'Next off' : 'Racing now');
    setHTML($('[data-off-race]', offBox), `<b>${esc(n.course)}</b> · ${esc(n.time)}`);
    const clockEl = $('[data-off-clock]', offBox);
    setText(clockEl, !next ? 'Live' : due ? 'Due off' : clockOf(ms));
    clockEl.classList.toggle('is-word', !next || due);
    setText($('[data-off-sr]', offBox), !next ? ', running now' : due ? ', due off' : `, ${wordsOf(ms)}`);
  }
  setInterval(() => { if (!document.hidden) paintOff(); }, 1000);

  async function older() {
    moreBtn.setAttribute('aria-busy', 'true');
    try {
      const res = await load({ ...state }, shown.page + 1);
      const known = new Set(shown.threads.map(t => t.id));
      const fresh = res.threads.filter(t => !known.has(t.id));
      feed.insertAdjacentHTML('beforeend', fresh.map(t => postHTML(t, false)).join('\n'));
      shown.threads.push(...fresh);
      shown.page = res.page;
      shown.more = res.more && fresh.length > 0;
      shown.sig = '';
      moreBox.hidden = !shown.more;
      caught.hidden = shown.more;
      if (fresh[0]) $(`#t${Number(fresh[0].id)} .pr-post__name`).focus();
    } catch (err) {
      toast('Couldn’t load more just now. Try again in a moment.');
    } finally { moreBtn.removeAttribute('aria-busy'); }
  }

  /* every minute while the page is in view; at once when it comes back */
  let timer = 0;
  async function tick() {
    clearTimeout(timer);
    if (!document.hidden) await Promise.all([show(true), showToday()]);
    timer = setTimeout(tick, 60000);
  }
  document.addEventListener('visibilitychange', () => { if (!document.hidden) tick(); });

  /* ── menus and popovers ────────────────────────────────────────────── */
  let openMenu = null;
  function closeMenu(focusBtn) {
    if (!openMenu) return;
    const btn = openMenu.previousElementSibling;
    openMenu.hidden = true;
    btn.setAttribute('aria-expanded', 'false');
    if (focusBtn) btn.focus();
    openMenu = null;
  }
  const searchbar = $('#pr-searchbar');
  const searchBtn = $('[data-act="search"]');
  function setSearch(open) {
    searchbar.hidden = !open;
    searchBtn.setAttribute('aria-expanded', String(open));
    if (open) document.documentElement.classList.remove('is-bar-away');
    if (open) { input.focus(); input.select(); } else searchBtn.focus();
  }

  /* the drawer (narrow windows) */
  const side = $('#pr-side');
  const sideBtn = $('[data-act="side"]');
  const behind = ['.pr-top', '.pr-areastrip', '.pr-searchbar', '.pr-hero', '.pr-feedcol', '.pr-rail', '.pr-foot', '.pr-fab'].map(s => $(s)).filter(Boolean);
  function setSide(open) {
    side.classList.toggle('is-open', open);
    sideBtn.setAttribute('aria-expanded', String(open));
    document.documentElement.style.overflow = open ? 'hidden' : '';
    behind.forEach(el => { el.inert = open; });
    side.setAttribute('role', open ? 'dialog' : 'region');
    if (open) { side.setAttribute('aria-modal', 'true'); setTimeout(() => $('.pr-new', side).focus(), 60); }
    else { side.removeAttribute('aria-modal'); if (side.contains(document.activeElement)) sideBtn.focus(); }
  }
  matchMedia('(max-width: 1199px)').addEventListener?.('change', e => { if (!e.matches) setSide(false); });

  function openSheet(id, from) {
    const sheet = document.getElementById(id);
    if (side.classList.contains('is-open')) setSide(false);
    sheet.opener = from;
    if (typeof sheet.showModal === 'function') sheet.showModal(); else sheet.setAttribute('open', '');
  }
  $$('.pr-sheet').forEach(sheet => {
    sheet.addEventListener('click', e => { if (e.target === sheet) sheet.close(); });
    sheet.addEventListener('close', () => sheet.opener?.focus?.());
  });

  async function copy(url, done = 'Link copied.') {
    try { await navigator.clipboard.writeText(url); toast(done); } catch (err) { toast(url); }
  }

  /* The bar at the foot of the feed isn't a message box: every post needs
     a home (a thread, a race's tip or a Form Room channel), so it opens
     the New conversation picker, like the other New buttons (data-act="new"). */

  /* ── a signed-in member's own doings (the live site's API) ─ */
  const threadOf = el => shown.threads.find(t => String(t.id) === el.closest('.pr-post')?.dataset.id);

  /* Save: POST {on} to the conversation's save_url; the answer says if it's saved */
  async function saveIt(btn) {
    const on = btn.getAttribute('aria-pressed') !== 'true';
    btn.setAttribute('aria-busy', 'true');
    const { res, data } = await post(btn.dataset.save, { on });
    btn.removeAttribute('aria-busy');
    if (res && res.status === 401) { window.location.href = DATA.login; return; }
    if (!res || !res.ok) { failed(data); return; }
    const t = threadOf(btn);
    if (t) t.saved = Boolean(data.saved);
    btn.outerHTML = saveHTML(btn.dataset.save, Boolean(data.saved));
    $(`#t${Number(t && t.id)} [data-act="save"]`)?.focus();
    toast(data.saved ? 'Saved. Find it under Saved.' : 'Removed from Saved.');
    if (!data.saved && state.show === 'saved') show();
  }

  /* Like: the card's message, at once, then the server's count */
  async function likeIt(btn) {
    btn.classList.remove('is-pop');
    void btn.offsetWidth;
    btn.classList.add('is-pop');
    if (!ME) { signIn('like messages'); return; }
    if ('own' in btn.dataset) { toast('That’s your own message.'); return; }
    if (!btn.dataset.like) { toast('Open the conversation to like its messages.', { href: btn.dataset.url, label: 'Open it' }); return; }
    if (btn.getAttribute('aria-busy')) return;
    const was = btn.getAttribute('aria-pressed') === 'true';
    const count = Number($('.pr-like__n', btn).textContent) || 0;
    paintLike(btn, !was, Math.max(0, count + (was ? -1 : 1)));
    btn.setAttribute('aria-busy', 'true');
    const { res, data } = await post(btn.dataset.like, {}, was ? 'DELETE' : 'POST');
    btn.removeAttribute('aria-busy');
    if (res && res.status === 401) { window.location.href = DATA.login; return; }
    if (!res || !res.ok) { paintLike(btn, was, count); failed(data); return; }
    const on = Boolean(data.liked);
    const likes = Number(data.likes) || 0;
    paintLike(btn, on, likes);
    const t = threadOf(btn);
    if (t) Object.assign(t, { liked: on, likes });
  }

  /* Delete your own thread: the live site's warning, then POST to its delete_url */
  async function deleteIt(btn) {
    const ask = btn.dataset.replies === '0'
      ? 'Delete your thread? It goes for everyone and can\'t be undone.'
      : 'Delete your thread? If nobody else has replied, it goes completely. If others have, your opening post is deleted and their replies stay.';
    if (!window.confirm(ask)) return;
    const { res, data } = await post(btn.dataset.url, {});
    if (!res || !res.ok) { failed(data); return; }
    toast(data.outcome === 'thread' ? 'Thread deleted.' : 'Your opening post is deleted. The replies stay.');
    show();
  }

  /* Start a thread: a member who may post gets #pr-thread (the Django page
     prints it with the channels they can start one in). The title, the
     opening post and a one-off key go to the channel's threads address, as
     the live site's API takes them; the new thread opens once it's made. */
  const threadSheet = $('#pr-thread');
  const newKey = () => (window.crypto && crypto.randomUUID ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(16).slice(2)}`);
  let threadKey = newKey();
  function startThread(from) {
    if (!threadSheet) return;
    const picker = $('#pr-new');
    if (picker && picker.open) picker.close();
    $('[data-thread-error]', threadSheet).hidden = true;
    openSheet('pr-thread', (picker && picker.opener) || from);
    $('input[name="title"]', threadSheet).focus();
  }
  if (threadSheet) {
    const form = $('form', threadSheet);
    const title = $('input[name="title"]', form);
    const body = $('textarea[name="body"]', form);
    const where = $('select[name="channel"]', form);
    const submit = $('[data-thread-submit]', form);
    const counter = $('[data-title-count]', form);
    const errEl = $('[data-thread-error]', form);
    const sync = () => {
      const t = title.value.trim().replace(/\s+/g, ' ');
      counter.textContent = `${t.length} / 100`;
      submit.disabled = t.length < 8 || !body.value.trim() || Boolean(submit.dataset.busy);
    };
    form.addEventListener('input', sync);
    sync();
    form.addEventListener('submit', async e => {
      e.preventDefault();
      if (submit.disabled) return;
      const url = here(where.value);
      if (!url) return;
      submit.dataset.busy = '1';
      sync();
      const { res, data } = await post(url, { title: title.value.trim(), body: body.value.trim(), key: threadKey });
      delete submit.dataset.busy;
      sync();
      if (res && res.status === 401) { window.location.href = DATA.login; return; }
      if (!res || !res.ok) { errEl.textContent = data.error || 'Something went wrong. Try again.'; errEl.hidden = false; return; }
      threadKey = newKey();
      window.location.href = here(data.url) || window.location.href;
    });
  }

  /* Active Members: show or hide yourself (POST {show_online} to the prefs) */
  const meLine = $('[data-me]');
  function paintMe(on) {
    meLine.dataset.shown = on ? '1' : '0';
    $('[data-me-text]', meLine).textContent = on ? 'You’re shown here while you’re in the Paddock.' : 'You’re hidden from this list.';
    $('[data-act="online-toggle"]', meLine).textContent = on ? 'Hide me' : 'Show me';
  }
  async function showMe(btn) {
    const on = meLine.dataset.shown !== '1';
    btn.setAttribute('aria-busy', 'true');
    const { res, data } = await post(URLS.prefs, { show_online: on });
    btn.removeAttribute('aria-busy');
    if (!res || !res.ok) { failed(data); return; }
    paintMe(Boolean(data.show_online));
  }

  if (ME) {
    /* the member's views are theirs to open: plain addresses, with what's new on them */
    $$('.pr-view[data-member]').forEach(v => { v.removeAttribute('data-member'); v.href = `?show=${encodeURIComponent(v.dataset.show)}`; });
    const badges = DATA.badges || {};
    $$('.pr-view[data-show]').forEach(v => {
      const n = Math.min(99, Number(badges[v.dataset.show]) || 0);
      if (n) v.insertAdjacentHTML('beforeend', `<span class="pr-n pr-n--new" title="${n} with something new">${n}<span class="pr-sr"> with something new</span></span>`);
    });
    /* in the bar, the member's own initials in place of Sign in */
    $$('.pr-signin').forEach(a => {
      a.outerHTML = `<a class="pr-signin pr-signin--me" href="${live(ME.url)}" title="${esc(ME.name)}"><span class="pr-av"${colourOf(ME)} aria-hidden="true">${esc(ME.initials || '?')}</span><span class="pr-sr">${esc(ME.name)}, your profile</span></a>`;
    });
    meLine.hidden = false;
    paintMe(ME.shown !== false);
    /* still here: keeps the member in Active Members, every two minutes the page is in view */
    if (here(URLS.here)) setInterval(() => { if (!document.hidden) post(URLS.here); }, 120000);
  }

  /* ── one listener for every click ──────────────────────────────────── */
  document.addEventListener('click', e => {
    if (openMenu && !e.target.closest('.pr-more')) closeMenu(false);

    const chip = e.target.closest('.pr-chip');
    if (chip) {
      const key = chip.dataset.topic || chip.dataset.area;
      state.filter = state.filter === key ? '' : key;
      show();
      return;
    }
    const view = e.target.closest('.pr-view');
    if (view) {
      e.preventDefault();
      if (view.dataset.member && !ME) { signIn(view.dataset.member); return; }
      /* All Conversations starts afresh; a member's view keeps the topic and the search */
      if (view.dataset.show) Object.assign(state, { show: view.dataset.show, older: false });
      else { Object.assign(state, EVERYTHING); input.value = ''; }
      show();
      if (side.classList.contains('is-open')) setSide(false);
      return;
    }
    /* a conversation's card opens the conversation, wherever it's clicked
       but on its own links and buttons (and not when text is being picked) */
    const card = e.target.closest('.pr-post[data-url]');
    if (card && !e.target.closest('a, button, input, label, [role="menu"]') && !String(window.getSelection?.() || '').trim()) {
      if (e.ctrlKey || e.metaKey || e.shiftKey) window.open(card.dataset.url, '_blank', 'noopener');
      else window.location.href = card.dataset.url;
      return;
    }
    const act = e.target.closest('[data-act]');
    if (!act) return;
    switch (act.dataset.act) {
      case 'like': likeIt(act); break;
      case 'save': if (ME && act.dataset.save) saveIt(act); else signIn('save conversations'); break;
      case 'delete': closeMenu(true); deleteIt(act); break;
      case 'include-older': state.older = true; show(); break;
      case 'online-toggle': showMe(act); break;
      case 'share': {
        const { url, title } = act.dataset;
        if (navigator.share) navigator.share({ title: `${title} · The Parade Ring`, url }).catch(() => {});
        else copy(url);
        break;
      }
      case 'more': {
        e.stopPropagation();
        const menu = act.nextElementSibling;
        const was = openMenu === menu;
        closeMenu(false);
        if (!was) { menu.hidden = false; act.setAttribute('aria-expanded', 'true'); openMenu = menu; menu.querySelector('[role="menuitem"]').focus(); }
        break;
      }
      case 'copy': closeMenu(true); copy(act.dataset.url); break;
      case 'report':
        closeMenu(true);
        /* a report is about one message: with nothing on the card to report,
           it's made from inside the conversation */
        if (ME) toast('Open the conversation and report the message from there.', { href: act.dataset.url, label: 'Open it' });
        else signIn('report a message');
        break;
      case 'older': older(); break;
      case 'clear': Object.assign(state, EVERYTHING); input.value = ''; show(); break;
      case 'new': openSheet('pr-new', act); break;
      case 'thread-new': startThread(act); break;
      case 'sheet-close': act.closest('dialog')?.close(); break;
      case 'rules': openSheet('pr-rules', act); break;
      case 'search': setSearch(searchbar.hidden); break;
      case 'search-close': if (state.q) { state.q = ''; show(); } input.value = ''; setSearch(false); break;
      case 'side': setSide(!side.classList.contains('is-open')); break;
      case 'side-close': setSide(false); break;
      default: break;
    }
  });

  sortSel.addEventListener('change', () => { state.sort = sortSel.value; show(); });
  let typing = 0;
  const askQ = () => { state.q = input.value.trim().replace(/\s+/g, ' ').slice(0, 80); show(); };
  input.addEventListener('input', () => { clearTimeout(typing); typing = setTimeout(askQ, 350); });
  $('[data-search-form]').addEventListener('submit', e => {
    e.preventDefault();
    clearTimeout(typing);
    askQ();
    $('#pr-feed').scrollIntoView({ behavior: still.matches ? 'auto' : 'smooth' });
  });

  document.addEventListener('keydown', e => {
    if (e.key === 'Escape') {
      if (openMenu) { closeMenu(true); return; }
      if (side.classList.contains('is-open')) { setSide(false); return; }
      if (!searchbar.hidden && searchbar.contains(document.activeElement)) { setSearch(false); return; }
      if (!toastEl.hidden) { toastEl.hidden = true; return; }
    }
    if (openMenu && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
      const list = $$('[role="menuitem"]', openMenu);
      const i = list.indexOf(document.activeElement);
      e.preventDefault();
      list[(i + (e.key === 'ArrowDown' ? 1 : -1) + list.length) % list.length].focus();
      return;
    }
    if (e.key === '/' && !e.ctrlKey && !e.metaKey && !e.altKey
        && !e.target.closest('input, textarea, select, [contenteditable="true"], dialog[open]')) {
      e.preventDefault();
      setSearch(true);
    }
  });
  side.addEventListener('keydown', e => {
    if (e.key !== 'Tab' || !side.classList.contains('is-open')) return;
    const f = $$('a[href], button:not([disabled])', side).filter(el => el.offsetParent !== null);
    if (!f.length) return;
    if (e.shiftKey && document.activeElement === f[0]) { e.preventDefault(); f[f.length - 1].focus(); }
    else if (!e.shiftKey && document.activeElement === f[f.length - 1]) { e.preventDefault(); f[0].focus(); }
  });

  /* ── scrolling: the bar, and the phone's New button ────────────────────
     The bar stays at the top (it lifts above the photo once the page moves).
     On a phone it tucks away while you read down and comes back as soon as
     you scroll up; the New button is there from the top, as a gold pill that
     folds to its plus while you read down and opens again when you scroll up. */
  const root = document.documentElement;
  const top = $('.pr-top');
  const fab = $('.pr-fab');
  const small = matchMedia('(max-width: 899px)');
  let lastY = Math.max(0, scrollY);
  let queued = false;
  function onScroll() {
    queued = false;
    const y = Math.max(0, scrollY);
    root.classList.toggle('is-scrolled', y > 2);
    const dy = y - lastY;
    if (Math.abs(dy) > 8) {
      const down = dy > 0;
      const keep = !small.matches || !searchbar.hidden || side.classList.contains('is-open') || top.contains(document.activeElement);
      root.classList.toggle('is-bar-away', down && y > 180 && !keep);
      fab.classList.toggle('is-compact', down && y > 140);
      lastY = y;
    }
    if (y < 60) { root.classList.remove('is-bar-away'); fab.classList.remove('is-compact'); }
  }
  const queue = () => { if (!queued) { queued = true; requestAnimationFrame(onScroll); } };
  addEventListener('scroll', queue, { passive: true });
  addEventListener('resize', queue);
  top.addEventListener('focusin', () => root.classList.remove('is-bar-away'));
  onScroll();

  /* ── the rail's cards rise into place as they come into view ─────── */
  const rising = $$('.pr-reveal');
  const showAll = () => rising.forEach(el => el.classList.add('is-in'));
  if ('IntersectionObserver' in window && !still.matches) {
    let heard = false;
    const io = new IntersectionObserver(entries => {
      heard = true;
      let k = 0;
      entries.forEach(e => {
        if (!e.isIntersecting) return;
        e.target.style.transitionDelay = `${k++ * 90}ms`;
        e.target.classList.add('is-in');
        io.unobserve(e.target);
      });
    }, { rootMargin: '0px 0px -6% 0px', threshold: 0.05 });
    rising.forEach(el => io.observe(el));
    /* the observer reports every card once as soon as it starts; if it never does (a page
       that isn't being drawn), nothing is left hidden */
    setTimeout(() => { if (!heard) showAll(); }, 2500);
  } else showAll();

  /* first paint is the capture; the live site takes over as soon as it answers.
     Until then the capture's times are said from now, and a card of another
     day's racing is not shown as today's. */
  shown = { threads: DATA.threads.slice(), page: 1, more: false, sig: '' };
  DATA.threads.forEach(t => {
    const el = $(`#t${Number(t.id)} .pr-post__when`);
    if (el && t.at) el.innerHTML = `<span aria-hidden="true">·</span> ${esc(ago(t.at))}`;
  });
  if (UK_DATE.format(new Date(DATA.captured)) !== UK_DATE.format(new Date())) {
    todayBox.innerHTML = '<p class="pr-today__none">Checking today’s racing…</p>';
  }
  /* a member's page is drawn for them at once: their saves, their own posts, what's new */
  /* an address with a view in it opens that view; Back and Forward step through them */
  const fromAddress = stateFrom(location.search);
  if (!plain(fromAddress)) { Object.assign(state, fromAddress); input.value = state.q; }
  /* a member's link opened signed out: everything, and the way to sign in to see theirs */
  const askedFor = new URLSearchParams(location.search).get('show');
  if (!ME && MEMBER_SHOWS.includes(askedFor)) {
    syncAddress(false);
    signIn(($(`.pr-view[data-show="${askedFor}"]`) || {}).dataset?.member || 'see your conversations');
  }
  addEventListener('popstate', () => { Object.assign(state, stateFrom(location.search)); input.value = state.q; show(false, false); });
  if (ME || !plain(state)) paintFeed(fromCapture(state), true);
  if (!plain(state)) show(false, false);
  paintOff();
  animT = setTimeout(() => feed.removeAttribute('data-anim'), 1400);
  tick();
})();
