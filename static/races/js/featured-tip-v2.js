/* Mr Fox's featured tip: the countdown, and the phone's pick bar. */
(function () {
  'use strict';
  var hero = document.querySelector('.ft2-hero');
  if (!hero) return;
  var out = document.querySelector('[data-ft-off]');
  var dock = document.querySelector('[data-ft-dock]');
  var off = Date.parse(hero.dataset.off || '');
  var open = !!dock;
  var timer;

  // Picks lock at the off, so a page left open must stop offering them.
  function lock() {
    open = false;
    if (dock) dock.classList.remove('is-on');
    document.querySelectorAll('[data-ft-pick]').forEach(function (el) { el.hidden = true; });
    if (out) out.textContent = 'Result to follow';
    clearInterval(timer);
  }
  function tick() {
    var mins = Math.ceil((off - Date.now()) / 60000);
    if (mins <= 0) return lock();
    // Further out than a day, the date the page was sent with says more.
    if (out && mins < 1440) out.textContent = 'Off in ' + (mins >= 60 ? Math.floor(mins / 60) + 'h ' : '') + mins % 60 + 'm';
  }
  if (out && off) { timer = setInterval(tick, 20000); tick(); }

  if (dock && 'IntersectionObserver' in window) {
    new IntersectionObserver(function (seen) {
      dock.classList.toggle('is-on', open && !seen[0].isIntersecting);
    }).observe(hero);
  }
})();
