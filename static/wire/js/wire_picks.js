/* wire_picks.js — Pick on the Wire's watchlist pages (Horses to Watch and
   Top Rated): what the two share. Each page's own script
   (wire_watchlist.js, wire_top_rated.js) adds its tallies, slots and
   motion on top, through window.WirePicks.

   Identical in saturday_landing (static/wire/js/) and Django
   (news/static/news/wire/js/).

   The markup says everything:
     <article data-wire-picks="cub" ...>   where picks go:
       "local"  kept in this browser for this page (the sandbox);
       "cub"    the Cub's own picks: POST data-vote-url (runner_id) to
                pick, data-withdraw-url (race_id) to take one back, the
                site's one set of rules (the off, one horse a race, the
                day's limit, 18+). data-signed-in="0" sends a press to
                data-login-url instead, back to the card after.
       data-picked="[12, 34]"  the Cub's picks already made (cub only).
     <button data-wire-pick data-runner="12" data-race="7" data-off="ISO"
       aria-pressed>  a Pick button; shown only while its race takes
       picks. data-off is when its race goes off (for "Your next").
     [data-wire-horse="12"]  anything that shows a horse: its card, its
       stop, its row; it carries .is-picked while the horse is picked.
       Its .wire-tr-result--won / --placed is the horse's result, which
       is said once when the reader comes back to it.

   Without JS the buttons do nothing and nothing is lost. */
(function () {
  var root = document.querySelector('[data-wire-picks]');
  if (!root) return;

  var mode = root.getAttribute('data-wire-picks');
  var motionOK = !(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
  var EASE = 'cubic-bezier(0.2, 0.7, 0.2, 1)';
  var key = 'wire-picks:' + location.pathname;
  var picked = {};          // runner -> true
  var raceOf = {};          // runner -> race, from the buttons
  var listeners = [];

  function buttons() { return [].slice.call(root.querySelectorAll('button[data-wire-pick]')); }
  buttons().forEach(function (b) { raceOf[b.getAttribute('data-runner')] = b.getAttribute('data-race') || ''; });

  if (mode === 'cub') {
    try { JSON.parse(root.getAttribute('data-picked') || '[]').forEach(function (r) { picked[String(r)] = true; }); } catch (e) {}
  } else {
    try { picked = JSON.parse(localStorage.getItem(key)) || {}; } catch (e) {}
  }
  function keep() {
    if (mode === 'cub') return;
    try { localStorage.setItem(key, JSON.stringify(picked)); } catch (e) { /* private mode */ }
  }

  /* One message at a time, read out: why a pick did not go through. */
  var toast = null, toastTimer = 0;
  function say(text) {
    if (!toast) {
      toast = document.createElement('p');
      toast.className = 'wire-picks-toast';
      toast.setAttribute('role', 'status');
      document.body.appendChild(toast);
    }
    toast.textContent = text;
    toast.classList.add('is-on');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { toast.classList.remove('is-on'); }, 5000);
  }

  function render() {
    buttons().forEach(function (b) {
      var on = !!picked[b.getAttribute('data-runner')];
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
      b.textContent = on ? 'Picked' : 'Pick';
    });
    [].forEach.call(root.querySelectorAll('[data-wire-horse]'), function (el) {
      el.classList.toggle('is-picked', !!picked[el.getAttribute('data-wire-horse')]);
    });
    listeners.forEach(function (fn) { fn(); });
  }

  /* The site's own picks: the same endpoints and rules as the racecard. */
  function csrf() { return (document.cookie.match(/csrftoken=([^;]+)/) || [])[1] || ''; }
  function post(url, fields) {
    var body = new URLSearchParams(fields);
    body.append('csrfmiddlewaretoken', csrf());
    return fetch(url, {
      method: 'POST',
      credentials: 'same-origin',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        'X-Requested-With': 'XMLHttpRequest',
        'X-CSRFToken': csrf(),
      },
      body: body.toString(),
    }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (data) {
        if (r.ok && data.success !== false && !data.error) return data;
        if (data.confirm_url) { location.href = data.confirm_url; }
        if (r.status === 401) { signIn(); }
        /* The day's limit, said short: the site's own words are long for
           a message at the foot of a phone. */
        var err = new Error(data.code === 'daily_limit' && data.cap
          ? 'That’s your ' + data.cap + ' picks for the day. You can still swap the horse in a race you’ve picked.'
          : data.error || 'Your pick could not be saved. Please try again.');
        err.status = r.status;
        throw err;
      });
    });
  }
  function signIn(button) {
    var card = button && button.closest('[id]');
    var back = location.pathname + (card ? '#' + card.id : '');
    var login = root.getAttribute('data-login-url') || '/members/login/';
    location.href = login + (login.indexOf('?') < 0 ? '?' : '&') + 'next=' + encodeURIComponent(back);
  }

  /* One horse a race, as everywhere on the site: a pick in a race takes
     the place of the one before it. */
  function otherInRace(runner) {
    var race = raceOf[runner];
    return Object.keys(picked).filter(function (r) { return r !== runner && race && raceOf[r] === race; });
  }

  function set(runner, on) {
    if (mode !== 'cub') {
      if (on) {
        otherInRace(runner).forEach(function (r) { delete picked[r]; });
        picked[runner] = true;
      } else {
        delete picked[runner];
      }
      keep();
      render();
      return Promise.resolve(on);
    }
    var url = on ? root.getAttribute('data-vote-url') : root.getAttribute('data-withdraw-url');
    var fields = on ? { runner_id: runner } : { race_id: raceOf[runner], source: 'wire' };
    return post(url, fields).then(function () {
      if (on) {
        otherInRace(runner).forEach(function (r) { delete picked[r]; });
        picked[runner] = true;
      } else {
        delete picked[runner];
      }
      render();
      return on;
    });
  }

  function busy(runner, on) {
    buttons().forEach(function (b) { if (b.getAttribute('data-runner') === runner) b.disabled = on; });
  }

  /* Several at once (Sly's Fold): one after another, so the day's limit
     stops them where it is reached. A race the Cub has already picked in
     is left as it is. Resolves with the runners picked. */
  function pickMany(runners) {
    var done = [], skipped = 0;
    var todo = runners.filter(function (r) { return !picked[r]; });
    function next(i) {
      if (i >= todo.length) return Promise.resolve();
      var r = todo[i];
      if (otherInRace(r).length) { skipped++; return next(i + 1); }
      busy(r, true);
      return set(r, true).then(function () {
        busy(r, false);
        done.push(r);
        return next(i + 1);
      }, function (err) {
        busy(r, false);
        say(done.length ? done.length + ' picked. ' + err.message : err.message);
        throw err;
      });
    }
    return next(0).then(function () {
      if (skipped) say(skipped === 1 ? 'One race already has your pick, so it stays as it is.'
                                     : skipped + ' races already have your pick, so they stay as they are.');
      return done;
    }, function () { return done; });
  }

  /* The tallies' line before a first pick: the ask while a Pick is left,
     and once every race here is off, that there is nothing left to pick. */
  function prompt() {
    var now = Date.now();
    var open = buttons().some(function (b) { return !(Date.parse(b.getAttribute('data-off') || '') <= now); });
    return open ? 'Make your picks: press Pick on any horse below'
                : 'Every race here is off, so there are no picks left to make';
  }

  function isOpen(runner) {
    return buttons().some(function (b) { return b.getAttribute('data-runner') === runner; });
  }

  /* A pick, rewarded: gold thrown from the button, a halo off the card,
     a pulse on each tally, and a tap on phones that can. */
  function celebrate(card, button, pulses) {
    if (!motionOK || !button || !button.animate) return;
    if (navigator.vibrate) navigator.vibrate(12);
    var r = button.getBoundingClientRect();
    var cx = r.left + r.width / 2, cy = r.top + r.height / 2;
    for (var i = 0; i < 14; i++) {
      var spark = document.createElement('span');
      spark.className = 'wire-spark';
      spark.style.left = cx + 'px';
      spark.style.top = cy + 'px';
      document.body.appendChild(spark);
      var a = (i / 14) * Math.PI * 2 + Math.random() * 0.4;
      var d = 36 + Math.random() * 48;
      spark.animate([
        { transform: 'translate(-50%, -50%) scale(1)', opacity: 1 },
        { transform: 'translate(calc(-50% + ' + (Math.cos(a) * d).toFixed(1) + 'px), calc(-50% + ' + (Math.sin(a) * d).toFixed(1) + 'px)) scale(0.2)', opacity: 0 }
      ], { duration: 650 + Math.random() * 250, easing: EASE }).onfinish = (function (s) {
        return function () { s.remove(); };
      })(spark);
    }
    button.animate([{ scale: 1 }, { scale: 1.08 }, { scale: 1 }],
      { duration: 420, easing: 'cubic-bezier(0.3, 1.5, 0.5, 1)' });
    if (card && card.animate) {
      var gold = getComputedStyle(root).getPropertyValue('--wire-gold').trim() || 'gold';
      card.animate([
        { boxShadow: '0 0 0 3px ' + gold + ', 0 0 0 3px color-mix(in srgb, ' + gold + ' 60%, transparent)' },
        { boxShadow: '0 0 0 3px ' + gold + ', 0 0 0 24px color-mix(in srgb, ' + gold + ' 0%, transparent)' }
      ], { duration: 900, easing: 'ease-out' });
    }
    (pulses || []).forEach(function (el) {
      if (el && el.animate) el.animate([{ scale: 1 }, { scale: 1.07 }, { scale: 1 }], { duration: 420, easing: EASE });
    });
  }

  /* Floodlights up: each element lights (.is-lit) once, as it comes into
     view, where motion is welcome. rootClass on <html> lets the CSS hold
     them dark until then. What is already on screen is lit before the
     dusk is set, so nothing the reader can see starts dark. */
  function light(els, opts) {
    if (!motionOK || !('IntersectionObserver' in window)) return;
    var vh = window.innerHeight, now = [];
    els = els.filter(function (el) {
      if (!el) return false;
      var r = el.getBoundingClientRect();
      if (r.bottom > 0 && r.top < vh) { el.classList.add('is-lit'); now.push(el); return false; }
      return true;
    });
    document.documentElement.classList.add(opts.rootClass);
    if (opts.onLit) now.forEach(opts.onLit);
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (!entry.isIntersecting) return;
        entry.target.classList.add('is-lit');
        io.unobserve(entry.target);
        if (opts.onLit) opts.onLit(entry.target);
      });
    }, { threshold: opts.threshold });
    els.forEach(function (el) { io.observe(el); });
  }

  /* On a mouse, a card is a window: it tilts toward the pointer, its
     photograph shifts behind it and a warm light follows the cursor,
     through --<prefix>-rx, -ry, -px, -py, -glint, -gx, -gy. Each eases
     to where the pointer wants it (critically damped, about 0.4s to
     settle), so it never jumps. headOf(el) is the photograph's height. */
  function tilt(el, prefix, headOf) {
    if (!motionOK || !(window.matchMedia && matchMedia('(hover: hover) and (pointer: fine)').matches)) return;
    var now = { rx: 0, ry: 0, px: 0, py: 0, glint: 0 };
    var want = { rx: 0, ry: 0, px: 0, py: 0, glint: 0 };
    var gx = 50, gy = 50, frame = 0, last = 0, p = '--' + prefix + '-';
    function step(t) {
      var dt = last ? Math.min((t - last) / 1000, 0.05) : 1 / 60;
      last = t;
      var k = 1 - Math.exp(-dt / 0.11), settling = false;
      for (var axis in want) {
        now[axis] += (want[axis] - now[axis]) * k;
        if (Math.abs(want[axis] - now[axis]) > 0.002) settling = true;
      }
      var s = el.style;
      s.setProperty(p + 'rx', now.rx.toFixed(3) + 'deg');
      s.setProperty(p + 'ry', now.ry.toFixed(3) + 'deg');
      s.setProperty(p + 'px', now.px.toFixed(4));
      s.setProperty(p + 'py', now.py.toFixed(4));
      s.setProperty(p + 'glint', now.glint.toFixed(3));
      s.setProperty(p + 'gx', gx.toFixed(1) + '%');
      s.setProperty(p + 'gy', gy.toFixed(1) + '%');
      frame = settling ? requestAnimationFrame(step) : 0;
      if (!frame) last = 0;
    }
    function go() { if (!frame) frame = requestAnimationFrame(step); }
    el.addEventListener('pointermove', function (e) {
      if (e.pointerType !== 'mouse') return;
      var r = el.getBoundingClientRect();
      var nx = (e.clientX - r.left) / r.width - 0.5;
      var ny = (e.clientY - r.top) / r.height - 0.5;
      want.ry = nx * 6;
      want.rx = -ny * 4;
      want.px = nx;
      want.py = ny;
      want.glint = 1;
      gx = (nx + 0.5) * 100;
      gy = ((e.clientY - r.top) / headOf(el, r)) * 100;
      go();
    });
    el.addEventListener('pointerleave', function () {
      want.rx = want.ry = want.px = want.py = want.glint = 0;
      go();
    });
  }

  /* A horse's name, from whatever shows it. */
  function horseName(runner) {
    var el = root.querySelector('[data-wire-horse="' + runner + '"] :is(.wire-htw-stop__name, .wire-tr-row__name, .wire-tr-hero__name)');
    if (!el) return '';
    el = el.querySelector('a') || el;
    return (el.firstChild ? el.firstChild.textContent : el.textContent).trim();
  }

  /* Your next race: the soonest of your picks still to run, or off in the
     last ten minutes, by its button's data-off against the reader's clock.
     Each page puts the line (an <a>, to the horse's card) by its tally. */
  var AFTER_OFF = 10 * 60000;
  function offOf(runner) {
    var b = root.querySelector('button[data-wire-pick][data-runner="' + runner + '"]');
    return b ? Date.parse(b.getAttribute('data-off') || '') : NaN;
  }
  function nextPick(now) {
    var best = null;
    Object.keys(picked).forEach(function (r) {
      var off = offOf(r);
      if (!(off > now - AFTER_OFF)) return;
      if (!best || off < best.off) best = { runner: r, off: off };
    });
    return best;
  }
  function until(off, now) {
    var m = Math.round((off - now) / 60000);
    if (m > 12 * 60) {
      return 'off ' + new Date(off).toLocaleString('en-GB', {
        weekday: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/London' }).replace(',', '');
    }
    var h = Math.floor(m / 60);
    return m < 1 ? 'off any moment' : 'off in ' + (h ? h + 'h ' : '') + (m % 60) + 'm';
  }
  function watchNext(el) {
    var label = document.createElement('b'), text = document.createElement('span');
    el.appendChild(label);
    el.appendChild(document.createTextNode(' '));
    el.appendChild(text);
    function draw() {
      var now = Date.now(), n = nextPick(now);
      el.hidden = !n;
      if (!n) return;
      var off = n.off <= now, name = horseName(n.runner);
      var b = root.querySelector('button[data-wire-pick][data-runner="' + n.runner + '"]');
      var card = b && b.closest('[id]');
      el.classList.toggle('is-off', off);
      if (card) el.href = '#' + card.id;
      label.textContent = off ? 'Off now' : 'Your next';
      text.textContent = off ? name + ' — good luck' : name + ' · ' + until(n.off, now);
    }
    draw();
    listeners.push(draw);
    setInterval(draw, 30000);
  }

  /* Back to a result: said once, the first time the page shows that one
     of your picks has won or placed. Every result seen is kept, per page,
     so it is not said again. */
  function welcome() {
    var seenKey = 'wire-picks-seen:' + location.pathname, seen = {}, said = [];
    try { seen = JSON.parse(localStorage.getItem(seenKey)) || {}; } catch (e) {}
    Object.keys(picked).forEach(function (r) {
      if (seen[r]) return;
      var box = '[data-wire-horse="' + r + '"] ';
      var res = root.querySelector(box + '.wire-tr-result--won, ' + box + '.wire-tr-result--placed');
      if (res) {
        var won = res.classList.contains('wire-tr-result--won');
        var text = res.textContent.trim();
        said.push(horseName(r) + (won ? ' won' : /^\d/.test(text) ? ' came ' + text : ' placed'));
      }
      if (res || root.querySelector(box + '.wire-tr-result--lost')) seen[r] = true;
    });
    try { localStorage.setItem(seenKey, JSON.stringify(seen)); } catch (e) { /* private mode */ }
    if (said.length) {
      setTimeout(function () {
        say((said.length === 1 ? 'Your pick ' : 'Your picks: ') + said.join(', ') + '!');
      }, 600);
    }
  }

  /* A press on Pick. */
  root.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('button[data-wire-pick]');
    if (!b || b.disabled) return;
    e.preventDefault();
    if (mode === 'cub' && root.getAttribute('data-signed-in') !== '1') { signIn(b); return; }
    var runner = b.getAttribute('data-runner');
    var on = !picked[runner];
    busy(runner, true);
    set(runner, on).then(function () {
      busy(runner, false);
      if (on) root.dispatchEvent(new CustomEvent('wirepicks:picked', { detail: { runner: runner, button: b } }));
    }, function (err) {
      busy(runner, false);
      say(err.message);
    });
  });

  window.WirePicks = {
    root: root,
    motionOK: motionOK,
    isPicked: function (runner) { return !!picked[runner]; },
    isOpen: isOpen,
    prompt: prompt,
    hasRacePick: function (runner) { return otherInRace(runner).length > 0; },
    pickMany: pickMany,
    onChange: function (fn) { listeners.push(fn); },
    render: render,
    celebrate: celebrate,
    light: light,
    tilt: tilt,
    say: say,
    watchNext: watchNext,
  };
  render();
  welcome();
})();
