/**
 * DEN command palette — '/'-triggered autocomplete over the free
 * command registry served in the `denPaletteData` JSON script tag.
 *
 * Owns: opening / closing the popover, filtering as the user types,
 * keyboard nav (arrows + enter + escape), and inserting the chosen
 * command's example into the composer with any `<placeholder>` text
 * selected so the user can just start typing to replace it.
 *
 * Nothing here talks to the server. All commands are already listed
 * in COMMANDS (services/palette.py) — this is pure UX layered on top
 * of what the intent-router / horse-lookup / odds-calc already do.
 */
(function () {
  'use strict';

  var input = document.getElementById('denInput');
  var palette = document.getElementById('denPalette');
  var dataEl = document.getElementById('denPaletteData');
  if (!input || !palette || !dataEl) return;

  var COMMANDS = [];
  try {
    COMMANDS = JSON.parse(dataEl.textContent || '[]');
  } catch (err) {
    return; // Malformed registry - fail silent, composer still works.
  }
  if (!Array.isArray(COMMANDS) || !COMMANDS.length) return;

  var listEl = palette.querySelector('[data-palette-list]');
  var emptyEl = palette.querySelector('[data-palette-empty]');
  if (!listEl || !emptyEl) return;

  var visibleCommands = [];   // filtered subset shown right now
  var activeIndex = 0;

  // ── Rendering ───────────────────────────────────────────
  function renderList(query) {
    var filtered = filterCommands(query);
    visibleCommands = filtered;
    activeIndex = 0;

    if (!filtered.length) {
      listEl.innerHTML = '';
      emptyEl.hidden = false;
      return;
    }
    emptyEl.hidden = true;

    // Group by category, preserving first-appearance order.
    var byCategory = new Map();
    filtered.forEach(function (cmd) {
      if (!byCategory.has(cmd.category)) byCategory.set(cmd.category, []);
      byCategory.get(cmd.category).push(cmd);
    });

    var html = '';
    var flatIdx = 0;
    byCategory.forEach(function (cmds, category) {
      html += '<div class="den__palette-cat">' + esc(category) + '</div>';
      cmds.forEach(function (cmd) {
        // DEN-TIER-3 · `locked` is resolved server-side in
        // commands_as_json_list. The browser is not a place to keep an
        // entitlement rule, and reading a server-computed flag means
        // the palette cannot disagree with what the server will do.
        //
        // A locked row stays visible and searchable on purpose. Hiding
        // gated commands would make the paid tier invisible to exactly
        // the people deciding whether to pay for it — the padlock IS
        // the upgrade prompt.
        var locked = cmd.locked === true;
        var costClass = cmd.cost === 'free'
          ? 'den__palette-cost--free'
          : 'den__palette-cost--paid';
        var costLabel = cmd.cost === 'free' ? '£0' : '1/3';
        // "What does this spend?" is the wrong question to answer on a
        // row you cannot run at all.
        if (locked) {
          costClass = 'den__palette-cost--locked';
          costLabel = 'Cub';
        }
        html +=
          '<button type="button" class="den__palette-row' +
          (locked ? ' den__palette-row--locked' : '') + '" ' +
          'role="option" data-palette-idx="' + flatIdx + '" ' +
          (locked ? 'data-locked="1" ' : '') +
          'data-example="' + esc(cmd.example) + '">' +
          '<div class="den__palette-row-main">' +
            '<span class="den__palette-label">' + esc(cmd.label) +
            (locked
              ? '<span class="den__palette-lock" role="img" ' +
                'aria-label="Subscribers only">🔒</span>'
              : '') +
            '</span>' +
            '<span class="den__palette-hint-text">' + esc(cmd.hint) + '</span>' +
          '</div>' +
          '<span class="den__palette-cost ' + costClass + '">' +
            costLabel +
          '</span>' +
          '</button>';
        flatIdx++;
      });
    });
    listEl.innerHTML = html;
    highlightActive();
  }

  function filterCommands(query) {
    if (!query) return COMMANDS.slice();
    var q = query.toLowerCase();
    return COMMANDS.filter(function (cmd) {
      // Match against label + hint + keywords + example, so `/quota`
      // or `/percent` still finds the right row even when the label
      // doesn't literally contain the word.
      if (cmd.label.toLowerCase().indexOf(q) !== -1) return true;
      if (cmd.hint.toLowerCase().indexOf(q) !== -1) return true;
      if (cmd.example.toLowerCase().indexOf(q) !== -1) return true;
      if (Array.isArray(cmd.keywords)) {
        for (var i = 0; i < cmd.keywords.length; i++) {
          if (cmd.keywords[i].toLowerCase().indexOf(q) !== -1) return true;
        }
      }
      return false;
    });
  }

  function highlightActive() {
    var rows = listEl.querySelectorAll('.den__palette-row');
    rows.forEach(function (row, i) {
      if (i === activeIndex) {
        row.classList.add('den__palette-row--active');
        row.setAttribute('aria-selected', 'true');
        // Scroll into view only when moving with keys — avoids
        // jumping the popover on every hover.
        row.scrollIntoView({block: 'nearest'});
      } else {
        row.classList.remove('den__palette-row--active');
        row.setAttribute('aria-selected', 'false');
      }
    });
  }

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#x27;');
  }

  // ── Open / close ────────────────────────────────────────
  function open() {
    palette.hidden = false;
    input.setAttribute('aria-expanded', 'true');
    logEvent('palette.open', {trigger: 'slash'});
  }
  function close() {
    palette.hidden = true;
    input.setAttribute('aria-expanded', 'false');
  }
  function isOpen() {
    return !palette.hidden;
  }

  // ── Telemetry (Slice 4) ─────────────────────────────────
  // Fire-and-forget POST to /den/api/event/ so we can see which
  // commands actually get used.
  //
  // DEN-EVENT-CSRF · sendBeacon used to win this branch, and it
  // cannot set an X-CSRFToken header — URL and body only. Result:
  // every palette.open / palette.select was answered 403 and the
  // DenEvent table stayed empty while looking perfectly healthy in
  // code review. keepalive gives the same survives-a-nav guarantee
  // and carries headers. See the matching note in den.js.
  var eventUrl = document.getElementById('denApp')
    ? document.getElementById('denApp').dataset.eventUrl : '';
  function logEvent(type, payload) {
    if (!eventUrl) return;
    var body = JSON.stringify({type: type, payload: payload || {}});
    fetch(eventUrl, {
      method: 'POST',
      headers: {'Content-Type': 'application/json',
                'X-CSRFToken': csrfToken()},
      body: body,
      keepalive: true,
    }).catch(function () {});
  }
  function csrfToken() {
    var m = document.cookie.match(/(?:^|;\s*)csrftoken=([^;]+)/);
    return m ? decodeURIComponent(m[1]) : '';
  }

  // ── Selection ───────────────────────────────────────────
  function insert(cmd) {
    logEvent('palette.select', {
      label:    cmd.label,
      cost:     cmd.cost,
      category: cmd.category,
    });

    // DEN-TIER-3 · Selecting a locked command shows the upgrade prompt
    // instead of loading the composer with something the server will
    // 403. Inserting it would be a worse experience than the padlock:
    // the Cub types, sends, waits, and only then learns they cannot use
    // it — and on a stream that costs a round trip to say no.
    //
    // The event above fires either way. A locked selection is a strong
    // intent signal and the most useful thing this telemetry can tell
    // us: which paid command a free Cub reached for.
    if (cmd.locked === true) {
      close();
      if (typeof window.denShowUpgradePrompt === 'function') {
        window.denShowUpgradePrompt({
          command: cmd.example.split(' ')[0],
          label:   cmd.label,
        });
      }
      return;
    }
    // Replace the composer's contents with the command's example.
    // If the example contains a `<placeholder>`, position the caret
    // so the placeholder is selected — user can just start typing.
    var text = cmd.example;
    input.value = text;

    var placeholderMatch = /<([^<>]+)>/.exec(text);
    if (placeholderMatch) {
      var start = placeholderMatch.index;
      var end = start + placeholderMatch[0].length;
      input.focus();
      input.setSelectionRange(start, end);
    } else {
      input.focus();
      input.setSelectionRange(text.length, text.length);
    }
    close();

    // Trigger the composer's auto-resize / input listeners so any
    // sibling code (send-button-enabled state etc) sees the change.
    input.dispatchEvent(new Event('input', {bubbles: true}));
  }

  function selectActive() {
    var cmd = visibleCommands[activeIndex];
    if (cmd) insert(cmd);
  }

  // ── Input listener — the only opening trigger ───────────
  input.addEventListener('input', function () {
    var val = input.value || '';
    if (val.charAt(0) !== '/') {
      if (isOpen()) close();
      return;
    }
    // Everything after the '/' is the filter query.
    renderList(val.slice(1).trim());
    if (!isOpen()) open();
  });

  // ── Keyboard nav inside the palette ─────────────────────
  input.addEventListener('keydown', function (evt) {
    if (!isOpen()) return;
    if (evt.key === 'ArrowDown') {
      evt.preventDefault();
      if (activeIndex < visibleCommands.length - 1) activeIndex++;
      highlightActive();
    } else if (evt.key === 'ArrowUp') {
      evt.preventDefault();
      if (activeIndex > 0) activeIndex--;
      highlightActive();
    } else if (evt.key === 'Enter') {
      // If nothing filtered, let the form submit normally (user
      // may have typed a real question that starts with '/').
      if (!visibleCommands.length) return;
      evt.preventDefault();
      selectActive();
    } else if (evt.key === 'Escape') {
      evt.preventDefault();
      close();
    } else if (evt.key === 'Tab' && !evt.shiftKey) {
      // Tab autocompletes the top hit — same convention as the
      // shell / VS Code palette.
      if (visibleCommands.length) {
        evt.preventDefault();
        insert(visibleCommands[0]);
      }
    }
  });

  // ── Mouse / touch selection ─────────────────────────────
  listEl.addEventListener('click', function (evt) {
    var row = evt.target.closest('.den__palette-row');
    if (!row) return;
    var idx = Number(row.dataset.paletteIdx);
    if (Number.isInteger(idx) && visibleCommands[idx]) {
      insert(visibleCommands[idx]);
    }
  });

  // Hover updates active row so the highlight always matches the
  // pointer — feels less janky than sticky-selected-only styling.
  listEl.addEventListener('mousemove', function (evt) {
    var row = evt.target.closest('.den__palette-row');
    if (!row) return;
    var idx = Number(row.dataset.paletteIdx);
    if (Number.isInteger(idx) && idx !== activeIndex) {
      activeIndex = idx;
      highlightActive();
    }
  });

  // Click outside closes.
  document.addEventListener('click', function (evt) {
    if (!isOpen()) return;
    if (palette.contains(evt.target) || evt.target === input) return;
    close();
  });
})();
