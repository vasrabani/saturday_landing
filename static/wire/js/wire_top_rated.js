/* wire_top_rated.js — Top Rated's Signal Board, made a game.
   Loaded after wire_picks.js, which makes the picks.

   Identical in saturday_landing (static/wire/js/) and Django
   (news/static/news/wire/js/).

   - Under the board's scoreboard: the tally, a slot per horse (gold once
     picked, each a way to its card) and Sly's Fold (every horse two
     signals or more agree on) in one press.
   - The board read strongest first or by race time.
   - A floating tally, once something is picked and neither the board's
     own tally nor the Top Signal is in sight, leading back to the board.
   - The tallies count the horses picked here ("2 of these 8"), not the
     day's picks, which the header keeps; under the board's, your next
     race and how long to its off.
   - Motion where it is welcome: the Top Signal and the board light as
     they come into view, the scoreboard counts up, and with a mouse the
     Top Signal tilts toward the pointer. */
(function () {
  var body = document.querySelector('.wire-art__body');
  if (!body || !body.querySelector('.wire-tr-hero')) return;
  var picks = window.WirePicks;
  var art = body.closest('.wire-art') || document.body;

  var hero = body.querySelector('.wire-tr-hero__card');
  var panel = body.querySelector('.wire-tr-panel');
  var list = body.querySelector('.wire-tr-board');
  var board = [].slice.call(body.querySelectorAll('.wire-tr-board > .wire-tr-row:not(.wire-tr-row--head)'));
  var runnerOf = function (el) { return el.getAttribute('data-wire-horse') || ''; };
  var nameOf = function (row) {
    var a = row.querySelector('.wire-tr-row__name a, .wire-tr-row__name');
    return a ? a.firstChild.textContent.trim() : '';
  };

  /* Each horse on the board: its place in the order, its race time, and
     whether it is in Sly's Fold (two signals or more). */
  board.forEach(function (row, i) {
    row.trOrder = i;
    var t = (row.querySelector('.wire-tr-row__sub') || row).textContent.match(/(\d{1,2}):(\d{2})/);
    row.trTime = t ? t[1] * 60 + +t[2] : 1e4;
    row.trFold = row.querySelectorAll('.wire-tr-pips .is-on').length >= 2;
    row.style.setProperty('--tr-i', i);
  });

  /* The board read strongest first or in time order; the cards glide to
     their new places where motion is welcome. */
  if (list) {
    var bar = document.createElement('div');
    bar.className = 'wire-tr-sort';
    bar.innerHTML = '<div class="wire-tr-sort__seg" role="group" aria-label="Order of the board">' +
      '<button type="button" data-sort="rank" aria-pressed="true">Strongest first</button>' +
      '<button type="button" data-sort="time" aria-pressed="false">By race time</button></div>' +
      '<span class="wire-tr-sort__count">' + board.length + ' horses</span>';
    list.before(bar);
    bar.addEventListener('click', function (e) {
      var b = e.target.closest('button[data-sort]');
      if (!b || b.getAttribute('aria-pressed') === 'true') return;
      [].forEach.call(bar.querySelectorAll('button[data-sort]'), function (x) {
        x.setAttribute('aria-pressed', x === b ? 'true' : 'false');
      });
      var byTime = b.getAttribute('data-sort') === 'time';
      var before = board.map(function (row) { return row.getBoundingClientRect().top; });
      board.slice().sort(function (p, q) {
        return byTime ? (p.trTime - q.trTime || p.trOrder - q.trOrder) : p.trOrder - q.trOrder;
      }).forEach(function (row) { list.appendChild(row); });
      if (!picks || !picks.motionOK || !list.animate) return;
      board.forEach(function (row, i) {
        var dy = before[i] - row.getBoundingClientRect().top;
        if (dy) row.animate([{ transform: 'translateY(' + dy + 'px)' }, { transform: 'none' }],
          { duration: 520, easing: 'cubic-bezier(0.2, 0.7, 0.2, 1)' });
      });
    });
  }

  if (picks && board.length) {
    var fold = board.filter(function (row) { return row.trFold && picks.isOpen(runnerOf(row)); });

    var picksBox = document.createElement('div');
    picksBox.className = 'wire-tr-panel__picks';
    var tally = document.createElement('p');
    tally.className = 'wire-tr-panel__tally';
    tally.setAttribute('aria-live', 'polite');
    var slots = document.createElement('ol');
    slots.className = 'wire-tr-slots';
    slots.setAttribute('aria-label', 'Your picks on the board');
    board.forEach(function (row, i) {
      var li = document.createElement('li'), a = document.createElement('a');
      a.href = '#' + row.id;
      a.textContent = i + 1;
      li.appendChild(a);
      slots.appendChild(li);
      row.trSlot = a;
    });
    picksBox.appendChild(tally);
    /* Under the tally, your next race and how long to its off. */
    var next = document.createElement('a');
    next.className = 'wire-picks-next';
    picksBox.appendChild(next);
    picks.watchNext(next);
    picksBox.appendChild(slots);
    var foldButton = null;
    if (fold.length) {
      foldButton = document.createElement('button');
      foldButton.type = 'button';
      foldButton.className = 'wire-tr-fold';
      foldButton.addEventListener('click', function () {
        foldButton.disabled = true;
        picks.pickMany(fold.map(runnerOf)).then(function (done) {
          render();
          done.forEach(function (runner, i) {
            var row = body.querySelector('.wire-tr-row[data-wire-horse="' + runner + '"]');
            setTimeout(function () { picks.celebrate(row, foldButton, [tally, dock]); }, i * 180);
          });
        });
      });
      picksBox.appendChild(foldButton);
      /* Why a Fold horse was left out: its race already holds a pick. */
      var foldNote = document.createElement('p');
      foldNote.className = 'wire-tr-fold__note';
      foldNote.hidden = true;
      picksBox.appendChild(foldNote);
    }
    var scoreboard = panel && panel.querySelector('.wire-tally');
    if (scoreboard) scoreboard.after(picksBox);
    else if (list) list.before(picksBox);

    var dock = document.createElement('a');
    dock.className = 'wire-tr-dock';
    dock.href = '#' + (panel && panel.id ? panel.id : 'tr-signal-board');
    dock.innerHTML = '<b>0</b><span>picked here</span>';
    art.appendChild(dock);
    var count = 0, boardInView = false, heroInView = false;
    var showDock = function () { dock.classList.toggle('is-on', count > 0 && !boardInView && !heroInView); };
    if ('IntersectionObserver' in window) {
      /* The margin below lets it step aside before the slots reach it. */
      new IntersectionObserver(function (entries) {
        boardInView = entries[0].isIntersecting;
        showDock();
      }, { rootMargin: '0px 0px 120px 0px' }).observe(picksBox);
      /* Nor over the Top Signal, which has its own Pick. */
      if (hero) new IntersectionObserver(function (entries) {
        heroInView = entries[0].isIntersecting;
        showDock();
      }).observe(hero);
    }

    var render = function () {
      count = 0;
      board.forEach(function (row) {
        var on = picks.isPicked(runnerOf(row));
        if (on) count++;
        row.trSlot.classList.toggle('is-picked', on);
        row.trSlot.setAttribute('aria-label', (row.trOrder + 1) + ', ' + nameOf(row) + (on ? ', picked' : ''));
      });
      tally.textContent = count
        ? count + ' of these ' + board.length + ' horses picked'
        : 'Make your picks: press Pick on any horse below';
      if (foldButton) {
        /* Left to pick; and held: not picked, but its race already holds
           another pick of the Cub's, so the Fold leaves it be and says so. */
        var left = [], held = [];
        fold.forEach(function (row) {
          var r = runnerOf(row);
          if (picks.isPicked(r)) return;
          (picks.hasRacePick(r) ? held : left).push(row);
        });
        foldButton.disabled = !left.length;
        foldButton.textContent = left.length
          ? (left.length + held.length < fold.length ? 'Pick the rest of Sly’s Fold (' : 'Pick Sly’s Fold (') + left.length + ')'
          : held.length ? 'Sly’s Fold: ' + (fold.length - held.length) + ' of ' + fold.length + ' picked'
          : 'Sly’s Fold is in your picks';
        var heldNames = held.map(nameOf);
        foldNote.hidden = !held.length;
        foldNote.textContent = !held.length ? ''
          : 'You already have a pick in ' + (held.length === 1
            ? heldNames[0] + '’s race'
            : 'the races of ' + heldNames.slice(0, -1).join(', ') + ' and ' + heldNames[held.length - 1]) + '.';
      }
      dock.firstChild.textContent = count;
      dock.setAttribute('aria-label', count + ' of these ' + board.length + ' horses picked. Go to the Signal Board');
      showDock();
    };
    picks.onChange(render);
    render();

    picks.root.addEventListener('wirepicks:picked', function (e) {
      var card = e.detail.button.closest('.wire-tr-row, .wire-tr-hero__card');
      picks.celebrate(card, e.detail.button, [tally, dock]);
    });
  }

  if (!picks) return;

  /* The scoreboard's figures count up as the board comes into view. */
  function countUp(scope) {
    scope.querySelectorAll('.wire-tally dd').forEach(function (dd) {
      var text = dd.textContent.trim(), end = parseInt(text, 10), t0 = 0;
      if (!(end > 0) || String(end) !== text) return;
      function tick(t) {
        if (!t0) t0 = t;
        var p = Math.min((t - t0) / 900, 1);
        dd.textContent = Math.round(end * (1 - Math.pow(1 - p, 3)));
        if (p < 1) requestAnimationFrame(tick);
      }
      dd.textContent = '0';
      requestAnimationFrame(tick);
    });
  }
  picks.light([hero, panel], {
    rootClass: 'tr-motion',
    threshold: 0.12,
    onLit: function (el) { if (el === panel) countUp(panel); },
  });

  var quote = hero && hero.querySelector('.wire-tr-hero__quote');
  if (hero && quote) picks.tilt(hero, 'tr', function () { return quote.offsetTop - 20; });
})();
