/* wire_watchlist.js — Horses to Watch: "Your afternoon" and its cards.
   Loaded after wire_picks.js, which makes the picks.

   Identical in saturday_landing (static/wire/js/) and Django
   (news/static/news/wire/js/).

   - A stop in "Your afternoon", or an address ending #pick-N, opens that
     card's full case.
   - The tally under "Your afternoon": how many of the five are picked
     ("1 of these 5"; the day's picks are the header's), and under it
     your next race and how long to its off.
   - Motion where it is welcome: the cards light as they come into view
     and, with a mouse, tilt toward the pointer. */
(function () {
  var order = document.querySelector('.wire-htw-order');
  if (!order) return;

  function openCase(id) {
    var card = document.getElementById(id);
    var more = card && card.querySelector('.wire-pick__more');
    if (more) more.open = true;
  }
  document.addEventListener('click', function (e) {
    var a = e.target.closest && e.target.closest('.wire-htw-stop a[href^="#pick-"]');
    if (a) openCase(a.getAttribute('href').slice(1));
  });
  if (location.hash) openCase(location.hash.slice(1));

  var picks = window.WirePicks;
  var cards = [].slice.call(document.querySelectorAll('.wire-htw-order ~ .wire-art__body .wire-pick'));
  if (!picks || !cards.length) return;

  /* The tally sits under "So far" (made here before the first race is run). */
  var score = order.querySelector('.wire-htw-order__score');
  if (!score) {
    score = document.createElement('p');
    score.className = 'wire-htw-order__score';
    order.appendChild(score);
  }
  var tally = document.createElement('span');
  tally.className = 'wire-htw-order__picks';
  tally.setAttribute('aria-live', 'polite');
  score.appendChild(tally);
  /* Under it, your next race and how long to its off. */
  var next = document.createElement('a');
  next.className = 'wire-picks-next';
  score.appendChild(next);
  picks.watchNext(next);

  function render() {
    var n = cards.filter(function (card) { return picks.isPicked(card.getAttribute('data-wire-horse')); }).length;
    tally.textContent = n
      ? n + ' of these ' + cards.length + ' horses picked'
      : 'Make your picks: press Pick on any horse below';
  }
  picks.onChange(render);
  render();

  picks.root.addEventListener('wirepicks:picked', function (e) {
    picks.celebrate(e.detail.button.closest('.wire-pick'), e.detail.button, [tally]);
  });

  picks.light(cards, { rootClass: 'htw-motion', threshold: 0.2 });
  cards.forEach(function (card) {
    picks.tilt(card, 'htw', function (el, r) {
      var lead = el.querySelector('.wire-pick__lead');
      return lead ? lead.offsetTop - 20 : r.height / 2;
    });
  });
})();
