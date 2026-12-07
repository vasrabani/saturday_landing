/* The racing rail (paddock/_racing_rail.html): today's racing in a
   Paddock rail.
   - The meeting pills switch the race list (arrow keys too). The one
     picked is remembered for the day; a race page shows its own meeting.
   - The rail keeps its place: where it was scrolled to is put back on the
     next page, and the race being viewed is brought into sight.
   - "Next off" counts down to the off.
   - The rail's search box ([data-rail-filter]) filters every meeting's
     races, under their meeting's name.
   - A page that swaps in a fresh rail sets it up with
     window.racingRail(el) (the Parade Ring does, every minute).
   Kept byte for byte the same in the sandbox (saturday_landing). */
(function () {
  'use strict';

  var MEETING_KEY = 'rr:meeting';
  var SCROLL_KEY = 'rr:scroll';
  var today = new Date().toDateString();

  function read(store, key) {
    try { return JSON.parse(store.getItem(key) || 'null'); } catch (err) { return null; }
  }
  function write(store, key, value) {
    try { store.setItem(key, JSON.stringify(value)); } catch (err) { /* private mode: nothing kept */ }
  }
  function scroller(el) {
    for (var n = el.parentElement; n && n !== document.body; n = n.parentElement) {
      var o = getComputedStyle(n).overflowY;
      if ((o === 'auto' || o === 'scroll') && n.scrollHeight > n.clientHeight) return n;
    }
    return null;
  }

  function countdown(el) {
    var off = Date.parse(el.getAttribute('data-off'));
    if (isNaN(off)) return;
    function tick() {
      var mins = Math.round((off - Date.now()) / 60000);
      var text;
      if (mins <= 0) text = 'Off now';
      else if (mins < 60) text = 'in ' + mins + ' min';
      else text = 'in ' + Math.floor(mins / 60) + ' h' + (mins % 60 ? ' ' + (mins % 60) + ' min' : '');
      el.textContent = text;
      el.classList.toggle('is-soon', mins <= 5);
    }
    tick();
    var timer = setInterval(function () {
      if (!el.isConnected) clearInterval(timer);    /* a rail swapped out stops counting */
      else tick();
    }, 15000);
  }

  function setUp(rr) {
    if (rr.hasAttribute('data-rail-ready')) return;
    rr.setAttribute('data-rail-ready', '');
    var pills = [].slice.call(rr.querySelectorAll('.rr-pill'));
    var lists = [].slice.call(rr.querySelectorAll('.rr-races'));
    var none = rr.querySelector('.rr-none');
    var filtering = false;

    function show(key, remember) {
      pills.forEach(function (p) {
        var on = p.getAttribute('data-meeting') === key;
        p.setAttribute('aria-selected', String(on));
        p.tabIndex = on ? 0 : -1;
      });
      if (!filtering) lists.forEach(function (l) { l.hidden = l.getAttribute('data-meeting') !== key; });
      if (remember) write(localStorage, MEETING_KEY, { day: today, key: key });
    }
    function shown() {
      var on = pills.filter(function (p) { return p.getAttribute('aria-selected') === 'true'; })[0];
      return on ? on.getAttribute('data-meeting') : '';
    }

    pills.forEach(function (p, i) {
      p.addEventListener('click', function () { show(p.getAttribute('data-meeting'), true); });
      p.addEventListener('keydown', function (e) {
        var to = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: pills.length - 1 }[e.key];
        if (to === undefined) return;
        e.preventDefault();
        var next = pills[(to + pills.length) % pills.length];
        next.focus();
        show(next.getAttribute('data-meeting'), true);
      });
    });

    /* A race page shows its own meeting; elsewhere, the one picked today. */
    var here = pills.filter(function (p) { return p.hasAttribute('data-current'); })[0];
    var kept = read(localStorage, MEETING_KEY);
    if (here) show(here.getAttribute('data-meeting'), false);
    else if (kept && kept.day === today && pills.some(function (p) { return p.getAttribute('data-meeting') === kept.key; })) show(kept.key, false);
    else if (shown()) show(shown(), false);

    var clock = rr.querySelector('.rr-next__in[data-off]');
    if (clock) countdown(clock);

    /* The rail keeps its place from page to page. */
    var box = scroller(rr);
    if (box) {
      var place = read(sessionStorage, SCROLL_KEY);
      if (place && place.day === today) box.scrollTop = place.top;
      var current = rr.querySelector('.rr-race.is-current');
      if (current) {
        var a = current.getBoundingClientRect(), b = box.getBoundingClientRect();
        if (a.top < b.top || a.bottom > b.bottom) box.scrollTop += a.top - b.top - (b.height - a.height) / 2;
      }
      window.addEventListener('pagehide', function () { write(sessionStorage, SCROLL_KEY, { day: today, top: box.scrollTop }); });
    }

    /* The rail's search box: every meeting's matching races. */
    var filter = document.querySelector('[data-rail-filter]');
    if (filter) {
      filter.addEventListener('input', function () {
        var q = filter.value.trim().toLowerCase();
        filtering = Boolean(q);
        rr.classList.toggle('is-filtering', filtering);
        var any = false;
        lists.forEach(function (l) {
          var hits = 0;
          [].slice.call(l.querySelectorAll('li')).forEach(function (li) {
            var link = li.querySelector('[data-find]');
            var hit = !q || (link && link.getAttribute('data-find').toLowerCase().indexOf(q) >= 0);
            li.hidden = !hit;
            if (hit) hits += 1;
          });
          if (filtering) l.hidden = !hits;
          any = any || hits > 0;
        });
        if (none) none.hidden = !filtering || any;
        if (!filtering) show(shown(), false);
      });
    }
  }

  window.racingRail = setUp;
  function start() { [].forEach.call(document.querySelectorAll('[data-racing-rail]'), setUp); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
}());
