/* The DEN, premium: what the page's own script (den.js) does not do.
   Everything here is made from what the page and its answers already hold, and every
   button is answered by den.js's own handlers, so nothing new is asked of the server.
   0. The sidebar: each feature's mark is the cards' own gold line drawing.
   1. Start My Day, the sidebar's one brief, as the first step in LLaMa's welcome.
   2. Quick asks: one-tap commands above the composer, from the sidebar's free commands.
   3. The composer suggests a free command in turn until the reader types.
   4. Today's Picks and Today's Racing, each in a card of its own that opens on a head in
      the night (its words and figures, no picture): Bet of the Day as a bet slip, Horses
      to Watch as a parade of saddle cloths, Top Rated as a ratings board, Lay of the Day
      in claret, Pick Winner as a racecard and a podium; Today's Card as the day's running
      order, Next Off with its
      clock and Pick Winner's call, the day's results as a winners' board, a race's result
      as medals, a racecard in silks, and the Big Race. Each is rebuilt from the card the
      server sends, as it lands; if a card cannot be read, the server's own stays. */
(() => {
  'use strict';

  const app = document.getElementById('denApp');
  const composer = document.getElementById('denComposer');
  const input = document.getElementById('denInput');
  const thread = document.getElementById('denThread');
  if (!app || !composer || !input) return;

  const clean = (s) => String(s || '').replace(/\s+/g, ' ').trim();
  const make = (tag, cls, text) => {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text != null) node.textContent = text;
    return node;
  };
  const textOf = (root, sel) => clean(((root && root.querySelector(sel)) || {}).textContent);
  const still = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  // what a card cannot be drawn without: missing, the build stops and the server's card stays
  // (and is reported), rather than a card going out with a blank where its horse should be
  const need = (value, what) => {
    if (!value || (typeof value.length === 'number' && !value.length)) throw new Error(`no ${what}`);
    return value;
  };

  /* 0. The sidebar's marks: each feature's emoji gives way to the cards' own line drawing,
        named here for den_premium.css to draw (a free command by its action, a members'
        feature by its name); the emoji stays in the page, out of sight and unread. */
  (function sidebarMarks() {
    app.querySelectorAll('.den-sidebar__item').forEach((item) => {
      const icon = item.querySelector('.den-sidebar__item-icon');
      const name = item.dataset.quickAction || textOf(item, '.den-sidebar__item-title').toLowerCase()
        .replace(/['’]/g, '').replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
      if (!icon || !name) return;
      icon.dataset.srIcon = name;
      icon.setAttribute('aria-hidden', 'true');
    });
  }());

  /* 1. Start My Day, in the welcome. Its title carries den.js's turn-label class, so the
        turn it opens reads "Start My Day", as from the sidebar. */
  (function startMyDay() {
    const brief = app.querySelector('.den-sidebar__hero[data-quick-action]');
    const heroCopy = app.querySelector('.den__hero-copy');
    if (!brief || !heroCopy) return;
    const cta = make('button', 'sr-hero-cta');
    cta.type = 'button';
    cta.dataset.quickAction = brief.dataset.quickAction;
    const mark = make('span', 'sr-hero-cta__mark', '✦');
    mark.setAttribute('aria-hidden', 'true');
    const words = make('span', 'sr-hero-cta__words');
    words.append(make('span', 'den__starter-title sr-hero-cta__title', textOf(brief, '.den-sidebar__hero-title') || 'Start My Day'));
    const sub = textOf(brief, '.den-sidebar__hero-sub');
    if (sub) words.append(make('span', 'sr-hero-cta__sub', sub));
    cta.append(mark, words);
    heroCopy.append(cta);
  }());

  /* 1b. New chat: den.js empties the thread and writes a plain welcome of its own; the page's
         welcome (LLaMa's portrait, Start My Day, the starters) comes back in its place. Every
         button in it is answered by den.js's own delegated handlers, so a copy serves. */
  (function welcomeAgain() {
    const welcome = thread && thread.querySelector('.den__welcome');
    if (!welcome) return;
    const kept = welcome.cloneNode(true);
    // den.js's handler is on the same element and was added first, so this runs after it
    app.addEventListener('click', (e) => {
      if (!e.target.closest('[data-den-new]')) return;
      const plain = thread.querySelector('.den__welcome');
      if (plain && !plain.querySelector('.sr-hero-cta')) plain.replaceWith(kept.cloneNode(true));
    });
  }());

  /* 2. Quick asks, above the composer. */
  (function quickAsks() {
    const PICK = ['todays_card', 'race_countdown', 'top_steamers', 'market_pulse', 'top_rated', 'yesterdays_results', 'latest_news'];
    const items = PICK
      .map((action) => app.querySelector(`.den-sidebar__item[data-quick-action="${action}"]`))
      .filter((item) => item && !item.classList.contains('den-sidebar__item--locked'));
    if (!items.length) return;
    const row = make('div', 'sr-quick');
    row.setAttribute('role', 'group');
    row.setAttribute('aria-label', 'Quick asks');
    const label = make('span', 'sr-quick__label', 'Quick asks');
    label.setAttribute('aria-hidden', 'true');
    const track = make('div', 'sr-quick__track');
    items.forEach((item) => {
      const chip = make('button', 'sr-quick__chip', textOf(item, '.den-sidebar__item-title'));
      chip.type = 'button';
      chip.dataset.quickAction = item.dataset.quickAction;
      track.append(chip);
    });
    row.append(label, track);
    composer.before(row);
  }());

  /* 3. The composer's suggestions: the palette's free commands the page also offers as a
        tap, so every suggestion is answered as it is. */
  (function suggestions() {
    if (still) return;
    const offered = new Set([...app.querySelectorAll('[data-quick-action]')]
      .map((node) => textOf(node, '.den-sidebar__item-title, .den__starter-title, .den-sidebar__hero-title').toLowerCase())
      .filter(Boolean));
    let examples = [];
    try {
      examples = JSON.parse(document.getElementById('denPaletteData').textContent)
        .filter((entry) => entry.cost === 'free' && String(entry.locked).toLowerCase() !== 'true' && entry.example)
        .filter((entry) => offered.has(String(entry.label).toLowerCase()) || offered.has(String(entry.example).toLowerCase()))
        .map((entry) => entry.example);
    } catch (err) {
      examples = [];
    }
    examples = [...new Set(examples)].slice(0, 12);
    if (!examples.length) return;
    const narrow = window.matchMedia('(max-width: 560px)');
    const lead = input.dataset.placeholderLead || 'Ask LLaMa about today’s racing';
    const say = (example) => (narrow.matches ? `Try “${example}”` : `${lead}, or try “${example}”`);
    const resting = () => !input.value && document.activeElement !== input && input.getAttribute('aria-expanded') !== 'true';
    let turn = 0;
    window.setInterval(() => {
      if (!resting() || document.hidden) return;
      input.classList.add('sr-ph-out');
      window.setTimeout(() => {
        if (resting()) input.placeholder = say(examples[turn % examples.length]);
        turn += 1;
        input.classList.remove('sr-ph-out');
      }, 350);
    }, 3800);
  }());

  /* 4. Today's Picks and Today's Racing. ─────────────────────────────────────────── */
  if (!thread) return;
  const SLY = (document.querySelector('img[src*="slyman"]') || {}).src || '';
  // the site's own portraits and marks, from its nav: the Fox Signals mark, LLaMa, The Pack
  const PORTRAIT = (key) => (document.querySelector(`img[src*="/nav/${key}"]`) || {}).src || '';
  const SVG = 'http://www.w3.org/2000/svg';
  let uid = 0;

  // the BEM modifier a node carries for a block: den-bod__result--live → "live"
  const modOf = (node, block) => {
    if (!node) return '';
    const found = [...node.classList].find((c) => c.startsWith(`${block}--`));
    return found ? found.slice(block.length + 2) : '';
  };
  // a figure's value without the small print beside it: "6.54" from "6.54 /10"
  const figures = (root, item, small) => [...root.querySelectorAll(item)].map((fig) => {
    const dd = fig.querySelector('dd');
    const of = dd && dd.querySelector(small);
    const all = clean(dd && dd.textContent);
    const tail = clean(of && of.textContent);
    return { key: textOf(fig, 'dt'), value: clean(tail ? all.slice(0, all.lastIndexOf(tail)) : all), of: tail };
  });
  const figure = (list, re) => list.find((f) => re.test(f.key)) || { key: '', value: '', of: '' };
  const timeAndCourse = (meta) => {
    const time = textOf(meta, 'strong');
    return { time, course: clean(clean(meta && meta.textContent).replace(time, '')) };
  };
  const stripMark = (s) => clean(s).replace(/^[^\p{L}\p{N}]+/u, '');
  // the server's sentences carry the odd emoji ("Tap 📋 Today's Card"): said here without
  const noEmoji = (s) => clean(String(s || '').replace(/[\p{Extended_Pictographic}\u{FE0F}\u{200D}]/gu, ''));
  const sideItem = (action) => app.querySelector(`.den-sidebar__item[data-quick-action="${action}"]`);
  // the sidebar section an action sits in: "Today's Picks", "Today's Racing"
  const sectionOf = (action) => {
    const item = sideItem(action);
    return textOf(item && item.closest('details'), '.den-sidebar__title');
  };
  const minutes = (t) => {
    const m = /(\d{1,2}):(\d{2})/.exec(t || '');
    return m ? Number(m[1]) * 60 + Number(m[2]) : 0;
  };
  // a price as a number, to put the biggest first: "50/1" → 50, "5/6" → 0.83, "Evs" → 1
  const priceOf = (sp) => {
    if (/^evs?/i.test(sp || '')) return 1;
    const m = /(\d+)\/(\d+)/.exec(sp || '');
    return m ? Number(m[1]) / Number(m[2]) : 0;
  };
  function svg(tag, attrs) {
    const node = document.createElementNS(SVG, tag);
    Object.entries(attrs || {}).forEach(([k, v]) => node.setAttribute(k, String(v)));
    return node;
  }
  const hidden = (node) => {
    node.setAttribute('aria-hidden', 'true');
    return node;
  };
  const chev = () => hidden(make('span', 'srp-chev', '→'));

  // A figure counts up to itself as its card comes into view; not for anyone who asks for
  // less motion, and never left part-way if the page stops painting.
  const watcher = (!still && 'IntersectionObserver' in window) ? new IntersectionObserver((entries) => {
    entries.forEach((entry) => {
      if (!entry.isIntersecting) return;
      watcher.unobserve(entry.target);
      const node = entry.target;
      const final = node.dataset.to;
      const to = parseFloat(final);
      const places = (final.split('.')[1] || '').length;
      const start = performance.now();
      // the thread is a live region: a figure on its way is not read out, only where it lands
      node.setAttribute('aria-busy', 'true');
      const land = () => {
        node.textContent = final;
        node.removeAttribute('aria-busy');
      };
      const frame = (now) => {
        const k = Math.min(1, (now - start) / 900);
        if (k < 1) {
          node.textContent = (to * (1 - ((1 - k) ** 3))).toFixed(places);
          window.requestAnimationFrame(frame);
        } else {
          land();
        }
      };
      window.requestAnimationFrame(frame);
      window.setTimeout(land, 1400);
    });
  }, { threshold: 0.6 }) : null;
  function counter(node) {
    if (watcher && /^\d+(\.\d+)?$/.test(node.textContent)) {
      node.dataset.to = node.textContent;
      watcher.observe(node);
    }
    return node;
  }

  /* The head of every card: the night, as LLaMa's welcome wears it, with the words on it and
     a gold rule at its foot. No picture: an answer, not an advert. `art` names the card
     (srp-poster--bod, --pw…) for the rules that are its own. */
  function poster(art, eyebrow, brand, side) {
    const header = make('header', `srp-poster srp-poster--${art}`);
    const bar = make('div', 'srp-poster__bar');
    const by = make('div', 'srp-poster__by');
    if (eyebrow) by.append(make('span', 'srp__eyebrow', eyebrow));
    // the brand: a name, or a name and the key of its portrait in the site's nav
    if (brand) by.append(Array.isArray(brand) ? byline(brand[0], brand[1]) : byline(brand));
    bar.append(by);
    if (side) bar.append(side);
    const body = make('div', 'srp-poster__body');
    header.append(bar, body);
    return { header, body };
  }
  const title = (text) => make('h2', 'srp-poster__title', text);
  function raceLine(time, course) {
    const p = make('p', 'srp-poster__race');
    if (time) p.append(make('b', '', time), document.createTextNode(' '));
    p.append(document.createTextNode(course || ''));
    return p;
  }
  function split(body) {
    body.classList.add('srp-poster__body--split');
    const main = make('div', 'srp-poster__main');
    body.append(main);
    return main;
  }
  function tags(list, cls) {
    const ul = make('ul', `srp-tags${cls ? ` ${cls}` : ''}`);
    list.forEach((t) => ul.append(make('li', '', t)));
    return ul;
  }
  function byline(name, key) {
    const by = make('span', 'srp-by');
    const face = key ? PORTRAIT(key) : (/sly/i.test(name) ? SLY : '');
    if (face) {
      const img = make('img');
      img.src = face;
      img.alt = '';
      img.width = 22;
      img.height = 22;
      by.append(img);
    }
    by.append(make('span', 'srp-by__name', name));
    return by;
  }
  function status(text, kind) {
    const chip = make('span', `srp-status srp-status--${kind || 'live'}`);
    chip.append(hidden(make('span', 'srp-status__dot')), make('span', '', text));
    return chip;
  }
  const chip = (text) => make('span', 'srp__count', text);
  function conviction(text, short) {
    const level = /high/i.test(text) ? 3 : /medium/i.test(text) ? 2 : /low/i.test(text) ? 1 : 0;
    const said = short ? clean(text.replace(/conviction/i, '')) : (/conviction/i.test(text) ? text : `${text} conviction`);
    const wrap = make('span', 'srp-conv');
    const pips = hidden(make('span', 'srp-conv__pips'));
    for (let i = 1; i <= 3; i += 1) pips.append(make('i', i <= level ? 'on' : ''));
    wrap.append(pips, make('span', 'srp-conv__txt', said));
    return wrap;
  }
  function ring(fraction) {
    const s = svg('svg', { viewBox: '0 0 64 64', class: 'srp-ring', 'aria-hidden': 'true', focusable: 'false' });
    s.append(svg('circle', { cx: 32, cy: 32, r: 27, class: 'srp-ring__track' }));
    s.append(svg('circle', {
      cx: 32, cy: 32, r: 27, class: 'srp-ring__bar', pathLength: 100,
      'stroke-dasharray': `${Math.max(0, Math.min(100, fraction * 100)).toFixed(1)} 100`,
    }));
    return s;
  }
  function gauge(fraction, value, small, cls) {
    // a figure longer than "6.54" (a "10.00") is set a size down, to stay clear of its ring
    const g = make('span', `srp-gauge${cls ? ` ${cls}` : ''}${String(value).length > 4 ? ' srp-gauge--long' : ''}`);
    const v = make('span', 'srp-gauge__v');
    v.append(counter(make('span', 'srp-gauge__n', value)));
    if (small) v.append(make('small', '', small));
    g.append(ring(fraction), v);
    return g;
  }
  // a result as a chip: medals for the first three home, a quiet "To run" for a race still to come
  function result(text, kind) {
    const said = stripMark(text);
    if (!said || said === '·') return make('span', 'srp-res srp-res--pending', 'To run');
    let k;
    if (/^1st$/i.test(said)) k = 'won';
    else if (/^2nd$/i.test(said)) k = 'second';
    else if (/^3rd$/i.test(said)) k = 'third';
    else if (kind === 'lost') k = 'lost';
    else if (kind === 'won' || /^(won|landed)$/i.test(said)) k = 'won';
    else if (kind === 'placed' || /^placed$/i.test(said)) k = 'placed';
    else k = 'unplaced';
    return make('span', `srp-res srp-res--${k}`, said);
  }
  const ordinal = (n) => {
    const v = Number(n);
    const s = (v % 100 >= 11 && v % 100 <= 13) ? 'th' : ({ 1: 'st', 2: 'nd', 3: 'rd' }[v % 10] || 'th');
    return `${v}${s}`;
  };
  // a price as the board shows it; a big one in gold
  const odds = (text) => make('span', `srp-odds${priceOf(text) >= 20 ? ' srp-odds--big' : ''}`, text);
  function footer(record, link) {
    const foot = make('footer', 'srp__foot');
    if (record) foot.append(make('span', 'srp-record', record));
    if (link) {
      const a = link.cloneNode(true);
      a.className = 'srp-link';
      foot.append(a);
    }
    return foot;
  }
  function label(text, extra) {
    const p = make('p', 'srp-label', text);
    if (extra) p.append(make('span', 'srp-label__more', extra));
    return p;
  }
  // the card's own way on: the server's link as a gold button
  function goldLink(a) {
    const c = a.cloneNode(true);
    c.className = 'srp-gold';
    return c;
  }
  // a card's own buttons: den.js's refresh (moved, so its handler finds it) and the link on
  function actionsOf(src) {
    const actions = make('div', 'srp-actions');
    src.querySelectorAll('.pulse__footer-actions > *').forEach((node) => {
      if (node.matches('[data-pulse-refresh]')) {
        // copied, not moved, so a card that cannot be rebuilt keeps its own; den.js finds it by its data
        const btn = node.cloneNode(true);
        btn.classList.add('srp-ghost');
        actions.append(btn);
      } else if (node.matches('a')) {
        actions.append(goldLink(node));
      }
    });
    return actions;
  }
  // a beaten distance as a racecard prints it: ".5" → "½ L", "3.5" → "3½ L", "nk" stays
  function lengths(text) {
    if (!/^\d*\.?\d+$/.test(text)) return text;
    const n = parseFloat(text);
    const whole = Math.floor(n);
    const part = { 0: '', 0.25: '¼', 0.5: '½', 0.75: '¾' }[Math.round((n - whole) * 100) / 100];
    return part == null ? `${text} L` : `${whole || ''}${part} L`;
  }
  // a row of toggle buttons, one pressed: which meeting to see, which order
  function choices(name, items, onPick, toggle) {
    const group = make('div', `srp-seg${toggle ? ' srp-seg--toggle' : ''}`);
    group.setAttribute('role', 'group');
    group.setAttribute('aria-label', name);
    items.forEach((item, i) => {
      const b = make('button', `srp-seg__btn${item.cls ? ` ${item.cls}` : ''}`);
      b.type = 'button';
      b.setAttribute('aria-pressed', String(i === 0));
      if (item.mark) b.append(hidden(make('i', 'srp-mark')));
      b.append(make('span', '', item.label));
      if (item.count != null) b.append(make('span', 'srp-seg__n', String(item.count)));
      b.addEventListener('click', () => {
        if (b.getAttribute('aria-pressed') === 'true') return;
        group.querySelectorAll('.srp-seg__btn').forEach((other) => other.setAttribute('aria-pressed', String(other === b)));
        onPick(item.value);
      });
      group.append(b);
    });
    return group;
  }
  // the winner's rosette
  function rosette() {
    const s = svg('svg', { viewBox: '0 0 40 54', class: 'srp-rosette', 'aria-hidden': 'true', focusable: 'false' });
    s.append(svg('path', { class: 'srp-rosette__tail', d: 'M13.5 30 8 52.5l6.6-4.4 4 5.4L21.4 33Z' }));
    s.append(svg('path', { class: 'srp-rosette__tail srp-rosette__tail--r', d: 'M26.5 30 32 52.5l-6.6-4.4-4 5.4L18.6 33Z' }));
    const pts = [];
    for (let i = 0; i < 40; i += 1) {
      const a = (i / 40) * Math.PI * 2;
      const r = i % 2 ? 16.4 : 19.6;
      pts.push(`${(20 + r * Math.sin(a)).toFixed(2)},${(20 - r * Math.cos(a)).toFixed(2)}`);
    }
    s.append(svg('polygon', { class: 'srp-rosette__ring', points: pts.join(' ') }));
    s.append(svg('circle', { class: 'srp-rosette__disc', cx: 20, cy: 20, r: 12.4 }));
    s.append(svg('circle', { class: 'srp-rosette__eye', cx: 20, cy: 20, r: 9 }));
    return s;
  }
  // a runner's silks as the card shows them: the server's picture, or, when it has none, the
  // two colours it paints the swatch in; a quiet blank only when it has neither
  function silkOf(row, size) {
    const img = row.querySelector('img.rx__silk');
    if (img) {
      const silk = img.cloneNode(false);
      silk.className = 'srp-silk';
      silk.width = size;
      silk.height = size;
      silk.addEventListener('error', () => silk.replaceWith(hidden(make('span', 'srp-silk srp-silk--none'))), { once: true });
      return silk;
    }
    const painted = row.querySelector('.rx__silk[style]');
    const colour = painted && painted.style.getPropertyValue('--silk').trim();
    if (colour && colour !== 'transparent') {
      const swatch = hidden(make('span', 'srp-silk srp-silk--swatch'));
      swatch.style.setProperty('--silk', colour);
      const second = painted.style.getPropertyValue('--silk2').trim();
      swatch.style.setProperty('--silk2', second && second !== 'transparent' ? second : colour);
      return swatch;
    }
    return hidden(make('span', 'srp-silk srp-silk--none'));
  }
  // a race's own button, keeping what den.js reads (its data-race-* and its spoken name)
  function raceButton(orig, cls, pw) {
    const b = make('button', `${pw ? 'pw__race ' : ''}${cls}`);
    b.type = 'button';
    ['raceId', 'raceLabel', 'raceAction', 'raceVerb', 'runnerId'].forEach((k) => {
      if (orig.dataset[k]) b.dataset[k] = orig.dataset[k];
    });
    const said = orig.getAttribute('aria-label');
    if (said) b.setAttribute('aria-label', said);
    return b;
  }
  // every race on a board of meetings: its meeting, time, name or winner, and whether it has run
  function racesOf(src) {
    const races = [];
    src.querySelectorAll('.meet__row').forEach((row, m) => {
      const course = textOf(row, '.meet__course');
      row.querySelectorAll('.meet__slot').forEach((slot) => {
        const tag = slot.dataset.raceLabel || '';
        const said = slot.getAttribute('aria-label') || '';
        const at = tag ? said.indexOf(tag) : -1;
        const tail = at >= 0 ? said.slice(at + tag.length) : '';
        const won = /won by (.+) at (\S+)\s*$/.exec(tail);
        races.push({
          m,
          course,
          slot,
          id: slot.dataset.raceId,
          time: (/\d{1,2}:\d{2}/.exec(tag) || [clean(slot.textContent)])[0],
          name: won ? '' : clean(tail.replace(/^[\s,—–-]+/, '')),
          winner: won ? won[1] : '',
          sp: won ? won[2] : '',
          run: slot.dataset.raceAction === 'race_result',
          dot: modOf(slot.querySelector('.meet__slot-dot'), 'meet__slot-dot'),
        });
      });
    });
    return races;
  }
  function meetingsOf(src, races) {
    return [...src.querySelectorAll('.meet__row')].map((row, m) => {
      const going = row.querySelector('.meet__going');
      return {
        m,
        course: textOf(row, '.meet__course'),
        going: going ? clean(going.textContent) : '',
        goingKind: modOf(going, 'meet__going') || 'good',
        count: races.filter((r) => r.m === m).length,
        // the server lists twelve races a meeting at most and says "+2" for the rest
        more: parseInt(textOf(row, '.meet__overflow').replace(/\D/g, ''), 10) || 0,
      };
    });
  }
  const unlisted = (meetings) => meetings.reduce((n, mt) => n + mt.more, 0);
  // a meeting's head: its races, with any the card does not list said, not lost
  const meetCount = (mt, tail) => `${mt.count + mt.more} race${mt.count + mt.more === 1 ? '' : 's'}${mt.more ? ` (${mt.more} not listed)` : ''}${tail || ''}`;
  const tone = (m) => `srp-tone-${m % 4}`;
  const shortCourse = (course) => course.replace(/\s*\((AW)\)$/i, '');
  function going(meet) {
    return meet.going ? make('span', `srp-going srp-going--${meet.goingKind}`, meet.going) : null;
  }

  /* Bet of the Day: a bet slip, laid over the foot of the head. The pick and its race in the night;
     the advised price, the score and the conviction on the slip; Sly Man's case; the field
     it beat, with the pick put back where its score ranks it. */
  function quote(brand, headline, text) {
    const q = make('section', 'srp-quote');
    const by = make('p', 'srp-quote__by');
    if (SLY && /sly/i.test(brand)) {
      const img = make('img');
      img.src = SLY;
      img.alt = '';
      img.width = 30;
      img.height = 30;
      by.append(img);
    }
    by.append(make('span', '', brand ? `${brand}’s case` : 'The case'));
    q.append(by);
    if (headline) q.append(make('h3', 'srp-quote__head', headline));
    if (text) q.append(make('p', 'srp-quote__text', text));
    return q;
  }
  function buildBod(src) {
    const horse = need(textOf(src, '.den-bod__horse'), 'horse');
    const { time, course } = timeAndCourse(src.querySelector('.den-bod__meta'));
    const figs = figures(src, '.den-bod__figure', '.den-bod__of');
    const advised = figure(figs, /advised|price/i);
    const score = figure(figs, /score/i);
    const scoreNum = parseFloat(score.value);
    const scoreMax = parseFloat(score.of.replace(/[^\d.]/g, '')) || 10;
    const resultKind = modOf(src.querySelector('.den-bod__result'), 'den-bod__result');
    const eyebrow = textOf(src, '.den-bod__eyebrow');
    const brand = textOf(src, '.den-bod__brand');
    const card = make('article', 'srp srp--bod');
    card.setAttribute('aria-label', `${eyebrow}: ${horse}, ${time} ${course}`);
    const { header, body } = poster('bod', eyebrow, brand,
      status(textOf(src, '.den-bod__result'), resultKind === 'live' ? 'live' : resultKind));
    body.append(title(horse), raceLine(time, course));
    card.append(header);

    const slip = make('div', 'srp-slip');
    const paper = make('div', 'srp-slip__paper');
    const cell = (cls, ...kids) => {
      const c = make('div', `srp-slip__cell ${cls}`);
      c.append(...kids);
      return c;
    };
    if (advised.value) paper.append(cell('srp-slip__cell--price', make('span', 'srp-slip__k', advised.key || 'Advised'), make('strong', 'srp-slip__v', advised.value)));
    // each key before its figure, so it is read in the order it is seen: "Score, 6.54 /10"
    if (!Number.isNaN(scoreNum)) paper.append(cell('srp-slip__cell--score', make('span', 'srp-slip__k', score.key || 'Score'), gauge(scoreNum / scoreMax, score.value, score.of, 'srp-gauge--slip')));
    const conv = textOf(src, '.den-bod__conviction');
    if (conv) paper.append(cell('srp-slip__cell--conv', make('span', 'srp-slip__k', 'Conviction'), conviction(conv, true)));
    slip.append(paper);
    card.append(slip);

    const headline = textOf(src, '.den-bod__headline');
    const narrative = textOf(src, '.den-bod__narrative');
    if (headline || narrative) card.append(quote(brand, headline, narrative));

    const rows = [...src.querySelectorAll('.den-bod__row')].filter((r) => !r.classList.contains('den-bod__cols')).map((r) => ({
      rank: parseInt(textOf(r, '.den-bod__rank'), 10),
      horse: textOf(r, '.den-bod__row-horse'),
      where: textOf(r, '.den-bod__row-where'),
      price: textOf(r, '.den-bod__row-price'),
      score: parseFloat(textOf(r, '.den-bod__row-score')),
      out: textOf(r, '.den-bod__row-outcome'),
      kind: modOf(r.querySelector('.den-bod__row-outcome'), 'den-bod__row-outcome'),
    }));
    if (rows.length) {
      // The list leaves out the pick: put it back where its score ranks it, when it fits there.
      const ranks = rows.map((r) => r.rank);
      let gap = null;
      for (let i = 1; i <= rows.length + 1; i += 1) if (!ranks.includes(i)) { gap = i; break; }
      const above = rows.find((r) => r.rank === gap - 1);
      const below = rows.find((r) => r.rank === gap + 1);
      const all = rows.slice();
      if (gap && !Number.isNaN(scoreNum) && (!above || above.score >= scoreNum) && (!below || below.score <= scoreNum)) {
        all.push({ rank: gap, horse, where: `${course} · ${time}`, price: advised.value, score: scoreNum, pick: true });
      }
      all.sort((a, b) => a.rank - b.rank);
      const scores = all.map((r) => r.score).filter((n) => !Number.isNaN(n));
      const lo = Math.min(...scores);
      const hi = Math.max(...scores);
      const field = make('section', 'srp-field');
      const fieldLabel = src.querySelector('.den-bod__field-label');
      field.append(label(clean(fieldLabel && fieldLabel.firstChild ? fieldLabel.firstChild.textContent : 'The field it beat'), textOf(fieldLabel, 'em')));
      const list = make('ol', 'srp-field__list');
      all.forEach((r) => {
        const li = make('li', `srp-field__row${r.pick ? ' is-pick' : ''}`);
        const who = make('span', 'srp-field__who');
        who.append(make('b', '', r.horse), make('small', '', r.where));
        const sc = make('span', 'srp-field__score');
        const bar = hidden(make('span', 'srp-bar'));
        bar.style.setProperty('--w', `${hi > lo ? Math.round(30 + (70 * (r.score - lo)) / (hi - lo)) : 100}%`);
        sc.append(bar, make('span', 'srp-field__num', Number.isNaN(r.score) ? '' : r.score.toFixed(2)));
        li.append(make('span', 'srp-field__rank', String(r.rank)), who, odds(r.price), sc,
          r.pick ? make('span', 'srp-res srp-res--pick', 'Our pick') : result(r.out, r.kind));
        list.append(li);
      });
      field.append(list);
      card.append(field);
    }
    card.append(footer(textOf(src, '.den-bod__record'), src.querySelector('.den-bod__link')));
    return card;
  }

  /* Horses to Watch: the horses in the parade ring in the head, each a tap away from
     its card; the one Pick Winner agrees on first, in gold. */
  function runner(p, id) {
    const card = make('article', 'srp-runner');
    card.id = id;
    const silk = p.querySelector('.den-htw__silk');
    const cloth = hidden(make('span', 'srp-cloth', textOf(p, '.den-htw__silk')));
    if (silk) {
      ['--silk', '--silk2'].forEach((v) => {
        const value = silk.style.getPropertyValue(v);
        if (value) cloth.style.setProperty(v, value);
      });
    }
    const top = make('div', 'srp-runner__top');
    const link = p.querySelector('.den-htw__horse');
    const name = link ? link.cloneNode(true) : make('span', '', '');
    name.className = 'srp-runner__name';
    top.append(name);
    const signal = p.querySelector('.den-htw__signal');
    if (signal) top.append(make('span', `srp-signal srp-signal--${modOf(signal, 'den-htw__signal') || 'slate'}`, stripMark(signal.textContent)));
    const race = make('p', 'srp-runner__race');
    const where = p.querySelector('.den-htw__where');
    if (where) {
      const raceLink = where.querySelector('a');
      if (raceLink) {
        const a = raceLink.cloneNode(true);
        a.className = 'srp-runner__race-link';
        race.append(a);
      }
      const rest = clean(clean(where.textContent).replace(clean(raceLink && raceLink.textContent), ''));
      if (rest) race.append(document.createTextNode(` ${rest}`));
    }
    // the reason comes cut short, sometimes mid-word: end it at the last whole word
    let why = textOf(p, '.den-htw__reason');
    if (why && !/[.!?…]$/.test(why)) why = `${why.replace(/\s+\S*$/, '').replace(/[\s,;:—–-]+$/, '')}…`;
    const main = make('div', 'srp-runner__main');
    main.append(top, race);
    if (why) main.append(make('p', 'srp-runner__why', why));
    const chips = [...p.querySelectorAll('.den-htw__chip')];
    if (chips.length) {
      const ul = make('ul', 'srp-chips');
      chips.forEach((c) => ul.append(make('li', '', clean(c.textContent))));
      main.append(ul);
    }
    const figs = make('div', 'srp-runner__figs');
    figs.append(odds(textOf(p, '.den-htw__odds')), make('span', 'srp-sr', textOf(p, '.den-htw__sr')));
    card.append(cloth, main, figs);
    return card;
  }
  function buildHtw(src) {
    const id = `srp-htw-${(uid += 1)}`;
    const groups = [...src.querySelectorAll('.den-htw__group')];
    const total = groups.reduce((n, g) => n + g.querySelectorAll('.den-htw__pick').length, 0);
    need(total, 'horses');
    groups.forEach((g) => g.querySelectorAll('.den-htw__pick').forEach((p) => need(textOf(p, '.den-htw__horse'), 'horse name')));
    const eyebrow = textOf(src, '.den-htw__eyebrow');
    const card = make('article', 'srp srp--htw');
    card.setAttribute('aria-label', `${eyebrow}: ${total} horses`);
    const { header, body } = poster('htw', sectionOf('horses_to_watch') || eyebrow, textOf(src, '.den-htw__brand'),
      chip(`${total} horse${total === 1 ? '' : 's'}`));
    body.append(title(eyebrow));
    const parade = make('ol', 'srp-parade');
    parade.setAttribute('aria-label', `${eyebrow}: go to a horse`);
    body.append(parade);
    card.append(header);
    let n = 0;
    groups.forEach((g) => {
      const kind = modOf(g, 'den-htw__group') || 'radar';
      const section = make('section', `srp-htw__group srp-htw__group--${kind}`);
      section.append(label(textOf(g, '.den-htw__group-title'), textOf(g, '.den-htw__group-count')),
        make('p', 'srp-sub', textOf(g, '.den-htw__group-sub')));
      const deck = make('div', 'srp-deck');
      g.querySelectorAll('.den-htw__pick').forEach((p) => {
        const rid = `${id}-${(n += 1)}`;
        const r = runner(p, rid);
        deck.append(r);
        const horse = textOf(p, '.den-htw__horse');
        const when = (/\d{1,2}:\d{2}/.exec(textOf(p, '.den-htw__where')) || [''])[0];
        const li = make('li');
        const b = make('button', `srp-parade__item${kind === 'confirmed' ? ' is-agreed' : ''}`);
        b.type = 'button';
        const cloth = hidden(make('span', 'srp-parade__cloth', textOf(p, '.den-htw__silk')));
        const words = make('span', 'srp-parade__words');
        words.append(make('b', '', horse), make('small', '', when));
        b.append(cloth, words);
        b.addEventListener('click', () => {
          r.scrollIntoView({ behavior: still ? 'auto' : 'smooth', block: 'center' });
          r.classList.remove('is-flash');
          void r.offsetWidth;
          r.classList.add('is-flash');
          const a = r.querySelector('a.srp-runner__name');
          if (a) a.focus({ preventScroll: true });
        });
        li.append(b);
        parade.append(li);
      });
      section.append(deck);
      card.append(section);
    });
    card.append(footer('', src.querySelector('.den-htw__link')));
    return card;
  }

  /* Top Rated: a ratings board, a tab for each way of rating; the board's leader large in
     the head, changing with the tab. */
  function metric(kind, text) {
    const m = make('span', `srp-metric srp-metric--${kind}`);
    if (/^\d+$/.test(text)) {
      m.append(make('b', '', text), make('small', '', kind === 'or' ? 'OR' : 'SR'));
    } else if (/systems? agree/i.test(text)) {
      const n = parseInt(text, 10) || 0;
      const pips = hidden(make('span', 'srp-pips'));
      for (let i = 0; i < Math.min(n, 6); i += 1) pips.append(make('i'));
      m.append(pips, make('small', '', text));
    } else if (/steamed/i.test(text)) {
      m.classList.add('srp-metric--move');
      m.append(make('small', '', text));
    } else {
      m.append(make('small', '', text));
    }
    return m;
  }
  function buildTr(src) {
    // a day with nothing rated yet: the server's card says so, and stays
    if (src.querySelector('.den-tr__empty')) throw new Kept('nothing rated');
    const id = `srp-tr-${(uid += 1)}`;
    const groups = [...src.querySelectorAll('.den-tr__group')];
    // the day's lead: the horse the most systems agree on, held in the head whatever tab is open
    const leadSrc = src.querySelector('.den-tr__lead');
    if (!groups.length && !leadSrc) throw new Error('no ratings');
    const card = make('article', 'srp srp--tr');
    const eyebrow = textOf(src, '.den-tr__eyebrow');
    card.setAttribute('aria-label', eyebrow);
    const { header, body } = poster('tr', eyebrow, textOf(src, '.den-tr__brand'));
    const main = split(body);
    const leadK = make('p', 'srp-poster__kicker');
    const leadName = make('p', 'srp-poster__title');
    const leadWhere = make('p', 'srp-poster__race');
    main.append(leadK, leadName, leadWhere);
    const leadFig = make('div', 'srp-leader');
    body.append(leadFig);
    const tabs = make('div', 'srp-tabs');
    tabs.setAttribute('role', 'tablist');
    tabs.setAttribute('aria-label', eyebrow || 'Top Rated');
    const panels = [];
    const kinds = [];
    groups.forEach((g, i) => {
      const kind = modOf(g, 'den-tr__group') || `g${i}`;
      kinds.push(kind);
      const tab = make('button', `srp-tab srp-tab--${kind}`);
      tab.type = 'button';
      tab.id = `${id}-tab-${i}`;
      tab.setAttribute('role', 'tab');
      tab.setAttribute('aria-controls', `${id}-panel-${i}`);
      tab.setAttribute('aria-selected', String(i === 0));
      tab.tabIndex = i === 0 ? 0 : -1;
      tab.append(hidden(make('span', 'srp-tab__dot')), make('span', '', textOf(g, '.den-tr__group-title')));
      tabs.append(tab);
      const panel = make('div', 'srp-tr__panel');
      panel.id = `${id}-panel-${i}`;
      panel.setAttribute('role', 'tabpanel');
      panel.setAttribute('aria-labelledby', tab.id);
      panel.tabIndex = 0;
      panel.hidden = i !== 0;
      panel.append(make('p', 'srp-sub', textOf(g, '.den-tr__group-sub')));
      const board = make('ol', 'srp-board');
      [...g.querySelectorAll('.den-tr__row')].forEach((r, n) => {
        const li = make('li', 'srp-board__row');
        const who = make('span', 'srp-board__who');
        who.append(make('b', '', textOf(r, '.den-tr__row-horse')), make('small', '', textOf(r, '.den-tr__row-where')));
        li.append(make('span', `srp-board__pos srp-board__pos--${n + 1}`, String(n + 1)), who,
          metric(kind, textOf(r, '.den-tr__row-signals')), odds(textOf(r, '.den-tr__row-odds')),
          result(textOf(r, '.den-tr__row-result'), modOf(r.querySelector('.den-tr__row-result'), 'den-tr__row-result')));
        board.append(li);
      });
      panel.append(board);
      panels.push(panel);
    });
    if (groups.length) header.append(tabs);
    card.append(header, ...panels);
    const lead = (i) => {
      if (leadSrc) return;
      const g = groups[i];
      const r = g && g.querySelector('.den-tr__row');
      leadK.textContent = `${textOf(g, '.den-tr__group-title')} · No. 1`;
      leadName.textContent = textOf(r, '.den-tr__row-horse');
      leadWhere.textContent = textOf(r, '.den-tr__row-where');
      leadFig.replaceChildren();
      if (r) leadFig.append(metric(kinds[i], textOf(r, '.den-tr__row-signals')));
      if (!still) {
        main.classList.remove('is-swap');
        leadFig.classList.remove('is-swap');
        void main.offsetWidth;
        main.classList.add('is-swap');
        leadFig.classList.add('is-swap');
      }
    };
    const all = [...tabs.querySelectorAll('[role="tab"]')];
    const select = (i, focus) => {
      all.forEach((tab, n) => {
        const on = n === i;
        tab.setAttribute('aria-selected', String(on));
        tab.tabIndex = on ? 0 : -1;
        panels[n].hidden = !on;
      });
      lead(i);
      if (focus) all[i].focus();
    };
    tabs.addEventListener('click', (e) => {
      const tab = e.target.closest('[role="tab"]');
      if (tab && tab.getAttribute('aria-selected') !== 'true') select(all.indexOf(tab));
    });
    tabs.addEventListener('keydown', (e) => {
      const i = all.indexOf(document.activeElement);
      if (i < 0) return;
      const to = { ArrowRight: (i + 1) % all.length, ArrowLeft: (i - 1 + all.length) % all.length, Home: 0, End: all.length - 1 }[e.key];
      if (to == null) return;
      e.preventDefault();
      select(to, true);
    });
    if (leadSrc) {
      leadK.textContent = textOf(leadSrc, '.den-tr__lead-eyebrow') || 'Lead signal';
      leadName.textContent = textOf(leadSrc, '.den-tr__horse');
      leadWhere.textContent = textOf(leadSrc, '.den-tr__meta');
      const sources = textOf(leadSrc, '.den-tr__sources');
      if (sources) main.append(make('p', 'srp-tr__sources', sources));
      const chips = [...leadSrc.querySelectorAll('.den-tr__chip')].map((c) => clean(c.textContent)).filter(Boolean);
      if (chips.length) main.append(tags(chips, 'srp-tr__chips'));
      const price = textOf(leadSrc, '.den-tr__price-val');
      if (price) {
        const best = make('span', 'srp-tr__best');
        best.append(make('small', '', textOf(leadSrc, '.den-tr__price-lbl') || 'Best price'), odds(price));
        leadFig.append(best);
      }
      const res = leadSrc.querySelector('.den-tr__result');
      if (res) {
        const kind = modOf(res, 'den-tr__result');
        leadFig.append(kind === 'pending' ? status(clean(res.textContent), 'live') : result(clean(res.textContent), kind));
      }
    } else if (groups.length) {
      leadK.textContent = `${textOf(groups[0], '.den-tr__group-title')} · No. 1`;
      const r = groups[0].querySelector('.den-tr__row');
      leadName.textContent = textOf(r, '.den-tr__row-horse');
      leadWhere.textContent = textOf(r, '.den-tr__row-where');
      if (r) leadFig.append(metric(kinds[0], textOf(r, '.den-tr__row-signals')));
    }
    const note = textOf(src, '.den-tr__foot');
    const cta = src.querySelector('.den-tr__cta');
    if (note || cta) {
      const foot = footer(note);
      if (cta) {
        const actions = make('div', 'srp-actions');
        const a = goldLink(cta);
        a.querySelectorAll('.den-tr__cta-arrow').forEach((n) => n.setAttribute('aria-hidden', 'true'));
        actions.append(a);
        foot.append(actions);
      }
      card.append(foot);
    }
    return card;
  }

  /* Lay of the Day: the favourite to oppose, in claret light. */
  function buildLod(src) {
    const verb = textOf(src, '.den-lod__verb');
    const horse = need(clean(textOf(src, '.den-lod__horse').replace(verb, '')), 'horse');
    const { time, course } = timeAndCourse(src.querySelector('.den-lod__meta'));
    const figs = figures(src, '.den-lod__figure', '.den-lod__of');
    const price = figure(figs, /price/i);
    const loses = figure(figs, /loses/i);
    const liability = figure(figs, /liabil/i);
    const resultKind = modOf(src.querySelector('.den-lod__result'), 'den-lod__result');
    const verdictNode = src.querySelector('.den-lod__verdict');
    const eyebrow = textOf(src, '.den-lod__eyebrow');
    const card = make('article', `srp srp--lod srp--lay-${resultKind || 'pending'}`);
    card.setAttribute('aria-label', `${eyebrow}: ${verb} ${horse}, ${time} ${course}`);
    const { header, body } = poster('lod', eyebrow, textOf(src, '.den-lod__brand'),
      status(textOf(src, '.den-lod__result') || 'Awaiting result', resultKind === 'lost' ? 'lost' : resultKind === 'won' ? 'won' : 'live'));
    const main = split(body);
    main.append(make('span', 'srp-lod__verb', verb || 'Lay'), title(horse), raceLine(time, course), conviction(textOf(src, '.den-lod__conviction')));
    const pct = parseFloat(loses.value);
    if (!Number.isNaN(pct)) {
      const aside = make('div', 'srp-poster__aside');
      aside.append(gauge(pct / 100, loses.value, loses.of, 'srp-gauge--lay'), make('span', 'srp-gauge__k', loses.key));
      body.append(aside);
    }
    card.append(header);
    const tiles = make('div', 'srp-tiles');
    const tile = (key, value, small) => {
      const t = make('div', 'srp-tile');
      const v = make('span', 'srp-tile__v', value);
      if (small) v.append(make('small', '', small));
      t.append(make('span', 'srp-tile__k', key), v);
      return t;
    };
    if (price.value) tiles.append(tile(price.key, price.value, price.of));
    if (liability.value) tiles.append(tile(liability.key, liability.value, liability.of));
    // "Fav finished 1" → Favourite: Finished 1st
    const pos = textOf(src, '.den-lod__pos');
    if (pos) {
      const said = pos.replace(/^fav\s*/i, '').replace(/(\d+)$/, (n) => ordinal(n));
      tiles.append(tile('Favourite', said.charAt(0).toUpperCase() + said.slice(1)));
    }
    if (tiles.children.length) card.append(tiles);
    if (verdictNode) card.append(make('p', `srp-verdict srp-verdict--${modOf(verdictNode, 'den-lod__verdict') || 'pending'}`, clean(verdictNode.textContent)));
    const reason = textOf(src, '.den-lod__reason');
    if (reason) card.append(make('p', 'srp-lod__why', reason));
    const rows = [...src.querySelectorAll('.den-lod__row')].filter((r) => !r.classList.contains('den-lod__cols'));
    if (rows.length) {
      const field = make('section', 'srp-field srp-field--lay');
      const fieldLabel = src.querySelector('.den-lod__field-label');
      field.append(label(clean(fieldLabel && fieldLabel.firstChild ? fieldLabel.firstChild.textContent : 'Also shortlisted'), textOf(fieldLabel, 'em')));
      const list = make('ol', 'srp-field__list');
      rows.forEach((r) => {
        const li = make('li', 'srp-field__row srp-field__row--lay');
        const who = make('span', 'srp-field__who');
        who.append(make('b', '', textOf(r, '.den-lod__row-horse')), make('small', '', textOf(r, '.den-lod__row-where')));
        const p = parseFloat(textOf(r, '.den-lod__row-pct'));
        const sc = make('span', 'srp-field__score');
        const bar = hidden(make('span', 'srp-bar srp-bar--lay'));
        bar.style.setProperty('--w', `${Number.isNaN(p) ? 0 : p}%`);
        sc.append(bar, make('span', 'srp-field__num', textOf(r, '.den-lod__row-pct')));
        const res = r.querySelector('.den-lod__row-result');
        li.append(who, odds(textOf(r, '.den-lod__row-price')), sc, result(textOf(r, '.den-lod__row-result'), modOf(res, 'den-lod__row-result')));
        list.append(li);
      });
      field.append(list);
      card.append(field);
    }
    card.append(footer(textOf(src, '.den-lod__record'), src.querySelector('.den-lod__link')));
    return card;
  }

  /* Pick Winner: the day as a racecard to pick from. Each time keeps what den.js reads
     (pw__race and its data-race-*), and the card keeps .pulse for den.js's refresh. */
  function nextButton(next, go, pw) {
    const b = raceButton(next, 'srp-next', pw);
    const lbl = make('span', 'srp-next__lbl');
    lbl.append(hidden(make('span', 'srp-next__dot')), document.createTextNode(textOf(next, '.meet__next-lbl') || 'Next off'));
    b.append(lbl, make('span', 'srp-next__race', textOf(next, '.meet__next-race')), hidden(make('span', 'srp-next__go', go)));
    return b;
  }
  function buildPicker(src) {
    need(src.querySelectorAll('.meet__row .meet__slot'), 'races');
    const card = make('article', 'pulse srp srp--pw');
    card.dataset.denEmbed = src.dataset.denEmbed || 'pick_winner_picker';
    const { header, body } = poster('pw', textOf(src, '.pw__eyebrow'), '', null);
    const main = split(body);
    main.append(title(textOf(src, '.pw__title')), make('p', 'srp-poster__sub', textOf(src, '.pw__subtitle')));
    const facts = make('dl', 'srp-facts');
    src.querySelectorAll('.pw__fact').forEach((f) => {
      const item = make('div', 'srp-facts__item');
      item.append(make('dt', '', textOf(f, '.pw__fact-lbl')), make('dd', '', textOf(f, '.pw__fact-val')));
      facts.append(item);
    });
    if (facts.children.length) body.append(facts);
    card.append(header);
    const next = src.querySelector('.meet__next');
    const nextId = next ? next.dataset.raceId : null;
    if (next) card.append(nextButton(next, /top four/i.test(textOf(src, '.pw__subtitle')) ? 'Top four →' : '→', true));
    const meets = make('div', 'srp-meets');
    src.querySelectorAll('.meet__row').forEach((row, m) => {
      const meet = make('section', `srp-meet ${tone(m)}`);
      const h = make('header', 'srp-meet__head');
      const goingNode = row.querySelector('.meet__going');
      const course = make('h3', 'srp-meet__course');
      course.append(hidden(make('i', 'srp-mark')), document.createTextNode(textOf(row, '.meet__course')));
      h.append(course);
      if (goingNode) h.append(make('span', `srp-going srp-going--${modOf(goingNode, 'meet__going') || 'good'}`, clean(goingNode.textContent)));
      h.append(make('span', 'srp-meet__count', textOf(row, '.meet__count')));
      const slots = make('div', 'srp-meet__slots');
      row.querySelectorAll('.meet__slot').forEach((s) => {
        const state = modOf(s.querySelector('.meet__slot-dot'), 'meet__slot-dot');
        const b = raceButton(s, `srp-slot${state ? ` srp-slot--${state}` : ''}${s.dataset.raceId === nextId ? ' is-next' : ''}`, true);
        b.append(make('span', 'srp-slot__time', clean(s.textContent)));
        if (state) b.append(hidden(make('span', 'srp-slot__dot')));
        slots.append(b);
      });
      meet.append(h, slots);
      meets.append(meet);
    });
    card.append(meets);
    // what the times' looks mean, for the ones on the card
    const states = new Set([...src.querySelectorAll('.meet__slot')].map((s) => modOf(s.querySelector('.meet__slot-dot'), 'meet__slot-dot') || 'open'));
    const KEY = [['next', 'Next off'], ['open', 'To run'], ['won', 'Pick won'], ['placed', 'Pick placed'], ['lost', 'Pick lost']];
    const key = make('ul', 'srp-key');
    KEY.forEach(([state, said]) => {
      if (state === 'next' ? !nextId : !states.has(state)) return;
      const li = make('li', `srp-key__item srp-key__item--${state}`);
      li.append(hidden(make('i')), document.createTextNode(said));
      key.append(li);
    });
    const refresh = src.querySelector('[data-pulse-refresh]');
    if (refresh || key.children.length) {
      const foot = make('footer', 'srp__foot');
      if (key.children.length) foot.append(key);
      if (refresh) {
        const btn = refresh.cloneNode(true);
        btn.classList.add('srp-ghost');
        foot.append(btn);
      }
      card.append(foot);
    }
    return card;
  }

  /* Pick Winner's answer: the pick and its race in the head, its confidence in a ring,
     the top three or four as a podium. */
  function buildPick(src) {
    need([...src.querySelectorAll('.pw__sel-row')].filter((r) => !r.classList.contains('pw__sel-cols') && textOf(r, '.pw__sel-horse')), 'selections');
    const card = make('article', 'pulse srp srp--pwr');
    card.dataset.denEmbed = src.dataset.denEmbed || 'pick_winner_pick';
    const raceLink = src.querySelector('.pw__race-link');
    const raceText = clean(raceLink && raceLink.textContent);
    const [raceWhen, ...raceName] = raceText.split(' · ');
    let side = null;
    if (raceLink) {
      side = raceLink.cloneNode(false);
      side.className = 'srp__head-link';
      side.textContent = `${raceWhen} →`;
    }
    const { header, body } = poster('pwr', textOf(src, '.pw__eyebrow').split(' · ')[0] || 'Pick Winner', '', side);
    const main = split(body);
    if (raceName.length) main.append(make('p', 'srp-poster__kicker', raceName.join(' · ')));
    // "Angelcatcher is the pick", "Kaiser Ball won it", "Urumita finished 2nd": the horse in
    // the display face, the rest quieter, the verdict (WON, 2nd, Unpl) as a chip
    const titleNode = src.querySelector('.pw__title');
    const verdict = titleNode && titleNode.querySelector('.pw__verdict');
    let said = '';
    if (titleNode) {
      const copy = titleNode.cloneNode(true);
      copy.querySelectorAll('.pw__verdict').forEach((node) => node.remove());
      said = clean(copy.textContent);
    }
    const pickName = textOf(src, '.pw__sel-row--pick .pw__sel-horse');
    const h2 = make('h2', 'srp-poster__title');
    if (pickName && said.startsWith(pickName)) {
      h2.append(make('span', '', pickName), make('span', 'srp-poster__soft', ` ${clean(said.slice(pickName.length))}`));
    } else {
      h2.textContent = said;
    }
    const titleRow = make('div', 'srp-pwr__title-row');
    titleRow.append(h2);
    if (verdict) titleRow.append(result(clean(verdict.textContent), modOf(verdict, 'pw__verdict')));
    main.append(titleRow, make('p', 'srp-poster__race', textOf(src, '.pw__meta')));
    const banner = src.querySelector('.pw__result-banner');
    if (banner) {
      const strip = make('p', `srp-pwr__result srp-pwr__result--${modOf(banner, 'pw__result-banner') || 'unplaced'}`);
      [...banner.childNodes].forEach((node) => {
        if (node.nodeType === 1 && node.classList.contains('pw__result-icon')) return;
        strip.append(node.cloneNode(true));
      });
      strip.normalize();
      if (strip.firstChild && strip.firstChild.nodeType === 3) strip.firstChild.textContent = strip.firstChild.textContent.replace(/^\s+/, '');
      main.append(strip);
    }
    const conf = textOf(src, '.pw__conf-line');
    const cm = /(\d+)\s*%/.exec(conf);
    if (cm) {
      const level = clean(conf.split('·').slice(1).join('·'));
      const aside = make('div', 'srp-poster__aside');
      aside.append(gauge(Number(cm[1]) / 100, cm[1], '%', 'srp-gauge--conf'), make('span', 'srp-gauge__k', `Confidence${level ? ` · ${level}` : ''}`));
      body.append(aside);
    }
    card.append(header);
    const podium = make('ol', 'srp-podium');
    src.querySelectorAll('.pw__sel-row').forEach((r) => {
      if (r.classList.contains('pw__sel-cols')) return;
      const li = make('li', `srp-podium__row${r.classList.contains('pw__sel-row--pick') ? ' is-pick' : ''}`);
      const who = make('span', 'srp-podium__who');
      const a = r.querySelector('.pw__sel-horse');
      const name = a ? a.cloneNode(true) : make('b', '', '');
      name.className = 'srp-podium__name';
      who.append(name, make('small', '', textOf(r, '.pw__sel-conn')));
      const badge = r.querySelector('.pw__sel-badge');
      const finish = textOf(r, '.pw__sel-finish');
      li.append(make('span', 'srp-podium__rank', textOf(r, '.pw__sel-rank')), who, odds(textOf(r, '.pw__sel-price')),
        result(finish || clean(badge && badge.textContent), modOf(badge, 'pw__sel-badge')));
      podium.append(li);
    });
    card.append(podium);
    const hint = src.querySelector('.pw__paid-hint');
    if (hint) {
      const p = hint.cloneNode(true);
      p.className = 'srp-upsell';
      card.append(p);
    }
    const foot = make('footer', 'srp__foot');
    const note = src.querySelector('.pw__footer-note');
    if (note) {
      const n = note.cloneNode(true);
      n.className = 'srp-note';
      foot.append(n);
    }
    const actions = make('div', 'srp-actions');
    src.querySelectorAll('.pw__footer-actions > *').forEach((node) => {
      if (node.matches('[data-pulse-refresh]')) {
        const btn = node.cloneNode(true);
        btn.classList.add('srp-gold');
        actions.append(btn);
      } else {
        const c = node.cloneNode(true);
        c.className = 'srp-ghost';
        actions.append(c);
      }
    });
    foot.append(actions);
    card.append(foot);
    return card;
  }

  /* Today's Card: the day's running order. The day at a glance in the head (a lane for
     each meeting, a mark for each race by the clock), the next off, a meeting to see on
     its own, and every race in the order they run: the races still to come first, the ones
     already run a tap away. Each race opens its racecard, or its result once run. */
  function dayRibbon(races, meetings, nextId) {
    const times = races.map((r) => minutes(r.time));
    const from = Math.floor(Math.min(...times) / 60) * 60;
    const to = Math.max(from + 60, Math.ceil((Math.max(...times) + 15) / 60) * 60);
    const at = (t) => `${(((t - from) / (to - from)) * 100).toFixed(2)}%`;
    const ribbon = hidden(make('div', 'srp-day'));
    meetings.forEach((meet) => {
      const lane = make('div', `srp-day__lane ${tone(meet.m)}`);
      lane.dataset.m = String(meet.m);
      const track = make('span', 'srp-day__track');
      races.filter((r) => r.m === meet.m).forEach((r) => {
        const dot = make('i', `srp-day__dot${r.run ? ' is-run' : ''}${r.id === nextId ? ' is-next' : ''}`);
        dot.style.left = at(minutes(r.time));
        track.append(dot);
      });
      lane.append(make('span', 'srp-day__name', shortCourse(meet.course)), track);
      ribbon.append(lane);
    });
    const hours = make('div', 'srp-day__lane srp-day__lane--hours');
    const scale = make('span', 'srp-day__track');
    const step = (to - from) > 360 ? 120 : 60;
    for (let t = from; t <= to; t += step) {
      const h = make('span', 'srp-day__hour', `${String(Math.floor(t / 60)).padStart(2, '0')}:00`);
      h.style.left = at(t);
      scale.append(h);
    }
    hours.append(make('span', 'srp-day__name'), scale);
    ribbon.append(hours);
    return ribbon;
  }
  function buildCard(src) {
    const card = make('article', 'pulse srp srp--tc');
    card.dataset.denEmbed = src.dataset.denEmbed || 'todays_card';
    const races = racesOf(src);
    if (!races.length) throw new Error('no races');
    const meetings = meetingsOf(src, races);
    const next = src.querySelector('.meet__next');
    const nextId = next ? next.dataset.raceId : '';
    const facts = [...src.querySelectorAll('.tc__fact')].map((f) => ({ k: textOf(f, '.tc__fact-lbl'), v: textOf(f, '.tc__fact-val') }));
    const today = facts.find((f) => /today/i.test(f.k));
    const { header, body } = poster('tc', textOf(src, '.pulse__eyebrow'), '', today ? chip(today.v) : null);
    body.append(title(textOf(src, '.pulse__title')));
    const sub = textOf(src, '.tc__subtitle');
    if (sub) body.append(make('p', 'srp-poster__sub', sub));
    const run = races.filter((r) => r.run).length;
    const tally = make('p', 'srp-tally');
    const n = make('b', '', String(run));
    const notListed = unlisted(meetings);
    tally.append(n, document.createTextNode(` of ${races.length} races run · ${meetings.length} meeting${meetings.length === 1 ? '' : 's'}${notListed ? ` · ${notListed} more not listed` : ''}`));
    const bar = hidden(make('span', 'srp-tally__bar'));
    bar.style.setProperty('--w', `${Math.round((run / races.length) * 100)}%`);
    tally.append(bar);
    body.append(dayRibbon(races, meetings, nextId), tally);
    card.append(header);
    if (next) card.append(nextButton(next, `${next.dataset.raceVerb || 'Racecard'} →`));

    const wrap = make('div', 'srp-order-wrap');
    const row = (r) => {
      const state = r.id === nextId ? 'next' : r.run ? 'run' : 'open';
      const li = make('li', `srp-order__item ${tone(r.m)}`);
      li.dataset.m = String(r.m);
      const b = raceButton(r.slot, `srp-order__row srp-order__row--${state}`);
      const main = make('span', 'srp-order__main');
      const where = make('span', 'srp-order__course');
      where.append(hidden(make('i', 'srp-mark')), document.createTextNode(r.course));
      main.append(where);
      if (r.name) main.append(make('span', 'srp-order__name', r.name));
      const go = make('span', `srp-order__go srp-order__go--${state}`);
      if (state === 'next') go.append(hidden(make('span', 'srp-next__dot')));
      go.append(document.createTextNode(state === 'next' ? 'Next off' : (r.slot.dataset.raceVerb || (r.run ? 'Result' : 'Racecard'))));
      b.append(make('span', 'srp-order__time', r.time), main, go, chev());
      li.append(b);
      return li;
    };
    const sorted = races.slice().sort((a, b) => minutes(a.time) - minutes(b.time));
    const done = sorted.filter((r) => r.run);
    const ahead = sorted.filter((r) => !r.run);
    const doneList = make('ol', 'srp-order srp-order--run');
    doneList.id = `srp-tc-${(uid += 1)}`;
    done.forEach((r) => doneList.append(row(r)));
    const aheadList = make('ol', 'srp-order');
    ahead.forEach((r) => aheadList.append(row(r)));
    let more = null;
    const sayMore = () => {
      const shownDone = [...doneList.children].filter((li) => !li.hidden).length;
      const shownAhead = [...aheadList.children].filter((li) => !li.hidden).length;
      aheadList.hidden = !shownAhead;
      if (!more) {
        doneList.hidden = !shownDone;
        return;
      }
      // nothing left to run at this meeting: its results are what there is to see
      if (!shownAhead && shownDone) more.setAttribute('aria-expanded', 'true');
      const open = more.getAttribute('aria-expanded') === 'true';
      doneList.hidden = !open || !shownDone;
      more.hidden = !shownDone;
      more.querySelector('.srp-more__txt').textContent = `${open ? 'Hide' : 'Show'} the ${shownDone} race${shownDone === 1 ? '' : 's'} already run`;
    };
    if (done.length && ahead.length) {
      more = make('button', 'srp-more');
      more.type = 'button';
      more.setAttribute('aria-expanded', 'false');
      more.setAttribute('aria-controls', doneList.id);
      more.append(make('span', 'srp-more__txt'), hidden(make('span', 'srp-more__chev')));
      more.addEventListener('click', () => {
        more.setAttribute('aria-expanded', String(more.getAttribute('aria-expanded') !== 'true'));
        sayMore();
      });
    }
    if (meetings.length > 1) {
      const tools = make('div', 'srp-tools');
      tools.append(choices('Meetings', [{ label: 'All', count: races.length, value: 'all' },
        ...meetings.map((mt) => ({ label: shortCourse(mt.course), count: mt.count, value: String(mt.m), cls: tone(mt.m), mark: true }))], (value) => {
        wrap.querySelectorAll('.srp-order__item').forEach((li) => { li.hidden = value !== 'all' && li.dataset.m !== value; });
        header.querySelectorAll('.srp-day__lane[data-m]').forEach((lane) => lane.classList.toggle('is-dim', value !== 'all' && lane.dataset.m !== value));
        sayMore();
      }));
      card.append(tools);
    }
    if (more) wrap.append(more);
    if (done.length) wrap.append(doneList);
    if (ahead.length) wrap.append(aheadList);
    sayMore();
    card.append(wrap);
    const foot = make('footer', 'srp__foot');
    const legend = make('ul', 'srp-key');
    [['next', 'Next off'], ['open', 'Racecard'], ['run', 'Result']].forEach(([k, said]) => {
      if (k === 'next' ? !nextId : k === 'run' ? !done.length : !ahead.length) return;
      const li = make('li', `srp-key__item srp-key__item--${k}`);
      li.append(hidden(make('i')), document.createTextNode(said));
      legend.append(li);
    });
    foot.append(legend, actionsOf(src));
    card.append(foot);
    return card;
  }

  /* Next Off: the race, the clock (den.js's own, still ticking), Pick Winner's call for it,
     and what runs after it. */
  function buildNext(src) {
    need(textOf(src, '.pulse__title'), 'race');
    const card = make('article', 'pulse srp srp--nx');
    card.dataset.denEmbed = src.dataset.denEmbed || 'race_countdown';
    const { header, body } = poster('nx', textOf(src, '.pulse__eyebrow'), '', null);
    const main = split(body);
    const link = src.querySelector('.pulse__title a');
    const h2 = make('h2', 'srp-poster__title');
    if (link) {
      const a = link.cloneNode(true);
      a.className = 'srp-poster__link';
      h2.append(a);
    } else {
      h2.textContent = textOf(src, '.pulse__title');
    }
    main.append(h2);
    const raceName = textOf(src, '.nx__race-name');
    if (raceName) main.append(make('p', 'srp-poster__sub', raceName));
    const strip = [...src.querySelectorAll('.nx__strip-item')].map((s) => clean(s.textContent)).filter(Boolean);
    if (strip.length) main.append(tags(strip));
    const clockVal = src.querySelector('.nx__clock-val');
    if (clockVal) {
      // copied with its data-off-at: den.js finds every clock by it each second and keeps it
      // ticking; the server's card it came from leaves the page once this one is in
      const clock = make('div', 'srp-clock');
      clock.append(make('span', 'srp-clock__k', textOf(src, '.nx__clock-lbl') || 'Off in'), clockVal.cloneNode(true));
      body.append(clock);
    }
    card.append(header);
    const pickNode = src.querySelector('.nx__pick');
    if (pickNode) {
      const pick = make('div', 'srp-call srp-call--nx');
      const words = make('span', 'srp-call__words');
      words.append(make('span', 'srp-call__src', textOf(pickNode, '.nx__pick-lbl') || 'Pick Winner'), make('b', 'srp-call__horse', textOf(pickNode, '.nx__pick-horse')));
      pick.append(hidden(make('span', 'srp-call__mark', '✦')), words, odds(textOf(pickNode, '.nx__pick-odds')));
      card.append(pick);
    }
    const then = [...src.querySelectorAll('.nx__then-race')];
    if (then.length) {
      const sec = make('section', 'srp-then');
      sec.append(label(textOf(src, '.nx__then-lbl') || 'Then'));
      const ol = make('ol', 'srp-then__list');
      then.forEach((a) => {
        const li = make('li', 'srp-then__stop');
        const go = a.cloneNode(false);
        go.className = 'srp-then__link';
        const [t, ...rest] = clean(a.textContent).split(' ');
        go.append(make('b', '', t), make('span', '', rest.join(' ')));
        li.append(go);
        ol.append(li);
      });
      sec.append(ol);
      card.append(sec);
    }
    const foot = make('footer', 'srp__foot');
    const note = textOf(src, '.pulse__footer-note');
    if (note) foot.append(make('span', 'srp-note', note));
    foot.append(actionsOf(src));
    card.append(foot);
    return card;
  }

  /* The day's results (yesterday's, or today's so far): a winners' board. The day in three
     figures in the head, the biggest winner on a rosette, then every winner by meeting
     or by price; each opens its race's result. */
  function buildResults(src) {
    const card = make('article', 'pulse srp srp--res');
    card.dataset.denEmbed = src.dataset.denEmbed || 'yesterdays_results';
    const races = racesOf(src);
    if (!races.length) throw new Error('no races');
    const meetings = meetingsOf(src, races);
    const facts = [...src.querySelectorAll('.res__fact')].map((f) => ({ k: textOf(f, '.res__fact-lbl'), v: textOf(f, '.res__fact-val') }));
    const day = facts[0] || {};
    const { header, body } = poster('res', textOf(src, '.pulse__eyebrow'), '', day.k ? chip(day.k) : null);
    body.append(title(textOf(src, '.pulse__title')));
    const sub = textOf(src, '.res__subtitle');
    if (sub) body.append(make('p', 'srp-poster__sub', sub));
    const stats = make('dl', 'srp-stats');
    const stat = (k, v, extra) => {
      const d = make('div', 'srp-stat');
      const dd = make('dd', 'srp-stat__v');
      dd.append(v);
      d.append(make('dt', 'srp-stat__k', k), dd);
      if (extra) d.append(extra);
      stats.append(d);
    };
    const count = /(\d+)\s*(\D+)/.exec(day.v || '');
    if (count) stat(count[2].trim(), counter(make('span', '', count[1])));
    const favs = facts.find((f) => /fav/i.test(f.k));
    if (favs) {
      const fm = /(\d+)\s*\/\s*(\d+)/.exec(favs.v);
      const meter = hidden(make('span', 'srp-stat__bar'));
      if (fm) meter.style.setProperty('--w', `${Math.round((Number(fm[1]) / Number(fm[2])) * 100)}%`);
      stat(`${favs.k} won`, make('span', '', favs.v), fm ? meter : null);
    }
    const big = facts.find((f) => /biggest/i.test(f.k));
    if (big) stat(`${big.k} price`, make('span', '', big.v));
    if (stats.children.length) body.append(stats);
    card.append(header);

    const headline = src.querySelector('.res__headline');
    if (headline) {
      const horse = textOf(headline, 'strong');
      const where = textOf(headline, '.res__headline-where');
      const race = races.find((r) => r.winner === horse) || races.find((r) => r.slot.dataset.raceLabel === where);
      const shock = race ? raceButton(race.slot, 'srp-shock') : make('div', 'srp-shock');
      const kicker = clean(clean(headline.firstChild && headline.firstChild.textContent).replace(/[\s—–-]+$/, '')) || 'Biggest winner';
      const price = race ? race.sp : ((/at\s+(\S+)/.exec(clean(headline.textContent)) || [])[1] || '');
      const words = make('span', 'srp-shock__words');
      words.append(make('span', 'srp-shock__k', kicker), make('b', 'srp-shock__horse', horse), make('span', 'srp-shock__where', where));
      shock.append(rosette(), words);
      if (price) shock.append(make('span', 'srp-shock__price', price));
      if (race) shock.append(chev());
      card.append(shock);
    }

    const board = make('div', 'srp-wins');
    let meetFilter = 'all';
    let order = 'time';
    const winRow = (r) => {
      const li = make('li', `srp-wins__item ${tone(r.m)}`);
      const b = raceButton(r.slot, 'srp-win');
      const who = make('span', 'srp-win__who');
      who.append(make('b', 'srp-win__horse', r.winner || r.name || r.slot.dataset.raceLabel || ''));
      if (order === 'price') {
        const where = make('small', 'srp-win__where');
        where.append(hidden(make('i', 'srp-mark')), document.createTextNode(r.course));
        who.append(where);
      }
      b.append(make('span', 'srp-win__time', r.time), who);
      if (r.dot === 'fav') b.append(make('span', 'srp-fav', 'Fav'));
      b.append(odds(r.sp), chev());
      li.append(b);
      return li;
    };
    const render = () => {
      board.replaceChildren();
      const list = races.filter((r) => meetFilter === 'all' || String(r.m) === meetFilter);
      if (order === 'price') {
        const ol = make('ol', 'srp-wins__list');
        list.slice().sort((a, b) => (priceOf(b.sp) - priceOf(a.sp)) || (minutes(a.time) - minutes(b.time))).forEach((r) => ol.append(winRow(r)));
        board.append(ol);
        return;
      }
      meetings.forEach((mt) => {
        if (meetFilter !== 'all' && String(mt.m) !== meetFilter) return;
        const sec = make('section', `srp-wins__meet ${tone(mt.m)}`);
        const h = make('header', 'srp-wins__head');
        const course = make('h3', 'srp-wins__course');
        course.append(hidden(make('i', 'srp-mark')), document.createTextNode(mt.course));
        h.append(course);
        const g = going(mt);
        if (g) h.append(g);
        h.append(make('span', 'srp-meet__count', meetCount(mt)));
        const ol = make('ol', 'srp-wins__list');
        list.filter((r) => r.m === mt.m).sort((a, b) => minutes(a.time) - minutes(b.time)).forEach((r) => ol.append(winRow(r)));
        sec.append(h, ol);
        board.append(sec);
      });
    };
    const tools = make('div', 'srp-tools');
    if (meetings.length > 1) {
      tools.append(choices('Meetings', [{ label: 'All', count: races.length, value: 'all' },
        ...meetings.map((mt) => ({ label: shortCourse(mt.course), count: mt.count, value: String(mt.m), cls: tone(mt.m), mark: true }))], (value) => {
        meetFilter = value;
        render();
      }));
    }
    tools.append(choices('Order', [{ label: 'By time', value: 'time' }, { label: 'Biggest price', value: 'price' }], (value) => {
      order = value;
      render();
    }, true));
    card.append(tools, board);
    render();
    const foot = make('footer', 'srp__foot');
    // the server's note says what its dot meant ("A dot marks the favourite winning · every
    // pick is tracked on the Honest Record, free"): the chip says that here; the rest stays
    const rest = textOf(src, '.pulse__footer-note').split(' · ').filter((part) => !/\bdot\b/i.test(part));
    const legend = make('p', 'srp-note srp-note--key');
    if (races.some((r) => r.dot === 'fav')) legend.append(make('span', 'srp-fav', 'Fav'), document.createTextNode(' the favourite won'));
    if (rest.length) {
      const said = rest.join(' · ');
      legend.append(document.createTextNode(`${legend.childNodes.length ? ' · ' : ''}${said.charAt(0).toUpperCase()}${said.slice(1)}`));
    }
    if (legend.childNodes.length) foot.append(legend);
    foot.append(actionsOf(src));
    card.append(foot);
    return card;
  }

  /* A race's result: the first three home as medals, and how Saturday called it. */
  function buildRaceResult(src) {
    need(src.querySelectorAll('.res__row'), 'finishers');
    const card = make('article', 'pulse srp srp--rr');
    card.dataset.denEmbed = src.dataset.denEmbed || 'race_result';
    const eyebrow = src.querySelector('.pulse__eyebrow');
    const eyebrowLink = eyebrow && eyebrow.querySelector('a');
    let side = null;
    if (eyebrowLink) {
      side = eyebrowLink.cloneNode(false);
      side.className = 'srp__head-link';
      side.textContent = `${clean(eyebrowLink.textContent)} →`;
    }
    const kind = clean(clean(eyebrow && eyebrow.textContent).replace(clean(eyebrowLink && eyebrowLink.textContent), '')).replace(/[\s·]+$/, '');
    const { header, body } = poster('rr', kind || 'Result', '', side);
    const winner = textOf(src, '.res__row--1 .res__name');
    const said = textOf(src, '.pulse__title');
    const h2 = make('h2', 'srp-poster__title');
    if (winner && said.startsWith(winner)) h2.append(make('span', '', winner), make('span', 'srp-poster__soft', ` ${clean(said.slice(winner.length))}`));
    else h2.textContent = said;
    body.append(h2);
    const meta = textOf(src, '.res__meta').split(' · ').map(clean).filter(Boolean);
    if (meta.length) body.append(make('p', 'srp-poster__sub', meta[0]));
    if (meta.length > 1) body.append(tags(meta.slice(1), 'srp-tags--night'));
    card.append(header);
    const places = make('ol', 'srp-places');
    src.querySelectorAll('.res__row').forEach((r) => {
      const n = (/res__row--(\d+)/.exec(r.className) || [])[1] || '';
      const li = make('li', `srp-place srp-place--${n}`);
      const who = make('span', 'srp-place__who');
      const a = r.querySelector('.res__name a');
      const name = a ? a.cloneNode(true) : make('b', '', textOf(r, '.res__name'));
      name.className = 'srp-place__name';
      who.append(name);
      const conn = r.querySelector('.res__conn');
      if (conn) {
        // the server's "J Name · T Name", each letter kept with its name so a name never
        // breaks from its letter on a narrow screen
        const c = make('span', 'srp-place__conn');
        let pair = null;
        conn.childNodes.forEach((node) => {
          if (node.nodeType === 3) {
            const t = clean(node.textContent);
            if (t) (pair || c).append(document.createTextNode(t));
          } else if (node.nodeType === 1 && node.classList.contains('res__conn-lbl')) {
            pair = make('span', 'srp-place__pair');
            pair.append(node.cloneNode(true));
            c.append(pair);
          } else if (node.nodeType === 1) {
            pair = null;
            c.append(node.cloneNode(true));
          }
        });
        who.append(c);
      }
      const figs = make('span', 'srp-place__figs');
      figs.append(odds(textOf(r, '.res__sp')));
      const btn = textOf(r, '.res__beaten');
      if (btn) {
        const d = make('small', 'srp-place__btn');
        d.append(make('span', 'srp-vh', 'beaten '), document.createTextNode(lengths(btn)));
        figs.append(d);
      }
      li.append(make('span', `srp-place__pos srp-board__pos srp-board__pos--${n}`, textOf(r, '.res__pos')), who, figs);
      places.append(li);
    });
    card.append(places);
    const calls = [...src.querySelectorAll('.res__call')];
    if (calls.length) {
      const sec = make('section', 'srp-calls');
      sec.append(label(textOf(src, '.res__calls-head') || 'Saturday’s call'));
      calls.forEach((c) => {
        const badge = c.querySelector('.res__call-badge');
        const row = make('p', `srp-call srp-call--${modOf(badge, 'res__call-badge') || 'pending'}`);
        const words = make('span', 'srp-call__words');
        words.append(make('span', 'srp-call__src', `${textOf(c, '.res__call-src')} said`), make('b', 'srp-call__horse', textOf(c, '.res__call-horse')));
        row.append(hidden(make('span', 'srp-call__mark', '✦')), words);
        if (badge) row.append(make('span', 'srp-call__badge', clean(badge.textContent)));
        sec.append(row);
      });
      card.append(sec);
    }
    const foot = make('footer', 'srp__foot');
    const note = src.querySelector('.pulse__footer-note');
    if (note) {
      const n = note.cloneNode(true);
      n.className = 'srp-note';
      foot.append(n);
    }
    foot.append(actionsOf(src));
    card.append(foot);
    return card;
  }

  /* A racecard: each runner in its own silks, the market's move beside its price, in the
     bookmakers' order or by number. */
  function buildRacecard(src) {
    const card = make('article', 'srp srp--rc');
    card.dataset.denEmbed = src.dataset.denEmbed || 'race_card';
    const { header, body } = poster('rc', textOf(src, '.rx__eyebrow') || 'Racecard', '', null);
    body.append(title(textOf(src, '.rx__title')));
    const name = textOf(src, '.rx__name');
    if (name) body.append(make('p', 'srp-poster__sub', name));
    const facts = [...src.querySelectorAll('.rx__facts > *')].map((s) => clean(s.textContent)).filter(Boolean);
    if (facts.length) body.append(tags(facts, 'srp-tags--night'));
    card.append(header);
    const runners = [...src.querySelectorAll('.rx__row')].filter((r) => !r.classList.contains('rx__thead')).map((r) => {
      const num = textOf(r, '.rx__num');
      const priceCell = r.querySelector('.rx__price');
      const move = r.querySelector('.rx__move');
      return {
        r,
        nr: /--nr\b/.test(r.className),
        num,
        horse: clean(textOf(r, '.rx__horse').replace(num, '')),
        sub: textOf(r, '.rx__sub'),
        jockey: textOf(r, '.rc__jockey'),
        trainer: textOf(r, '.rc__trainer'),
        price: clean(clean(priceCell && priceCell.textContent).replace(clean(move && move.textContent), '')),
        move: move ? { kind: modOf(move, 'rx__move') || 'in', said: move.getAttribute('title') || '' } : null,
        row: r,
      };
    });
    if (!runners.length) throw new Error('no runners');
    // the favourite: the shortest price among the runners
    const priced = runners.filter((x) => !x.nr && priceOf(x.price) > 0);
    if (priced.length) priced.reduce((a, b) => (priceOf(b.price) < priceOf(a.price) ? b : a)).fav = true;
    const list = make('ol', 'srp-runners');
    const draw = (order) => {
      list.replaceChildren();
      const sorted = runners.slice();
      if (order === 'number') sorted.sort((a, b) => (Number(a.num) || 999) - (Number(b.num) || 999));
      sorted.forEach((x) => {
        const li = make('li', `srp-rc__row${x.nr ? ' is-nr' : ''}${x.fav ? ' is-fav' : ''}`);
        const silk = silkOf(x.row, 44);
        const who = make('span', 'srp-rc__who');
        const top = make('span', 'srp-rc__top');
        top.append(make('span', 'srp-rc__num', x.num), make('b', 'srp-rc__horse', x.horse));
        who.append(top, make('small', 'srp-rc__sub', x.sub));
        const conns = make('span', 'srp-rc__conns');
        if (x.jockey) conns.append(make('span', '', x.jockey));
        if (x.trainer) conns.append(make('small', '', x.trainer));
        const price = make('span', 'srp-rc__price');
        if (x.nr) {
          price.append(make('span', 'srp-res srp-res--unplaced', 'Non-runner'));
        } else {
          if (x.fav) price.append(make('span', 'srp-fav', 'Fav'));
          price.append(odds(x.price));
          if (x.move) {
            const mv = make('span', `srp-move srp-move--${x.move.kind}`);
            mv.append(hidden(make('span', '', x.move.kind === 'out' ? '▼' : '▲')), make('span', 'srp-vh', x.move.said));
            mv.title = x.move.said;
            price.append(mv);
          }
        }
        li.append(silk, who, conns, price);
        list.append(li);
      });
    };
    const tools = make('div', 'srp-tools');
    tools.append(choices('Order', [{ label: 'By price', value: 'price' }, { label: 'By number', value: 'number' }], draw, true));
    card.append(tools, list);
    draw('price');
    const foot = make('footer', 'srp__foot');
    const note = textOf(src, '.rx__foot-note');
    if (note) foot.append(make('span', 'srp-note', note));
    const cta = src.querySelector('.rx__cta');
    if (cta) foot.append(goldLink(cta));
    card.append(foot);
    return card;
  }

  /* This Week's Big Race, on a quiet week: Mr Fox at the course, the day it will be, and
     the rest of Today's Racing a tap away. */
  function buildBig(src) {
    const empty = src.querySelector('.pulse__empty');
    // only the quiet week is rebuilt: a featured race keeps the server's own card
    if (!empty || src.querySelector('.big__header')) throw new Kept('featured race');
    const card = make('article', 'pulse srp srp--big');
    card.dataset.denEmbed = src.dataset.denEmbed || 'big_race';
    const item = sideItem('big_race');
    // no date chip: in a quiet week there is no race to count down to, and the server says why
    const { header, body } = poster('big', textOf(item, '.den-sidebar__item-title') || textOf(src, '.pulse__eyebrow'), '', null);
    body.append(title(textOf(src, '.pulse__title')), make('p', 'srp-poster__sub', noEmoji(empty.textContent)));
    card.append(header);
    const jump = make('div', 'srp-jump');
    ['todays_card', 'race_countdown', 'yesterdays_results'].forEach((action) => {
      const it = sideItem(action);
      if (!it || it.classList.contains('den-sidebar__item--locked')) return;
      const b = make('button', `srp-jump__btn srp-jump__btn--${action}`);
      b.type = 'button';
      b.dataset.quickAction = action;
      const words = make('span', 'srp-jump__words');
      // den.js names the turn after .den__starter-title
      words.append(make('span', 'den__starter-title srp-jump__title', textOf(it, '.den-sidebar__item-title')), make('span', 'srp-jump__sub', textOf(it, '.den-sidebar__item-sub')));
      b.append(hidden(make('span', 'srp-jump__icon')), words, chev());
      jump.append(b);
    });
    if (jump.children.length) {
      const sec = make('section', 'srp-jumps');
      sec.append(label(sectionOf('todays_card') || 'Today’s Racing'), jump);
      card.append(sec);
    }
    return card;
  }

  /* 5. The Market (Fox Signals) and the Reading Room. ───────────────────────────── */

  // a line the server cut short ends at its last sentence, or else at its last whole word
  function wholeWords(text) {
    const t = clean(text);
    if (!t || /[.!?…]$/.test(t)) return t;
    const stop = Math.max(t.lastIndexOf('. '), t.lastIndexOf('! '), t.lastIndexOf('? '));
    if (stop > t.length * 0.6) return t.slice(0, stop + 1);
    return `${t.replace(/\s+\S*$/, '').replace(/[\s,;:—–-]+$/, '')}…`;
  }
  // a teaser kept to about n characters, ending on a sentence or a whole word, never mid-word
  function trimTo(text, n) {
    const t = clean(text);
    if (t.length <= n) return t;
    const cut = t.slice(0, n + 1);
    const stop = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('! '), cut.lastIndexOf('? '));
    if (stop > n * 0.55) return cut.slice(0, stop + 1);
    return `${cut.replace(/\s+\S*$/, '').replace(/[\s,;:—–-]+$/, '')}…`;
  }
  // "Fox Signals · Top Steamers" → ["Fox Signals", "Top Steamers"]
  const parts = (s) => stripMark(s).split(/\s*·\s*/).map(clean).filter(Boolean);
  // figures in the head, each in a faint panel: a number over its name, the number counting up
  function statsOf(list) {
    const dl = make('dl', 'srp-stats');
    list.forEach((s) => {
      if (!s || s.v == null || s.v === '') return;
      const d = make('div', `srp-stat${s.cls ? ` ${s.cls}` : ''}`);
      const dd = make('dd', 'srp-stat__v');
      dd.append(counter(make('span', '', s.v)));
      if (s.of) dd.append(make('small', 'srp-stat__of', s.of));
      d.append(make('dt', 'srp-stat__k', s.k), dd);
      dl.append(d);
    });
    return dl;
  }
  // a figure with its small print: "13 of 80" → 13 and "of 80"; "16%" → 16 and "%"
  const figureOf = (k, text) => {
    const m = /^(\d+(?:\.\d+)?)\s*(.*)$/.exec(clean(text));
    return m ? { k, v: m[1], of: m[2] } : { k, v: clean(text) };
  };
  // the freshness the server stamps on a Fox Signals card: "Live · synced 15:10"
  function freshness(src) {
    const said = textOf(src, '.pulse__freshness');
    return said ? status(said, /live/i.test(said) ? 'live' : 'placed') : null;
  }
  // "J Jay Tidball(5) · T David Rees": each letter kept with its name
  function connOf(conn, cls) {
    const c = make('span', cls);
    let pair = null;
    conn.childNodes.forEach((node) => {
      if (node.nodeType === 3) {
        const t = clean(node.textContent);
        if (t) (pair || c).append(document.createTextNode(t));
      } else if (node.nodeType === 1 && /conn-lbl/.test(node.className)) {
        pair = make('span', 'srp-conn__pair');
        const lbl = make('abbr', 'srp-conn__lbl', clean(node.textContent));
        lbl.title = /^j$/i.test(clean(node.textContent)) ? 'Jockey' : /^t$/i.test(clean(node.textContent)) ? 'Trainer' : '';
        pair.append(lbl);
        c.append(pair);
      } else if (node.nodeType === 1 && !/conn-sep/.test(node.className)) {
        pair = null;
        c.append(document.createTextNode(clean(node.textContent)));
      }
    });
    return c;
  }
  // how strong a signal is, in three bars
  function strength(text) {
    const level = /strong/i.test(text) ? 3 : /medium|moderate/i.test(text) ? 2 : /weak|mild|light/i.test(text) ? 1 : 0;
    const wrap = make('span', `srp-str srp-str--${level}`);
    const pips = hidden(make('span', 'srp-str__pips'));
    for (let i = 1; i <= 3; i += 1) pips.append(make('i', i <= level ? 'on' : ''));
    wrap.append(pips, make('span', 'srp-str__txt', text));
    return wrap;
  }
  // a price's day as a line: the server's own points, drawn again with the ground beneath
  // them (up is a shorter price, as the server draws it)
  function spark(source, kind) {
    const line = source && source.querySelector('polyline');
    const pts = clean(line && line.getAttribute('points')).split(' ')
      .map((p) => p.split(',').map(Number)).filter((p) => p.length === 2 && p.every(Number.isFinite));
    if (pts.length < 2) return null;
    const vb = (source.getAttribute('viewBox') || '0 0 132 32').split(/[\s,]+/).map(Number);
    const W = 150;
    const H = 46;
    const X = (x) => ((x - vb[0]) / (vb[2] || 1)) * W;
    const Y = (y) => 5 + ((y - vb[1]) / (vb[3] || 1)) * (H - 10);
    const d = pts.map(([x, y], i) => `${i ? 'L' : 'M'}${X(x).toFixed(1)} ${Y(y).toFixed(1)}`).join('');
    const s = svg('svg', { viewBox: `0 0 ${W} ${H}`, class: `srp-spark srp-spark--${kind}`, 'aria-hidden': 'true', focusable: 'false' });
    const ref = source.querySelector('line');
    if (ref) {
      const ry = Y(Number(ref.getAttribute('y1'))).toFixed(1);
      s.append(svg('line', { x1: 0, x2: W, y1: ry, y2: ry, class: 'srp-spark__ref' }));
    }
    s.append(svg('path', { d: `${d}L${W} ${H}L0 ${H}Z`, class: 'srp-spark__area' }));
    s.append(svg('path', { d, class: 'srp-spark__line', pathLength: 100 }));
    const [lx, ly] = pts[pts.length - 1];
    s.append(svg('circle', { cx: X(lx).toFixed(1), cy: Y(ly).toFixed(1), r: 3.4, class: 'srp-spark__dot' }));
    return s;
  }
  // a price before and now: the old one struck through
  function priceMove(was, now, cls) {
    const m = make('span', cls || 'srp-pmove');
    const w = make('s', 'srp-pmove__was');
    w.append(make('span', 'srp-vh', 'was '), document.createTextNode(was));
    m.append(w, hidden(make('span', 'srp-pmove__arrow', '→')), make('span', 'srp-vh', ', now '), odds(now));
    return m;
  }
  // a horse that is off as we speak
  function offNow() {
    const c = make('span', 'srp-res srp-res--live');
    c.append(hidden(make('i', 'srp-res__dot')), document.createTextNode('Off'));
    return c;
  }
  // jump to a part of the card and light it
  function flash(node) {
    node.scrollIntoView({ behavior: still ? 'auto' : 'smooth', block: 'center' });
    node.classList.remove('is-flash');
    void node.offsetWidth;
    node.classList.add('is-flash');
    const first = node.querySelector('a, button, [tabindex]');
    if (first) first.focus({ preventScroll: true });
  }

  /* Top Steamers: where the money went. The day's tally and the steamers' hit rate in the
     head; then the board: each steamer's price before and now, how hard the money came
     (the share its price shortened, as a bar) and how it ran. */
  function buildSteamers(src) {
    const card = make('article', 'pulse srp srp--stm');
    card.dataset.denEmbed = src.dataset.denEmbed || 'top_steamers';
    const [brand, name] = parts(textOf(src, '.pulse__eyebrow'));
    const facts = [...src.querySelectorAll('.steam__fact')].map((f) => ({ k: textOf(f, '.steam__fact-lbl'), v: textOf(f, '.steam__fact-val') }));
    const rows = [...src.querySelectorAll('.steam__row')].map((r, i) => {
      const numText = textOf(r, '.steam__number');
      const badge = r.querySelector('.steam__badge');
      return {
        i,
        rank: textOf(r, '.steam__rank') || String(i + 1),
        horse: clean(textOf(r, '.steam__name').replace(numText, '')),
        number: (/\d+/.exec(numText) || [''])[0],
        where: r.querySelector('.steam__where a'),
        whereText: textOf(r, '.steam__where'),
        was: textOf(r, '.steam__was'),
        now: textOf(r, '.steam__now'),
        pctText: textOf(r, '.steam__pct'),
        pct: Math.abs(parseFloat(textOf(r, '.steam__pct').replace(/[^\d.-]/g, ''))) || 0,
        badge: badge ? { kind: modOf(badge, 'steam__badge'), text: clean(badge.textContent) } : null,
      };
    });
    if (!rows.length) throw new Error('no steamers');
    const tier = src.querySelector('.steam__tier');
    const tierName = textOf(tier, '.steam__tier-name');
    const hit = facts.find((f) => /hit/i.test(f.k));
    const hitNum = hit ? parseFloat(hit.v) : NaN;
    const { header, body } = poster('stm', name || brand, [brand && name ? brand : 'Fox Signals', 'fox_mark'],
      tierName ? chip(`${tierName} · ${rows.length}`) : null);
    const main = split(body);
    main.append(title(textOf(src, '.pulse__title')));
    main.append(statsOf(facts.filter((f) => f !== hit).map((f) => figureOf(f.k, f.v))));
    if (!Number.isNaN(hitNum)) {
      const aside = make('div', 'srp-poster__aside');
      aside.append(gauge(hitNum / 100, String(hitNum), '%'), make('span', 'srp-gauge__k', hit.k));
      body.append(aside);
    }
    card.append(header);

    const outcome = (b) => {
      if (!b) return make('span', 'srp-res srp-res--pending', 'To run');
      if (b.kind === 'live' || /^off$/i.test(b.text)) return offNow();
      if (b.kind === 'won' || /^won$/i.test(b.text)) return make('span', 'srp-res srp-res--won', 'Won');
      return result(b.text, b.kind === 'placed' ? 'placed' : '');
    };
    const list = make('ol', 'srp-steam');
    const row = (x) => {
      const li = make('li', `srp-steam__row${x.i === 0 ? ' is-top' : ''}`);
      const cloth = make('span', 'srp-steam__cloth');
      if (x.number) cloth.append(make('span', 'srp-vh', 'number '), document.createTextNode(x.number));
      const who = make('span', 'srp-steam__who');
      who.append(make('b', 'srp-steam__horse', x.horse));
      if (x.where) {
        const a = x.where.cloneNode(true);
        a.className = 'srp-steam__where';
        who.append(a);
      } else if (x.whereText) {
        who.append(make('small', 'srp-steam__where', x.whereText));
      }
      const heat = make('span', 'srp-steam__heat');
      const bar = hidden(make('span', 'srp-steam__bar'));
      bar.style.setProperty('--w', `${Math.min(100, x.pct)}%`);
      heat.append(bar, make('span', 'srp-steam__pct', x.pctText.replace('-', '−')));
      li.append(make('span', 'srp-steam__rank', x.rank), cloth, who, priceMove(x.was, x.now, 'srp-pmove srp-steam__move'), heat, outcome(x.badge));
      return li;
    };
    const draw = (order) => {
      list.replaceChildren();
      const sorted = rows.slice();
      if (order === 'time') sorted.sort((a, b) => minutes(a.whereText) - minutes(b.whereText) || a.i - b.i);
      sorted.forEach((x) => list.append(row(x)));
    };
    const tools = make('div', 'srp-tools');
    tools.append(label(tierName ? `${tierName}s` : 'Steamers', textOf(tier, '.steam__tier-count')));
    tools.append(choices('Order', [{ label: 'Biggest move', value: 'move' }, { label: 'By time', value: 'time' }], draw, true));
    const board = make('section', 'srp-steam-wrap');
    board.append(list);
    card.append(tools, board);
    draw('move');
    const foot = make('footer', 'srp__foot');
    const note = textOf(src, '.pulse__footer-note');
    if (note) foot.append(make('span', 'srp-note', note));
    foot.append(actionsOf(src));
    card.append(foot);
    return card;
  }

  /* Market Pulse: the sharpest moves on the card, both ways. Money coming in on one side,
     money going out on the other, each horse's day drawn as a line. */
  function buildPulse(src) {
    const card = make('article', 'pulse srp srp--mkt');
    card.dataset.denEmbed = src.dataset.denEmbed || 'market_pulse';
    const [brand, name] = parts(textOf(src, '.pulse__eyebrow'));
    const sections = [...src.querySelectorAll('.pulse__section')].map((s) => {
      const kind = modOf(s, 'pulse__section') || 'in';
      const head = s.querySelector('.pulse__section-title');
      const sub = textOf(head, '.pulse__section-sub');
      const said = clean(clean(head && head.textContent).replace(textOf(head, '.pulse__section-arrow'), '').replace(sub, ''));
      return {
        kind,
        title: said,
        sub: clean(sub.replace(/^[\s—–-]+/, '')),
        rows: [...s.querySelectorAll('.pulse__row')].map((r) => ({
          horse: textOf(r, '.pulse__row-horse h4'),
          meta: textOf(r, '.pulse__row-meta'),
          conn: r.querySelector('.pulse__row-conn'),
          spark: r.querySelector('.pulse__row-spark svg'),
          was: textOf(r, '.pulse__was'),
          now: textOf(r, '.pulse__now'),
          delta: textOf(r, '.pulse__delta'),
        })),
      };
    }).filter((s) => s.rows.length);
    if (!sections.some((sec) => sec.rows.length)) throw new Error('no movers');
    const { header, body } = poster('mkt', name || brand, [brand && name ? brand : 'Fox Signals', 'fox_mark'], freshness(src));
    body.append(title(textOf(src, '.pulse__title')));
    const tally = textOf(src, '.pulse__tally');
    const open = /(\d+)\s+races?\s+open/i.exec(tally);
    body.append(statsOf([
      ...sections.map((s) => ({ k: s.title, v: String(s.rows.length), cls: `srp-stat--${s.kind}` })),
      open ? { k: 'Races open', v: open[1] } : null,
    ]));
    card.append(header);

    const wrap = make('div', 'srp-mkt');
    sections.forEach((s) => {
      const sec = make('section', `srp-mkt__side srp-mkt__side--${s.kind}`);
      sec.dataset.kind = s.kind;
      const h = make('header', 'srp-mkt__head');
      const t = make('h3', 'srp-mkt__title');
      t.append(hidden(make('i', 'srp-mkt__mark')), document.createTextNode(s.title));
      h.append(t);
      if (s.sub) h.append(make('span', 'srp-mkt__sub', s.sub));
      sec.append(h);
      const ol = make('ol', 'srp-mkt__list');
      s.rows.forEach((r) => {
        const li = make('li', 'srp-mkt__row');
        const who = make('span', 'srp-mkt__who');
        who.append(make('b', 'srp-mkt__horse', r.horse), make('small', 'srp-mkt__meta', r.meta));
        if (r.conn) who.append(connOf(r.conn, 'srp-conn'));
        const line = spark(r.spark, s.kind);
        const figs = make('span', 'srp-mkt__figs');
        figs.append(priceMove(r.was, r.now), make('span', `srp-delta srp-delta--${s.kind}`, r.delta.replace('-', '−')));
        li.append(who);
        if (line) li.append(line);
        li.append(figs);
        ol.append(li);
      });
      sec.append(ol);
      wrap.append(sec);
    });
    if (sections.length > 1) {
      const tools = make('div', 'srp-tools');
      tools.append(choices('Show', [{ label: 'Both', value: 'all' },
        ...sections.map((s) => ({ label: s.title, count: s.rows.length, value: s.kind, cls: `srp-seg__btn--${s.kind}`, mark: true }))], (value) => {
        wrap.querySelectorAll('.srp-mkt__side').forEach((sec) => { sec.hidden = value !== 'all' && sec.dataset.kind !== value; });
        wrap.classList.toggle('is-one', value !== 'all');
      }));
      card.append(tools);
    }
    card.append(wrap);
    const foot = make('footer', 'srp__foot');
    const note = textOf(src, '.pulse__footer-note');
    if (note) foot.append(make('span', 'srp-note', note));
    foot.append(actionsOf(src));
    card.append(foot);
    return card;
  }

  /* Signal Board: what is firing today. Every live signal in the head as one spectrum,
     a band for each kind (a tap goes to it); then each kind on its own tile, its three
     strongest first. */
  function buildSignals(src) {
    const card = make('article', 'pulse srp srp--sig');
    card.dataset.denEmbed = src.dataset.denEmbed || 'signal_board';
    const id = `srp-sig-${(uid += 1)}`;
    const [brand, name] = parts(textOf(src, '.pulse__eyebrow'));
    const kinds = [...src.querySelectorAll('.pulse__kind')].map((k, i) => ({
      i,
      dir: modOf(k, 'pulse__kind') || 'neutral',
      title: textOf(k, '.pulse__kind-title'),
      count: parseInt(textOf(k, '.pulse__kind-count'), 10) || 0,
      countText: textOf(k, '.pulse__kind-count'),
      sub: textOf(k, '.pulse__kind-sub'),
      rows: [...k.querySelectorAll('.pulse__kind-row')].map((r) => ({
        link: r.querySelector('a.pulse__kind-row-horse, .pulse__kind-row-horse'),
        meet: textOf(r, '.pulse__kind-row-meet'),
        strength: textOf(r, '.pulse__strength'),
      })),
      more: textOf(k, '.pulse__kind-overflow'),
    }));
    if (!kinds.length) throw new Error('no signals');
    const tally = textOf(src, '.pulse__tally');
    const total = parseInt((/(\d+)\s+signals?/i.exec(tally) || [])[1], 10) || kinds.reduce((n, k) => n + k.count, 0);
    const kindsAll = parseInt((/(\d+)\s+kinds?/i.exec(tally) || [])[1], 10) || kinds.length;
    const shown = kinds.reduce((n, k) => n + k.count, 0);
    const SHADES = { in: ['#3DD68C', '#2FB5A8', '#8FE0B9', '#1F9E74'], out: ['#E8707A', '#C9505C', '#F0A1A7'], neutral: ['#E3C56B', '#C9A44C', '#EBD9A6', '#B38B3A'] };
    const used = { in: 0, out: 0, neutral: 0 };
    kinds.forEach((k) => {
      const list = SHADES[k.dir] || SHADES.neutral;
      k.color = list[(used[k.dir] = (used[k.dir] || 0) + 1) - 1] || list[list.length - 1];
      k.id = `${id}-${k.i}`;
    });
    const { header, body } = poster('sig', name || brand, [brand && name ? brand : 'Fox Signals', 'fox_mark'], freshness(src));
    body.append(title(textOf(src, '.pulse__title')));
    const big = make('p', 'srp-sig__total');
    big.append(counter(make('b', '', String(total))), make('span', '', ` live signal${total === 1 ? '' : 's'} · ${kindsAll} kind${kindsAll === 1 ? '' : 's'}`));
    body.append(big);
    const spectrum = make('div', 'srp-spectrum');
    spectrum.setAttribute('role', 'group');
    spectrum.setAttribute('aria-label', 'Signals by kind: go to a kind');
    kinds.forEach((k) => {
      const b = make('button', 'srp-spectrum__band');
      b.type = 'button';
      b.style.setProperty('--k', k.color);
      b.style.flexGrow = String(Math.max(1, k.count));
      b.setAttribute('aria-label', `${k.title}: ${k.countText}`);
      b.title = `${k.title} · ${k.countText}`;
      b.addEventListener('click', () => {
        const tile = card.querySelector(`#${k.id}`);
        if (tile) flash(tile);
      });
      spectrum.append(b);
    });
    if (total > shown) {
      const rest = hidden(make('span', 'srp-spectrum__band srp-spectrum__band--rest'));
      rest.style.flexGrow = String(total - shown);
      spectrum.append(rest);
    }
    body.append(spectrum);
    const key = make('ul', 'srp-spectrum__key');
    [['in', 'Money in'], ['out', 'Money out'], ['neutral', 'Form and fit']].forEach(([dir, said]) => {
      if (!kinds.some((k) => k.dir === dir)) return;
      const li = make('li', `srp-spectrum__key-item srp-spectrum__key-item--${dir}`);
      li.append(hidden(make('i')), document.createTextNode(said));
      key.append(li);
    });
    if (total > shown) {
      const li = make('li', 'srp-spectrum__key-item srp-spectrum__key-item--rest');
      li.append(hidden(make('i')), document.createTextNode(`${kindsAll - kinds.length} more kind${kindsAll - kinds.length === 1 ? '' : 's'}, ${total - shown}`));
      key.append(li);
    }
    body.append(key);
    card.append(header);

    const grid = make('div', 'srp-kinds');
    kinds.forEach((k) => {
      const tile = make('section', `srp-kind srp-kind--${k.dir}`);
      tile.id = k.id;
      tile.style.setProperty('--k', k.color);
      const h = make('header', 'srp-kind__head');
      const t = make('h3', 'srp-kind__title');
      t.append(hidden(make('i', 'srp-kind__swatch')), document.createTextNode(k.title));
      const n = make('span', 'srp-kind__count');
      n.append(counter(make('b', '', String(k.count))), make('small', '', clean(k.countText.replace(/^\d+/, '')) || 'live'));
      h.append(t, n);
      tile.append(h);
      if (k.sub) tile.append(make('p', 'srp-kind__sub', k.sub));
      const ol = make('ol', 'srp-kind__rows');
      k.rows.forEach((r) => {
        const li = make('li', 'srp-kind__row');
        const who = make('span', 'srp-kind__who');
        let name2;
        if (r.link && r.link.matches('a')) {
          name2 = r.link.cloneNode(true);
          name2.className = `srp-kind__horse${r.link.classList.contains('pulse__kind-row-horse--race') ? ' is-race' : ''}`;
        } else {
          name2 = make('b', 'srp-kind__horse', clean(r.link && r.link.textContent));
        }
        who.append(name2, make('small', 'srp-kind__meet', r.meet));
        li.append(who);
        if (r.strength) li.append(strength(r.strength));
        ol.append(li);
      });
      tile.append(ol);
      if (k.more) tile.append(make('p', 'srp-kind__more', k.more));
      grid.append(tile);
    });
    card.append(grid);
    const foot = make('footer', 'srp__foot');
    const note = textOf(src, '.pulse__footer-note');
    if (note) foot.append(make('span', 'srp-note', note));
    foot.append(actionsOf(src));
    card.append(foot);
    return card;
  }

  /* Race Trace: the showcase race's market as the day has drawn it, set in the
     head, and a key to pick a horse out by. The server's note says a shorter price
     plots higher; its lines come drawn the other way up (the favourite along the floor),
     so they are drawn here as the note says. */
  function buildTrace(src) {
    const card = make('article', 'pulse srp srp--trc');
    card.dataset.denEmbed = src.dataset.denEmbed || 'race_trace_pulse';
    const [brand, name] = parts(textOf(src, '.pulse__eyebrow'));
    const chart = src.querySelector('svg.pulse__chart, .pulse__chart-wrap svg');
    const lines = chart ? [...chart.querySelectorAll('polyline')] : [];
    const items = [...src.querySelectorAll('.pulse__legend-item')];
    if (!lines.length || !items.length) throw new Error('no trace');
    const vb = (chart.getAttribute('viewBox') || '0 0 480 140').split(/[\s,]+/).map(Number);
    const W = vb[2] || 480;
    const H = vb[3] || 140;
    const said = textOf(src, '.pulse__title');
    const [where, race] = said.split(/\s+[—–]\s+/);
    const { header, body } = poster('trc', name || brand, [brand && name ? brand : 'Fox Signals', 'fox_mark'], freshness(src));
    body.classList.add('srp-trace__body');
    body.append(title(clean(where)));
    if (race) body.append(make('p', 'srp-poster__sub', clean(race)));
    const tally = textOf(src, '.pulse__tally');
    if (tally) body.append(tags(tally.split(/\s*·\s*/)));
    const COLORS = [['#E8C654', '#9C7A14'], ['#4FC3C9', '#1D7F86'], ['#EE8C97', '#A9434F'], ['#93A9E0', '#4A63A3'], ['#D9C7A0', '#7D6A45'], ['#78D9A6', '#2A7F53']];
    let c = 1;
    const runners = items.map((it, i) => {
      const fav = it.classList.contains('pulse__legend-item--fav');
      const [night, paper] = fav ? COLORS[0] : (COLORS[c++] || COLORS[COLORS.length - 1]);
      const pts = clean(lines[i] && lines[i].getAttribute('points')).split(' ')
        .map((p) => p.split(',').map(Number)).filter((p) => p.length === 2 && p.every(Number.isFinite));
      // the server's y grows as the price shortens (its favourite sits lowest)
      const moved = pts.length > 1 ? pts[pts.length - 1][1] - pts[0][1] : 0;
      return {
        i,
        fav,
        night,
        paper,
        pts,
        num: textOf(it, '.pulse__legend-num'),
        name: textOf(it, '.pulse__legend-name'),
        price: textOf(it, '.pulse__legend-price'),
        move: moved > 0.5 ? 'in' : moved < -0.5 ? 'out' : '',
      };
    });
    const frame = make('div', 'srp-trace');
    const plot = make('div', 'srp-trace__plot');
    const s = svg('svg', { viewBox: `0 0 ${W} ${H}`, preserveAspectRatio: 'none', class: 'srp-trace__chart', 'aria-hidden': 'true', focusable: 'false' });
    [0.25, 0.5, 0.75].forEach((f) => s.append(svg('line', { x1: 0, x2: W, y1: H * f, y2: H * f, class: 'srp-trace__guide' })));
    // the favourite last, so it is drawn over the rest
    runners.slice().sort((a, b) => Number(a.fav) - Number(b.fav)).forEach((r) => {
      if (r.pts.length < 2) return;
      const d = r.pts.map(([x, y], j) => `${j ? 'L' : 'M'}${x.toFixed(1)} ${(H - y).toFixed(1)}`).join('');
      const p = svg('path', { d, class: `srp-trace__line${r.fav ? ' is-fav' : ''}`, pathLength: 100 });
      p.style.setProperty('--c', r.night);
      p.dataset.i = String(r.i);
      s.append(p);
    });
    plot.append(s);
    runners.forEach((r) => {
      if (!r.pts.length) return;
      const [x, y] = r.pts[r.pts.length - 1];
      const dot = hidden(make('i', `srp-trace__end${r.fav ? ' is-fav' : ''}`));
      dot.style.left = `${((x / W) * 100).toFixed(2)}%`;
      dot.style.top = `${(((H - y) / H) * 100).toFixed(2)}%`;
      dot.style.setProperty('--c', r.night);
      dot.dataset.i = String(r.i);
      plot.append(dot);
    });
    const axis = hidden(make('div', 'srp-trace__axis'));
    axis.append(make('span', '', 'Shorter'), make('span', '', 'Longer'));
    frame.append(axis, plot);
    body.append(frame);
    card.append(header);

    let pinned = null;
    const light = (i) => {
      const on = i != null;
      plot.classList.toggle('has-focus', on);
      plot.querySelectorAll('[data-i]').forEach((n) => n.classList.toggle('is-focus', on && n.dataset.i === String(i)));
    };
    const key = make('ol', 'srp-trace__key');
    key.setAttribute('aria-label', 'Runners: pick one out on the trace');
    runners.forEach((r) => {
      const li = make('li');
      const b = make('button', `srp-trace__runner${r.fav ? ' is-fav' : ''}`);
      b.type = 'button';
      b.setAttribute('aria-pressed', 'false');
      b.style.setProperty('--c', r.night);
      b.style.setProperty('--cp', r.paper);
      const who = make('span', 'srp-trace__who');
      const num = make('span', 'srp-trace__num', r.num.replace('#', 'No. '));
      if (r.fav) num.append(make('span', 'srp-fav', 'Fav'));
      who.append(num, make('b', 'srp-trace__name', r.name));
      b.append(hidden(make('i', 'srp-trace__swatch')), who);
      if (r.move) {
        const mv = make('span', `srp-move srp-move--${r.move}`);
        const what = r.move === 'in' ? 'Shortened today' : 'Drifted today';
        mv.append(hidden(make('span', '', r.move === 'out' ? '▼' : '▲')), make('span', 'srp-vh', what));
        mv.title = what;
        b.append(mv);
      }
      b.append(odds(r.price));
      b.addEventListener('mouseenter', () => light(r.i));
      b.addEventListener('mouseleave', () => light(pinned));
      b.addEventListener('focus', () => light(r.i));
      b.addEventListener('blur', () => light(pinned));
      b.addEventListener('click', () => {
        pinned = pinned === r.i ? null : r.i;
        key.querySelectorAll('.srp-trace__runner').forEach((o) => o.setAttribute('aria-pressed', String(o === b && pinned === r.i)));
        light(pinned);
      });
      li.append(b);
      key.append(li);
    });
    const sec = make('section', 'srp-trace__runners');
    sec.append(label('The runners', 'tap one to pick it out'), key);
    card.append(sec);
    const foot = make('footer', 'srp__foot');
    const note = src.querySelector('.pulse__footer-note');
    if (note) {
      const n = note.cloneNode(true);
      n.className = 'srp-note';
      foot.append(n);
    }
    foot.append(actionsOf(src));
    card.append(foot);
    return card;
  }

  /* The LLaMa Letters: the latest meeting's letters. LLaMa’s form in the head, as a
     racecard prints a horse's (1 for a win, then each place), then each letter: its race,
     its headline, its pick and how the pick ran. */
  function buildLetter(src) {
    const card = make('article', 'srp srp--let');
    const [brand, course] = parts(textOf(src, '.den-let__eyebrow'));
    const rows = [...src.querySelectorAll('.den-let__row')].map((r) => {
      const res = r.querySelector('.den-let__result');
      return {
        link: r.querySelector('a.den-let__link'),
        kind: modOf(r, 'den-let__row') || modOf(res, 'den-let__result') || '',
        time: textOf(r, '.den-let__time'),
        num: textOf(r, '.den-let__num'),
        race: textOf(r, '.den-let__race'),
        headline: textOf(r, '.den-let__headline'),
        dek: textOf(r, '.den-let__dek'),
        horse: textOf(r, '.den-let__pick-horse'),
        pill: textOf(r, '.den-let__pill'),
        price: textOf(r, '.den-let__price'),
        result: clean(res && res.textContent),
        resultKind: modOf(res, 'den-let__result'),
      };
    });
    if (!rows.length) throw new Error('no letters');
    card.setAttribute('aria-label', `${brand || 'The LLaMa Letters'}: ${textOf(src, '.den-let__title')}`);
    const { header, body } = poster('let', brand || 'The LLaMa Letters', ['LLaMa', 'llama-72'], course ? chip(course) : null);
    body.append(title(textOf(src, '.den-let__title')));
    const date = textOf(src, '.den-let__date');
    if (date) body.append(make('p', 'srp-poster__sub', date));
    // the picks' form, as a racecard prints it: the place each pick finished, in order
    const form = make('div', 'srp-form');
    const figs = make('ol', 'srp-form__figs');
    rows.forEach((r) => {
      const place = /^won$/i.test(r.result) ? '1' : ((/^(\d+)/.exec(r.result) || [])[1] || '-');
      const k = place === '1' ? 'won' : r.resultKind === 'placed' ? 'placed' : place === '-' ? 'none' : 'out';
      const li = make('li', `srp-form__fig srp-form__fig--${k}`);
      li.append(make('span', 'srp-vh', `${r.time} ${r.horse}: `), document.createTextNode(place));
      figs.append(li);
    });
    const tallies = [...src.querySelectorAll('.den-let__tally-item')].map((t) => clean(t.textContent));
    form.append(make('span', 'srp-form__k', 'LLaMa’s form'), figs);
    if (tallies.length) form.append(make('span', 'srp-form__said', tallies.join(' · ')));
    body.append(form);
    card.append(header);

    const list = make('ol', 'srp-letters');
    rows.forEach((r) => {
      const li = make('li', `srp-letter srp-letter--${r.kind || 'pending'}`);
      li.dataset.kind = r.kind === 'won' ? 'won' : r.kind === 'placed' ? 'placed' : 'out';
      const a = r.link ? r.link.cloneNode(false) : make('div');
      a.className = 'srp-letter__link';
      const when = make('span', 'srp-letter__when');
      when.append(make('b', 'srp-letter__time', r.time), make('small', 'srp-letter__num', r.num));
      const main = make('span', 'srp-letter__main');
      if (r.race) main.append(make('span', 'srp-letter__race', r.race));
      main.append(make('span', 'srp-letter__head', r.headline));
      if (r.dek) main.append(make('span', 'srp-letter__dek', r.dek));
      const pick = make('span', 'srp-letter__pick');
      pick.append(make('span', 'srp-letter__pick-k', 'Pick'), make('b', 'srp-letter__horse', r.horse));
      if (r.pill) pick.append(make('span', 'srp-letter__pill', r.pill));
      if (r.price) pick.append(odds(r.price));
      main.append(pick);
      const res = /^won$/i.test(r.result) ? make('span', 'srp-res srp-res--won', 'Won') : result(r.result, r.resultKind === 'placed' ? 'placed' : '');
      a.append(when, main, res, chev());
      li.append(a);
      list.append(li);
    });
    const counts = { won: 0, placed: 0, out: 0 };
    list.querySelectorAll('.srp-letter').forEach((li) => { counts[li.dataset.kind] += 1; });
    const tools = make('div', 'srp-tools');
    tools.append(choices('Letters', [{ label: 'All', count: rows.length, value: 'all' },
      ...[['won', 'Won'], ['placed', 'Placed'], ['out', 'Unplaced']].filter(([k]) => counts[k]).map(([k, said]) => ({ label: said, count: counts[k], value: k, cls: `srp-seg__btn--${k}` }))], (value) => {
      list.querySelectorAll('.srp-letter').forEach((li) => { li.hidden = value !== 'all' && li.dataset.kind !== value; });
    }));
    card.append(tools, list);
    const foot = make('footer', 'srp__foot');
    const note = textOf(src, '.den-let__foot-note');
    if (note) foot.append(make('span', 'srp-note', note));
    const cta = src.querySelector('.den-let__cta');
    if (cta) {
      const actions = make('div', 'srp-actions');
      actions.append(goldLink(cta));
      foot.append(actions);
    }
    card.append(foot);
    return card;
  }

  /* Race Explorer: today's races to explore, a meeting at a time, the next to run first;
     each race a ticket that opens its explorer. */
  function buildExplorer(src) {
    const card = make('article', 'pulse srp srp--rx');
    card.dataset.denEmbed = src.dataset.denEmbed || 'race_explorer';
    const races = racesOf(src).map((r) => {
      const said = r.slot.getAttribute('aria-label') || '';
      const at = said.indexOf(', ');
      return {
        ...r,
        name: at >= 0 ? clean(said.slice(at + 2).replace(/\s*[—–-]\s*already run\s*$/i, '')) : r.name,
        done: r.dot === 'done' || /already run\s*$/i.test(said),
      };
    });
    if (!races.length) throw new Error('no races');
    const meetings = meetingsOf(src, races);
    const facts = [...src.querySelectorAll('.tc__fact')].map((f) => ({ k: textOf(f, '.tc__fact-lbl'), v: textOf(f, '.tc__fact-val') }));
    const today = facts.find((f) => /today/i.test(f.k));
    const byTime = races.slice().sort((a, b) => minutes(a.time) - minutes(b.time));
    const next = byTime.find((r) => !r.done);
    const ahead = races.filter((r) => !r.done).length;
    const { header, body } = poster('rx', textOf(src, '.pulse__eyebrow'), '', today ? chip(today.v) : null);
    body.append(title(textOf(src, '.pulse__title')));
    const sub = textOf(src, '.tc__subtitle');
    if (sub) body.append(make('p', 'srp-poster__sub', sub));
    body.append(statsOf([{ k: 'Races', v: String(races.length + unlisted(meetings)) }, { k: 'Meetings', v: String(meetings.length) }, { k: 'Still to run', v: String(ahead) }]));
    card.append(header);
    if (next) {
      const b = raceButton(next.slot, 'srp-next');
      const lbl = make('span', 'srp-next__lbl');
      lbl.append(hidden(make('span', 'srp-next__dot')), document.createTextNode('Next to run'));
      b.append(lbl, make('span', 'srp-next__race', `${next.time} ${next.course}`), hidden(make('span', 'srp-next__go', `${next.slot.dataset.raceVerb || 'Explore'} →`)));
      card.append(b);
    }
    const ticket = (r) => {
      const state = r === next ? 'next' : r.done ? 'run' : 'open';
      const b = raceButton(r.slot, `srp-ticket srp-ticket--${state}`);
      const stub = make('span', 'srp-ticket__stub');
      stub.append(make('b', 'srp-ticket__time', r.time));
      const st = make('small', 'srp-ticket__state');
      if (state === 'next') st.append(hidden(make('span', 'srp-next__dot')));
      st.append(document.createTextNode(state === 'next' ? 'Next' : state === 'run' ? 'Run' : 'To run'));
      stub.append(st);
      const go = make('span', 'srp-ticket__go');
      go.append(make('span', '', r.slot.dataset.raceVerb || 'Explore'), chev());
      b.append(stub, make('span', 'srp-ticket__name', r.name || r.slot.dataset.raceLabel || ''), go);
      return b;
    };
    const panels = make('div', 'srp-rx');
    meetings.forEach((mt) => {
      const panel = make('section', `srp-rx__meet ${tone(mt.m)}`);
      panel.dataset.m = String(mt.m);
      const h = make('header', 'srp-rx__head');
      const course = make('h3', 'srp-rx__course');
      course.append(hidden(make('i', 'srp-mark')), document.createTextNode(mt.course));
      h.append(course);
      const g = going(mt);
      if (g) h.append(g);
      const left = races.filter((r) => r.m === mt.m && !r.done).length;
      h.append(make('span', 'srp-meet__count', meetCount(mt, left ? ` · ${left} to run` : ' · all run')));
      const grid = make('div', 'srp-rx__tickets');
      races.filter((r) => r.m === mt.m).sort((a, b) => minutes(a.time) - minutes(b.time)).forEach((r) => grid.append(ticket(r)));
      panel.append(h, grid);
      panels.append(panel);
    });
    // the meeting with the next race comes first, and opens first
    const order = meetings.slice().sort((a, b) => Number(!!next && b.m === next.m) - Number(!!next && a.m === next.m));
    const show = (value) => panels.querySelectorAll('.srp-rx__meet').forEach((p) => { p.hidden = p.dataset.m !== value; });
    if (meetings.length > 1) {
      const tools = make('div', 'srp-tools');
      tools.append(choices('Meetings', order.map((mt) => ({ label: shortCourse(mt.course), count: mt.count, value: String(mt.m), cls: tone(mt.m), mark: true })), show));
      card.append(tools);
      show(String(order[0].m));
    }
    card.append(panels);
    const foot = make('footer', 'srp__foot');
    const legend = make('ul', 'srp-key');
    [['next', 'Next to run', !!next], ['open', 'To run', ahead > (next ? 1 : 0)], ['run', 'Already run', races.length > ahead]].forEach(([k, said, on]) => {
      if (!on) return;
      const li = make('li', `srp-key__item srp-key__item--${k}`);
      li.append(hidden(make('i')), document.createTextNode(said));
      legend.append(li);
    });
    foot.append(legend);
    card.append(foot);
    return card;
  }

  /* A race explored: the race and its three verdicts (pace, market, flags), then every
     runner in its silks with its form, how it handles the going, its connections and its
     price; a flagged runner's note opens under it. */
  function buildExplore(src) {
    const card = make('article', 'srp srp--rxr');
    card.dataset.denEmbed = src.dataset.denEmbed || 'race_explorer_race';
    const facts = [...src.querySelectorAll('.rx__facts > *')].map((s) => ({ text: clean(s.textContent), done: /--done\b/.test(s.className) }));
    const done = facts.find((f) => f.done);
    const { header, body } = poster('rxr', textOf(src, '.rx__eyebrow') || 'Race Explorer', '', done ? status(done.text, 'won') : null);
    body.append(title(textOf(src, '.rx__title')));
    const name = textOf(src, '.rx__name');
    if (name) body.append(make('p', 'srp-poster__sub', name));
    const plain = facts.filter((f) => !f.done).map((f) => f.text);
    if (plain.length) body.append(tags(plain, 'srp-tags--night'));
    card.append(header);
    const verdicts = [...src.querySelectorAll('.rx__verdict')];
    if (verdicts.length) {
      const row = make('div', 'srp-verdicts');
      verdicts.forEach((v) => {
        const kind = modOf(v, 'rx__verdict') || 'pace';
        const tile = make('div', `srp-vtile srp-vtile--${kind}`);
        const k = make('span', 'srp-vtile__k');
        k.append(hidden(make('i', 'srp-vtile__icon')), document.createTextNode(textOf(v, '.rx__verdict-lbl')));
        tile.append(k, make('b', 'srp-vtile__head', textOf(v, '.rx__verdict-head')), make('span', 'srp-vtile__detail', textOf(v, '.rx__verdict-detail')));
        row.append(tile);
      });
      card.append(row);
    }
    const runners = [...src.querySelectorAll('.rx__row')].filter((r) => !r.classList.contains('rx__thead')).map((r) => {
      const num = textOf(r, '.rx__num');
      const flag = r.querySelector('.rx__flag');
      const cells = [...r.querySelectorAll('.rx__cell')];
      const trend = r.querySelector('.rx__trend');
      const priceCell = r.querySelector('.rx__price');
      const move = r.querySelector('.rx__move');
      const heat = r.querySelector('.rx__heat');
      const goingCell = cells.find((cl) => !cl.matches('.rx__trend, .rx__price') && !cl.querySelector('.rx__heat'));
      return {
        // a Cub's row is den.js's own button into the runner in depth; a visitor's, a link to join
        deep: r.matches('button[data-race-id]') ? r : null,
        href: r.getAttribute('href'),
        lock: r.getAttribute('title') || '',
        row: r,
        num,
        horse: clean(textOf(r, '.rx__horse').replace(num, '').replace(clean(flag && flag.textContent), '')),
        flag: flag ? { kind: modOf(flag, 'rx__flag') || 'gold', said: flag.getAttribute('title') || '' } : null,
        style: textOf(r, '.rx__sub'),
        trend: trend ? { kind: modOf(trend, 'rx__trend') || 'steady', said: stripMark(trend.textContent) } : null,
        going: clean(goingCell && goingCell.textContent),
        heat: heat ? { kind: modOf(heat, 'rx__heat') || 'none', said: clean(heat.textContent) } : null,
        price: clean(clean(priceCell && priceCell.textContent).replace(clean(move && move.textContent), '')),
        move: move ? { kind: modOf(move, 'rx__move') || 'in', said: move.getAttribute('title') || '' } : null,
      };
    });
    if (!runners.length) throw new Error('no runners');
    const priced = runners.filter((x) => priceOf(x.price) > 0);
    if (priced.length) priced.reduce((a, b) => (priceOf(b.price) < priceOf(a.price) ? b : a)).fav = true;
    const id = `srp-rxr-${(uid += 1)}`;
    const list = make('ol', 'srp-explore');
    const head = hidden(make('div', 'srp-explore__cols'));
    ['Runner', 'Form', 'Going', 'Connections', 'Price'].forEach((t) => head.append(make('span', '', t)));
    const draw = (order) => {
      list.replaceChildren();
      const sorted = runners.slice();
      if (order === 'number') sorted.sort((a, b) => (Number(a.num) || 999) - (Number(b.num) || 999));
      sorted.forEach((x, n) => {
        const li = make('li', `srp-explore__row${x.fav ? ' is-fav' : ''}${x.flag ? ` is-flag--${x.flag.kind}` : ''}`);
        const silk = silkOf(x.row, 40);
        // the runner's number on its silks, as a saddle cloth carries it, so the name keeps the room
        const cloth = make('span', 'srp-explore__cloth');
        cloth.append(silk, make('span', 'srp-rc__num srp-explore__num', x.num));
        const who = make('span', 'srp-explore__who');
        const top = make('span', 'srp-explore__top');
        let horse;
        if (x.deep) {
          // keeps the row's data-race-* and its spoken name, so den.js opens the runner as before
          horse = raceButton(x.deep, 'srp-explore__horse srp-explore__horse--deep');
          horse.textContent = x.horse;
        } else {
          horse = make(x.href ? 'a' : 'b', 'srp-explore__horse', x.horse);
        }
        // a one-word name (Ramblingamblinman) is never broken: it is set a little smaller to fit its column
        const word = clean(x.horse);
        if (word.length > 10 && !/\s/.test(word)) {
          horse.classList.add('is-word');
          horse.style.setProperty('--len', String(word.length));
        }
        if (!x.deep && x.href) {
          horse.href = x.href;
          if (x.lock) horse.title = x.lock;
        }
        top.append(horse);
        let note = null;
        let flagBtn = null;
        if (x.flag) {
          const fid = `${id}-${order}-${n}`;
          const fb = make('button', `srp-flag srp-flag--${x.flag.kind}`);
          fb.type = 'button';
          fb.setAttribute('aria-expanded', 'false');
          fb.setAttribute('aria-controls', fid);
          fb.append(hidden(make('span', 'srp-flag__mark', '⚑')), make('span', 'srp-flag__txt', 'Flag'));
          fb.setAttribute('aria-label', `${x.horse}: ${x.flag.kind === 'amber' ? 'a caution flag' : 'a flag'}, read why`);
          note = make('p', `srp-explore__note srp-explore__note--${x.flag.kind}`, x.flag.said);
          note.id = fid;
          note.hidden = true;
          fb.addEventListener('click', () => {
            const open = fb.getAttribute('aria-expanded') !== 'true';
            fb.setAttribute('aria-expanded', String(open));
            note.hidden = !open;
          });
          flagBtn = fb;
        }
        who.append(top);
        // the running style and the flag on a line of their own, so the name keeps its room
        const sub = make('span', 'srp-explore__sub');
        if (x.style) sub.append(make('small', 'srp-explore__style', x.style));
        if (flagBtn) sub.append(flagBtn);
        if (sub.childNodes.length) who.append(sub);
        const form = make('span', `srp-trend srp-trend--${x.trend ? x.trend.kind : 'steady'}`);
        form.append(make('span', 'srp-vh', 'Form: '), hidden(make('i', 'srp-trend__icon')), document.createTextNode(x.trend ? x.trend.said : '–'));
        const gw = make('span', 'srp-goingfit');
        const pct = parseFloat(x.going);
        const gbar = hidden(make('span', 'srp-goingfit__bar'));
        gbar.style.setProperty('--w', `${Number.isNaN(pct) ? 0 : Math.max(0, Math.min(100, pct))}%`);
        gw.append(make('span', 'srp-vh', 'Going: '), gbar, make('span', 'srp-goingfit__n', x.going || '–'));
        const heat = make('span', `srp-heat srp-heat--${x.heat ? x.heat.kind : 'none'}`);
        heat.append(make('span', 'srp-vh', 'Connections: '), document.createTextNode(x.heat ? x.heat.said : '–'));
        const price = make('span', 'srp-explore__price');
        if (x.fav) price.append(make('span', 'srp-fav', 'Fav'));
        price.append(odds(x.price));
        if (x.move) {
          const mv = make('span', `srp-move srp-move--${x.move.kind}`);
          mv.append(hidden(make('span', '', x.move.kind === 'out' ? '▼' : '▲')), make('span', 'srp-vh', x.move.said));
          mv.title = x.move.said;
          price.append(mv);
          const was = (/(\S+)\s*→/.exec(x.move.said) || [])[1];
          if (was) price.append(hidden(make('small', 'srp-explore__was', `was ${was}`)));
        }
        // form, going and connections: a column each on a wide screen, one line under the name on a phone
        const stats = make('span', 'srp-explore__stats');
        stats.append(form, gw, heat);
        li.append(cloth, who, stats, price);
        if (note) li.append(note);
        list.append(li);
      });
    };
    const tools = make('div', 'srp-tools');
    tools.append(label('The runners', `${runners.length}`));
    tools.append(choices('Order', [{ label: 'By price', value: 'price' }, { label: 'By number', value: 'number' }], draw, true));
    const wrap = make('section', 'srp-explore-wrap');
    wrap.append(head, list);
    card.append(tools, wrap);
    draw('price');
    const foot = make('footer', 'srp__foot');
    const note = src.querySelector('.rx__foot-note');
    if (note) {
      const n = make('span', 'srp-note srp-note--cubs');
      const cubs = textOf(note, '.rx__cubs');
      if (cubs) n.append(make('span', 'srp-cubs', cubs), document.createTextNode(' '));
      n.append(document.createTextNode(clean(clean(note.textContent).replace(cubs, ''))));
      foot.append(n);
    }
    const cta = src.querySelector('.rx__cta');
    if (cta) {
      const actions = make('div', 'srp-actions');
      actions.append(goldLink(cta));
      foot.append(actions);
    }
    card.append(foot);
    return card;
  }

  /* Today's headlines (an answer in words): the Fox's Wire as a front page. The lead
     story across the page, then the rest in order; the DEN's own answers for the
     sections a tap away. */
  const STORY_ASK = [[/steamer|market mover/i, 'top_steamers'], [/horses to watch/i, 'horses_to_watch'], [/top rated/i, 'top_rated'], [/lay of the day/i, 'lay_of_day'], [/bet of the day/i, 'bet_of_day']];
  function buildHeadlines(bodyEl) {
    const stories = [...bodyEl.querySelectorAll(':scope > ul > li')].map((li) => {
      let dek = '';
      let after = false;
      li.childNodes.forEach((n) => {
        if (n.nodeName === 'BR') { after = true; return; }
        if (after) dek += n.textContent;
      });
      const said = textOf(li, 'strong');
      const [head, date] = said.split(/\s+[—–]\s+/);
      return { head: clean(head), date: clean(date), section: textOf(li, 'em'), dek: wholeWords(dek) };
    }).filter((s) => s.head);
    if (!stories.length) throw new Error('no stories');
    const card = make('article', 'srp srp--news');
    const lead = textOf(bodyEl, ':scope > p > strong') || 'Today’s headlines';
    card.setAttribute('aria-label', lead);
    const item = sideItem('latest_news');
    const mast = make('header', 'srp-mast');
    const kick = make('p', 'srp-mast__kicker');
    const fox = PORTRAIT('fox_mark');
    if (fox) {
      const img = make('img', 'srp-mast__mark');
      img.src = fox;
      img.alt = '';
      img.width = 20;
      img.height = 20;
      kick.append(img);
    }
    kick.append(make('span', '', textOf(item, '.den-sidebar__item-sub') || 'The Wire'));
    const dated = stories.find((s) => s.date);
    const line = make('p', 'srp-mast__date', `${dated ? dated.date : ''}${dated ? ' · ' : ''}${stories.length} stor${stories.length === 1 ? 'y' : 'ies'}`);
    mast.append(kick, make('h2', 'srp-mast__title', lead), line);
    card.append(mast);
    const [first, ...rest] = stories;
    const top = make('section', 'srp-lead');
    const words = make('div', 'srp-lead__words');
    if (first.section) words.append(make('p', 'srp-story__kicker', first.section));
    words.append(make('h3', 'srp-lead__head', first.head));
    if (first.dek) words.append(make('p', 'srp-lead__dek', first.dek));
    if (first.date) words.append(make('p', 'srp-story__date', first.date));
    top.append(words);
    card.append(top);
    if (rest.length) {
      const ol = make('ol', 'srp-stories');
      rest.forEach((s, i) => {
        const li = make('li', 'srp-story');
        li.append(hidden(make('span', 'srp-story__n', String(i + 2).padStart(2, '0'))));
        const w = make('div', 'srp-story__words');
        if (s.section) w.append(make('p', 'srp-story__kicker', s.section));
        w.append(make('h3', 'srp-story__head', s.head));
        if (s.dek) w.append(make('p', 'srp-story__dek', trimTo(s.dek, 118)));
        if (s.date) w.append(make('p', 'srp-story__date', s.date));
        li.append(w);
        ol.append(li);
      });
      card.append(ol);
    }
    // the sections the DEN answers itself, a tap away
    const asks = [];
    stories.forEach((s) => {
      const hit = STORY_ASK.find(([re]) => re.test(`${s.section} ${s.head}`));
      const it = hit && sideItem(hit[1]);
      if (it && !it.classList.contains('den-sidebar__item--locked') && !asks.includes(hit[1])) asks.push(hit[1]);
    });
    if (asks.length) {
      const jump = make('div', 'srp-jump');
      asks.slice(0, 3).forEach((action) => {
        const it = sideItem(action);
        const b = make('button', `srp-jump__btn srp-jump__btn--${action}`);
        b.type = 'button';
        b.dataset.quickAction = action;
        const w = make('span', 'srp-jump__words');
        w.append(make('span', 'den__starter-title srp-jump__title', textOf(it, '.den-sidebar__item-title')), make('span', 'srp-jump__sub', textOf(it, '.den-sidebar__item-sub')));
        b.append(hidden(make('span', 'srp-jump__icon')), w, chev());
        jump.append(b);
      });
      const sec = make('section', 'srp-jumps');
      sec.append(label('Ask the DEN', 'a tap away'), jump);
      card.append(sec);
    }
    const foot = make('footer', 'srp__foot');
    foot.append(make('span', 'srp-note', 'The stories in full are on the Wire'));
    const actions = make('div', 'srp-actions');
    const a = make('a', 'srp-gold', 'Read the news →');
    // the site's own address for the Wire, from its nav, so staging and local stay where they are
    const wire = document.querySelector('header a[href$="/news/"], nav a[href$="/news/"]');
    a.href = wire ? wire.getAttribute('href') : '/news/';
    actions.append(a);
    foot.append(actions);
    card.append(foot);
    return card;
  }

  /* Pack Agreement (an answer in words): where Saturday Racing's own signals meet. Each
     horse more than one of them points at, the signals drawn running into it. */
  function buildPack(bodyEl) {
    const paras = [...bodyEl.querySelectorAll(':scope > p')];
    const head = textOf(paras[0], 'strong');
    const strongest = paras.find((p) => /strongest/i.test(p.textContent));
    const list = paras.find((p) => p !== paras[0] && p !== strongest && p.querySelector('strong') && p.querySelector('em'));
    if (!list) throw new Error('no agreement');
    const entries = [];
    let cur = null;
    list.childNodes.forEach((node) => {
      if (node.nodeName === 'STRONG') {
        cur = { horse: clean(node.textContent), where: '', status: '', signals: '' };
        entries.push(cur);
      } else if (cur && node.nodeName === 'EM') {
        cur.status = clean(node.textContent);
      } else if (cur) {
        if (cur.status) cur.signals += ` ${node.textContent}`;
        else cur.where += ` ${node.textContent}`;
      }
    });
    const horses = entries.map((e) => {
      const where = clean(e.where).replace(/^[—–-]\s*/, '').replace(/\s*[—–-]$/, '');
      const time = (/\d{1,2}:\d{2}/.exec(where) || [''])[0];
      return { horse: e.horse, time, course: clean(where.replace(time, '')), status: e.status, signals: clean(e.signals).split(/\s*·\s*/).filter(Boolean) };
    }).filter((h) => h.horse && h.signals.length);
    if (!horses.length) throw new Error('no agreement');
    const top = strongest ? textOf(strongest, 'strong') : '';
    const card = make('article', 'srp srp--pack');
    const [name, said] = head.split(/\s+[—–]\s+/);
    card.setAttribute('aria-label', clean(name) || 'Pack Agreement');
    const { header, body } = poster('pack', clean(name) || 'Pack Agreement', ['The Pack', 'the_pack-72'],
      chip(`${horses.length} horse${horses.length === 1 ? '' : 's'}`));
    const t = clean(said || '');
    body.append(title(t ? `${t.charAt(0).toUpperCase()}${t.slice(1)}` : 'Where the signals meet'));
    if (strongest) body.append(make('p', 'srp-poster__sub', clean(strongest.textContent)));
    card.append(header);
    const ol = make('ol', 'srp-meetpts');
    horses.forEach((h) => {
      const li = make('li', `srp-meetpt${h.horse === top ? ' is-strong' : ''}`);
      const sigs = make('ul', 'srp-meetpt__sigs');
      sigs.setAttribute('aria-label', `${h.signals.length} signals`);
      h.signals.forEach((s) => sigs.append(make('li', 'srp-meetpt__sig', s)));
      const n = h.signals.length;
      const lines = svg('svg', { viewBox: `0 0 48 ${n * 40}`, width: 48, height: n * 40, class: 'srp-meetpt__lines', 'aria-hidden': 'true', focusable: 'false' });
      for (let i = 0; i < n; i += 1) {
        const y = 20 + i * 40;
        const mid = (n * 40) / 2;
        lines.append(svg('path', { d: `M0 ${y} C 26 ${y}, 22 ${mid}, 48 ${mid}`, pathLength: 100 }));
      }
      const node = make('div', 'srp-meetpt__horse');
      if (h.horse === top) node.append(make('span', 'srp-meetpt__top', 'Strongest'));
      node.append(make('b', 'srp-meetpt__name', h.horse));
      const where = make('span', 'srp-meetpt__where');
      if (h.time) where.append(make('b', '', h.time), document.createTextNode(' '));
      where.append(document.createTextNode(h.course));
      node.append(where);
      if (h.status) {
        const st = make('span', 'srp-meetpt__status');
        st.append(hidden(make('i')), document.createTextNode(h.status));
        node.append(st);
      }
      const count = make('span', 'srp-meetpt__count');
      count.append(make('b', '', String(n)), make('small', '', n === 1 ? 'signal' : 'signals'));
      li.append(sigs, lines, node, count);
      ol.append(li);
    });
    card.append(ol);
    const foot = make('footer', 'srp__foot');
    const tail = paras.find((p) => p !== paras[0] && p !== strongest && p !== list);
    if (tail) foot.append(make('span', 'srp-note', clean(tail.textContent)));
    const join = app.querySelector('a[href*="/members/register/"]');
    if (join) {
      const actions = make('div', 'srp-actions');
      actions.append(goldLink(join));
      foot.append(actions);
    }
    card.append(foot);
    return card;
  }

  /* Every card the layer rebuilds: its name, the server's card it is made from, and how.
     A new card is one line here and one build function above. Each build reads the server's
     card by its classes; when a template changes so a card can no longer be read, the
     server's card stays (nothing breaks) and the page reports it, once a visit, as a
     `premium.kept` event naming the card, so the drift is seen in the DEN's events and not
     only by eye. A card left as sent on purpose (empty today, a featured Big Race) is not
     reported. */
  const BUILD = [
    ['bet_of_day', '.den-bod', buildBod],
    ['horses_to_watch', '.den-htw', buildHtw],
    ['top_rated', '.den-tr', buildTr],
    ['lay_of_day', '.den-lod', buildLod],
    ['pick_winner_picker', '.pulse.pw--picker', buildPicker],
    ['pick_winner_pick', '.pulse.pw[data-den-embed="pick_winner_pick"]', buildPick],
    ['race_explorer', '.pulse.tc.rx-pick', buildExplorer],
    ['todays_card', '.pulse.tc:not(.rx-pick)', buildCard],
    ['race_countdown', '.pulse.nx', buildNext],
    ['results', '.pulse.res.meet', buildResults],
    ['race_result', '.pulse.res.res--race', buildRaceResult],
    ['big_race', '.pulse.big', buildBig],
    ['race_card', '.rx.rc[data-den-embed="race_card"]', buildRacecard],
    ['top_steamers', '.pulse.steam', buildSteamers],
    ['market_pulse', '.pulse[data-den-embed="market_pulse"]', buildPulse],
    ['signal_board', '.pulse[data-den-embed="signal_board"]', buildSignals],
    ['race_trace_pulse', '.pulse[data-den-embed="race_trace_pulse"]', buildTrace],
    ['latest_letter', 'section.den-let', buildLetter],
    // a runner in depth (.rx--runner) keeps the server's card
    ['race_explorer_race', 'section.rx:not(.rc):not(.rx--runner)', buildExplore],
  ];
  // why a card stays as the server sent it, when that is the plan rather than a fault
  class Kept extends Error {}
  const reported = new Set();
  function report(card, err) {
    if (err instanceof Kept || reported.has(card)) return;
    reported.add(card);
    const url = app.dataset.eventUrl;
    if (!url) return;
    // the token den.js sends its own events with
    const token = (composer.querySelector('input[name=csrfmiddlewaretoken]') || {}).value || '';
    fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-CSRFToken': token },
      body: JSON.stringify({ type: 'premium.kept', payload: { card, why: String(err && err.message || err).slice(0, 120) } }),
      keepalive: true,
    }).catch(() => {});
  }
  // answers in words that are a card at heart: told by their first line, once LLaMa has
  // finished writing them, and only when they answer that command (Today's Headlines, Pack
  // Agreement) as asked from the sidebar, a quick ask or the composer. Anything else LLaMa
  // writes stays as it was written, never dressed as the house's own.
  const PROSE = [
    ['latest_news', (body, lead) => /headlines/i.test(lead) && body.querySelector(':scope > ul > li > strong'), buildHeadlines],
    ['pack_agreement', (body, lead) => /^pack agreement/i.test(lead), buildPack],
  ];
  const plain = (t) => clean(t).toLowerCase().replace(/[‘’']/g, '').replace(/^\//, '');
  function askedFor(turn, action) {
    let prev = turn.previousElementSibling;
    while (prev && !prev.classList.contains('den__turn')) prev = prev.previousElementSibling;
    if (!prev || !prev.classList.contains('den__turn--user')) return false;
    const said = plain(textOf(prev, '.den__turn-body') || prev.textContent);
    const name = plain(textOf(sideItem(action), '.den-sidebar__item-title'));
    return Boolean(said) && (said === name || said === plain(action.replace(/_/g, ' ')));
  }
  // a server card with nothing in it today says why itself: it stays as the server sent it
  // (the Big Race's quiet week is the one empty card rebuilt)
  const EMPTY = '.pulse__empty, .rx__empty, .den-tr__empty';
  function dress() {
    BUILD.forEach(([name, sel, build]) => {
      thread.querySelectorAll(sel).forEach((src) => {
        if (src.closest('.srp') || src.classList.contains('srp-kept')) return;
        if (build !== buildBig && src.querySelector(EMPTY)) {
          src.classList.add('srp-kept');
          return;
        }
        try {
          const card = build(src);
          if (!still) card.classList.add('srp--in');
          src.replaceWith(card);
        } catch (err) {
          src.classList.add('srp-kept');
          report(name, err);
        }
      });
    });
    const writing = ':not(.den__turn--typing):not(.den__turn--pending):not(.den__turn--streaming):not(.den__turn--upgrade)';
    thread.querySelectorAll(`.den__turn--assistant${writing} .den__turn-body`).forEach((bodyEl) => {
      if (bodyEl.dataset.srpProse || bodyEl.querySelector(':scope > .srp')) return;
      const lead = clean(textOf(bodyEl, ':scope > p > strong'));
      if (!lead) return;
      const turn = bodyEl.closest('.den__turn');
      const hit = PROSE.find(([action, test]) => test(bodyEl, lead) && askedFor(turn, action));
      if (!hit) return;
      bodyEl.dataset.srpProse = 'seen';
      try {
        const card = hit[2](bodyEl);
        if (!still) card.classList.add('srp--in');
        bodyEl.replaceChildren(card);
        bodyEl.dataset.srpProse = 'card';
      } catch (err) {
        bodyEl.dataset.srpProse = 'kept';
        report(hit[0], err);
      }
    });
  }
  // once per batch of changes, and only when something was added: a clock ticking or a
  // figure counting up changes text, which never needs a card rebuilt
  let queued = false;
  const soon = () => {
    if (queued) return;
    queued = true;
    queueMicrotask(() => {
      queued = false;
      dress();
    });
  };
  new MutationObserver((records) => {
    if (watcher) {
      records.forEach((r) => r.removedNodes.forEach((n) => {
        if (n.nodeType === 1) n.querySelectorAll('[data-to]').forEach((c) => watcher.unobserve(c));
      }));
    }
    if (records.some((r) => [...r.addedNodes].some((n) => n.nodeType === 1))) soon();
  }).observe(thread, { childList: true, subtree: true });
  // a turn that has finished writing: den.js only changes its class
  new MutationObserver((records) => {
    if (records.some((r) => r.target.classList && r.target.classList.contains('den__turn'))) soon();
  }).observe(thread, { attributes: true, attributeFilter: ['class'], subtree: true });
  dress();

  /* 6. On a phone, while reading: the head of the room and the next-off ticket fold away
        once the conversation is scrolled, and come back at its top. */
  (function compactHead() {
    const narrow = window.matchMedia('(max-width: 640px)');
    let on = false;
    const set = (v) => {
      if (v === on) return;
      on = v;
      app.classList.toggle('sr-reading', v);
    };
    thread.addEventListener('scroll', () => {
      if (!narrow.matches || thread.scrollHeight - thread.clientHeight < 220) {
        set(false);
        return;
      }
      const top = thread.scrollTop;
      if (top > 56) set(true);
      else if (top <= 6) set(false);
    }, { passive: true });
    const off = () => { if (!narrow.matches) set(false); };
    if (narrow.addEventListener) narrow.addEventListener('change', off);
  }());
})();
