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
    var current = rail && $('.pd-meeting[data-current]', rail);
    if (current) {
      var times = el('ul', 'pp-times'); times.setAttribute('aria-label', 'Races at ' + course);
      $$('.pd-chans .pd-chan-link', current).forEach(function (a) {
        var li = el('li'), link = el('a'); link.href = a.href;
        var t = a.querySelector('.pd-chan-link__time'), n = a.querySelector('.pd-chan-link__name');
        link.appendChild(el('b', null, t ? t.textContent.trim() : ''));
        if (a.classList.contains('is-current')) {
          link.classList.add('is-current'); link.setAttribute('aria-current', 'page');
          var nm = (n ? n.textContent : '').replace(new RegExp('^' + course.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '( Racecourse)?\\s*', 'i'), '').replace(/Steeplechase/i, 'Chase');
          link.appendChild(el('span', null, nm.split(' ').slice(0, 3).join(' ')));
        }
        li.appendChild(link); times.appendChild(li);
      });
      foot.appendChild(times);
      var others = $$('.pd-meeting:not([data-current])', rail).slice(0, 3);
      if (others.length) {
        var also = el('p', 'pp-also'); also.appendChild(document.createTextNode('Also today: '));
        others.forEach(function (m, i) {
          var nm = m.querySelector('.pd-meeting__name'), ft = m.querySelector('.pd-chan-link__time');
          if (!nm) return;
          if (i) also.appendChild(document.createTextNode(' · '));
          also.appendChild(el('b', null, nm.textContent.trim()));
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

    /* ── THE RAIL ── next off, the day's meetings with their span and count. */
    if (rail) {
      var ringGroup = $('.pd-group', rail), gt = ringGroup && ringGroup.querySelector('.pd-group__title');
      if (gt) gt.classList.add('pp-hidden');
      var nextoff = $('.pd-nextoff', rail);
      if (nextoff) {
        nextoff.parentNode.insertBefore(el('p', 'pp-label', 'Next off'), nextoff);
        var nt = $('.pd-nextoff__title', nextoff); if (nt) { nt.textContent = ''; nt.appendChild(el('i', 'pp-dot')); nt.appendChild(document.createTextNode('Live')); }
      }
      var firstMeeting = $('.pd-meeting', rail);
      if (firstMeeting) firstMeeting.parentNode.insertBefore(el('p', 'pp-label', 'Today’s meetings'), firstMeeting);
      $$('.pd-meeting', rail).forEach(function (m) {
        /* The day's races live in the hero; each meeting folds to a pill
           (a press opens it; the site's own memory of that is left alone). */
        if (m.open) { m.pdAuto = true; m.open = false; }
        var meta = m.querySelector('.pd-meeting__meta'), ts = $$('.pd-chan-link__time', m), mh = m.querySelector('.pd-meeting__head');
        var count = (meta && /(\d+)\s*races?/.exec(meta.textContent) || [])[1];
        if (ts.length && meta) meta.parentNode.insertBefore(el('span', 'pp-meeting__span', ts[0].textContent.trim() + (ts.length > 1 ? '–' + ts[ts.length - 1].textContent.trim() : '')), meta);
        if (count && mh) mh.appendChild(el('span', 'pp-count', count));
      });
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
      [['card', 'Card order'], ['market', 'Market'], ['tips', 'Paddock tips']].forEach(function (o, i) {
        var b = el('button', null, o[1]); b.type = 'button'; b.setAttribute('data-order', o[0]); b.setAttribute('aria-pressed', i === 0 ? 'true' : 'false'); sort.appendChild(b);
      });
      fieldHead.appendChild(sort);
      function reorder(by, animate) {
        $$('button', sort).forEach(function (x) { x.setAttribute('aria-pressed', x.getAttribute('data-order') === by ? 'true' : 'false'); });
        var before = runners.map(function (r) { return r.getBoundingClientRect().top; });
        runners.slice().sort(function (p, q) {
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
      /* The room opens on the market, the favourite first. */
      if (market.length > 1) reorder('market', false);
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
        if (r === foxRow && name) { var fx = el('span', 'pp-badge pp-badge--fox', 'Fox’s pick'); name.parentNode.insertBefore(fx, after.nextSibling); after = fx; }
        var m = /-(fr|gb|usa|ger|ity|aus|nz|jpn|can|spa|arg|bra|chi|uru|za)\/?$/i.exec(name ? (name.getAttribute('href') || '') : '');
        if (m && name) { var fl = el('span', 'pp-badge', m[1].toUpperCase()); name.parentNode.insertBefore(fl, after.nextSibling); after = fl; }
        if (d('headgear') && name) { var hg = el('span', 'pp-badge pp-badge--quiet', d('headgear')); hg.title = 'Headgear'; name.parentNode.insertBefore(hg, after.nextSibling); after = hg; }
        var age = [d('age') ? d('age') + 'yo' : '', d('weight')].filter(Boolean).join(' · ');
        if (jt) jt.textContent = (age ? age + ' | ' : '') + jt.textContent.replace(/\s*·\s*/g, ' | ');
        r.appendChild(d('form') ? formEl(d('form')) : el('span', 'pp-form', '–'));
        r.appendChild(el('span', 'pp-or', d('or') || '–'));
        var tips = el('span', 'pp-tips'); tips.appendChild(el('b', null, String(tipsOf(r)))); tips.appendChild(document.createTextNode(tipsOf(r) === 1 ? ' tip' : ' tips')); r.appendChild(tips);
        if (canTip && !r.classList.contains('is-nr')) { var tb = tipButton('pp-tipbtn', '+', r.dataset.runner); tb.setAttribute('aria-label', 'Tip ' + nameOf(r)); r.appendChild(tb); }
        else if (loginLink && !r.classList.contains('is-nr')) { var a = el('a', 'pp-tipbtn', '+'); a.href = loginLink; a.setAttribute('aria-label', 'Tip ' + nameOf(r) + ' (sign in)'); r.appendChild(a); }
      });
      new MutationObserver(function (muts) {
        muts.forEach(function (mu) { var row = mu.target, t = row.querySelector && row.querySelector('.pp-tips'); if (t) { var k = tipsOf(row); t.firstChild.textContent = String(k); t.lastChild.textContent = k === 1 ? ' tip' : ' tips'; } });
      }).observe(list, { attributes: true, subtree: true, attributeFilter: ['data-tips'] });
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
    if (fav && !foxOnFav) point('Favourite', nameOf(fav) + ' · ' + priceOf(fav), (jockeyOf(fav) ? jockeyOf(fav) + ' for ' + trainerOf(fav) + '. ' : '') + 'Price or no price?', (fav.querySelector('.pd-runner__name') || {}).href, fav.querySelector('.pd-runner__silk'));
    if (topYard && yards[topYard].length > 1) point('Same yard', topYard + ' saddles ' + yards[topYard].length, yards[topYard].join(', ') + '. Which is the first string?', null, null);
    if (second && (foxOnFav || !(topYard && yards[topYard].length > 1))) point('Second favourite', nameOf(second) + ' · ' + priceOf(second), 'The each-way angle, or the danger to the favourite?', (second.querySelector('.pd-runner__name') || {}).href, second.querySelector('.pd-runner__silk'));
    if (pointsList.children.length) {
      pointsN.textContent = String(pointsList.children.length);
      foldPoints(matchMedia('(min-height: 1000px)').matches);
      chat.insertBefore(points, ctabs.nextSibling);
    }
    var gate = $('.pd-gate', chat);
    if (gate) {
      gate.hidden = true;
      var comp = el('div', 'pp-compose');
      comp.appendChild(el('span', 'pp-compose__box', 'Say something about the ' + time + '…'));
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
      w.appendChild(el('p', 'pp-label', 'Nobody has called it yet'));
      w.appendChild(el('h3', null, 'Be the first to call ' + course + ' ' + time));
      w.appendChild(el('p', null, 'Say who you fancy, why, and at what price. Every tip is timestamped and settled on the official result.'));
      var hint = el('div', 'pp-welcome__hint');
      ['Who wins and why?', 'Anything at a price?', 'How does the going play?'].forEach(function (o) {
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
