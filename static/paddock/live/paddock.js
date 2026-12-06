/* The Paddock: the live channel client.
 *
 * The server decides everything that matters: what is published, what a
 * message looks like (each one arrives with safe, server-built `html`),
 * Like counts and who may post. This file draws what it is given, sends
 * what the member does, and keeps the page in step over a WebSocket,
 * catching up with ?after= whenever the socket comes back.
 */
(() => {
  'use strict';

  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
  const bootEl = document.getElementById('pd-boot');
  if (!bootEl) return;
  const BOOT = JSON.parse(bootEl.textContent);
  const URLS = BOOT.urls;
  const CHANNEL = BOOT.channel;
  const ME = BOOT.me;
  // Still here: keeps a quiet reader in the Parade Ring's Members online.
  if (ME && URLS.here) setInterval(() => { if (!document.hidden) api(URLS.here, { method: 'POST' }); }, 120000);
  const FOX_IMG = ($('.pd-brand img') || {}).src || '';

  const body = document.body;
  const shell = $('.pd-shell');
  const stream = $('#pd-stream');
  const list = $('#pd-msgs');
  const olderRow = $('.pd-older');
  const input = $('#pd-input');
  const form = $('[data-form="compose"]');
  const sendBtn = $('.pd-compose__send');
  const typingEl = $('.pd-typing');
  const newPill = $('.pd-newpill');
  const toastEl = $('.pd-toast');
  const connEl = $('.pd-conn');
  const reportSheet = $('#pd-report');
  const appealSheet = $('#pd-appeal');

  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const urlFor = (name, id) => URLS[name].replace('/0/', `/${id}/`);
  const isMine = m => Boolean(ME && m.author && m.author.id === ME.id);
  const PUBLIC = new Set(['published']);

  /* ── state ─────────────────────────────────────────────────────────── */
  const known = new Map();      // id -> latest message data
  const liked = new Set();      // ids this member has Liked
  const muted = new Set(BOOT.muted || []);
  let firstId = null;
  let lastId = null;
  let hasMore = BOOT.has_more;

  /* ── toast ─────────────────────────────────────────────────────────── */
  let toastTimer;
  function toast(msg) {
    toastEl.textContent = msg;
    toastEl.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { toastEl.hidden = true; }, 3200);
  }

  /* ── requests ──────────────────────────────────────────────────────── */
  async function api(url, { method = 'GET', json, formData } = {}) {
    const headers = { 'X-Requested-With': 'fetch', Accept: 'application/json' };
    let payload;
    if (json !== undefined) { headers['Content-Type'] = 'application/json'; payload = JSON.stringify(json); }
    if (formData) payload = formData;
    if (method !== 'GET') headers['X-CSRFToken'] = BOOT.csrf;
    let res;
    try {
      res = await fetch(url, { method, headers, body: payload, credentials: 'same-origin' });
    } catch (err) {
      return { ok: false, status: 0, data: { error: "Couldn't reach the Paddock. Check your connection." } };
    }
    let data = {};
    try { data = await res.json(); } catch (err) { /* not JSON */ }
    if (res.status === 401) { window.location.href = URLS.login; }
    if (res.status === 409 && res.headers.get('X-Confirm-Age')) { window.location.reload(); }
    return { ok: res.ok, status: res.status, data };
  }
  const failed = r => toast(r.data.error || 'Something went wrong. Try again.');

  /* ── scroll ────────────────────────────────────────────────────────── */
  const nearBottom = () => stream.scrollHeight - stream.scrollTop - stream.clientHeight < 120;
  const toBottom = (smooth = true) => stream.scrollTo({ top: stream.scrollHeight, behavior: smooth ? 'smooth' : 'auto' });
  let unseen = 0;
  function noteIncoming(wasNear) {
    if (wasNear) { toBottom(); return; }
    unseen += 1;
    newPill.hidden = false;
    $('span', newPill).textContent = `${unseen} new message${unseen > 1 ? 's' : ''}`;
  }
  stream.addEventListener('scroll', () => {
    if (nearBottom()) { unseen = 0; newPill.hidden = true; }
    if (stream.scrollTop < 60 && hasMore && !olderRow.classList.contains('is-loading')) loadOlder();
  }, { passive: true });

  /* ── drawing a message ─────────────────────────────────────────────── */
  const dayLabel = iso => {
    const today = new Date();
    const d = new Date(`${iso}T12:00:00`);
    const diff = Math.round((new Date(today.toDateString()) - new Date(d.toDateString())) / 86400000);
    if (diff === 0) return 'Today';
    if (diff === 1) return 'Yesterday';
    return d.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' });
  };
  /* A day's heading in the list: a plain list item (an <ol> may hold only
     list items, so not role="separator"). */
  const dayHTML = iso => `<li class="pd-day" data-day="${esc(iso)}"><span>${esc(dayLabel(iso))}</span></li>`;

  function avatarHTML(a) {
    if (a && a.fox) return `<img class="pd-av pd-av--fox" src="${esc(FOX_IMG)}" alt="" width="40" height="40">`;
    const who = a || { initials: '?', colour: '#6E7380' };
    return `<span class="pd-av" style="--av:${esc(who.colour)}" aria-hidden="true">${esc(who.initials)}</span>`;
  }

  function tipCardHTML(t) {
    const horse = t.horse_url ? `<a href="${esc(t.horse_url)}">${esc(t.horse)}</a>` : esc(t.horse);
    return `<article class="pd-tipcard">
      ${t.silk ? `<img class="pd-tipcard__silk" src="${esc(t.silk)}" alt="">` : `<span class="pd-tipcard__silk pd-tipcard__silk--none" aria-hidden="true">${esc(t.number)}</span>`}
      <div class="pd-tipcard__body"><p class="pd-tipcard__horse">${horse}</p><p class="pd-tipcard__sub">No. ${esc(t.number)} · ${esc(t.jockey)} · ${esc(t.trainer)}</p></div>
      <div class="pd-tipcard__bet"><span class="pd-tipcard__type">${esc(t.bet_short || t.bet_label)}</span><span class="pd-tipcard__price">${esc(t.odds)}</span><span class="pd-tipcard__at">${t.terms ? `${esc(t.terms)} · price at` : 'Price at'} ${esc(t.time)}</span></div>
      ${t.why ? `<p class="pd-tipcard__why">“${esc(t.why)}”</p>` : ''}
    </article>`;
  }

  function threadCardHTML(t) {
    return `<a class="pd-threadcard" href="${esc(t.url)}">
      <span class="pd-threadcard__kicker"><svg><use href="#i-thread"/></svg>Started a thread</span>
      <span class="pd-threadcard__title">${esc(t.title)}</span>
      ${t.excerpt ? `<span class="pd-threadcard__excerpt">${esc(t.excerpt)}</span>` : ''}
      <span class="pd-threadcard__foot"><span>${esc(t.replies_label)} · ${esc(t.last)}</span><span class="pd-threadcard__go">Open thread<svg><use href="#i-back"/></svg></span></span>
    </a>`;
  }

  function threadItemHTML(t) {
    const flag = t.state === 'held' ? '<span class="pd-threaditem__flag">With a moderator</span>'
      : (t.state === 'rejected' || t.state === 'removed') ? '<span class="pd-threaditem__flag">Not posted</span>' : '';
    const held = t.state !== 'published' && t.state !== 'deleted' ? ' is-held' : '';
    return `<li><a class="pd-threaditem${t.pinned ? ' is-pinned' : ''}${held}" href="${esc(t.url)}">
      <span class="pd-threaditem__title">${t.pinned ? '<svg class="pd-threaditem__pin" aria-label="Pinned"><use href="#i-pin"/></svg>' : ''}${t.locked ? '<svg class="pd-threaditem__pin" aria-label="Locked"><use href="#i-lock"/></svg>' : ''}${esc(t.title)}</span>
      <span class="pd-threaditem__meta">${flag}${esc(t.author ? t.author.name : 'Former member')} · ${esc(t.replies_label)} · ${esc(t.last)}</span>
    </a></li>`;
  }

  const canEdit = m => Boolean(m.edit_until) && new Date(m.edit_until) > new Date();

  function toolsHTML(m, mine) {
    const name = m.author ? m.author.name : 'this member';
    const out = [];
    if (m.kind === 'thread') return '';   // the card: moderate the thread itself
    if (m.state !== 'published') {
      if (mine) out.push(`<button type="button" class="is-danger" data-act="delete" aria-label="Delete your message"><svg><use href="#i-trash"/></svg></button>`);
      return out.join('');
    }
    if (BOOT.posting.ok) out.push(`<button type="button" data-act="reply" aria-label="Reply to ${esc(mine ? 'your message' : name)}"><svg><use href="#i-reply"/></svg></button>`);
    if (mine) {
      if (canEdit(m)) out.push(`<button type="button" data-act="edit" aria-label="Edit your message"><svg><use href="#i-edit"/></svg></button>`);
      out.push(`<button type="button" class="is-danger" data-act="delete" aria-label="Delete your message"><svg><use href="#i-trash"/></svg></button>`);
    } else if (ME) {
      out.push(`<button type="button" data-act="report" aria-label="Report this message"><svg><use href="#i-report"/></svg></button>`);
      if (m.author && !m.author.staff && !m.author.fox) out.push(`<button type="button" data-act="mute" aria-label="Mute ${esc(name)}"><svg><use href="#i-mute"/></svg></button>`);
    }
    if (BOOT.moderator) {
      out.push(`<button type="button" data-act="pin"${m.pinned ? ' class="is-on"' : ''} aria-pressed="${m.pinned}" aria-label="${m.pinned ? 'Unpin' : 'Pin'} this message"><svg><use href="#i-pin"/></svg></button>`);
      if (!mine) out.push(`<button type="button" class="is-danger" data-act="remove" aria-label="Take this message down"><svg><use href="#i-shield"/></svg></button>`);
    }
    return out.join('');
  }

  function msgHTML(m, { fresh = false } = {}) {
    const mine = isMine(m);
    const a = m.author || { name: 'Former member' };
    const classes = ['pd-msg'];
    if (mine) classes.push('pd-msg--mine');
    if (m.kind === 'tip') classes.push('pd-msg--tip');
    if (m.state !== 'published') classes.push('pd-msg--held');
    if (fresh) classes.push('is-new');

    if (m.kind === 'thread') classes.push('pd-msg--thread');
    let text = m.tip ? tipCardHTML(m.tip) : (m.kind === 'thread' && m.thread ? threadCardHTML(m.thread) : m.html);
    if (BOOT.my_slug && text) text = text.split(`class="pd-mention" href="/cubs/${BOOT.my_slug}/"`).join(`class="pd-mention pd-mention--me" href="/cubs/${BOOT.my_slug}/"`);
    if (!text && m.state === 'removed') text = '<p class="pd-msg__text"><i>A moderator took this message down.</i></p>';
    const quote = m.parent ? `<a class="pd-quote" href="#m-${m.parent.id}" data-jump="${m.parent.id}"><b>${esc(m.parent.name)}</b>${esc(m.parent.excerpt)}</a>` : '';
    const badges = [
      mine ? '<span class="pd-you">You</span>' : '',
      a.fox || a.staff ? '<svg class="pd-verified" aria-label="Saturday Racing"><use href="#i-verified"/></svg>' : '',
      m.rank ? `<span class="pd-rank"${m.rank_title ? ` title="${esc(m.rank_title)}"` : ''}>${esc(m.rank)}</span>` : '',
      m.did ? `<span class="pd-msg__did">${esc(m.did)}</span>` : '',
    ].join('');
    const nameHTML = a.url ? `<a class="pd-msg__name" href="${esc(a.url)}">${esc(a.name)}</a>` : `<b class="pd-msg__name">${esc(a.name)}</b>`;

    let foot;
    if (m.kind === 'thread') {
      foot = '';
    } else if (m.state === 'published') {
      const isLiked = liked.has(m.id);
      const off = mine ? ' disabled title="You can\'t like your own message"' : '';
      foot = `<div class="pd-msg__foot"><button class="pd-like" type="button" aria-pressed="${isLiked}" data-likes="${m.likes}"${off} aria-label="Like, ${m.likes} so far"><svg><use href="#i-rosette"/></svg><span class="pd-like__n">${m.likes}</span></button></div>`;
    } else {
      const canAppeal = mine && (m.state === 'rejected' || m.state === 'removed');
      const note = m.note || (m.state === 'removed' ? 'Only you can see this. You can appeal if you think that was wrong.' : '');
      foot = `<p class="pd-held"><svg><use href="#i-shield"/></svg><span>${esc(note)}${canAppeal ? '<button type="button" class="pd-held__act" data-act="appeal">Appeal</button>' : ''}</span></p>`;
    }

    return `<li class="${classes.join(' ')}" id="m-${m.id}" data-id="${m.id}" data-day="${esc(m.day)}">
      ${avatarHTML(m.author)}
      <div class="pd-msg__main">
        <p class="pd-msg__meta">${nameHTML}${badges}<time datetime="${esc(m.at)}">${esc(m.time)}</time>${m.edited ? '<span class="pd-edited">edited</span>' : ''}</p>
        ${quote}
        ${text}
        ${foot}
      </div>
      <div class="pd-msg__tools">${toolsHTML(m, mine)}</div>
    </li>`;
  }

  /* ── keeping the list ──────────────────────────────────────────────── */
  const AUTHOR_ONLY = new Set(['held', 'rejected', 'removed']);
  const visibleHere = m => (PUBLIC.has(m.state) && !(m.author && muted.has(m.author.id)))
    || (isMine(m) && AUTHOR_ONLY.has(m.state));
  const rowFor = id => list.querySelector(`.pd-msg[data-id="${id}"]`);
  const lastDay = () => { const rows = $$('.pd-msg[data-day], .pd-day', list); return rows.length ? rows[rows.length - 1].dataset.day : null; };

  function remember(m) {
    known.set(m.id, m);
    if (m.liked) liked.add(m.id);
    if (firstId === null || m.id < firstId) firstId = m.id;
    if (lastId === null || m.id > lastId) lastId = m.id;
  }

  function clearEmpty() { $('.pd-empty', list)?.remove(); }

  function showEmpty() {
    if ($('.pd-msg', list) || $('.pd-empty', list)) return;
    list.insertAdjacentHTML('beforeend', `<li class="pd-empty"><b>Nothing here yet</b>${BOOT.posting.ok ? 'Start the conversation.' : 'Be the first to say something when you can post.'}</li>`);
  }

  /** Add or refresh one message. Returns true if a new row was added. */
  function upsert(m, { fresh = false } = {}) {
      const existing = rowFor(m.id);
    if (!visibleHere(m)) {
      known.delete(m.id);
      existing?.remove();
      syncPin(m);
      return false;
    }
    remember(m);
    syncPin(m);
    if (existing) {
      if (existing.classList.contains('is-editing')) return false;
      existing.outerHTML = msgHTML(m);
      return false;
    }
    clearEmpty();
    const wasNear = nearBottom();
    if (m.day && m.day !== lastDay()) list.insertAdjacentHTML('beforeend', dayHTML(m.day));
    list.insertAdjacentHTML('beforeend', msgHTML(m, { fresh }));
    if (fresh) noteIncoming(wasNear);
    return true;
  }

  /* ── editing your own message ────────────────────────────────────── */
  // Open for EDIT_WINDOW after posting (the server says until when, as
  // edit_until). A thread's opening post edits the thread's title too.
  function openEditor(id) {
    const m = known.get(id);
    const row = rowFor(id);
    if (!m || !row || row.classList.contains('is-editing')) return;
    const opening = Boolean(BOOT.thread && BOOT.thread.opening === id);
    const title = opening ? ($('#pd-chan-title')?.textContent || '').trim() : '';
    const left = Math.max(1, Math.round((new Date(m.edit_until) - new Date()) / 60000));
    row.classList.add('is-editing');
    $('.pd-msg__main', row).insertAdjacentHTML('beforeend', `<form class="pd-editor" data-editor="${id}">
      ${opening ? `<label class="pd-editor__label">Thread title<input class="pd-editor__title" name="title" maxlength="100" value="${esc(title)}"></label>` : ''}
      <label class="pd-editor__label${opening ? '' : ' pd-sr'}">${opening ? 'Opening post' : 'Your message'}<textarea class="pd-editor__text" name="body" rows="3" maxlength="2000">${esc(m.body)}</textarea></label>
      <div class="pd-editor__foot">
        <span class="pd-editor__hint">You can edit for ${left} more minute${left === 1 ? '' : 's'}. Edits are checked like new posts.</span>
        <button type="button" class="pd-btn pd-btn--ghost pd-btn--sm" data-act="edit-cancel">Cancel</button>
        <button type="submit" class="pd-btn pd-btn--gold pd-btn--sm">Save</button>
      </div>
    </form>`);
    const box = $('.pd-editor__text', row);
    box.focus();
    box.setSelectionRange(box.value.length, box.value.length);
  }
  function closeEditor(id) {
    const row = rowFor(id);
    const m = known.get(id);
    if (!row) return;
    row.classList.remove('is-editing');
    if (m) row.outerHTML = msgHTML(m); else $('.pd-editor', row)?.remove();
  }
  list.addEventListener('submit', async e => {
    const form = e.target.closest('[data-editor]');
    if (!form) return;
    e.preventDefault();
    const id = Number(form.dataset.editor);
    const save = $('button[type="submit"]', form);
    if (save.disabled) return;
    save.disabled = true;
    const json = { body: form.elements.body.value };
    if (form.elements.title) json.title = form.elements.title.value;
    const r = await api(urlFor('edit', id), { method: 'POST', json });
    save.disabled = false;
    if (!r.ok) { failed(r); return; }
    const row = rowFor(id);
    row?.classList.remove('is-editing');
    const m = r.data.message;
    if (r.data.thread) {
      const t = $('#pd-chan-title');
      if (t) t.textContent = r.data.thread.title;
      document.title = document.title.replace(/^[^·]+/, `${r.data.thread.title} `);
    }
    if (row && visibleHere(m)) row.outerHTML = msgHTML(m);
    upsert(m);
    toast(m.state === 'published' ? 'Saved.' : 'Saved. A moderator checks it before it goes back up.');
  });
  list.addEventListener('keydown', e => {
    const form = e.target.closest('[data-editor]');
    if (form && e.key === 'Escape') { e.preventDefault(); closeEditor(Number(form.dataset.editor)); }
  });

  function prependOlder(messages) {
    const anchor = $('.pd-msg, .pd-day', list);
    const before = stream.scrollHeight;
    let html = '';
    let day = null;
    messages.forEach(m => {
      if (rowFor(m.id) || !visibleHere(m)) return;
      remember(m);
      if (m.day !== day) { html += dayHTML(m.day); day = m.day; }
      html += msgHTML(m);
    });
    if (!html) return;
    // The old top row's day label repeats if the day carries over.
    if (anchor && anchor.classList.contains('pd-day') && anchor.dataset.day === day) anchor.remove();
    const target = $('.pd-msg, .pd-day', list);
    if (target) target.insertAdjacentHTML('beforebegin', html); else list.insertAdjacentHTML('beforeend', html);
    stream.scrollTop += stream.scrollHeight - before;
  }

  function syncPin(m) {
    const row = list.querySelector(`.pd-pinned[data-pin="${m.id}"]`);
    const should = m.pinned && m.state === 'published';
    if (!should) { row?.remove(); return; }
    const a = m.author || { name: '' };
    const html = `<li class="pd-pinned" data-pin="${m.id}">
      <svg class="pd-pinned__pin"><use href="#i-pin"/></svg>
      ${a.fox ? `<img class="pd-pinned__fox" src="${esc(FOX_IMG)}" alt="" width="40" height="40">` : `<span class="pd-av" style="--av:${esc(a.colour)}" aria-hidden="true">${esc(a.initials)}</span>`}
      <div><p class="pd-pinned__who">${esc(a.name)}${a.fox || a.staff ? ' <svg class="pd-verified"><use href="#i-verified"/></svg>' : ''}<span>Pinned</span></p>
      <div class="pd-pinned__text">${m.html}</div></div>
    </li>`;
    if (row) { row.outerHTML = html; return; }
    const pins = $$('.pd-pinned', list);
    (pins.length ? pins[pins.length - 1] : olderRow).insertAdjacentHTML('afterend', html);
  }

  /* ── history ───────────────────────────────────────────────────────── */
  async function loadOlder() {
    if (!hasMore || firstId === null) return;
    olderRow.classList.add('is-loading');
    const r = await api(`${URLS.messages}?before=${firstId}`);
    olderRow.classList.remove('is-loading');
    if (!r.ok) { failed(r); return; }
    hasMore = r.data.has_more;
    olderRow.hidden = !hasMore;
    prependOlder(r.data.messages);
  }

  async function catchUp() {
    if (lastId === null) return;
    for (let i = 0; i < 5; i += 1) {
      const r = await api(`${URLS.messages}?after=${lastId}`);
      if (!r.ok) return;
      r.data.messages.forEach(m => { m._own = true; upsert(m, { fresh: true }); });
      if (!r.data.has_more) return;
    }
  }

  /* ── the socket ────────────────────────────────────────────────────── */
  let socket = null;
  let retry = 0;
  let pingTimer = null;
  let everOpened = false;
  let lastTypingSent = 0;
  let typingTimer = null;

  function connect() {
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    try {
      socket = new WebSocket(`${proto}//${window.location.host}${URLS.socket}`);
    } catch (err) { scheduleReconnect(); return; }
    socket.addEventListener('open', () => {
      retry = 0;
      connEl.hidden = true;
      if (everOpened) catchUp();
      everOpened = true;
      clearInterval(pingTimer);
      pingTimer = setInterval(() => sendSocket({ type: 'ping' }), 25000);
    });
    socket.addEventListener('message', e => {
      let event;
      try { event = JSON.parse(e.data); } catch (err) { return; }
      onEvent(event);
    });
    socket.addEventListener('close', e => {
      clearInterval(pingTimer);
      if (e.code === 4404) return;   // the channel is gone or not open to us
      scheduleReconnect();
    });
  }
  function scheduleReconnect() {
    if (everOpened) connEl.hidden = false;
    const wait = Math.min(30000, 1000 * 2 ** retry) * (0.75 + Math.random() * 0.5);
    retry += 1;
    setTimeout(connect, wait);
  }
  function sendSocket(obj) {
    if (socket && socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify(obj));
  }
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && socket && socket.readyState === WebSocket.CLOSED) { retry = 0; connect(); }
  });

  function onEvent(event) {
    const data = event.data || {};
    if (event.type === 'notification') { onNotification(data); return; }
    if (event.channel != null && event.channel !== CHANNEL.id) return;
    switch (event.type) {
      case 'message.created':
        if (data.tip && !rowFor(data.id) && !isMine(data)) countLiveTip(data.tip);
        if (!rowFor(data.id)) noteThreadActivity(data);
        if (!rowFor(data.id)) upsert(data, { fresh: !isMine(data) });
        else upsert(data);
        break;
      case 'message.updated':
        upsert(data);
        break;
      case 'moderation.status':
        data._own = true;
        if (rowFor(data.id) || visibleHere(data)) upsert(data, { fresh: false });
        if (data.state === 'published') toast('Your message passed the check and is up now.');
        else if (data.state === 'rejected') toast("Your message wasn't posted. You can appeal.");
        else if (data.state === 'removed') toast('A moderator took one of your messages down.');
        break;
      case 'like.count_changed': {
        const m = known.get(data.id);
        if (m) m.likes = data.likes;
        const like = $(`.pd-msg[data-id="${data.id}"] .pd-like`, list);
        if (like) {
          like.dataset.likes = data.likes;
          $('.pd-like__n', like).textContent = data.likes;
          like.classList.remove('is-bump'); void like.offsetWidth; like.classList.add('is-bump');
        }
        break;
      }
      case 'lockdown':
        onLockdown(data);
        break;
      case 'typing':
        if (ME && data.user === ME.id) break;
        $('[data-typing]').textContent = `${data.name} is typing`;
        typingEl.classList.add('is-on');
        clearTimeout(typingTimer);
        typingTimer = setTimeout(() => typingEl.classList.remove('is-on'), 4000);
        break;
      default:
    }
  }

  /* ── lock-down: the moderators' emergency switch ──────────────────── */
  // The server enforces it; this only tells the member, straight away.
  function onLockdown(state) {
    const bar = $('[data-lockdown]');
    const text = $('[data-lockdown-text]');
    const form = $('[data-form="compose"]');
    if (!bar || !text) return;
    if (state.readonly && !BOOT.moderator) {
      if (form) { form.hidden = true; form.inert = true; }
      text.textContent = state.banner;
      bar.hidden = false;
    } else if (form) {
      form.hidden = false; form.inert = false;
      text.textContent = state.banner;
      bar.hidden = !state.banner;
    } else if (!BOOT.posting.ok && BOOT.posting.code === 'lockdown') {
      // The page opened read-only: the composer comes back with a reload.
      text.innerHTML = `${esc(state.banner || 'The Paddock is open again.')} <a href="${esc(window.location.pathname)}">Refresh to join in</a>`;
      bar.hidden = false;
    }
    BOOT.lockdown = state;
  }

  /* ── compose ───────────────────────────────────────────────────────── */
  let replyTo = null;
  const newKey = () => (window.crypto && crypto.randomUUID ? crypto.randomUUID()
    : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`);

  function syncInput() {
    if (!input) return;
    input.style.height = 'auto';
    input.style.height = `${Math.min(input.scrollHeight, 160)}px`;
    const len = input.value.length;
    sendBtn.disabled = !input.value.trim();
    const countEl = $('[data-count]');
    countEl.textContent = len > 800 ? `${1000 - len} left` : '';
    countEl.classList.toggle('is-near', len > 950);
  }

  function clearReply() {
    replyTo = null;
    const bar = $('.pd-replying');
    if (bar) bar.hidden = true;
  }

  if (form) {
    input.addEventListener('input', () => {
      syncInput();
      const now = Date.now();
      if (input.value.trim() && now - lastTypingSent > 3000) { lastTypingSent = now; sendSocket({ type: 'typing' }); }
    });
    input.addEventListener('keydown', e => {
      if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); form.requestSubmit(); }
      if (e.key === 'Escape' && replyTo) clearReply();
    });

    form.addEventListener('submit', async e => {
      e.preventDefault();
      const text = input.value.trim();
      if (!text || sendBtn.dataset.busy) return;
      closeMentions();
      const key = newKey();
      const parent = replyTo ? replyTo.id : null;
      // Shown straight away as "Sending"; replaced by the server's copy.
      const tempId = `t-${key}`;
      clearEmpty();
      list.insertAdjacentHTML('beforeend', `<li class="pd-msg pd-msg--mine is-sending is-new" data-temp="${tempId}">
        ${avatarHTML(ME)}
        <div class="pd-msg__main">
          <p class="pd-msg__meta"><b class="pd-msg__name">${esc(ME.name)}</b><span class="pd-you">You</span><span class="pd-msg__status"><svg><use href="#i-clock"/></svg>Sending</span></p>
          ${text.split(/\n{2,}/).map(p => `<p class="pd-msg__text">${esc(p).replace(/\n/g, '<br>')}</p>`).join('')}
        </div>
      </li>`);
      const pending = list.querySelector(`[data-temp="${tempId}"]`);
      input.value = '';
      clearReply();
      syncInput();
      toBottom();
      sendBtn.dataset.busy = '1';

      let r;
      for (let attempt = 0; attempt < 3; attempt += 1) {
        r = await api(URLS.messages, { method: 'POST', json: { body: text, parent, key } });
        if (r.status !== 0) break;              // only retry when the network failed
        await new Promise(res => setTimeout(res, 800 * (attempt + 1)));
      }
      delete sendBtn.dataset.busy;
      pending?.remove();
      if (!r.ok) {
        failed(r);
        if (!input.value) { input.value = text; syncInput(); }
        return;
      }
      const m = r.data.message;
      m._own = true;
      if (!rowFor(m.id)) noteThreadActivity(m);
      upsert(m);
      toBottom();
      if (m.state === 'held') toast('Your message is waiting for a moderator.');
      if (m.state === 'rejected') toast("That broke the house rules, so it wasn't posted.");
    });
  }

  /* ── follow ────────────────────────────────────────────────────────── */
  async function toggleFollow() {
    const on = !BOOT.following;
    const fd = new FormData();
    fd.append('on', on ? 'true' : 'false');
    const r = await api(URLS.follow, { method: 'POST', formData: fd });
    if (!r.ok) { failed(r); return; }
    BOOT.following = r.data.following;
    $$('[data-act="follow"]').forEach(b => {
      b.setAttribute('aria-pressed', String(BOOT.following));
      $('span', b).textContent = BOOT.following ? 'Following' : 'Follow';
    });
    const count = $('[data-following-count]');
    if (count) count.textContent = Math.max(0, Number(count.textContent) + (BOOT.following ? 1 : -1));
    toast(BOOT.following ? "Following. We'll keep this channel in your list." : 'Unfollowed.');
  }

  /* ── rail, tabs, panel ─────────────────────────────────────────────── */
  function setRail(open) {
    body.classList.toggle('is-rail-open', open);
    $('.pd-top__menu').setAttribute('aria-expanded', String(open));
    if (open) $('.pd-search input')?.focus({ preventScroll: true });
  }
  function measureRaceTop() {
    const top = stream.getBoundingClientRect().top - shell.getBoundingClientRect().top;
    shell.style.setProperty('--pd-race-top', `${top}px`);
  }
  function setView(view) {
    shell.dataset.view = view;
    $$('.pd-tab').forEach(t => t.setAttribute('aria-selected', String(t.dataset.view === view)));
    measureRaceTop();
  }
  window.addEventListener('resize', measureRaceTop);

  // Meetings in the rail fold. The page opens the one being viewed and
  // the one with the next race; after that, what the member opens or
  // shuts is remembered for the day (the one being viewed stays open).
  const MEETINGS_KEY = 'pd:meetings';
  const today = new Date().toDateString();
  let meetingMemory = {};
  try {
    const saved = JSON.parse(localStorage.getItem(MEETINGS_KEY) || '{}');
    if (saved.day === today) meetingMemory = saved.open || {};
  } catch (err) { /* private mode or bad JSON: start fresh */ }
  // <details> fires "toggle" later, not at once, so a change made here
  // is marked on the element and the listener skips it.
  function setMeetingOpen(d, open) {
    if (d.open !== open) { d.pdAuto = true; d.open = open; }
  }
  function restoreMeetings() {
    $$('.pd-meeting').forEach(d => {
      d.hidden = false;
      const remembered = meetingMemory[d.dataset.meeting];
      setMeetingOpen(d, d.hasAttribute('data-current') || (remembered === undefined ? d.pdDefault : remembered));
    });
  }
  $$('.pd-meeting').forEach(d => {
    d.pdDefault = d.open;
    d.addEventListener('toggle', () => {
      if (d.pdAuto) { d.pdAuto = false; return; }
      meetingMemory[d.dataset.meeting] = d.open;
      try { localStorage.setItem(MEETINGS_KEY, JSON.stringify({ day: today, open: meetingMemory })); } catch (err) { /* ignore */ }
    });
  });
  restoreMeetings();

  // The rail box: filters the rail at once, and from two letters asks
  // the server for horses, people, courses and races too.
  const filter = $('[data-rail-filter]');
  const results = $('.pd-searchres');
  let searchTimer = null;
  let searchSeq = 0;
  function drawResults(groups, q) {
    if (!groups.length) {
      results.innerHTML = `<p class="pd-group__empty">Nothing found for “${esc(q)}”.</p>`;
      return;
    }
    results.innerHTML = groups.map(g => `<section class="pd-group">
      <h2 class="pd-group__title">${esc(g.title)}</h2>
      <ul class="pd-chans">${g.items.map(i => `<li><a class="pd-chan-link" href="${esc(i.url)}">${esc(i.label)}<span class="pd-chan-link__kind">${esc(i.sub)}</span></a></li>`).join('')}</ul>
    </section>`).join('');
  }
  filter?.addEventListener('input', () => {
    const q = filter.value.trim();
    const low = q.toLowerCase();
    $$('.pd-rail__scroll > .pd-group .pd-chans li').forEach(li => { li.hidden = Boolean(low) && !li.textContent.toLowerCase().includes(low); });
    if (low) {
      // A meeting matches on its course name (all its races) or on any race in it.
      $$('.pd-meeting').forEach(d => {
        const name = d.querySelector('.pd-meeting__name')?.textContent.toLowerCase() || '';
        const lis = $$('.pd-chans li', d);
        if (name.includes(low)) lis.forEach(li => { li.hidden = false; });
        const any = lis.some(li => !li.hidden);
        d.hidden = !any;
        setMeetingOpen(d, any);
      });
      const strip = $('.pd-nextoff');
      if (strip) strip.hidden = !$$('li', strip).some(li => !li.hidden);
    } else {
      restoreMeetings();
      const strip = $('.pd-nextoff');
      if (strip) strip.hidden = false;
    }
    clearTimeout(searchTimer);
    if (!results) return;
    if (q.length < 2) { results.hidden = true; results.innerHTML = ''; return; }
    searchTimer = setTimeout(async () => {
      const seq = ++searchSeq;
      const r = await api(`${URLS.search}?q=${encodeURIComponent(q)}`);
      if (seq !== searchSeq || !r.ok) return;
      drawResults(r.data.groups, q);
      results.hidden = false;
    }, 220);
  });
  filter?.addEventListener('keydown', e => {
    if (e.key === 'Escape') { filter.value = ''; filter.dispatchEvent(new Event('input')); }
  });

  /* ── notifications ─────────────────────────────────────────────────── */
  const bellBtn = $('[data-act="bell"]');
  const bellPanel = $('.pd-bellpanel');
  let notesLoaded = false;
  function setUnread(n) {
    const el = $('[data-unread]');
    if (!el) return;
    el.textContent = n > 99 ? '99+' : n;
    el.hidden = !n;
    bellBtn.setAttribute('aria-label', n ? `Notifications, ${n} unread` : 'Notifications');
  }
  function noteHTML(n) {
    return `<li><a href="${esc(n.url || '#')}" data-note="${n.id}"${n.read ? '' : ' class="is-unread"'}>
      ${avatarHTML(n.actor || { fox: true })}
      <span><p>${esc(n.text)}</p><small>${esc(n.when)}</small></span></a></li>`;
  }
  async function loadNotes() {
    const r = await api(URLS.notifications);
    if (!r.ok) return;
    notesLoaded = true;
    const box = $('[data-notes]');
    box.innerHTML = r.data.notifications.length ? r.data.notifications.map(noteHTML).join('')
      : '<li class="pd-bellpanel__empty">Nothing yet. Replies, mentions and moderation news show up here.</li>';
    setUnread(r.data.unread);
  }
  async function loadPrefs() {
    const r = await api(URLS.prefs);
    if (!r.ok) return;
    $$('[data-prefs] input').forEach(i => { i.checked = Boolean(r.data[i.name]); });
  }
  function setBell(open) {
    if (!bellPanel) return;
    bellPanel.hidden = !open;
    bellBtn.setAttribute('aria-expanded', String(open));
    if (open) { loadNotes(); loadPrefs(); }
  }
  async function markRead(ids) {
    const r = await api(URLS.notifications_read, { method: 'POST', json: ids ? { ids } : {} });
    if (!r.ok) return;
    setUnread(r.data.unread);
    $$('[data-notes] a.is-unread').forEach(a => {
      if (!ids || ids.includes(Number(a.dataset.note))) a.classList.toggle('is-unread', false);
    });
  }
  function onNotification(data) {
    setUnread(data.unread);
    if (notesLoaded) {
      const empty = $('.pd-bellpanel__empty', bellPanel);
      if (empty) empty.outerHTML = '';
      $('[data-notes]').insertAdjacentHTML('afterbegin', noteHTML(data.notification));
    }
    toast(data.notification.text);
  }
  if (bellPanel) {
    bellPanel.addEventListener('click', e => {
      const a = e.target.closest('[data-note]');
      if (a) markRead([Number(a.dataset.note)]);
    });
    bellPanel.addEventListener('change', async e => {
      if (!e.target.closest('[data-prefs]')) return;
      const r = await api(URLS.prefs, { method: 'POST', json: { [e.target.name]: e.target.checked } });
      if (!r.ok) { e.target.checked = !e.target.checked; failed(r); }
    });
    document.addEventListener('click', e => {
      if (!bellPanel.hidden && !e.target.closest('.pd-bell')) setBell(false);
    });
  }

  /* ── mute ──────────────────────────────────────────────────────────── */
  async function setMute(userId, on, name) {
    const r = await api(urlFor('mute', userId), { method: 'POST', json: { on } });
    if (!r.ok) { failed(r); return; }
    if (on) {
      muted.add(userId);
      $$('.pd-msg', list).forEach(row => {
        const m = known.get(Number(row.dataset.id));
        if (m && m.author && m.author.id === userId) row.outerHTML = '';
      });
      toastEl.innerHTML = `${esc(name)} is muted. <button type="button" class="pd-held__act" data-act="unmute" data-user="${userId}" data-name="${esc(name)}">Undo</button>`;
      toastEl.hidden = false;
      clearTimeout(toastTimer);
      toastTimer = setTimeout(() => { toastEl.hidden = true; }, 6000);
    } else {
      muted.delete(userId);
      toast(`${name} is unmuted. Their messages come back next time you load the channel.`);
    }
  }

  /* ── @mentions in the composer ─────────────────────────────────────── */
  const mentionBox = $('.pd-mentions');
  let mentionItems = [];
  let mentionPick = 0;
  let mentionTimer = null;
  let mentionSeq = 0;
  const mentionQuery = () => {
    const upto = input.value.slice(0, input.selectionStart);
    const m = upto.match(/(?:^|\s)@([\w-]{2,30})$/);
    return m ? m[1] : null;
  };
  function closeMentions() {
    if (!mentionBox) return;
    mentionBox.hidden = true;
    mentionItems = [];
  }
  function drawMentions() {
    mentionBox.innerHTML = mentionItems.map((p, i) => `<li role="option" data-slug="${esc(p.slug)}" aria-selected="${i === mentionPick}">${avatarHTML(p)}<span>${esc(p.name)} <small>@${esc(p.slug)}</small></span></li>`).join('');
    mentionBox.hidden = !mentionItems.length;
  }
  function chooseMention(slug) {
    const caret = input.selectionStart;
    const before = input.value.slice(0, caret).replace(/@([\w-]{2,30})$/, `@${slug} `);
    input.value = before + input.value.slice(caret);
    input.setSelectionRange(before.length, before.length);
    closeMentions();
    syncInput();
    input.focus();
  }
  if (input && mentionBox) {
    input.addEventListener('input', () => {
      const q = mentionQuery();
      clearTimeout(mentionTimer);
      if (!q) { closeMentions(); return; }
      mentionTimer = setTimeout(async () => {
        const seq = ++mentionSeq;
        const r = await api(`${URLS.members}?q=${encodeURIComponent(q)}`);
        if (seq !== mentionSeq || !r.ok) return;
        mentionItems = r.data.members;
        mentionPick = 0;
        drawMentions();
      }, 180);
    });
    // Capture phase, so Enter picks a name instead of sending.
    input.addEventListener('keydown', e => {
      if (mentionBox.hidden || !mentionItems.length) return;
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        mentionPick = (mentionPick + (e.key === 'ArrowDown' ? 1 : -1) + mentionItems.length) % mentionItems.length;
        drawMentions();
      } else if (e.key === 'Enter' || e.key === 'Tab') {
        e.preventDefault();
        e.stopImmediatePropagation();
        chooseMention(mentionItems[mentionPick].slug);
      } else if (e.key === 'Escape') {
        closeMentions();
      }
    }, true);
    mentionBox.addEventListener('mousedown', e => {
      const li = e.target.closest('[data-slug]');
      if (li) { e.preventDefault(); chooseMention(li.dataset.slug); }
    });
    input.addEventListener('blur', () => setTimeout(closeMentions, 150));
  }

  /* ── one click handler ─────────────────────────────────────────────── */
  let target = null;
  document.addEventListener('click', async e => {
    const like = e.target.closest('.pd-like');
    if (like) {
      if (like.disabled) return;
      if (!ME) { toast('Sign in to give Likes.'); return; }
      const row = like.closest('.pd-msg');
      const id = Number(row.dataset.id);
      const on = like.getAttribute('aria-pressed') !== 'true';
      like.disabled = true;
      const r = await api(urlFor('like', id), { method: on ? 'POST' : 'DELETE' });
      like.disabled = false;
      if (!r.ok) { failed(r); return; }
      if (on) liked.add(id); else liked.delete(id);
      like.setAttribute('aria-pressed', String(on));
      like.dataset.likes = r.data.likes;
      $('.pd-like__n', like).textContent = r.data.likes;
      const m = known.get(id);
      if (m) { m.likes = r.data.likes; m.liked = on; }
      if (on) { like.classList.remove('is-pop'); void like.offsetWidth; like.classList.add('is-pop'); }
      return;
    }

    const jump = e.target.closest('[data-jump]');
    if (jump) {
      const row = rowFor(jump.dataset.jump);
      if (row) { e.preventDefault(); row.scrollIntoView({ behavior: 'smooth', block: 'center' }); }
      return;
    }

    const tab = e.target.closest('.pd-tab');
    if (tab) { setView(tab.dataset.view); return; }

    const act = e.target.closest('[data-act]');
    if (!act) return;
    const row = act.closest('.pd-msg');
    const id = row ? Number(row.dataset.id) : null;
    switch (act.dataset.act) {
      case 'rail': setRail(!body.classList.contains('is-rail-open')); break;
      case 'jump': toBottom(); break;
      case 'older': loadOlder(); break;
      case 'unreply': clearReply(); input?.focus(); break;
      case 'follow': toggleFollow(); break;
      case 'tip': openTip(); break;
      case 'thread-new': openNewThread(); break;
      case 'thread-pin': {
        const on = act.getAttribute('aria-pressed') !== 'true';
        const r = await api(URLS.thread_pin, { method: 'POST', json: { on } });
        if (!r.ok) { failed(r); break; }
        act.setAttribute('aria-pressed', String(on));
        $('span', act).textContent = on ? 'Unpin' : 'Pin';
        toast(on ? 'Pinned to the top of the threads.' : 'Unpinned.');
        break;
      }
      case 'thread-lock': {
        const locking = act.getAttribute('aria-pressed') !== 'true';
        const fd = new FormData();
        fd.append('status', locking ? 'locked' : 'open');
        const r = await api(URLS.channel_status, { method: 'POST', formData: fd });
        if (!r.ok) { failed(r); break; }
        window.location.reload();
        break;
      }
      case 'thread-delete': {
        if (!window.confirm('Delete your thread? If nobody else has replied, it goes completely. '
          + 'If others have, your opening post is deleted and their replies stay.')) break;
        const r = await api(BOOT.thread.delete_url, { method: 'POST', json: {} });
        if (!r.ok) { failed(r); break; }
        if (r.data.outcome === 'thread') {
          toast('Thread deleted.');
          setTimeout(() => { window.location.href = r.data.redirect || BOOT.threads.parent.url; }, 700);
        } else {
          toast('Your opening post is deleted. The replies stay.');
          setTimeout(() => window.location.reload(), 900);
        }
        break;
      }
      case 'thread-remove': {
        if (!window.confirm('Take this thread down? Its opening post is removed and logged, and the thread disappears for everyone but its author, who can appeal.')) break;
        const r = await api(urlFor('remove', BOOT.thread.opening), { method: 'POST', json: {} });
        if (!r.ok) { failed(r); break; }
        toast('Thread taken down and logged.');
        setTimeout(() => { window.location.href = BOOT.threads.parent.url; }, 900);
        break;
      }
      case 'bell': setBell($('.pd-bellpanel').hidden); break;
      case 'read-all': markRead(); break;
      case 'mute': {
        const m = known.get(id);
        if (!m || !m.author) return;
        if (!window.confirm(`Mute ${m.author.name}? You won't see their messages or hear from them.`)) return;
        await setMute(m.author.id, true, m.author.name);
        break;
      }
      case 'unmute': await setMute(Number(act.dataset.user), false, act.dataset.name); break;
      case 'rules': {
        e.preventDefault();
        setRail(false);
        if (window.matchMedia('(max-width: 1179px)').matches) setView('runners');
        $('#pd-rules')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        break;
      }
      case 'reply': {
        if (!input) return;
        const m = known.get(id);
        replyTo = { id, name: m && m.author ? m.author.name : '' };
        $('[data-reply-name]').textContent = replyTo.name;
        $('.pd-replying').hidden = false;
        input.focus();
        break;
      }
      case 'report':
        if (!ME) { toast('Sign in to report a message.'); return; }
        target = id;
        reportSheet.showModal();
        break;
      case 'appeal':
        target = id;
        $('textarea', appealSheet).value = '';
        appealSheet.showModal();
        break;
      case 'edit': openEditor(id); break;
      case 'edit-cancel': closeEditor(id); break;
      case 'delete': {
        if (!window.confirm('Delete this message? It goes for everyone and can\'t be undone.')) return;
        const r = await api(urlFor('delete', id), { method: 'POST' });
        if (!r.ok) { failed(r); return; }
        known.delete(id);
        row.remove();
        list.querySelector(`.pd-pinned[data-pin="${id}"]`)?.remove();
        toast('Message deleted.');
        break;
      }
      case 'pin': {
        const on = act.getAttribute('aria-pressed') !== 'true';
        const r = await api(urlFor('pin', id), { method: 'POST', json: { on } });
        if (!r.ok) { failed(r); return; }
        const m = known.get(id);
        if (m) { m.pinned = on; upsert(m); }
        toast(on ? 'Pinned to the top of the channel.' : 'Unpinned.');
        break;
      }
      case 'remove': {
        const note = window.prompt('Take this message down for everyone. A note for the log (optional):', '');
        if (note === null) return;
        const r = await api(urlFor('remove', id), { method: 'POST', json: { note } });
        if (!r.ok) { failed(r); return; }
        known.delete(id);
        row.remove();
        list.querySelector(`.pd-pinned[data-pin="${id}"]`)?.remove();
        toast('Taken down and logged.');
        break;
      }
      default:
    }
  });

  reportSheet.addEventListener('close', async () => {
    const id = target;
    target = null;
    if (reportSheet.returnValue !== 'send' || id === null) return;
    const reason = $('input[name="reason"]:checked', reportSheet).value;
    const r = await api(urlFor('report', id), { method: 'POST', json: { reason } });
    if (!r.ok) { failed(r); return; }
    $(`.pd-msg[data-id="${id}"] [data-act="report"]`, list)?.setAttribute('disabled', '');
    toast('Thanks. A moderator will look at it.');
  });

  appealSheet.addEventListener('close', async () => {
    const id = target;
    target = null;
    if (appealSheet.returnValue !== 'send' || id === null) return;
    const text = $('textarea', appealSheet).value.trim();
    if (!text) { toast('Tell the moderators why it should stand.'); return; }
    const r = await api(urlFor('appeal', id), { method: 'POST', json: { text } });
    if (!r.ok) { failed(r); return; }
    $(`.pd-msg[data-id="${id}"] [data-act="appeal"]`, list)?.remove();
    toast("Appeal sent. You'll hear back in a notification.");
  });

  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && body.classList.contains('is-rail-open')) setRail(false);
  });

  /* ── tips (the Tipping Ring) ───────────────────────────────────────── */
  const tipSheet = $('#pd-tipsheet');
  const tipBox = $('.pd-mytip');

  function tipCounts(counts) {
    const rows = $$('.pd-runner[data-runner]');
    if (!rows.length) return;
    const total = Object.values(counts).reduce((a, n) => a + n, 0);
    const totalEl = $('[data-tipcount]');
    if (totalEl) totalEl.textContent = total;
    rows.forEach(row => {
      const n = counts[row.dataset.runner] || 0;
      const pct = total ? Math.round((100 * n) / total) : 0;
      const fill = $('.pd-runner__fill', row);
      if (fill) fill.style.width = `${pct}%`;
      const label = $('.pd-runner__pct', row);
      if (label) label.textContent = `${pct}%`;
      $('.pd-runner__bar', row)?.setAttribute('aria-label', `${pct}% of Paddock tips`);
      row.dataset.tips = n;
    });
  }
  // A live tip from someone else: one more for that runner.
  function countLiveTip(tip) {
    const counts = {};
    $$('.pd-runner[data-runner]').forEach(row => { counts[row.dataset.runner] = Number(row.dataset.tips || 0); });
    counts[tip.runner] = (counts[tip.runner] || 0) + 1;
    tipCounts(counts);
  }

  function openTip() {
    if (!ME) { toast('Sign in to tip this race.'); return; }
    if (body.dataset.race !== 'open') { toast('Tips locked at the off.'); return; }
    if (!tipSheet) { toast("You've tipped this race. Tips can't be changed."); return; }
    tipSheet.showModal();
  }
  if (tipSheet) {
    const submit = $('[data-tip-submit]', tipSheet);
    tipSheet.addEventListener('change', () => {
      const picked = $('input[name="runner"]:checked', tipSheet);
      if (!picked) return;
      submit.disabled = false;
      submit.textContent = `Post tip · ${picked.dataset.name} ${picked.dataset.odds}`;
    });
    tipSheet.addEventListener('close', async () => {
      if (tipSheet.returnValue !== 'post') return;
      const picked = $('input[name="runner"]:checked', tipSheet);
      if (!picked) return;
      const bet = $('input[name="bet"]:checked', tipSheet).value;
      const why = $('textarea[name="why"]', tipSheet).value.trim();
      const r = await api(tipBox.dataset.tipUrl, { method: 'POST', json: { runner: Number(picked.value), bet, why } });
      if (!r.ok) {
        failed(r);
        if (r.data.code === 'wordlist') tipSheet.showModal();
        return;
      }
      const tip = r.data.tip;
      const m = r.data.message;
      m._own = true;
      upsert(m);
      toBottom();
      tipCounts(r.data.counts);
      $(`.pd-runner[data-runner="${tip.runner}"]`)?.classList.add('is-mine');
      $('[data-mytip="none"]').hidden = true;
      const done = $('[data-mytip="done"]');
      done.hidden = false;
      $('[data-mytip-at]', done).textContent = tip.stamp;
      const silk = $('[data-mytip-silk]', done);
      if (tip.silk) { silk.src = tip.silk; silk.hidden = false; }
      $('[data-mytip-horse]', done).textContent = tip.horse;
      $('[data-mytip-bet]', done).textContent = `${tip.bet_label} · ${tip.odds} at ${tip.time}`;
      $$('[data-act="tip"]').forEach(b => { b.disabled = true; });
      tipSheet.outerHTML = '';
      toast(`Tip posted: ${tip.horse}, ${tip.bet_label.toLowerCase()} at ${tip.odds}.`);
      if (shell.dataset.view === 'runners') setView('chat');
    });
  }
  document.addEventListener('paddock:off', () => {
    $$('[data-act="tip"]').forEach(b => { b.disabled = true; });
    if (tipSheet && tipSheet.open) tipSheet.close();
  });

  /* ── threads ───────────────────────────────────────────────────────── */
  const THREADS = BOOT.threads || { count: 0 };
  const threadRow = $('[data-thread-row]');
  const threadCount = $('[data-thread-count]');
  const newThread = $('#pd-newthread');

  function setThreadCount(n) {
    THREADS.count = n;
    if (threadCount) { threadCount.textContent = n; threadCount.hidden = !n; }
    const all = $('[data-threads-all]');
    if (all) all.hidden = !n;
  }

  // A new message: a thread card adds to the bar; in a thread, a reply bumps the count.
  function noteThreadActivity(m) {
    if (m.state !== 'published') return;
    if (m.kind === 'thread' && m.thread && threadRow) {
      $('[data-thread-empty]', threadRow)?.remove();
      threadRow.querySelector(`a[href="${CSS.escape(m.thread.url)}"]`)?.closest('li')?.remove();
      threadRow.insertAdjacentHTML('afterbegin', threadItemHTML(m.thread));
      while (threadRow.children.length > 3) threadRow.lastElementChild.remove();
      setThreadCount(THREADS.count + 1);
    }
    if (CHANNEL.kind === 'thread' && m.kind !== 'thread' && known.size > 0) {
      const el = $('[data-thread-replies-n]');
      const n = Number(el ? el.textContent : 0) + 1;
      if (el) {
        el.textContent = n;
        if (el.nextElementSibling) el.nextElementSibling.textContent = n === 1 ? 'reply' : 'replies';
      }
      const headEl = $('[data-thread-replies]');
      if (headEl) headEl.textContent = `${n} ${n === 1 ? 'reply' : 'replies'}`;
    }
  }

  function openNewThread() {
    if (!ME) { location.href = URLS.login; return; }
    if (!newThread) { toast("You can't start a thread here."); return; }
    $('.pd-sheet__error', newThread).hidden = true;
    newThread.showModal();
    $('input[name="title"]', newThread).focus();
  }

  if (newThread) {
    const titleEl = $('input[name="title"]', newThread);
    const bodyEl = $('textarea[name="body"]', newThread);
    const submit = $('[data-thread-submit]', newThread);
    const errEl = $('.pd-sheet__error', newThread);
    const countEl = $('[data-title-count]', newThread);
    let threadKey = newKey();
    const sync = () => {
      const t = titleEl.value.trim().replace(/\s+/g, ' ');
      countEl.textContent = `${t.length} / 100`;
      submit.disabled = t.length < 8 || !bodyEl.value.trim() || Boolean(submit.dataset.busy);
    };
    newThread.addEventListener('input', sync);
    const showError = msg => { errEl.textContent = msg; errEl.hidden = false; newThread.showModal(); };
    newThread.addEventListener('close', async () => {
      if (newThread.returnValue !== 'start') return;
      newThread.returnValue = '';
      const title = titleEl.value.trim();
      const text = bodyEl.value.trim();
      submit.dataset.busy = '1';
      sync();
      const r = await api(URLS.threads, { method: 'POST', json: { title, body: text, key: threadKey } });
      delete submit.dataset.busy;
      sync();
      if (!r.ok) {
        if (r.status === 401) { location.href = URLS.login; return; }
        showError(r.data.error || 'Something went wrong. Try again.');
        return;
      }
      threadKey = newKey();
      location.href = r.data.url;
    });
    sync();
  }

  /* ── race countdown ────────────────────────────────────────────────── */
  // Display only: the server decides when tips lock (Race.picks_open).
  const clock = $('[data-countdown]');
  if (clock && clock.dataset.off && body.dataset.race === 'open') {
    const off = new Date(clock.dataset.off).getTime();
    const pad = n => String(n).padStart(2, '0');
    const label = clock.textContent;
    const tick = () => {
      const left = Math.floor((off - Date.now()) / 1000);
      if (left <= 0) {
        clearInterval(timer);
        body.dataset.race = 'off';
        clock.textContent = label;
        $('.pd-off .pd-when-off').textContent = 'Tips locked';
        if (!$('.pd-offbar')) {
          $('.pd-tabs').insertAdjacentHTML('afterend', `<div class="pd-offbar pd-when-off" role="status"><svg><use href="#i-lock"/></svg><span><b>They're off.</b> Tips are locked. The chat stays open, and tips settle on the official result.</span></div>`);
        }
        document.dispatchEvent(new CustomEvent('paddock:off'));
        measureRaceTop();
        return;
      }
      const h = Math.floor(left / 3600);
      const m = Math.floor((left % 3600) / 60);
      clock.textContent = h ? `${h}:${pad(m)}:${pad(left % 60)}` : `${pad(m)}:${pad(left % 60)}`;
    };
    const timer = setInterval(tick, 1000);
    tick();
  }

  /* ── start ─────────────────────────────────────────────────────────── */
  BOOT.messages.forEach(m => { m._own = true; upsert(m); });
  olderRow.hidden = !hasMore;
  showEmpty();
  syncInput();
  measureRaceTop();
  requestAnimationFrame(() => toBottom(false));
  connect();

  // Arrived with #edit (the Parade Ring's "Edit"): open the opening post's editor.
  if (location.hash === '#edit') {
    history.replaceState(null, '', location.pathname + location.search);
    const opening = BOOT.thread && BOOT.thread.opening;
    if (opening && known.has(opening)) {
      if (canEdit(known.get(opening))) openEditor(opening);
      else toast('The 15 minutes for editing have passed. You can still delete it.');
    }
  }

  // Arrived from "Post a tip": show the runners, ready to tip.
  if (location.hash === '#tip') {
    history.replaceState(null, '', location.pathname + location.search);
    if ($('[data-runners]')) {
      if (window.matchMedia('(max-width: 1179px)').matches) setView('runners');
      requestAnimationFrame(() => $('.pd-field')?.scrollIntoView({ block: 'start' }));
    }
  }
})();
