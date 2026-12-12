(function () {
  'use strict';

  const app = document.getElementById('denApp');
  if (!app) return;

  const thread   = document.getElementById('denThread');
  const composer = document.getElementById('denComposer');
  const input    = document.getElementById('denInput');
  const sendBtn  = composer.querySelector('.den__send');

  // DEN-MOB-1 · The composer is a one-row textarea and Chrome will not
  // ellipsise a textarea placeholder, so at phone width the full line
  // was cut mid-word. Swap to the short form while the screen is narrow.
  (function fitPlaceholder() {
    const full = input.getAttribute('placeholder') || '';
    const short = input.dataset.placeholderShort || full;
    const narrow = window.matchMedia('(max-width: 560px)');
    function apply() { input.placeholder = narrow.matches ? short : full; }
    apply();
    if (narrow.addEventListener) narrow.addEventListener('change', apply);
  })();

  // On load, jump to the newest turn so a returning user isn't
  // dropped at the top of a long transcript and forced to scroll.
  // `auto` (no smooth easing) — instant on first paint feels like
  // the correct starting position, not an animation. Re-run on
  // window.load in case avatars / embeds shift layout after paint.
  // DEN-SHELL-1 · The thread is its own scroll region now (the
  // document does not scroll on this page at all), so scrolling it
  // directly beats scrollIntoView: no dependence on where an element
  // sits relative to the viewport, and no chance of nudging an
  // ancestor. Falls back to the document scroller if the shell CSS
  // has not applied for any reason, so this cannot strand a user at
  // the top of a long transcript.
  function scroller() {
    return (thread && thread.scrollHeight > thread.clientHeight)
      ? thread : document.documentElement;
  }

  // On load, jump to the newest turn so a returning user isn't
  // dropped at the top of a long transcript and forced to scroll.
  // Instant, not smooth — on first paint this is the correct starting
  // position, not an animation. Re-run on window.load in case avatars
  // or embeds shift layout after paint.
  function jumpToLatest() {
    if (!thread) return;
    // DEN-DAY-1 · Not on the welcome screen. There is no transcript
    // to catch up on when the thread is empty, and scrolling to the
    // bottom of the welcome block drops a first-time visitor BELOW
    // the title, the avatar and the free-tier explanation — measured
    // at 432px down an 893px block, with the heading at -304.
    // The top is the correct starting position there.
    if (thread.querySelector('.den__welcome')) return;
    const el = scroller();
    el.scrollTop = el.scrollHeight;
  }
  jumpToLatest();
  window.addEventListener('load', jumpToLatest);

  // DEN-SCROLL v19 · Stick-to-bottom convention. Standard chat UX:
  // during streaming we only auto-scroll if the user is ALREADY near
  // the bottom. If they scrolled up to re-read earlier context, don't
  // hijack their viewport with each incoming token.
  //
  // DEN-SHELL-1 · Measured against the thread's own scroll region.
  // The old version read document.documentElement.scrollHeight and
  // window.scrollY, which in the locked shell are constant — the
  // document never scrolls — so this returned true forever and the
  // "don't hijack the reader" half of the convention stopped working.
  // The threshold drops from 240px (the old floating-composer
  // footprint) to a plain 120px of slack.
  function isNearBottom() {
    const el = scroller();
    return (el.scrollHeight - el.clientHeight - el.scrollTop) < 120;
  }

  // DEN-SCROLL-FOLLOW · Keep the reader with the reply as it lands.
  //
  // The viewport did not follow. `appendTurn` scrolled the assistant
  // turn into view WHILE IT WAS STILL EMPTY — a pending node with one
  // line of "Fetching from Saturday…" — and then nothing scrolled
  // again once the content arrived. So a forty-row card was written
  // below the fold and the reader had to scroll to find out what they
  // had asked for.
  //
  // Two behaviours, because two things happen here:
  //
  //   · text arriving progressively (SSE tokens, the typewriter) —
  //     follow the BOTTOM, so the newest words stay on screen
  //   · a card arriving whole (reply_instant) — align its TOP, so the
  //     reader starts at the beginning of it rather than at its footer
  //
  // Both are gated on the reader not having scrolled away: if they
  // moved the view themselves mid-reply, following stops. That is
  // detected by comparing scrollTop against the value we last set —
  // any other value means a human did it.
  //: Breathing room above a revealed card, so its top edge is not
  //: flush against the viewport edge.
  const REVEAL_GAP = 12;
  let followTop = null;      // null = not following

  function beginFollow() {
    // Unconditional, deliberately.
    //
    // The first version gated this on isNearBottom(), which reads the
    // scroll position BEFORE the smooth scrollIntoView it was just
    // asked to perform has moved anything — so it decided the reader
    // was not following, and the reveal never ran at all. Measuring a
    // position you have already asked to change is the same
    // sequencing fault this whole block exists to fix.
    //
    // And the judgement is simple anyway: the reader has just asked
    // for something, so show it to them. The "don't hijack a reader
    // who scrolled away" rule still holds, because follow() stops the
    // moment it sees a scroll position it did not set itself.
    followTop = -1;
  }

  function follow() {
    if (followTop === null) return;
    const el = scroller();
    if (followTop >= 0 && Math.abs(el.scrollTop - followTop) > 2) {
      followTop = null;                 // the reader took over
      return;
    }
    el.scrollTop = el.scrollHeight;
    followTop = el.scrollTop;
  }

  // A card arrives whole, so there is nothing to follow — put its
  // first line where the eye starts. Only when the reader was already
  // at the bottom; if they had scrolled up to re-read, leave them.
  function revealReplyTop(node) {
    if (followTop === null || !node) return;
    followTop = null;
    // TWO frames, and scrollTop rather than scrollIntoView.
    //
    // On the frame `innerHTML` is assigned the card has no height in
    // the layout yet, so scrollIntoView measures a node of nearly
    // nothing and lands hundreds of pixels short — measured at 1283
    // where 1985 was needed, leaving 38px of a 635px card on screen.
    // That is the same near-miss this function exists to fix, so it
    // waits for layout and then computes the offset from the rects,
    // which does not care what the offsetParent is.
    requestAnimationFrame(function () {
      requestAnimationFrame(function () {
        const el = scroller();
        const delta = node.getBoundingClientRect().top
                    - el.getBoundingClientRect().top;
        const want = el.scrollTop + delta - REVEAL_GAP;
        el.scrollTop = Math.max(0, Math.min(want,
                                el.scrollHeight - el.clientHeight));
      });
    });
  }


  const askUrl       = app.dataset.askUrl;
  const askStreamUrl = app.dataset.askStreamUrl || '';
  const quickUrl     = app.dataset.quickUrl;
  const feedbackUrl  = app.dataset.feedbackUrl;

  // In-flight AbortController for the active stream. Held at
  // module scope so the Stop button (and a second submit) can
  // cancel it without threading a reference through every call.
  let activeAbortController = null;

  // Last user question — used by Retry on the most-recent turn
  // to re-run without the user re-typing.
  let lastUserQuestion = '';
  const raceId      = app.dataset.raceId
    ? parseInt(app.dataset.raceId, 10) : null;
  let conversationId = app.dataset.conversationId
    ? parseInt(app.dataset.conversationId, 10) : null;

  function csrf() {
    const el = composer.querySelector('input[name=csrfmiddlewaretoken]');
    return el ? el.value : '';
  }

  const prefersReducedMotion =
    window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const WORDS_PER_SECOND = 45;

  function tokenize(text) {
    // DEN-TYPEWRITER-1 · The leading \s* is load-bearing.
    //
    // This was /\S+\s*/g, which cannot match a text node that is
    // only whitespace and drops the leading whitespace of one that
    // starts with it. typewriterHTML blanks every text node before
    // re-typing it, so both cases ERASED the space: the gap between
    // two inline tags disappeared and words fused across element
    // boundaries — "Top SRHighest Saturday Rating",
    // "CONSENSUS4 SYSTEMS AGREE".
    //
    // Cards that space themselves with CSS gap were unaffected,
    // which is why this survived: it only shows on markup that
    // relies on whitespace between tags, the way HTML normally does.
    return text.match(/\s*\S+\s*/g) || [];
  }

  function typewriterHTML(container, htmlString) {
    container.innerHTML = htmlString;

    if (prefersReducedMotion || !htmlString) return Promise.resolve();

    const walker = document.createTreeWalker(
      container, NodeFilter.SHOW_TEXT, null);
    const jobs = [];
    let node;
    while ((node = walker.nextNode())) {
      if (!node.textContent) continue;
      const tokens = tokenize(node.textContent);
      // A whitespace-only node has nothing to type. Leave it exactly
      // as it is — blanking it deletes the space that separates the
      // two elements either side.
      if (!tokens.length) continue;
      jobs.push({ node: node, tokens: tokens });
      node.textContent = '';
    }

    const wordDelay = 1000 / WORDS_PER_SECOND;

    return new Promise(function (resolve) {
      let jobIdx = 0;
      let tokIdx = 0;
      let last = performance.now();

      function step(now) {
        if (jobIdx >= jobs.length) return resolve();
        const elapsed = now - last;
        if (elapsed < wordDelay) {
          requestAnimationFrame(step);
          return;
        }
        const stepsToTake = Math.max(1, Math.floor(elapsed / wordDelay));
        for (let i = 0; i < stepsToTake; i++) {
          if (jobIdx >= jobs.length) break;
          const job = jobs[jobIdx];
          if (tokIdx >= job.tokens.length) {
            jobIdx++;
            tokIdx = 0;
            continue;
          }
          job.node.textContent += job.tokens[tokIdx];
          tokIdx++;
        }
        follow();
        last = now;
        requestAnimationFrame(step);
      }
      requestAnimationFrame(step);
    });
  }

  // DEN-TIER-3 · The upgrade prompt, used from two places: a 403 from a
  // gated slash command, and a locked row selected in the palette.
  // One renderer so the two routes to the same refusal cannot drift
  // into looking like different products.
  //
  // Rendered as an assistant turn rather than a toast or a modal. It
  // belongs in the transcript: the Cub asked for something and this is
  // the answer, it stays scrolled back to, and it does not interrupt.
  function renderUpgradePrompt(turnNode, opts) {
    const o = opts || {};
    const inner = turnNode.querySelector('.den__turn-inner');
    const bodyEl = turnNode.querySelector('.den__turn-body');
    removeStatusLine(turnNode);
    turnNode.classList.remove('den__turn--pending');
    turnNode.classList.add('den__turn--upgrade');

    if (bodyEl) {
      bodyEl.textContent = o.detail || (
        (o.command ? o.command + ' is' : 'That command is')
        + ' part of the deep analysis toolkit.'
      );
    }
    if (!inner) return;

    const cta = document.createElement('a');
    cta.className = 'den__upgrade-cta';
    cta.href = o.url || '/subscription/';
    cta.textContent = 'See plans →';
    inner.appendChild(cta);

    // The free surface is large and stays free. Say so here rather than
    // letting a refusal read as "the DEN is paid now" — that misreading
    // costs more than the command did.
    const note = document.createElement('p');
    note.className = 'den__upgrade-note';
    note.textContent =
      'Everything marked £0 in the palette stays free — press / to browse.';
    inner.appendChild(note);
  }

  // Exposed for den_palette.js, which has no access to this closure.
  // Selecting a locked row builds the same prompt without a round trip.
  window.denShowUpgradePrompt = function (opts) {
    const node = appendTurn('assistant', '', {pending: true});
    renderUpgradePrompt(node, {
      command: (opts && opts.command) || '',
      detail:  (opts && opts.label)
        ? opts.label + ' is part of the deep analysis toolkit.'
        : '',
      url: '/subscription/',
    });
  };

  function renderSources(turnNode, sources) {
    if (!sources || !sources.length) return;
    const inner = turnNode.querySelector('.den__turn-inner');
    if (!inner) return;
    const strip = document.createElement('div');
    strip.className = 'den__sources';
    strip.setAttribute('aria-label', 'Sources');
    const label = document.createElement('span');
    label.className = 'den__sources-label';
    label.textContent = 'Sources';
    strip.appendChild(label);
    sources.forEach(function (s) {
      if (!s || !s.label) return;
      const el = s.url
        ? document.createElement('a')
        : document.createElement('span');
      el.className = s.url ? 'den__source' : 'den__source den__source--flat';
      if (s.url) el.href = s.url;
      el.textContent = s.label;
      strip.appendChild(el);
    });
    const bodyEl = inner.querySelector('.den__turn-body');
    if (bodyEl && bodyEl.nextSibling) {
      inner.insertBefore(strip, bodyEl.nextSibling);
    } else {
      inner.appendChild(strip);
    }
  }

  function updateQuota(quota) {
    if (!quota || typeof quota !== 'object') return;
    const meter = document.querySelector('[data-quota-meter]');
    if (meter) {
      ['ok', 'warn', 'critical'].forEach(function (t) {
        meter.classList.remove('den__meter--' + t);
      });
      if (quota.tone) meter.classList.add('den__meter--' + quota.tone);
      const usedEl = meter.querySelector('[data-quota-used]');
      const limEl  = meter.querySelector('[data-quota-limit]');
      const fillEl = meter.querySelector('[data-quota-fill]');
      const noteEl = meter.querySelector('[data-quota-note]');
      const bar    = meter.querySelector('.den__meter-bar');
      if (usedEl) usedEl.textContent = quota.used;
      if (limEl)  limEl.textContent  = quota.limit;
      if (fillEl) fillEl.style.width = (quota.pct || 0) + '%';
      if (bar) {
        bar.setAttribute('aria-valuenow', quota.used);
        bar.setAttribute('aria-valuemax', quota.limit);
      }
      if (noteEl) {
        if (quota.remaining <= 0) {
          noteEl.innerHTML = 'Daily quota reached &mdash; '
            + (quota.reset_label || 'resets 00:00 UK') + '.';
        } else if (quota.tone === 'warn') {
          noteEl.innerHTML = '<strong>' + quota.remaining
            + '</strong> left today &mdash; nearing your limit.';
        } else {
          noteEl.textContent = '';
        }
      }
    }
    const chip = document.querySelector('[data-quota-chip]');
    if (chip) {
      ['ok', 'warn', 'critical'].forEach(function (t) {
        chip.classList.remove('den__quota--' + t);
      });
      if (quota.tone) chip.classList.add('den__quota--' + quota.tone);
      const rem = chip.querySelector('[data-quota-remaining]');
      if (rem) rem.textContent = quota.remaining;
    }
    // Disable send at limit so users don't fire a request that will 429.
    if (quota.remaining <= 0) {
      sendBtn.disabled = true;
      sendBtn.dataset.quotaLocked = '1';
      sendBtn.title = 'Daily quota reached — ' + (quota.reset_label || '');
    } else {
      delete sendBtn.dataset.quotaLocked;
      sendBtn.title = '';
    }
  }

  function injectEmbeds(turnNode, embedsHtml) {
    if (!embedsHtml) return;
    const inner = turnNode.querySelector('.den__turn-inner');
    if (!inner) return;
    const holder = document.createElement('div');
    holder.innerHTML = embedsHtml;
    const strip = holder.firstElementChild;
    if (strip) inner.appendChild(strip);
  }

  // Slice 6 — cost badge (⚡ Instant / 🧠 Investigation) placed
  // just above the follow-up chips. Silently no-ops if the server
  // didn't include a badge (user turns, legacy done payloads
  // without the field, empty-model errors).
  function renderBadge(turnNode, badge) {
    if (!badge || !badge.kind) return;
    const inner = turnNode.querySelector('.den__turn-inner');
    if (!inner) return;
    // Guard against duplicate insertion — the horse-lookup / odds
    // paths call this on both the ask response and the stream done
    // event; only render once per turn.
    if (turnNode.querySelector('.den__badge')) return;
    const span = document.createElement('span');
    span.className = 'den__badge den__badge--' + badge.kind;
    const icon = document.createElement('span');
    icon.className = 'den__badge-icon';
    icon.setAttribute('aria-hidden', 'true');
    icon.textContent = badge.icon || '';
    const label = document.createElement('span');
    label.className = 'den__badge-label';
    label.textContent = badge.label || '';
    span.appendChild(icon);
    span.appendChild(label);
    inner.appendChild(span);
  }

  // DEN-LOCK-1 · `locked` is one bool per chip, sent only when the
  // visitor has no LLaMa allowance. A locked chip would be refused, so
  // it renders as a link to sign-up with a "Cubs" mark instead of
  // sending a question that answers "Join the Cubs".
  const upgradeUrl = app.dataset.upgradeUrl || '/members/register/';
  function renderFollowUps(turnNode, followUps, locked) {
    if (!followUps || !followUps.length) return;
    locked = locked || [];
    const inner = turnNode.querySelector('.den__turn-inner');
    if (!inner) return;
    const strip = document.createElement('div');
    strip.className = 'den__followups';
    strip.setAttribute('aria-label', 'Suggested follow-up questions');
    const label = document.createElement('span');
    label.className = 'den__followups-label';
    label.textContent = 'Try next';
    strip.appendChild(label);
    followUps.forEach(function (q, i) {
      if (!q) return;
      if (locked[i]) {
        const a = document.createElement('a');
        a.className = 'den__followup den__followup--locked';
        a.href = upgradeUrl;
        a.title = 'A question for LLaMa — free with a Cubs account';
        a.textContent = q;
        const tag = document.createElement('span');
        tag.className = 'den__followup-lock';
        tag.textContent = 'Cubs';
        a.appendChild(tag);
        strip.appendChild(a);
        return;
      }
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'den__followup';
      btn.dataset.prompt = q;
      btn.textContent = q;
      strip.appendChild(btn);
    });
    inner.appendChild(strip);
  }

  function typewriterText(container, text) {
    if (prefersReducedMotion || !text) {
      container.textContent = text || '';
      return Promise.resolve();
    }
    container.textContent = '';
    const tokens = tokenize(text);
    const wordDelay = 1000 / WORDS_PER_SECOND;

    return new Promise(function (resolve) {
      let tokIdx = 0;
      let last = performance.now();

      function step(now) {
        if (tokIdx >= tokens.length) return resolve();
        const elapsed = now - last;
        if (elapsed < wordDelay) {
          requestAnimationFrame(step);
          return;
        }
        const stepsToTake = Math.max(1, Math.floor(elapsed / wordDelay));
        for (let i = 0; i < stepsToTake && tokIdx < tokens.length; i++) {
          container.textContent += tokens[tokIdx];
          tokIdx++;
        }
        follow();
        last = now;
        requestAnimationFrame(step);
      }
      requestAnimationFrame(step);
    });
  }

  function appendTurn(role, text, opts) {
    const article = document.createElement('article');
    article.className = 'den__turn den__turn--' + role
      + (opts && opts.pending ? ' den__turn--pending' : '');

    if (role === 'assistant') {
      const avatar = document.createElement('img');
      avatar.className = 'den__turn-avatar';
      avatar.src   = app.dataset.llamaAvatar || '';
      avatar.alt   = 'LLaMa';
      avatar.width  = 32;
      avatar.height = 32;
      if (avatar.src) article.appendChild(avatar);
    }

    const inner = document.createElement('div');
    inner.className = 'den__turn-inner';
    const body = document.createElement('div');
    body.className = 'den__turn-body';
    body.textContent = text;
    inner.appendChild(body);
    article.appendChild(inner);

    thread.appendChild(article);
    // DEN-SCROLL v19 · User turns land at the BOTTOM so the pill sits
    // just above the composer where the user typed.
    //
    // DEN-SCROLL-FOLLOW · An assistant turn is EMPTY at this point —
    // it is the pending node, one line of "Fetching from Saturday…".
    // Aligning its top here scrolled a placeholder into view and then
    // nothing scrolled again when the reply arrived, so the reply was
    // written below the fold. The turn is brought to the bottom now
    // and follow() / revealReplyTop() place it once there is
    // something to place.
    //
    // DEN-SHELL-1 · scrollIntoView scrolls the nearest scrollable
    // ancestor, which is now .den__thread. The document is
    // overflow:hidden on this page, so it cannot scroll the page out
    // from under the shell the way it could before.
    article.scrollIntoView({behavior: 'smooth', block: 'end'});
    if (role === 'assistant') beginFollow();
    return article;
  }

  // ══════════════════════════════════════════════════════════
  // Streaming ask() — consumes the SSE stream at askStreamUrl.
  // Falls back to the blocking JSON endpoint (askUrl) if the
  // stream URL isn't wired up in the template. Frames are of
  // shape `data: <json>\n\n`; we accumulate the pending frame
  // in a buffer because a single fetch chunk can straddle
  // frame boundaries.
  // ══════════════════════════════════════════════════════════
  async function ask(question) {
    lastUserQuestion = question;
    appendTurn('user', question);
    const pendingNode = appendTurn('assistant', '', {pending: true});
    const bodyEl   = pendingNode.querySelector('.den__turn-body');
    const statusEl = attachStatusLine(pendingNode, 'Understanding your question...');

    sendBtn.disabled = true;
    activeAbortController = new AbortController();
    swapSendToStop();

    // No stream URL configured (older template) → keep the old
    // blocking path. This is a permanent fallback, not a temporary
    // shim — some environments (e.g. specific proxies) may prefer
    // the JSON path even with SSE available.
    if (!askStreamUrl) {
      return askBlocking(question, pendingNode);
    }

    try {
      const resp = await fetch(askStreamUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-CSRFToken':  csrf(),
          'Accept':       'text/event-stream',
        },
        body: JSON.stringify({
          question:        question,
          conversation_id: conversationId,
          race_id:         raceId,
        }),
        signal: activeAbortController.signal,
      });

      if (resp.status === 429) {
        const body = await resp.json();
        bodyEl.textContent = 'Daily quota reached ('
          + body.used + '/' + body.quota + '). '
          + 'Upgrade to Cub Pro for more headroom.';
        removeStatusLine(pendingNode);
        pendingNode.classList.remove('den__turn--pending');
        updateQuota({
          used: body.quota, limit: body.quota, remaining: 0,
          tier: body.tier || '', tier_label: '',
          pct: 100, tone: 'critical',
          reset_label: 'resets 00:00 UK',
          upgrade_url: body.upgrade_url || '/subscription/',
        });
        return;
      }
      if (resp.status === 403) {
        // DEN-TIER-3 · A gated slash command. Without this the generic
        // !resp.ok branch below rendered "Something went wrong", which
        // is worse than the leak it replaced: the people you are asking
        // to upgrade get told the product is broken.
        const body = await resp.json().catch(() => ({}));
        renderUpgradePrompt(pendingNode, {
          command: body.command,
          detail:  body.detail,
          url:     body.upgrade_url || '/subscription/',
        });
        return;
      }
      if (resp.status === 503) {
        const body = await resp.json().catch(() => ({}));
        bodyEl.textContent = body.detail
          || 'LLaMa is offline for a moment — try again shortly.';
        removeStatusLine(pendingNode);
        pendingNode.classList.remove('den__turn--pending');
        // DEN_LLM_SWITCH_OFF · the paused reply names free cards; make
        // them tappable rather than leaving the Cub to retype them.
        renderFollowUps(pendingNode, body.follow_ups);
        return;
      }
      if (!resp.ok || !resp.body) {
        bodyEl.textContent = 'Something went wrong. Try again in a moment.';
        removeStatusLine(pendingNode);
        pendingNode.classList.remove('den__turn--pending');
        return;
      }

      const reader  = resp.body.getReader();
      const decoder = new TextDecoder('utf-8');
      let buffer = '';
      let streamedText = '';
      let doneEvent = null;

      // PR-DEN-5: progressive markdown render. Every text_delta
      // updates `streamedText`, then `scheduleMdRender()` either
      // arms a 150ms timer or lets an already-armed one fire. That
      // caps re-renders at ~7/sec even when tokens arrive faster,
      // avoiding layout thrash. The render reads the LATEST
      // streamedText each time - not a snapshot - so a burst of
      // deltas coalesces into one paint of the newest text.
      let mdTimer = null;
      const canRenderMd = typeof window.renderDenMd === 'function';
      function paintMd() {
        // Whichever branch we take, the streaming class stays -
        // the finalise-on-done block below is what strips it.
        if (canRenderMd) {
          bodyEl.innerHTML = window.renderDenMd(streamedText);
        } else {
          // Progressive-enhancement fallback if den_md.js failed
          // to load - the user still sees raw markdown as plain
          // text, same as before this PR.
          bodyEl.textContent = streamedText;
        }
      }
      function scheduleMdRender() {
        if (mdTimer) return;
        mdTimer = setTimeout(function () {
          mdTimer = null;
          paintMd();
        }, 150);
      }
      function cancelMdRender() {
        if (mdTimer) { clearTimeout(mdTimer); mdTimer = null; }
      }

      // Frame boundary is a blank line (`\n\n`). We split on it and
      // process every full frame; the last (partial) chunk stays in
      // `buffer` for the next iteration.
      while (true) {
        const {value, done} = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, {stream: true});

        let sepIdx;
        while ((sepIdx = buffer.indexOf('\n\n')) !== -1) {
          const frame = buffer.slice(0, sepIdx);
          buffer = buffer.slice(sepIdx + 2);
          const evt = parseSseFrame(frame);
          if (!evt) continue;

          switch (evt.type) {
            case 'status':
              setStatusLine(pendingNode, evt.label || '');
              break;
            case 'tool_start':
              setStatusLine(pendingNode, evt.label || 'Working...');
              break;
            case 'tool_end':
              // Leave the status line as-is — the next status /
              // tool_start / text_delta will overwrite it. Wiping to
              // empty causes a flash between steps.
              break;
            case 'text_delta':
              if (evt.text) {
                if (!streamedText) {
                  // First token — swap pending state for streaming.
                  removeStatusLine(pendingNode);
                  pendingNode.classList.remove('den__turn--pending');
                  pendingNode.classList.add('den__turn--streaming');
                }
                streamedText += evt.text;
                // Progressive markdown render, throttled to 150ms.
                // See scheduleMdRender() above for the rationale.
                scheduleMdRender();
                // DEN-SCROLL v19 · Only follow the growing reply if
                // the reader hasn't scrolled up.  Prevents the viewport
                // from being yanked out from under a Cub who's already
                // re-reading earlier tokens (or an earlier turn).
                //
                // DEN-SCROLL-FOLLOW · Same helper the typewriters use,
                // so "the reader took over" is detected identically on
                // every path rather than three near-copies of the idea.
                follow();
              }
              break;
            case 'error':
              cancelMdRender();
              bodyEl.textContent = evt.message
                || 'Sorry — something went wrong.';
              removeStatusLine(pendingNode);
              pendingNode.classList.remove('den__turn--pending');
              break;
            case 'done':
              doneEvent = evt;
              break;
          }
        }
      }

      // Stream ended — finalize with the done payload if we got one.
      // Cancel any queued md-render first: the swap below either
      // replaces the body with server HTML (winning), or leaves the
      // last progressive render in place if we can't. A queued timer
      // firing AFTER the swap would clobber embeds + horse links.
      cancelMdRender();
      pendingNode.classList.remove('den__turn--streaming');
      removeStatusLine(pendingNode);
      if (doneEvent && !doneEvent.error) {
        conversationId = doneEvent.conversation_id || conversationId;
        pendingNode.dataset.turnId = doneEvent.assistant_turn_id;
        // Replace progressive markdown with server-rendered HTML
        // (adds horse links, richer inline markup the JS filter
        // doesn't cover). Skip if we never streamed — the fallback
        // path already set body text.
        if (doneEvent.reply_html && streamedText) {
          bodyEl.innerHTML = doneEvent.reply_html;
        } else if (doneEvent.reply && !streamedText) {
          bodyEl.textContent = doneEvent.reply;
        }
        injectEmbeds(pendingNode, doneEvent.embeds_html);
        renderSources(pendingNode, doneEvent.sources);
        renderBadge(pendingNode, doneEvent.badge);
        renderFollowUps(pendingNode, doneEvent.follow_ups, doneEvent.follow_ups_locked);
        attachTurnControls(pendingNode, doneEvent.reply || streamedText);
        updateQuota(doneEvent.quota);
      } else if (streamedText) {
        // No done event, but we streamed text — flush any queued
        // render so the last chunk isn't lost to the 150ms window.
        paintMd();
      }
    } catch (err) {
      // Whatever happened, kill the render timer - the exit handlers
      // will set the final body content directly.
      cancelMdRender();
      if (err && err.name === 'AbortError') {
        // User hit Stop. Keep whatever streamed so far - flush the
        // last render synchronously so the trailing chunk isn't lost.
        if (streamedText) paintMd();
        pendingNode.classList.add('den__turn--interrupted');
        removeStatusLine(pendingNode);
        pendingNode.classList.remove('den__turn--pending');
        const note = document.createElement('span');
        note.className = 'den__turn-note';
        note.textContent = ' [stopped]';
        (pendingNode.querySelector('.den__turn-body') || pendingNode)
          .appendChild(note);
      } else {
        if (bodyEl) bodyEl.textContent = 'Network error — please retry.';
        removeStatusLine(pendingNode);
        pendingNode.classList.remove('den__turn--pending');
      }
    } finally {
      activeAbortController = null;
      swapStopToSend();
      if (!sendBtn.dataset.quotaLocked) {
        sendBtn.disabled = false;
      }
      input.focus();
    }
  }

  // ── Legacy blocking path — used only if askStreamUrl absent.
  async function askBlocking(question, pendingNode) {
    const bodyEl = pendingNode.querySelector('.den__turn-body');
    try {
      const resp = await fetch(askUrl, {
        method: 'POST',
        headers: {'Content-Type': 'application/json', 'X-CSRFToken': csrf()},
        body: JSON.stringify({
          question, conversation_id: conversationId, race_id: raceId,
        }),
        signal: activeAbortController && activeAbortController.signal,
      });
      if (!resp.ok) {
        bodyEl.textContent = 'Something went wrong. Try again in a moment.';
        pendingNode.classList.remove('den__turn--pending');
        return;
      }
      const body = await resp.json();
      conversationId = body.conversation_id || conversationId;
      pendingNode.classList.remove('den__turn--pending');
      pendingNode.dataset.turnId = body.assistant_turn_id;
      if (body.reply_html) {
        // DEN-INSTANT-1 · A card arrives whole. Typing out a table of
        // race times at 45 words a second delays reading it and adds
        // nothing — the animation is for prose. The server flags which
        // is which rather than the client sniffing the markup.
        if (body.reply_instant) {
          bodyEl.innerHTML = body.reply_html;
          revealReplyTop(pendingNode);
        } else {
          await typewriterHTML(bodyEl, body.reply_html);
        }
      } else {
        await typewriterText(bodyEl, body.reply || '');
      }
      injectEmbeds(pendingNode, body.embeds_html);
      renderSources(pendingNode, body.sources);
      renderBadge(pendingNode, body.badge);
      renderFollowUps(pendingNode, body.follow_ups, body.follow_ups_locked);
      attachTurnControls(pendingNode, body.reply || '');
      updateQuota(body.quota);
    } catch (err) {
      if (!(err && err.name === 'AbortError')) {
        bodyEl.textContent = 'Network error — please retry.';
      }
      pendingNode.classList.remove('den__turn--pending');
    } finally {
      activeAbortController = null;
      swapStopToSend();
      if (!sendBtn.dataset.quotaLocked) sendBtn.disabled = false;
    }
  }

  // ── SSE frame parsing ─────────────────────────────────────
  function parseSseFrame(frame) {
    // A frame is one-or-more `field: value` lines. We only care
    // about `data:` and reassemble multi-line `data:` per spec
    // (`data:` lines are joined with '\n').
    const lines = frame.split('\n');
    const dataLines = [];
    for (const line of lines) {
      if (line.startsWith('data:')) {
        dataLines.push(line.slice(5).replace(/^ /, ''));
      }
    }
    if (!dataLines.length) return null;
    try {
      return JSON.parse(dataLines.join('\n'));
    } catch (_) {
      return null;
    }
  }

  // ── Status line (streaming tool progress) ─────────────────
  function attachStatusLine(turnNode, label) {
    const inner = turnNode.querySelector('.den__turn-inner');
    if (!inner) return null;
    const el = document.createElement('div');
    el.className = 'den__status';
    el.setAttribute('aria-live', 'polite');
    el.textContent = label;
    inner.insertBefore(el, inner.firstChild);
    return el;
  }
  function setStatusLine(turnNode, label) {
    const el = turnNode.querySelector('.den__status');
    if (el) el.textContent = label;
    else attachStatusLine(turnNode, label);
  }
  function removeStatusLine(turnNode) {
    const el = turnNode.querySelector('.den__status');
    if (el && el.parentNode) el.parentNode.removeChild(el);
  }

  // ── Per-turn controls: Copy · Retry ───────────────────────
  function attachTurnControls(turnNode, plainText) {
    const inner = turnNode.querySelector('.den__turn-inner');
    if (!inner || inner.querySelector('.den__turn-controls')) return;
    const bar = document.createElement('div');
    bar.className = 'den__turn-controls';

    const copyBtn = document.createElement('button');
    copyBtn.type = 'button';
    copyBtn.className = 'den__turn-ctrl';
    copyBtn.textContent = 'Copy';
    copyBtn.addEventListener('click', function () {
      const text = plainText
        || (turnNode.querySelector('.den__turn-body') || {}).textContent
        || '';
      if (!navigator.clipboard) return;
      navigator.clipboard.writeText(text).then(function () {
        copyBtn.textContent = 'Copied';
        setTimeout(function () { copyBtn.textContent = 'Copy'; }, 1200);
      });
    });
    bar.appendChild(copyBtn);

    const retryBtn = document.createElement('button');
    retryBtn.type = 'button';
    retryBtn.className = 'den__turn-ctrl';
    retryBtn.textContent = 'Retry';
    retryBtn.addEventListener('click', function () {
      if (!lastUserQuestion || sendBtn.disabled) return;
      ask(lastUserQuestion);
    });
    bar.appendChild(retryBtn);

    inner.appendChild(bar);
  }

  // ── Send button ↔ Stop button toggling ────────────────────
  function swapSendToStop() {
    sendBtn.dataset.mode = 'stop';
    sendBtn.setAttribute('aria-label', 'Stop generating');
    sendBtn.classList.add('den__send--stop');
  }
  function swapStopToSend() {
    delete sendBtn.dataset.mode;
    sendBtn.setAttribute('aria-label', 'Send');
    sendBtn.classList.remove('den__send--stop');
  }

  function autoResize() {
    input.style.height = 'auto';
    input.style.height = Math.min(input.scrollHeight, 200) + 'px';
  }

  composer.addEventListener('submit', function (e) {
    e.preventDefault();
    // Send button doubles as Stop while a stream is in flight —
    // clicking then just cancels the AbortController and returns.
    // Don't try to submit a new question in the same click.
    if (sendBtn.dataset.mode === 'stop' && activeAbortController) {
      activeAbortController.abort();
      return;
    }
    const q = (input.value || '').trim();
    if (!q) return;
    input.value = '';
    autoResize();
    ask(q);
  });

  input.addEventListener('input', autoResize);
  input.addEventListener('keydown', function (e) {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      composer.requestSubmit();
    }
  });

  // Slice 4: fire-and-forget telemetry for follow-up chip clicks.
  // Same pattern as den_palette.js — keep the two in step.
  //
  // DEN-EVENT-CSRF · This used to try navigator.sendBeacon first and
  // only fall back to fetch. sendBeacon takes a URL and a body and
  // nothing else — it cannot set an X-CSRFToken header — so every
  // telemetry POST was answered 403 by CsrfViewMiddleware and
  // DenEvent stayed empty in production. The fallback below was
  // correct all along; it just never ran, because sendBeacon exists
  // in every browser we ship to.
  //
  // fetch + keepalive is the modern replacement for sendBeacon and
  // gives the same "survives the page going away" guarantee, with
  // headers. Nothing in DEN actually navigates away on these events
  // (palette open/select and chip clicks all stay on the page), so
  // even where keepalive is ignored the request completes normally.
  //
  // Do not reintroduce sendBeacon here without first exempting the
  // endpoint from CSRF — the two are mutually exclusive.
  const eventUrl = app.dataset.eventUrl || '';
  function logDenEvent(type, payload) {
    if (!eventUrl) return;
    const body = JSON.stringify({type: type, payload: payload || {}});
    fetch(eventUrl, {
      method: 'POST',
      headers: {'Content-Type': 'application/json',
                'X-CSRFToken': csrf()},
      body: body,
      keepalive: true,
    }).catch(function () {});
  }

  // Prompt seeds — starter chips + LLM-path sidebar items.
  app.addEventListener('click', function (e) {
    const seed = e.target.closest('[data-prompt]');
    if (!seed) return;
    // Ignore quick-action items — those are handled separately.
    if (seed.hasAttribute('data-quick-action')) return;
    const prompt = seed.dataset.prompt || '';
    if (!prompt) return;
    // Follow-up chips carry the classname `.den__followup`; other
    // seed elements (sidebar tiles) don't. Log the class as source
    // so the dashboard can slice chip clicks from tile clicks.
    const source = seed.classList.contains('den__followup')
      ? 'followup' : 'seed';
    logDenEvent('followup.click', {label: prompt, source: source});
    const welcome = thread.querySelector('.den__welcome');
    if (welcome) welcome.remove();
    app.classList.remove('is-sidebar-open');
    input.value = prompt;
    autoResize();
    input.focus();
    composer.requestSubmit();
  });

  // Quick actions — direct DB reads, zero LLM cost.
  // Renders the user click as a soft user turn and pulls the
  // formatted reply from /den/api/quick/.
  app.addEventListener('click', async function (e) {
    const el = e.target.closest('[data-quick-action]');
    if (!el) return;
    e.preventDefault();
    const action = el.dataset.quickAction;
    if (!action) return;

    const welcome = thread.querySelector('.den__welcome');
    if (welcome) welcome.remove();
    app.classList.remove('is-sidebar-open');

    const label = (el.querySelector('.den-sidebar__item-title, .den__starter-title')
                     || el).textContent.trim();
    appendTurn('user', label);
    const pendingNode = appendTurn(
      'assistant', 'Fetching from Saturday…', {pending: true},
    );

    try {
      const resp = await fetch(quickUrl, {
        method:  'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-CSRFToken':  csrf(),
        },
        body: JSON.stringify({
          action:          action,
          conversation_id: conversationId,
        }),
      });
      const bodyEl = pendingNode.querySelector('.den__turn-body');
      if (resp.status === 403) {
        const body = await resp.json();
        bodyEl.textContent =
          'That one’s a Cub subscriber feature. Subscribe to unlock.';
        pendingNode.classList.remove('den__turn--pending');
        return;
      }
      if (resp.status === 429) {
        const body = await resp.json();
        bodyEl.textContent = 'Daily quota reached ('
          + body.used + '/' + body.quota + ').';
        pendingNode.classList.remove('den__turn--pending');
        return;
      }
      if (!resp.ok) {
        bodyEl.textContent = 'Something went wrong. Try again in a moment.';
        pendingNode.classList.remove('den__turn--pending');
        return;
      }
      const body = await resp.json();
      conversationId = body.conversation_id || conversationId;
      pendingNode.classList.remove('den__turn--pending');
      pendingNode.classList.add('den__turn--typing');
      pendingNode.dataset.turnId = body.assistant_turn_id;
      if (body.reply_html) {
        // DEN-INSTANT-1 · A card arrives whole. Typing out a table of
        // race times at 45 words a second delays reading it and adds
        // nothing — the animation is for prose. The server flags which
        // is which rather than the client sniffing the markup.
        if (body.reply_instant) {
          bodyEl.innerHTML = body.reply_html;
          revealReplyTop(pendingNode);
        } else {
          await typewriterHTML(bodyEl, body.reply_html);
        }
      } else {
        await typewriterText(bodyEl, body.reply || '');
      }
      pendingNode.classList.remove('den__turn--typing');
      injectEmbeds(pendingNode, body.embeds_html);
      renderSources(pendingNode, body.sources);
      renderBadge(pendingNode, body.badge);
      renderFollowUps(pendingNode, body.follow_ups, body.follow_ups_locked);
      updateQuota(body.quota);
    } catch (err) {
      const bodyEl = pendingNode.querySelector('.den__turn-body');
      if (bodyEl) bodyEl.textContent = 'Network error — please retry.';
      pendingNode.classList.remove('den__turn--pending');
    }
  });

  // DEN-PW-FLAT · The meeting drill-down handler is gone. The
  // selector card lists every race as a clickable time, so a pick is
  // one click rather than two and there is no intermediate card to
  // open.
  //
  // DEN-RES-1 · The handler is now generic over WHICH action a race
  // chip fires. The Pick Winner picker's chips carry `pw__race` and
  // fire `pick_winner_race`; the results board's carry
  // `data-race-action="race_result"`. A second copy of this function
  // for the second action would be forty lines of duplicated fetch,
  // turn-append and error handling, so the chip declares its action
  // and the handler reads it.
  //
  // `pw__race` keeps working with no data-race-action, because that
  // markup predates the attribute and a silent unbinding is worse
  // than a default.
  const RACE_CHIP = '[data-race-id][data-race-action], .pw__race[data-race-id]';

  // Renders as a soft user turn ("Pick Winner — 15:05 York") plus a
  // fresh assistant turn carrying the card.
  app.addEventListener('click', async function (e) {
    const row = e.target.closest(RACE_CHIP);
    if (!row) return;
    e.preventDefault();
    await runRaceAction(row);
  });
  app.addEventListener('keydown', function (e) {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    const row = e.target.closest(RACE_CHIP);
    if (!row) return;
    e.preventDefault();
    runRaceAction(row);
  });

  async function runRaceAction(row) {
    const raceId = row.dataset.raceId;
    if (!raceId) return;
    const label  = row.dataset.raceLabel || 'this race';
    const action = row.dataset.raceAction || 'pick_winner_race';
    const verb   = row.dataset.raceVerb   || 'Pick Winner';

    const welcome = thread.querySelector('.den__welcome');
    if (welcome) welcome.remove();
    app.classList.remove('is-sidebar-open');

    appendTurn('user', verb + ' — ' + label);
    const pendingNode = appendTurn(
      'assistant', 'Fetching from Saturday…', {pending: true},
    );
    const bodyEl = pendingNode.querySelector('.den__turn-body');
    try {
      const resp = await fetch(quickUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-CSRFToken':  csrf(),
        },
        body: JSON.stringify({
          action:          action,
          // DEN-EXP-1 · A runner chip also names its runner.
          action_args:     row.dataset.runnerId
            ? { race_id: Number(raceId), runner_id: Number(row.dataset.runnerId) }
            : { race_id: Number(raceId) },
          conversation_id: conversationId,
        }),
      });
      if (!resp.ok) {
        bodyEl.textContent = 'Something went wrong. Try again in a moment.';
        pendingNode.classList.remove('den__turn--pending');
        return;
      }
      const body = await resp.json();
      conversationId = body.conversation_id || conversationId;
      pendingNode.classList.remove('den__turn--pending');
      pendingNode.classList.add('den__turn--typing');
      pendingNode.dataset.turnId = body.assistant_turn_id;
      if (body.reply_html) {
        // DEN-INSTANT-1 · A card arrives whole. Typing out a table of
        // race times at 45 words a second delays reading it and adds
        // nothing — the animation is for prose. The server flags which
        // is which rather than the client sniffing the markup.
        if (body.reply_instant) {
          bodyEl.innerHTML = body.reply_html;
          revealReplyTop(pendingNode);
        } else {
          await typewriterHTML(bodyEl, body.reply_html);
        }
      } else {
        await typewriterText(bodyEl, body.reply || '');
      }
      pendingNode.classList.remove('den__turn--typing');
      renderBadge(pendingNode, body.badge);
      renderFollowUps(pendingNode, body.follow_ups, body.follow_ups_locked);
    } catch (err) {
      bodyEl.textContent = 'Network error — please retry.';
      pendingNode.classList.remove('den__turn--pending');
    }
  }

  // DEN-PULSE-9 — Refresh chip on Fox Signals cards. Re-hits
  // /den/api/quick/ with the same action, swaps the card HTML in
  // place, no new user turn or assistant turn (this is a soft
  // refresh, not a new investigation).
  app.addEventListener('click', async function (e) {
    const btn = e.target.closest('[data-pulse-refresh]');
    if (!btn) return;
    e.preventDefault();
    const action = btn.dataset.pulseRefresh;
    if (!action) return;
    const card = btn.closest('.pulse');
    if (!card) return;

    const originalLabel = btn.textContent;
    btn.disabled = true;
    btn.textContent = 'Refreshing…';
    card.classList.add('pulse--refreshing');

    try {
      const resp = await fetch(quickUrl, {
        method:  'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-CSRFToken':  csrf(),
        },
        body: JSON.stringify({
          action:          action,
          conversation_id: conversationId,
        }),
      });
      if (!resp.ok) {
        btn.textContent = 'Retry';
        btn.disabled = false;
        card.classList.remove('pulse--refreshing');
        return;
      }
      const body = await resp.json();
      if (!body.reply_html) {
        // Server dropped the pre-rendered HTML for some reason —
        // leave the current card in place so we don't blank it.
        btn.textContent = originalLabel;
        btn.disabled = false;
        card.classList.remove('pulse--refreshing');
        return;
      }
      // Replace the card in place. The new markup contains its own
      // Refresh chip so we don't need to preserve any node identity.
      const tmp = document.createElement('div');
      tmp.innerHTML = body.reply_html;
      const fresh = tmp.querySelector('.pulse');
      if (fresh) {
        card.replaceWith(fresh);
      } else {
        btn.textContent = originalLabel;
        btn.disabled = false;
        card.classList.remove('pulse--refreshing');
      }
    } catch (err) {
      btn.textContent = 'Retry';
      btn.disabled = false;
      card.classList.remove('pulse--refreshing');
    }
  });

  // Sidebar drawer toggle (mobile only — CSS hides the toggle on desktop).
  app.addEventListener('click', function (e) {
    if (e.target.closest('[data-den-sidebar-toggle]')) {
      app.classList.toggle('is-sidebar-open');
    }
  });

  // Backdrop click closes the drawer. The ::after backdrop lives on
  // .den itself, so a click on the app-root but outside the sidebar
  // and toggle counts as a backdrop click when the drawer is open.
  app.addEventListener('click', function (e) {
    if (!app.classList.contains('is-sidebar-open')) return;
    if (e.target.closest('.den-sidebar')) return;
    if (e.target.closest('[data-den-sidebar-toggle]')) return;
    app.classList.remove('is-sidebar-open');
  });

  // "New chat" — reset conversation state without a full reload.
  app.addEventListener('click', function (e) {
    if (!e.target.closest('[data-den-new]')) return;
    conversationId = null;
    thread.innerHTML = '';
    // Re-render the welcome panel so the empty state comes back.
    thread.innerHTML =
      '<div class="den__welcome">' +
      '<img class="den__welcome-avatar" src="' + (app.dataset.llamaAvatar || '') + '" alt="" width="72" height="72">' +
      '<h2 class="den__welcome-title">How can I help with today’s racing?</h2>' +
      '<p class="den__welcome-body">Ask about a race, a horse’s form, or what Sly Man and Mr Fox are on. I only quote Saturday’s own numbers &mdash; no invented tips.</p>' +
      '</div>';
    app.classList.remove('is-sidebar-open');
    input.value = '';
    autoResize();
    input.focus();
  });

  thread.addEventListener('click', async function (e) {
    const btn = e.target.closest('.den__fb-btn');
    if (!btn) return;
    const wrap = btn.closest('.den__fb');
    if (!wrap) return;
    const turnId = parseInt(wrap.dataset.turnId, 10);
    if (!turnId) return;
    const wasOn = btn.classList.contains('den__fb-btn--on');
    const fb = wasOn ? 0 : parseInt(btn.dataset.fb, 10);
    // Optimistic toggle
    wrap.querySelectorAll('.den__fb-btn').forEach(b => b.classList.remove('den__fb-btn--on'));
    if (!wasOn) btn.classList.add('den__fb-btn--on');
    try {
      await fetch(feedbackUrl, {
        method:  'POST',
        headers: {'Content-Type': 'application/json', 'X-CSRFToken': csrf()},
        body:    JSON.stringify({turn_id: turnId, feedback: fb}),
      });
    } catch (_) { /* keep UI state; retry next click */ }
  });

  // DEN-NEXT-1 · The Next Off countdown ticks.
  //
  // The server used to render "in 12 min" into the turn and leave it
  // there. Turns are persisted, so a card opened at lunchtime still
  // claimed twelve minutes at nine in the evening — a number that
  // reads as live and is wrong within the minute.
  //
  // The card carries the off as an absolute epoch in `data-off-at`
  // and this ticks it from the browser's own clock. No polling and no
  // server round trip. One interval for the whole page, re-querying
  // each second: cards arrive dynamically in new turns, so binding at
  // render time would miss every card that appears later, and the
  // element count here is single digits.
  const OFF_TICK_MS = 1000;

  function offWords(msLeft) {
    if (msLeft <= -60000) {
      const agoMin = Math.floor(-msLeft / 60000);
      return 'off ' + agoMin + 'm ago';
    }
    if (msLeft <= 0) return 'off now';
    const total = Math.floor(msLeft / 1000);
    const h = Math.floor(total / 3600);
    const m = Math.floor((total % 3600) / 60);
    const s = total % 60;
    if (h > 0) return h + 'h ' + String(m).padStart(2, '0') + 'm';
    return m + ':' + String(s).padStart(2, '0');
  }

  function tickCountdowns() {
    const nodes = document.querySelectorAll('[data-off-at]');
    if (!nodes.length) return;
    const now = Date.now();
    nodes.forEach(function (el) {
      const at = parseInt(el.dataset.offAt, 10);
      if (!at) return;
      const left = at - now;
      const text = offWords(left);
      // Only touch the DOM when the rendered text actually changes —
      // an aria-live region that rewrites itself every second is read
      // aloud every second.
      if (el.textContent !== text) el.textContent = text;
      el.classList.toggle('nx__clock-val--imminent',
                          left > 0 && left <= 5 * 60000);
      el.classList.toggle('nx__clock-val--gone', left <= 0);
    });
  }

  tickCountdowns();
  setInterval(tickCountdowns, OFF_TICK_MS);

  // DEN-SLASH-1 · The "/" key in the composer.
  //
  // The command palette has always opened on "/" and nothing on
  // screen said so. The key is shown now, and pressing it does
  // exactly what typing it does — the affordance IS the control,
  // rather than a label describing one.
  //
  // It inserts the character and dispatches `input`, because
  // den_palette.js listens on that event. Setting .value alone would
  // show a slash and open nothing.
  app.addEventListener('click', function (e) {
    if (!e.target.closest('[data-den-slash]')) return;
    e.preventDefault();
    // den_palette.js closes on any document click that is not inside
    // the palette or on the input. This click is neither, so without
    // stopping it the palette opens on the `input` event below and
    // is closed again by the same click a moment later — the button
    // appeared to do nothing at all.
    e.stopPropagation();
    if (!input) return;
    if (!input.value.startsWith('/')) {
      input.value = '/' + input.value;
    }
    input.focus();
    // Caret after the slash so the next keystroke filters.
    try { input.setSelectionRange(1, 1); } catch (_) { /* older Safari */ }
    input.dispatchEvent(new Event('input', {bubbles: true}));
  });
})();
