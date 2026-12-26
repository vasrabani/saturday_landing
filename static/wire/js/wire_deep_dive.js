/* wire_deep_dive.js — The Deep Dive's race-day article.
 *
 * The page is complete without it. This adds: the countdown to the off,
 * the race bar that follows the reader, the figures' three measures, a
 * card for each horse named in the story, and Listen and Share.
 * After the race (data-state="result") the server has already swapped the
 * countdown for the result; everything else works the same.
 *
 * Reads the field from <script type="application/json" id="dd-field">.
 * For review, ?now=2026-12-26T14:20:00Z sets the clock.
 */
(function () {
  'use strict';

  const page = document.querySelector('[data-deep-dive]');
  const source = document.getElementById('dd-field');
  if (!page || !source) return;
  const field = JSON.parse(source.textContent);
  const byHref = new Map(field.map((h) => [h.url, h]));

  /* ── The off ── */
  const off = Date.parse(page.dataset.off);
  const asked = Date.parse(new URLSearchParams(location.search).get('now') || '');
  const skew = Number.isNaN(asked) ? 0 : asked - Date.now();
  /* Only a race still to be run has clocks; the server words the rest. */
  const clocks = document.querySelectorAll('[data-dd-off]');
  function tick() {
    const mins = Math.ceil((off - Date.now() - skew) / 60000);
    let text = 'Off time passed, result to follow';
    if (mins > 1440) text = `Off in ${Math.floor(mins / 1440)}d ${Math.floor((mins % 1440) / 60)}h`;
    else if (mins >= 60) text = `Off in ${Math.floor(mins / 60)}h ${mins % 60}m`;
    else if (mins > 0) text = `Off in ${mins} min`;
    clocks.forEach((el) => { el.textContent = text; });
  }
  if (clocks.length && !Number.isNaN(off)) {
    tick();
    setInterval(tick, 15000);
  }

  /* ── The race bar ── */
  const bar = document.querySelector('.dd-bar');
  const read = bar.querySelector('.dd-bar__read');
  const cover = document.querySelector('.dd-cover');
  const end = document.querySelector('[data-dd-end]');
  const links = [...bar.querySelectorAll('.dd-bar__nav a')];
  const stops = links.map((a) => document.querySelector(a.hash));
  let current = -1;
  function follow() {
    const line = bar.getBoundingClientRect().height + 120;
    bar.classList.toggle('is-on', cover.getBoundingClientRect().bottom < line);
    const total = end.offsetTop - innerHeight;
    read.style.transform = `scaleX(${Math.min(1, Math.max(0, scrollY / total))})`;
    let at = -1;
    stops.forEach((s, i) => { if (s.getBoundingClientRect().top < line + 40) at = i; });
    if (at === current) return;
    current = at;
    links.forEach((a, i) => {
      if (i === at) a.setAttribute('aria-current', 'true');
      else a.removeAttribute('aria-current');
    });
    if (!links[at]) return;
    const nav = links[at].parentElement;
    nav.scrollLeft = links[at].offsetLeft - nav.offsetLeft - 20;
  }
  let queued = false;
  addEventListener('scroll', () => {
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => { queued = false; follow(); });
  }, { passive: true });
  addEventListener('resize', follow);
  follow();

  /* ── The figures ── */
  const plot = document.querySelector('[data-dd-plot]');
  if (plot) {
    const say = document.querySelector('[data-dd-say]');
    const more = document.querySelector('[data-dd-all]');
    const buttons = [...document.querySelectorAll('.dd-seg button')];
    const byName = new Map(field.map((h) => [h.name, h]));
    const rows = [...plot.children].map((row) => ({ row, h: byName.get(row.dataset.name) }));
    const low = Number(plot.dataset.low);
    const span = Number(plot.dataset.span);
    /* A big field shows its first dozen; the server marks the overflow. */
    const limit = more ? plot.querySelectorAll('li:not([data-extra])').length : rows.length;
    let all = !more;
    const show = (button) => {
      const { key } = button.dataset;
      rows.sort((a, b) => (b.h[key] || 0) - (a.h[key] || 0) || (a.h.dec || 999) - (b.h.dec || 999));
      rows.forEach(({ row, h }, i) => {
        const dot = row.querySelector('[data-dot]');
        dot.hidden = !h[key];
        if (h[key]) dot.style.left = `${((h[key] - low) / span) * 100}%`;
        row.querySelector('.dd-plot__val').textContent = h[key] || '–';
        row.querySelectorAll('i').forEach((t) => { t.hidden = t.dataset.key === key; });
        row.hidden = !all && i >= limit && !row.classList.contains('is-anchor');
        plot.append(row);
      });
      say.textContent = button.dataset.say;
      buttons.forEach((b) => b.setAttribute('aria-pressed', String(b === button)));
    };
    buttons.forEach((b) => b.addEventListener('click', () => show(b)));
    if (more) {
      more.hidden = false;
      more.addEventListener('click', () => {
        all = true;
        more.hidden = true;
        show(buttons.find((b) => b.getAttribute('aria-pressed') === 'true'));
      });
    }
    show(buttons[0]);
  }

  /* ── A card for each horse named in the story ── */
  const pop = document.createElement('div');
  pop.className = 'dd-pop';
  pop.hidden = true;
  document.body.append(pop);
  let from = null;
  let timer = 0;
  const el = (tag, text, cls) => {
    const n = document.createElement(tag);
    if (text) n.textContent = text;
    if (cls) n.className = cls;
    return n;
  };
  function open(a) {
    const h = byHref.get(new URL(a.href).pathname);
    if (!h) return;
    clearTimeout(timer);
    from = a;
    const top = el('div', '', 'dd-pop__top');
    const silk = el('img');
    silk.src = h.silk;
    silk.alt = '';
    top.append(silk, el('b', h.name), el('span', h.finish || h.odds, 'dd-price'));
    const form = el('div', '', 'dd-form');
    form.append(el('span', 'Form'));
    [...h.form.toUpperCase()].filter((c) => /[0-9A-Z]/.test(c)).slice(-5).forEach((c) => form.append(el('b', c, c === '1' ? 'w' : /[A-Z]/.test(c) ? 'x' : '')));
    const go = el('a', 'Full profile');
    go.href = a.href;
    const ratings = ['sr', 'or', 'rpr'].filter((k) => h[k]).map((k) => `${k.toUpperCase()} ${h[k]}`).join(' · ');
    const team = [h.jockey, h.trainer].filter(Boolean).join(', for ');
    pop.replaceChildren(top, ...(h.form ? [form] : []), ...[team, ratings].filter(Boolean).map((t) => el('p', t)), go);
    pop.hidden = false;
    const r = a.getClientRects()[0];
    const x = Math.min(Math.max(12, r.left), document.documentElement.clientWidth - pop.offsetWidth - 12);
    const above = r.top - pop.offsetHeight - 8 > 130;
    pop.style.left = `${x}px`;
    pop.style.top = `${scrollY + (above ? r.top - pop.offsetHeight - 8 : r.bottom + 8)}px`;
  }
  function close() { pop.hidden = true; from = null; }
  const later = () => { clearTimeout(timer); timer = setTimeout(close, 180); };
  page.querySelectorAll('.wire-horse-link').forEach((a) => {
    a.removeAttribute('title');
    a.addEventListener('pointerenter', (e) => {
      if (e.pointerType !== 'mouse') return;
      clearTimeout(timer);
      timer = setTimeout(() => open(a), 140);
    });
    a.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') later(); });
    /* A finger has no hover: the first tap opens the card, which carries the link. */
    a.addEventListener('click', (e) => {
      if (e.pointerType !== 'touch' && !matchMedia('(hover: none)').matches) return;
      if (from === a) return;
      e.preventDefault();
      open(a);
    });
  });
  pop.addEventListener('pointerenter', () => clearTimeout(timer));
  pop.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') later(); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') close(); });
  document.addEventListener('pointerdown', (e) => {
    if (!pop.hidden && !pop.contains(e.target) && e.target !== from) close();
  });

  /* ── Listen ── */
  const listen = document.querySelector('[data-dd-listen]');
  if ('speechSynthesis' in window) {
    const label = listen.querySelector('span');
    let playing = false;
    const stop = () => { playing = false; speechSynthesis.cancel(); label.textContent = 'Listen'; };
    listen.hidden = false;
    listen.addEventListener('click', () => {
      if (playing) { stop(); return; }
      const parts = [...page.querySelectorAll('[data-dd-say-aloud], .dd-prose p')].map((n) => n.textContent.trim());
      const voice = speechSynthesis.getVoices().find((v) => v.lang === 'en-GB');
      speechSynthesis.cancel();
      playing = true;
      label.textContent = 'Stop';
      parts.forEach((text, i) => {
        const u = new SpeechSynthesisUtterance(text.replace(/(\d+)\/(\d+)/g, '$1 to $2'));
        u.lang = 'en-GB';
        if (voice) u.voice = voice;
        if (i === parts.length - 1) u.onend = stop;
        speechSynthesis.speak(u);
      });
    });
    addEventListener('pagehide', stop);
  }

  /* ── Share ── */
  const share = document.querySelector('[data-dd-share]');
  share.hidden = false;
  share.addEventListener('click', async () => {
    const label = share.querySelector('span');
    try {
      if (navigator.share) await navigator.share({ title: document.title, url: location.href });
      else {
        await navigator.clipboard.writeText(location.href);
        label.textContent = 'Link copied';
        setTimeout(() => { label.textContent = 'Share'; }, 2000);
      }
    } catch (err) {
      if (err.name !== 'AbortError') label.textContent = 'Could not copy';
    }
  });
})();
