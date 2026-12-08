/* The Tipping Ring's race channel in its premium dress.

   It waits for the page to load (so the site's paddock.js has drawn the
   room's messages), then reads what the channel template prints
   (the race head, the runner rows and their data-* figures, the Fox's
   view, the boot data) and rebuilds it as a hero, a racecard and the race
   chat, with static/paddock/css/paddock_premium.css. paddock.js then runs
   unchanged under it. It makes nothing up: a figure the page doesn't
   carry is left out.

   The same file in the sandbox (saturday_landing) and the Django site. */
  document.addEventListener('DOMContentLoaded', function () { setTimeout(function () {
  /* The Paddock, in the reference's shape: the race as a hero across the
     page, then the rail, the field and the race chat side by side. It is
     all built from what the page already holds; the site's own live-chat
     client is untouched and keeps working under it. */
  (function () {
    var $ = function (s, r) { return (r || document).querySelector(s); };
    var $$ = function (s, r) { return [].slice.call((r || document).querySelectorAll(s)); };
    var el = function (tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
    var shell = $('.pd-shell'), chat = $('.pd-chat'), head = $('.pd-chanhead'), race = $('.pd-race'), rail = $('.pd-rail');
    if (!shell || !chat || !head || !race) return;
    var motionOK = !(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
    var loginLink = ($('.pd-mytip a.pd-btn--gold') || $('.pd-gate a.pd-btn--gold') || {}).href || '';
    /* A member who hasn't tipped yet gets the tip sheet (paddock.js opens it
       on [data-act="tip"]); a visitor gets the sign-in link instead. */
    var canTip = Boolean($('#pd-tipsheet'));
    /* Under 1100px the race panel is hidden while Chat shows, and a dialog
       inside a hidden panel opens unseen; the sheet lives on the body. */
    if (canTip) document.body.appendChild($('#pd-tipsheet'));
    function tipButton(cls, text, runnerId) {
      var b = el('button', cls, text); b.type = 'button'; b.dataset.act = 'tip';
      if (runnerId) b.addEventListener('click', function () {
        var opt = document.getElementById('pick-' + runnerId);
        if (opt && !opt.disabled) {
          opt.checked = true; opt.dispatchEvent(new Event('change', { bubbles: true }));
          setTimeout(function () { opt.parentNode.scrollIntoView({ block: 'nearest' }); }, 0);
        }
      });
      return b;
    }

    /* The runners and the market. */
    var runners = $$('.pd-runner');
    function odds(text) { var m = /(\d+)\s*\/\s*(\d+)/.exec(text); if (m) return m[1] / m[2]; if (/evens|evs/i.test(text)) return 1; return Infinity; }
    function priceOf(r) { return ((r.querySelector('.pd-runner__price') || {}).textContent || '').trim(); }
    function nameOf(r) { var a = r.querySelector('.pd-runner__name'); return a ? a.textContent.trim() : ''; }
    function tipsOf(r) { return +(r.getAttribute('data-tips') || 0); }
    /* The rider and trainer, from the line as the page sent it ("Jockey · Trainer"). */
    function jockeyOf(r) { return (r.ppJT || '').split('·')[0].trim(); }
    function trainerOf(r) { return (r.ppJT || '').split('·').pop().trim(); }
    runners.forEach(function (r, i) {
      var jt = r.querySelector('.pd-runner__jt');
      r.ppJT = jt ? jt.textContent : ''; r.ppOrder = i; r.ppPrice = odds(priceOf(r)); r.style.setProperty('--pp-i', i);
    });
    var market = runners.filter(function (r) { return !r.classList.contains('is-nr') && isFinite(r.ppPrice); })
      .sort(function (a, b) { return a.ppPrice - b.ppPrice; });
    var fav = market[0], second = market[1];
    if (fav) fav.classList.add('is-fav');

    /* Everything below comes from the page: the racecard figures on each
       runner's row (data-age, data-weight, data-form, data-or,
       data-headgear, data-tips), the fences and prize on the race line,
       the Fox's pick and words in .pd-foxview. A figure the page doesn't
       carry is left out; nothing is made up here. */
    var yards = {};
    runners.forEach(function (r) { var t = trainerOf(r); if (t) (yards[t] = yards[t] || []).push(nameOf(r)); });
    var topYard = Object.keys(yards).sort(function (a, b) { return yards[b].length - yards[a].length; })[0];

    /* ── THE HERO ── lifted out of the chat column to span the page. */
    var title = $('.pd-chanhead__title', head), time = '', course = '';
    if (title) { var tEl = title.querySelector('span'); time = tEl ? tEl.textContent.trim() : ''; course = title.textContent.replace(time, '').replace(/\s+/g, ' ').trim(); }
    var hero = el('section', 'pp-hero'); hero.setAttribute('aria-labelledby', 'pd-chan-title');
    var art = el('div', 'pp-hero__art'); art.setAttribute('aria-hidden', 'true');
    var main = el('div', 'pp-hero__main'), side = el('div', 'pp-hero__side'), foot = el('div', 'pp-hero__foot');
    hero.appendChild(art); hero.appendChild(main); hero.appendChild(side); hero.appendChild(foot);
    var kicker = $('.pd-kicker', head);
    if (kicker) {
      var ring = kicker.querySelector('.pd-kicker__ring'), ringText = ring ? ring.textContent.trim() : 'The Tipping Ring';
      var day = kicker.textContent.replace(ringText, '').trim();
      kicker.textContent = ''; kicker.appendChild(el('span', null, ringText + (day ? ' · ' + day : '')));
      main.appendChild(kicker);
    }
    if (title) main.appendChild(title);
    var raceLine = $('.pd-chanhead__race', head), raceName = '', facts = [], fences = '', prize = '';
    if (raceLine) {
      var parts = raceLine.textContent.split('·').map(function (s) { return s.trim(); }).filter(Boolean); raceName = parts[0] || ''; facts = parts.slice(1);
      fences = raceLine.getAttribute('data-fences') || ''; prize = raceLine.getAttribute('data-prize') || '';
      raceLine.remove();
    }
    if (raceName) main.appendChild(el('p', 'pp-hero__sub', raceName));
    /* The facts row scrolls sideways on phones, so it takes the keyboard. */
    var chips = el('ul', 'pp-chips'); chips.setAttribute('aria-label', 'The race'); chips.tabIndex = 0;
    var kind = /chase/i.test(raceName) ? 'Chase' : /hurdle/i.test(raceName) ? 'Hurdle' : /bumper|flat race/i.test(raceName) ? 'Bumper' : 'Flat';
    chips.appendChild(el('li', 'is-kind', kind));
    /* Each fact by what it says, not where it sits: the site's race line
       is the name, then the class (when there is one), the distance, the
       going and the runners. */
    facts.forEach(function (f) {
      var text = f;
      if (/^class\s/i.test(f)) text = f;
      else if (/^\d+\s*runners?$/i.test(f)) text = f.replace(/^(\d+)\s*runners?$/i, 'Runners $1');
      else if (/^\d+\s*[mfy]/i.test(f)) text = f.replace(/(\d+[a-z])/gi, '$1 ').trim();
      else text = 'Going ' + f;
      chips.appendChild(el('li', null, text));
    });
    if (fences) chips.appendChild(el('li', null, (kind === 'Hurdle' ? 'Hurdles ' : 'Fences ') + fences));
    if (prize) chips.appendChild(el('li', null, '1st ' + prize));
    main.appendChild(chips);
    var off = $('.pd-off', head);
    if (off) {
      var box = el('div', 'pp-off'), r = el('span', 'pp-off__race');
      r.appendChild(el('i', 'pp-dot pp-dot--red')); r.appendChild(document.createTextNode(time + ' ' + course));
      box.appendChild(r); box.appendChild(off); side.appendChild(box);
    }
    var acts = $('.pd-chanhead__acts', head);
    if (acts) {
      var rc = acts.querySelector('a');
      if (rc) { rc.className = 'pp-btn pp-btn--ghost'; rc.removeAttribute('style'); rc.textContent = 'Full racecard'; }
      /* Hidden by the stylesheet once the race is off and tips are locked. */
      if (canTip) acts.appendChild(tipButton('pp-btn pp-btn--gold pp-btn--tip', 'Tip this race →'));
      else if (loginLink) { var tipA = el('a', 'pp-btn pp-btn--gold pp-btn--tip', 'Tip this race →'); tipA.href = loginLink; acts.appendChild(tipA); }
      side.appendChild(acts);
    }
    /* The race's meeting, from the rail's racing widget (racing-rail.js). */
    var meetingOf = function (pill) { return pill && $('.rr-races[data-meeting="' + pill.getAttribute('data-meeting') + '"]', rail); };
    var current = rail && meetingOf($('.rr-pill[data-current]', rail));
    if (current) {
      var times = el('ul', 'pp-times'); times.setAttribute('aria-label', 'Races at ' + course);
      $$('.rr-race', current).forEach(function (a) {
        var li = el('li'), link = el('a'); link.href = a.href;
        var t = a.querySelector('.rr-race__time');
        link.appendChild(el('b', null, t ? t.textContent.trim() : ''));
        if (a.classList.contains('is-current')) {
          link.classList.add('is-current'); link.setAttribute('aria-current', 'page');
          /* the rail's short name (no sponsor), its first words */
          var short = a.querySelector('.rr-race__name');
          var nm = (short && short.firstChild ? short.firstChild.textContent : '').trim().replace(/Steeplechase/i, 'Chase');
          link.appendChild(el('span', null, nm.split(' ').slice(0, 3).join(' ')));
        }
        li.appendChild(link); times.appendChild(li);
      });
      foot.appendChild(times);
      var others = $$('.rr-pill:not([data-current])', rail).slice(0, 3);
      if (others.length) {
        var also = el('p', 'pp-also'); also.appendChild(document.createTextNode('Also today: '));
        others.forEach(function (pill, i) {
          var list = meetingOf(pill), ft = list && list.querySelector('.rr-race__time');
          if (i) also.appendChild(document.createTextNode(' · '));
          also.appendChild(el('b', null, (pill.firstChild && pill.firstChild.textContent || '').trim()));
          if (ft) also.appendChild(document.createTextNode(' ' + ft.textContent.trim()));
        });
        foot.appendChild(also);
      }
    }
    shell.insertBefore(hero, shell.firstChild);
    head.hidden = true;
    /* The tabs (tablet and phone), above the columns: Field, then Chat. */
    var tabs = $('.pd-tabs', chat);
    if (tabs) {
      var runTab = tabs.querySelector('.pd-tab[data-view="runners"]');
      if (runTab) { var n = runTab.querySelector('.pd-tab__n'); runTab.textContent = 'Field '; if (n) runTab.appendChild(n); tabs.insertBefore(runTab, tabs.firstChild); }
      shell.insertBefore(tabs, rail || chat);
      /* "They're off", if the race has already gone, follows the tabs out. */
      var offbar = $('.pd-offbar', chat); if (offbar) shell.insertBefore(offbar, tabs.nextSibling);
    }

    /* ── MR FOX'S VIEW ── only the Fox's own pick and words, as the page
       gives them in .pd-foxview (Race.ai_winner and its reasoning). With no
       pick, the box says plainly that it's the market, under no one's name. */
    var scroll = $('.pd-race__scroll', race), field = $('.pd-field', race);
    var foxView = $('.pd-foxview', race), foxRow = null;
    if (foxView) {
      var pickId = foxView.getAttribute('data-pick');
      foxRow = runners.filter(function (r) { return r.getAttribute('data-runner') === pickId; })[0] || null;
    }
    if (scroll && (foxRow || fav)) {
      var fox = el('section', 'pp-fox' + (foxRow ? '' : ' pp-fox--market'));
      var body = el('div', 'pp-fox__body'), text = el('p', 'pp-fox__text');
      if (foxRow) {
        fox.setAttribute('aria-label', 'Mr Fox’s view');
        var img = el('img'); img.src = ($('.pd-brand img') || {}).src || ($('[data-fox-img]') || { dataset: {} }).dataset.foxImg || ''; img.alt = ''; img.width = 56; img.height = 56; fox.appendChild(img);
        body.appendChild(el('p', 'pp-fox__kicker', 'Mr Fox’s view'));
        var said = $('.pd-foxview__text', foxView);
        if (said) [].slice.call(said.childNodes).forEach(function (n) { text.appendChild(n.cloneNode(true)); });
      } else {
        fox.setAttribute('aria-label', 'The market');
        body.appendChild(el('p', 'pp-fox__kicker', 'The market'));
        text.appendChild(el('b', null, nameOf(fav)));
        text.appendChild(document.createTextNode(' is favourite at ' + priceOf(fav) + '.' + (second ? ' ' : '')));
        if (second) { text.appendChild(el('b', null, nameOf(second))); text.appendChild(document.createTextNode(' is next at ' + priceOf(second) + '.')); }
      }
      body.appendChild(text); fox.appendChild(body);
      var shown = foxRow || fav;
      var pick = el('div', 'pp-fox__pick');
      pick.appendChild(el('b', null, priceOf(shown))); pick.appendChild(el('span', null, nameOf(shown)));
      pick.appendChild(el('small', null, (foxRow ? 'Fox’s pick' : 'Favourite') + ' · ' + tipsOf(shown) + (tipsOf(shown) === 1 ? ' tip' : ' tips')));
      fox.appendChild(pick);
      scroll.insertBefore(fox, scroll.firstChild);
    }
    if (foxView) foxView.hidden = true;

    /* ── THE FIELD ── the racecard: its head, its order, its columns,
       each runner with its country, its rider and trainer, its tips and
       a way to tip it. */
    var fieldHead = field && $('.pd-field__head', field), list = field && $('.pd-runners', field);
    if (field && fieldHead && list) {
      var nr = runners.filter(function (r) { return r.classList.contains('is-nr'); }).length;
      var h2 = fieldHead.querySelector('h2');
      if (h2) { h2.textContent = ''; h2.appendChild(el('i', 'pp-star')); h2.appendChild(document.createTextNode('The field')); h2.appendChild(el('span', 'pp-field__count', runners.length + ' runner' + (runners.length === 1 ? '' : 's') + ' · ' + nr + ' non-runner' + (nr === 1 ? '' : 's'))); }
      var tipsP = fieldHead.querySelector('p'); if (tipsP) tipsP.classList.add('pp-hidden');
      var sort = el('div', 'pp-sort'); sort.setAttribute('role', 'group'); sort.setAttribute('aria-label', 'Order of the field');
      /* once the result is in, the field reads in finishing order first */
      var posOf = function (r) { return +r.getAttribute('data-pos') || 0; };
      var hasResult = runners.some(posOf);
      (hasResult ? [['result', 'Result']] : []).concat([['card', 'Card order'], ['market', 'Market'], ['tips', 'Paddock tips']]).forEach(function (o, i) {
        var b = el('button', null, o[1]); b.type = 'button'; b.setAttribute('data-order', o[0]); b.setAttribute('aria-pressed', i === 0 ? 'true' : 'false'); sort.appendChild(b);
      });
      fieldHead.appendChild(sort);
      function reorder(by, animate) {
        $$('button', sort).forEach(function (x) { x.setAttribute('aria-pressed', x.getAttribute('data-order') === by ? 'true' : 'false'); });
        var before = runners.map(function (r) { return r.getBoundingClientRect().top; });
        runners.slice().sort(function (p, q) {
          if (by === 'result') return ((posOf(p) || 99) - (posOf(q) || 99)) || (p.ppPrice - q.ppPrice) || (p.ppOrder - q.ppOrder);
          if (by === 'market') return (p.ppPrice - q.ppPrice) || (p.ppOrder - q.ppOrder);
          if (by === 'tips') return (tipsOf(q) - tipsOf(p)) || (p.ppPrice - q.ppPrice) || (p.ppOrder - q.ppOrder);
          return p.ppOrder - q.ppOrder;
        }).forEach(function (r, i) { list.appendChild(r); r.style.setProperty('--pp-i', i); });
        if (!animate || !motionOK || !list.animate) return;
        runners.forEach(function (r, i) { var dy = before[i] - r.getBoundingClientRect().top; if (dy) r.animate([{ transform: 'translateY(' + dy + 'px)' }, { transform: 'none' }], { duration: 480, easing: 'cubic-bezier(0.2, 0.7, 0.2, 1)' }); });
      }
      sort.addEventListener('click', function (e) {
        var b = e.target.closest('button[data-order]'); if (!b || b.getAttribute('aria-pressed') === 'true') return;
        reorder(b.getAttribute('data-order'), true);
      });
      /* The room opens on the result once it's in, else on the market, the favourite first. */
      if (hasResult) reorder('result', false);
      else if (market.length > 1) reorder('market', false);
      var cols = el('div', 'pp-cols'); cols.setAttribute('aria-hidden', 'true');
      ['No.', 'Horse · Jockey · Trainer', 'Form', 'OR', 'Odds', 'Paddock tips'].forEach(function (c) { cols.appendChild(el('span', null, c)); });
      list.parentNode.insertBefore(cols, list);
      /* A form line: each run a figure, a win in green, a fall, an
         unseating or a pull-up in red. */
      function formEl(text) {
        var f = el('span', 'pp-form');
        text.split('').forEach(function (ch) { var s = el('i', /^1$/.test(ch) ? 'is-win' : /^[FUPBR]$/.test(ch) ? 'is-fall' : /^[\/-]$/.test(ch) ? 'is-gap' : null, ch); f.appendChild(s); });
        return f;
      }
      runners.forEach(function (r) {
        var name = r.querySelector('.pd-runner__name'), jt = r.querySelector('.pd-runner__jt');
        var d = function (k) { return (r.getAttribute('data-' + k) || '').trim(); };
        var after = name;
        if (posOf(r) && name) { var ps = el('span', 'pp-badge pp-badge--pos' + (posOf(r) === 1 ? ' is-win' : ''), ordinal(posOf(r))); name.parentNode.insertBefore(ps, after.nextSibling); after = ps; }
        if (r === foxRow && name) { var fx = el('span', 'pp-badge pp-badge--fox', 'Fox’s pick'); name.parentNode.insertBefore(fx, after.nextSibling); after = fx; }
        var m = /-(fr|gb|usa|ger|ity|aus|nz|jpn|can|spa|arg|bra|chi|uru|za)\/?$/i.exec(name ? (name.getAttribute('href') || '') : '');
        if (m && name) { var fl = el('span', 'pp-badge', m[1].toUpperCase()); name.parentNode.insertBefore(fl, after.nextSibling); after = fl; }
        if (d('headgear') && name) { var hg = el('span', 'pp-badge pp-badge--quiet', d('headgear')); hg.title = 'Headgear'; name.parentNode.insertBefore(hg, after.nextSibling); after = hg; }
        var age = [d('age') ? d('age') + 'yo' : '', d('weight')].filter(Boolean).join(' · ');
        if (jt) jt.textContent = (age ? age + ' | ' : '') + jt.textContent.replace(/\s*·\s*/g, ' | ');
        r.appendChild(d('form') ? formEl(d('form')) : el('span', 'pp-form', '–'));
        r.appendChild(el('span', 'pp-or', d('or') || '–'));
        var tips = el('span', 'pp-tips'); tips.appendChild(el('b', null, String(tipsOf(r)))); tips.appendChild(document.createTextNode(tipsOf(r) === 1 ? ' tip' : ' tips')); r.appendChild(tips);
        if (r.classList.contains('is-mine')) markTipped(r);
        else if (canTip && !r.classList.contains('is-nr')) { var tb = tipButton('pp-tipbtn', 'Tip it', r.dataset.runner); tb.setAttribute('aria-label', 'Tip ' + nameOf(r)); r.appendChild(tb); }
        else if (loginLink && !r.classList.contains('is-nr')) { var a = el('a', 'pp-tipbtn', 'Tip it'); a.href = loginLink; a.setAttribute('aria-label', 'Tip ' + nameOf(r) + ' (sign in)'); r.appendChild(a); }
      });
      /* The member's own tip: "Tipped" on its row, there after the off too. */
      function markTipped(r) {
        if (r.querySelector('.pp-tipped')) return;
        var old = r.querySelector('.pp-tipbtn'); if (old) old.remove();
        var t = el('span', 'pp-tipped', 'Tipped ✓'); t.setAttribute('aria-label', 'Your tip'); r.appendChild(t);
      }
      new MutationObserver(function (muts) {
        muts.forEach(function (mu) {
          var row = mu.target;
          if (mu.attributeName === 'class') { if (row.classList && row.classList.contains('pd-runner') && row.classList.contains('is-mine')) markTipped(row); return; }
          var t = row.querySelector && row.querySelector('.pp-tips'); if (t) { var k = tipsOf(row); t.firstChild.textContent = String(k); t.lastChild.textContent = k === 1 ? ' tip' : ' tips'; }
        });
      }).observe(list, { attributes: true, subtree: true, attributeFilter: ['data-tips', 'class'] });
      var note = $('.pd-field__note', field);
      if (note) {
        note.classList.add('pp-notes'); var t1 = note.textContent.trim(); note.textContent = '';
        [t1, 'Form: last six runs, newest right · 1 win · F/U/P fell / unseated / pulled up.', 'Every tip is timestamped and settled on the official result.'].forEach(function (t) { note.appendChild(el('span', null, t)); });
      }
      var mytip = $('.pd-mytip', race); if (mytip) field.parentNode.insertBefore(mytip, field.nextSibling);
    }

    /* ── RACE CHAT ── the room on the right: its head, its counts, the
       talking points from the card, the threads, the stream, the way in. */
    var chatHead = el('header', 'pp-chat__head'), ch2 = el('h2');
    ch2.appendChild(el('i', 'pp-star')); ch2.appendChild(document.createTextNode('Race chat')); chatHead.appendChild(ch2);
    var live = el('span', 'pp-live'); live.appendChild(el('i', 'pp-dot')); live.appendChild(document.createTextNode('Live room')); chatHead.appendChild(live);
    var msgs = $$('.pd-msg').length;
    var threadsN = +(($('[data-thread-count]') || {}).textContent || 0);
    var tipsN = +(($('[data-tipcount]') || {}).textContent || 0);
    /* What the room shows: its messages, its threads, or only the tips.
       The counts follow the room as messages come in. */
    var ctabs = el('div', 'pp-chat__tabs'); ctabs.setAttribute('role', 'group'); ctabs.setAttribute('aria-label', 'Show in the race chat');
    var tabN = {};
    [['chat', 'Chat', msgs], ['threads', 'Threads', threadsN], ['tips', 'Tips', tipsN]].forEach(function (t) {
      var b = el('button', null, t[1] + ' '); b.type = 'button'; b.setAttribute('data-show', t[0]);
      tabN[t[0]] = el('b', null, String(t[2])); b.appendChild(tabN[t[0]]); ctabs.appendChild(b);
      b.addEventListener('click', function () { showIn(t[0]); });
    });
    var tipsNone = el('p', 'pp-tips-none', 'No tips in the room yet. A tip posted here shows up in this list.'); tipsNone.hidden = true;
    function recount() {
      var list = $('#pd-msgs');
      tabN.chat.textContent = String(list ? $$('.pd-msg', list).length : 0);
      tabN.tips.textContent = String(list ? $$('.pd-msg--tip', list).length : 0);
      tabN.threads.textContent = String(+(($('[data-thread-count]') || {}).textContent || 0));
      tipsNone.hidden = chat.getAttribute('data-show') !== 'tips' || tabN.tips.textContent !== '0';
    }
    function showIn(k) {
      chat.setAttribute('data-show', k);
      $$('button', ctabs).forEach(function (b) { b.setAttribute('aria-pressed', String(b.getAttribute('data-show') === k)); });
      recount();
    }
    var msgList = $('#pd-msgs'), threadCount = $('[data-thread-count]');
    if (msgList) new MutationObserver(recount).observe(msgList, { childList: true });
    if (threadCount) new MutationObserver(recount).observe(threadCount, { childList: true, characterData: true, subtree: true });
    var streamEl = $('#pd-stream'); if (streamEl) streamEl.parentNode.insertBefore(tipsNone, streamEl.nextSibling);
    showIn('chat');
    chat.insertBefore(chatHead, chat.firstChild); chat.insertBefore(ctabs, chatHead.nextSibling);
    /* ── TWO WAYS IN ── the same room, led by the race or by its talk.
       The conversation leads once the race has gone, and for anyone who
       came for it: a Parade Ring card (?from=parade-ring), a message's own
       link (#m-<id>, which paddock.js takes off the address and marks as
       body[data-arrived]), ?view=chat. The race leads before the off for
       everyone else (the Tipping Ring, the racecard, ?view=field, #tip).
       Leading with the talk, the hero folds into a race bar (the race,
       where it stands, the winner once it's in, the way between the two),
       the conversation takes the middle and the race's insights the right;
       the full overview opens from the bar. Only the layout changes. */
    var body = document.body, ask = new URLSearchParams(location.search);
    var stage = body.getAttribute('data-stage') || 'open';   // no race yet: led by the race, as before
    var viewAsked = ask.get('view');
    var layout = viewAsked === 'chat' ? 'talk' : viewAsked === 'field' ? 'field'
      : location.hash === '#tip' ? 'field'
      : (stage !== 'open' || ask.get('from') === 'parade-ring' || body.hasAttribute('data-arrived') || /^#(m|report)-\d+$/.test(location.hash)) ? 'talk' : 'field';
    function ordinal(n) { n = +n; var s = ['th', 'st', 'nd', 'rd'], v = n % 100; return n + (s[(v - 20) % 10] || s[v] || s[0]); }
    function svgUse(id) { var s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); s.setAttribute('aria-hidden', 'true'); var u = document.createElementNS('http://www.w3.org/2000/svg', 'use'); u.setAttribute('href', '#' + id); s.appendChild(u); return s; }
    var placed = runners.filter(function (r) { return +r.getAttribute('data-pos') > 0; })
      .sort(function (a, b) { return +a.getAttribute('data-pos') - +b.getAttribute('data-pos'); });
    var winners = placed.filter(function (r) { return r.getAttribute('data-pos') === '1'; });
    var spOf = function (r) { return r.getAttribute('data-sp') || priceOf(r); };
    var silkOf = function (r) { var s = r.querySelector('img.pd-runner__silk'); if (!s) return el('span', 'pp-silk pp-silk--none'); var c = s.cloneNode(); c.className = 'pp-silk'; c.alt = ''; return c; };
    var result = stage === 'result' && winners.length > 0;
    /* where the Fox's pick finished, said once */
    var foxFinish = foxRow && result ? (foxRow.getAttribute('data-pos') === '1' ? 'won'
      : +foxRow.getAttribute('data-pos') ? 'finished ' + ordinal(foxRow.getAttribute('data-pos')) : 'was unplaced') : '';

    /* The race bar. */
    var bar = el('section', 'pp-racebar'); bar.setAttribute('aria-label', 'The race');
    var barArt = el('div', 'pp-racebar__art'); barArt.setAttribute('aria-hidden', 'true'); bar.appendChild(barArt);
    var barTop = el('div', 'pp-racebar__top');
    var back = $('.pd-backlink');
    if (back) { back.className = 'pp-back'; barTop.appendChild(back); }
    var dayText = kicker ? (kicker.textContent.split('·')[1] || '').trim() : '';
    barTop.appendChild(el('p', 'pp-racebar__kicker', (stage === 'open' ? 'Race chat' : 'Race discussion') + (dayText ? ' · ' + dayText : '')));
    bar.appendChild(barTop);
    var barMain = el('div', 'pp-racebar__main'), barTitle = el('div', 'pp-racebar__title');
    if (raceName) barTitle.appendChild(el('p', 'pp-racebar__sub', raceName));
    barMain.appendChild(barTitle);
    var stateEl = el('p', 'pp-state pp-state--' + stage);
    function paintState() {
      stateEl.className = 'pp-state pp-state--' + stage; stateEl.textContent = '';
      if (stage === 'open') {
        var clock = $('[data-countdown][data-off]'), at = clock ? Date.parse(clock.getAttribute('data-off')) : NaN;
        var mins = isNaN(at) ? NaN : Math.round((at - Date.now()) / 60000);
        stateEl.appendChild(el('i', 'pp-dot'));
        stateEl.appendChild(document.createTextNode(isNaN(mins) ? 'Off at ' + time : mins <= 0 ? 'Due off' : mins < 60 ? 'Off in ' + mins + ' min' : 'Off at ' + time));
      } else if (stage === 'off') { stateEl.appendChild(el('i', 'pp-dot pp-dot--red')); stateEl.appendChild(document.createTextNode('They’re off · tips locked')); }
      else if (stage === 'result') { stateEl.appendChild(svgUse('i-check')); stateEl.appendChild(document.createTextNode('Result confirmed')); }
      else stateEl.appendChild(document.createTextNode('Abandoned · tips void'));
    }
    paintState();
    if (stage === 'open') setInterval(paintState, 15000);
    document.addEventListener('paddock:off', function () { if (stage === 'open') { stage = 'off'; paintState(); } });
    barMain.appendChild(stateEl);
    bar.appendChild(barMain);
    if (result) {
      var won = el('p', 'pp-winner');
      won.appendChild(svgUse('i-rosette'));
      won.appendChild(el('span', 'pp-winner__label', winners.length > 1 ? 'Dead heat' : 'Winner'));
      var wn = el('b'); wn.textContent = winners.map(nameOf).join(' & '); won.appendChild(wn);
      if (winners.length === 1 && spOf(winners[0])) won.appendChild(el('span', 'pp-winner__sp', spOf(winners[0])));
      if (foxFinish) won.appendChild(el('span', 'pp-winner__fox' + (foxFinish === 'won' ? ' is-won' : ''), foxFinish === 'won' ? 'Mr Fox called it' : 'Mr Fox’s pick ' + foxFinish));
      bar.appendChild(won);
    } else if (stage === 'abandoned') {
      bar.appendChild(el('p', 'pp-winner pp-winner--void', 'This race was abandoned. Every tip on it is void.'));
    }
    var barFoot = el('div', 'pp-racebar__foot');
    var sw = el('div', 'pp-switch'); sw.setAttribute('role', 'group'); sw.setAttribute('aria-label', 'Show');
    var convBtn = el('button', null, 'Conversation '), convN = el('b'); convBtn.type = 'button'; convBtn.setAttribute('data-layout', 'talk'); convBtn.appendChild(convN);
    var fieldBtn = el('button', null, 'Race field '), fieldN = el('b', null, String(runners.filter(function (r) { return !r.classList.contains('is-nr'); }).length));
    fieldBtn.type = 'button'; fieldBtn.setAttribute('data-layout', 'field'); fieldBtn.appendChild(fieldN);
    sw.appendChild(convBtn); sw.appendChild(fieldBtn); barFoot.appendChild(sw);
    var overBtn = el('button', 'pp-overview'); overBtn.type = 'button'; overBtn.setAttribute('aria-expanded', 'false');
    hero.id = hero.id || 'pp-overview'; overBtn.setAttribute('aria-controls', hero.id);
    overBtn.appendChild(el('span', null, 'Race overview')); overBtn.appendChild(el('i', 'pp-points__chev'));
    barFoot.appendChild(overBtn);
    bar.appendChild(barFoot);
    shell.insertBefore(bar, hero);
    var paintConv = function () { convN.textContent = tabN.chat.textContent; };
    paintConv();
    if (msgList) new MutationObserver(paintConv).observe(msgList, { childList: true });

    /* The insights, on the right while the talk leads: the result (or the
       market before it), where the Fox's pick and the Paddock's tips
       stand, and the way to the full field. */
    var ins = el('section', 'pp-insights'); ins.setAttribute('aria-label', result ? 'The result' : 'Race insights');
    var insHead = el('header', 'pp-insights__head'), insH = el('h2');
    insH.appendChild(el('i', 'pp-star')); insH.appendChild(document.createTextNode(result ? 'The result' : stage === 'abandoned' ? 'Abandoned' : 'Race insights'));
    insHead.appendChild(insH); ins.appendChild(insHead);
    var rows = result ? placed.slice(0, Math.max(3, winners.length)) : market.slice(0, 4);
    if (rows.length) {
      ins.appendChild(el('p', 'pp-label', result ? 'Placings' : 'Top of the market'));
      var ol = el('ol', 'pp-insights__list');
      rows.forEach(function (r, i) {
        var li = el('li', result && r.getAttribute('data-pos') === '1' ? 'is-first' : null);
        li.appendChild(el('span', 'pp-insights__pos', result ? ordinal(r.getAttribute('data-pos')) : String(i + 1)));
        li.appendChild(silkOf(r));
        var who = el('span', 'pp-insights__who'), nm = r.querySelector('.pd-runner__name');
        var name = nm && nm.href ? el('a', null, nameOf(r)) : el('b', null, nameOf(r)); if (nm && nm.href) name.href = nm.href;
        who.appendChild(name);
        var bits = [jockeyOf(r), tipsOf(r) ? tipsOf(r) + (tipsOf(r) === 1 ? ' Paddock tip' : ' Paddock tips') : ''].filter(Boolean);
        if (r === foxRow) bits.unshift('Fox’s pick');
        who.appendChild(el('small', null, bits.join(' · '))); li.appendChild(who);
        li.appendChild(el('span', 'pp-insights__price', result ? spOf(r) : priceOf(r)));
        ol.appendChild(li);
      });
      ins.appendChild(ol);
    }
    var facts = el('dl', 'pp-insights__facts');
    var fact = function (k, v) { if (v === '' || v == null) return; facts.appendChild(el('dt', null, k)); facts.appendChild(el('dd', null, v)); };
    fact('Paddock tips', String(tipsN));
    if (result) fact('Tips on the winner', String(winners.reduce(function (n, r) { return n + tipsOf(r); }, 0)));
    if (foxRow) fact('Mr Fox’s pick', nameOf(foxRow) + (foxFinish ? ' · ' + foxFinish : ' · ' + priceOf(foxRow)));
    if (facts.children.length) ins.appendChild(facts);
    var toField = el('button', 'pp-btn pp-btn--ghost pp-insights__go', result ? 'Full result and field' : 'The full field'); toField.type = 'button';
    toField.addEventListener('click', function () { setLayout('field', true); });
    ins.appendChild(toField);
    if (scroll) scroll.insertBefore(ins, scroll.firstChild);
    /* the Fox's words fold to a few lines beside the talk */
    var foxBox = $('.pp-fox', race);
    if (foxBox) {
      var moreText = foxBox.classList.contains('pp-fox--market') ? 'Read more' : 'Read Mr Fox’s view';
      var more = el('button', 'pp-fox__more', moreText); more.type = 'button'; more.setAttribute('aria-expanded', 'false');
      more.addEventListener('click', function () { var open = !foxBox.classList.contains('is-open'); foxBox.classList.toggle('is-open', open); more.setAttribute('aria-expanded', String(open)); more.textContent = open ? 'Show less' : moreText; });
      $('.pp-fox__body', foxBox).appendChild(more);
    }

    /* Beside the room's head (wide screens, the race leading): the way to the talk. */
    var bigger = el('button', 'pp-chat__open'); bigger.type = 'button';
    bigger.setAttribute('aria-label', 'Open the conversation'); bigger.title = 'Open the conversation';
    var ex = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); ex.setAttribute('viewBox', '0 0 24 24'); ex.setAttribute('aria-hidden', 'true');
    var exP = document.createElementNS('http://www.w3.org/2000/svg', 'path'); exP.setAttribute('d', 'M14 4h6v6M10 20H4v-6M20 4l-7 7M4 20l7-7');
    exP.setAttribute('fill', 'none'); exP.setAttribute('stroke', 'currentColor'); exP.setAttribute('stroke-width', '2'); exP.setAttribute('stroke-linecap', 'round'); exP.setAttribute('stroke-linejoin', 'round');
    ex.appendChild(exP); bigger.appendChild(ex);
    bigger.addEventListener('click', function () { setLayout('talk', true); });
    chatHead.appendChild(bigger);

    /* "Join the conversation", over the message box while the talk leads. */
    var compose = $('.pd-compose', chat);
    if (compose) {
      var joinP = el('p', 'pp-join'); joinP.appendChild(el('b', null, 'Join the conversation'));
      joinP.appendChild(el('span', null, stage === 'result' ? 'What did you make of the race?' : stage === 'off' ? 'They’re off: how’s your fancy going?' : stage === 'abandoned' ? 'Where are you heading next?' : 'Who wins the ' + time + ', and why?'));
      compose.insertBefore(joinP, compose.firstChild);
    }

    /* The layout, and the way between the two. */
    var titleHome = title ? document.createComment('title') : null;
    if (title) title.parentNode.insertBefore(titleHome, title);
    var stream = $('#pd-stream');
    function setLayout(next, byHand) {
      var was = layout; layout = next;
      body.setAttribute('data-layout', next);
      if (title) { if (next === 'talk') barTitle.insertBefore(title, barTitle.firstChild); else titleHome.parentNode.insertBefore(title, titleHome.nextSibling); }
      /* Narrower screens' tabs: talk is the chat. The field layout keeps
         the hero over the tab the member had (the chat first, as ever) and
         shows the runners only when asked for them. */
      var view = next === 'talk' ? 'chat' : byHand ? 'runners' : shell.dataset.view;
      if (view && view !== shell.dataset.view) shell.dataset.view = view;
      $$('.pd-tab').forEach(function (t) { t.setAttribute('aria-selected', String(t.dataset.view === shell.dataset.view)); });
      $$('button', sw).forEach(function (b) { b.setAttribute('aria-pressed', String(b.getAttribute('data-layout') === next)); });
      if (next === 'field') overview(false);
      window.dispatchEvent(new Event('resize'));
      if (!byHand) return;
      ask.set('view', next === 'talk' ? 'chat' : 'field');
      history.replaceState(null, '', location.pathname + '?' + ask.toString());
      if (next === 'talk' && was !== 'talk' && stream) stream.scrollTop = stream.scrollHeight;
      var anchor = next === 'talk' ? bar : (field || hero);
      if (anchor && anchor.getBoundingClientRect().top < 0) anchor.scrollIntoView({ block: 'start', behavior: motionOK ? 'smooth' : 'auto' });
    }
    function overview(open) {
      body.toggleAttribute('data-overview', open);
      overBtn.setAttribute('aria-expanded', String(open));
    }
    overBtn.addEventListener('click', function () { overview(overBtn.getAttribute('aria-expanded') !== 'true'); });
    sw.addEventListener('click', function (e) { var b = e.target.closest('button[data-layout]'); if (b && b.getAttribute('aria-pressed') !== 'true') setLayout(b.getAttribute('data-layout'), true); });
    setLayout(layout, false);
    /* The narrower screens' Field tab, or paddock.js's own move to the
       runners (Tip this race, the rules), while the talk leads: the race
       leads again. The Chat tab keeps the race over the talk. */
    new MutationObserver(function () {
      if (shell.dataset.view === 'runners' && layout === 'talk') setLayout('field', true);
    }).observe(shell, { attributes: true, attributeFilter: ['data-view'] });

    /* The talking points fold away under their heading, so the messages
       keep their room: open on a tall screen, folded on a shorter one. */
    var points = el('section', 'pp-points'); points.setAttribute('aria-label', 'Talking points');
    var pointsBtn = el('button', 'pp-points__toggle'); pointsBtn.type = 'button'; pointsBtn.setAttribute('aria-controls', 'pp-points-list');
    pointsBtn.appendChild(el('span', 'pp-label', 'Talking points')); var pointsN = el('b', 'pp-points__n'); pointsBtn.appendChild(pointsN); pointsBtn.appendChild(el('i', 'pp-points__chev'));
    var pointsList = el('div', 'pp-points__list'); pointsList.id = 'pp-points-list';
    points.appendChild(pointsBtn); points.appendChild(pointsList);
    function foldPoints(open) { pointsBtn.setAttribute('aria-expanded', String(open)); pointsList.hidden = !open; }
    pointsBtn.addEventListener('click', function () { foldPoints(pointsList.hidden); });
    function point(k, t, b, href, silk) {
      var a = el('a', 'pp-point'); a.href = href || '#pd-runners';
      if (silk) { var im = silk.cloneNode(); im.alt = ''; im.className = 'pp-point__silk'; a.appendChild(im); } else { a.appendChild(el('span', 'pp-point__silk pp-point__silk--yard')); }
      var d = el('div'); d.appendChild(el('span', 'pp-point__kicker', k)); d.appendChild(el('b', null, t)); d.appendChild(el('p', null, b)); a.appendChild(d);
      a.appendChild(el('span', 'pp-point__go', '→')); pointsList.appendChild(a);
    }
    /* Talking points, from the card's own facts. When Mr Fox's view is
       already about the favourite, the points don't say it again: the
       second favourite takes its place. */
    var foxOnFav = Boolean(foxRow && foxRow === fav);
    var runnerLink = function (r) { return (r.querySelector('.pd-runner__name') || {}).href; };
    if (result) {
      /* After the race: the winner, the beaten favourite, the Fox's pick,
         and a placed one at a price, each a question to answer. */
      var w1 = winners[0];
      point(winners.length > 1 ? 'Dead heat' : 'The winner', winners.map(nameOf).join(' & ') + (spOf(w1) ? ' · ' + spOf(w1) : ''),
        (foxFinish === 'won' ? 'Mr Fox called it. ' : '') + 'What did you make of the winner?', runnerLink(w1), w1.querySelector('.pd-runner__silk'));
      if (fav && winners.indexOf(fav) < 0) point('Beaten favourite', nameOf(fav) + ' · ' + priceOf(fav),
        (+fav.getAttribute('data-pos') ? 'Finished ' + ordinal(fav.getAttribute('data-pos')) + '. ' : '') + 'Unlucky, or found out?', runnerLink(fav), fav.querySelector('.pd-runner__silk'));
      if (foxRow && winners.indexOf(foxRow) < 0 && foxRow !== fav) point('Mr Fox’s pick', nameOf(foxRow) + ' · ' + foxFinish,
        'Where did it go wrong?', runnerLink(foxRow), foxRow.querySelector('.pd-runner__silk'));
      var price = function (r) { return odds(spOf(r)); };
      var dark = placed.filter(function (r) { return winners.indexOf(r) < 0 && +r.getAttribute('data-pos') <= 3 && isFinite(price(r)); })
        .sort(function (a, b) { return price(b) - price(a); })[0];
      if (dark && price(dark) >= 8) point('One to follow', nameOf(dark) + ' · ' + ordinal(dark.getAttribute('data-pos')) + ' at ' + spOf(dark),
        'Ran a big race at a price. One to follow next time?', runnerLink(dark), dark.querySelector('.pd-runner__silk'));
    } else if (stage !== 'abandoned') {
    if (fav && !foxOnFav) point('Favourite', nameOf(fav) + ' · ' + priceOf(fav), (jockeyOf(fav) ? jockeyOf(fav) + ' for ' + trainerOf(fav) + '. ' : '') + 'Price or no price?', (fav.querySelector('.pd-runner__name') || {}).href, fav.querySelector('.pd-runner__silk'));
    if (topYard && yards[topYard].length > 1) point('Same yard', topYard + ' saddles ' + yards[topYard].length, yards[topYard].join(', ') + '. Which is the first string?', null, null);
    if (second && (foxOnFav || !(topYard && yards[topYard].length > 1))) point('Second favourite', nameOf(second) + ' · ' + priceOf(second), 'The each-way angle, or the danger to the favourite?', (second.querySelector('.pd-runner__name') || {}).href, second.querySelector('.pd-runner__silk'));
    }
    if (pointsList.children.length) {
      pointsN.textContent = String(pointsList.children.length);
      foldPoints(matchMedia('(min-height: 1000px)').matches);
      chat.insertBefore(points, ctabs.nextSibling);
    }
    var gate = $('.pd-gate', chat);
    if (gate) {
      gate.hidden = true;
      var comp = el('div', 'pp-compose');
      comp.appendChild(el('span', 'pp-compose__box', stage === 'result' ? 'What did you make of the ' + time + '?' : stage === 'off' ? 'They’re off. How’s your fancy going?' : 'Say something about the ' + time + '…'));
      var signin = gate.querySelector('a.pd-btn--gold');
      if (signin) { var a2 = el('a', 'pp-btn pp-btn--gold', 'Sign in to post'); a2.href = signin.href; comp.appendChild(a2); }
      gate.parentNode.insertBefore(comp, gate);
      var noteP = el('p', 'pp-compose__note', 'Anyone can read the Paddock. Sign in to post, give Likes and tip this race.');
      var join = gate.querySelector('a.pd-btn--ghost');
      if (join) { noteP.appendChild(document.createTextNode(' ')); var j = el('a', null, 'Join free'); j.href = join.href; noteP.appendChild(j); noteP.appendChild(document.createTextNode('.')); }
      gate.parentNode.insertBefore(noteP, gate);
    }
    /* An empty room asks for the first word; the first message clears it. */
    var list2 = $('#pd-msgs');
    if (list2 && !list2.querySelector('.pd-msg')) {
      var w = el('li', 'pp-welcome');
      var after = stage === 'result' || stage === 'abandoned';
      w.appendChild(el('p', 'pp-label', after ? 'The race is run' : stage === 'off' ? 'They’re off' : 'Nobody has called it yet'));
      w.appendChild(el('h3', null, stage === 'result' ? 'What did you make of the ' + course + ' ' + time + '?'
        : stage === 'abandoned' ? 'The ' + course + ' ' + time + ' was abandoned'
        : stage === 'off' ? 'Who are you cheering in the ' + time + '?' : 'Be the first to call ' + course + ' ' + time));
      w.appendChild(el('p', null, stage === 'result' ? 'Start the talk: the winner, the unlucky ones, one to follow. Every tip on the race is settled on the official result.'
        : stage === 'abandoned' ? 'Every tip on it is void. Where are you heading next?'
        : stage === 'off' ? 'Tips are locked. Tell the room how your fancy is going.'
        : 'Say who you fancy, why, and at what price. Every tip is timestamped and settled on the official result.'));
      var hint = el('div', 'pp-welcome__hint');
      (stage === 'result' ? ['What did you make of the winner?', 'Who was unlucky?', 'One to follow next time?']
        : stage === 'off' ? ['Who are you cheering?', 'How is it being run?']
        : stage === 'abandoned' ? ['Where next today?']
        : ['Who wins and why?', 'Anything at a price?', 'How does the going play?']).forEach(function (o) {
        var b = el('button', null, o); b.type = 'button';
        b.addEventListener('click', function () { var input = $('#pd-input'); if (input) { input.value = o.replace('?', '') + ' — '; input.focus(); input.dispatchEvent(new Event('input', { bubbles: true })); } else if (loginLink) location.href = loginLink; });
        hint.appendChild(b);
      });
      w.appendChild(hint); list2.appendChild(w);
      var stream = $('#pd-stream'); if (stream) requestAnimationFrame(function () { stream.scrollTop = 0; });
      new MutationObserver(function (_, obs) { if (list2.querySelector('.pd-msg')) { w.remove(); obs.disconnect(); } }).observe(list2, { childList: true });
    }

    /* Floodlights up, where motion is welcome. */
    if (!motionOK) return;
    document.documentElement.classList.add('pp-motion');
    requestAnimationFrame(function () { requestAnimationFrame(function () { document.documentElement.classList.add('is-lit'); }); });
  })();
  }, 0); });
