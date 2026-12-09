/**
 * DEN chat markdown → HTML (client-side, streaming-time render).
 *
 * MIRRORS `den/templatetags/den_md.py` — same subset, same order,
 * same escape-first discipline. If you change one, change the other.
 *
 * Supported (identical to the Python filter):
 *   · **bold**              → <strong>
 *   · _italic_ / *italic*   → <em>
 *   · - bullet              → <ul><li>
 *   · 1. numbered           → <ol><li>
 *   · Indented continuation → appended to the previous <li>
 *   · Blank line            → paragraph break
 *   · /path                 → <a href="/path">
 *   · [text](/path)         → <a href="/path">text</a>
 *
 * Incomplete markdown (e.g. "**bold" without closing pair) is
 * intentionally left as literal text — it renders as-is until the
 * next delta closes the pair. That's fine for progressive rendering
 * and matches the server's "regex needs both halves" behaviour.
 *
 * All input is HTML-escaped before pattern substitution runs, so a
 * hostile LLM cannot inject markup. Only the substitutions produce
 * the small set of allowed tags (strong, em, a, p, ul, li, br).
 */
(function () {
  'use strict';

  // Pattern order + shape mirrors den_md.py line-for-line.
  // JS `RegExp` needs the /g flag for `String.replace` to sweep the
  // whole line, and we recreate on each call to avoid `lastIndex`
  // state leaking across renders.
  var LINK_RE     = /\[([^\[\]\n]+?)\]\((\/[^)\s]+)\)/g;
  var BOLD_RE     = /\*\*([^*\n]+?)\*\*/g;
  // `(?<!\w)` in Python; capturing-group prefix here for older-
  // browser compatibility. `$1` in the replacement preserves the
  // char that opened the run.
  var ITAL_UND_RE = /(^|[^\w])_([^_\n]+?)_(?!\w)/g;
  var ITAL_AST_RE = /(^|[^*\w])\*([^*\n]+?)\*(?!\w)/g;
  // Standalone /path autolink; same prefix-guard trick.
  var AUTOLINK_RE = /(^|[^\w"'>=\/<])(\/[a-z0-9][a-z0-9\-_\/]{1,80})/g;

  // Block patterns.
  var BULLET_RE  = /^\s{0,3}[-*]\s+(.*)$/;
  var ORDERED_RE = /^\s{0,3}\d{1,3}[.)]\s+(.*)$/;
  var CONT_RE    = /^\s{4,}(\S.*)$/;

  function escapeHtml(s) {
    return String(s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#x27;');
  }

  function inlineMd(text) {
    // Apply inline patterns in the same order as den_md.py so the
    // outputs match byte-for-byte on the same input.
    text = text.replace(LINK_RE, function (_m, label, path) {
      return '<a href="' + path + '">' + label + '</a>';
    });
    text = text.replace(BOLD_RE, '<strong>$1</strong>');
    text = text.replace(ITAL_UND_RE, '$1<em>$2</em>');
    text = text.replace(ITAL_AST_RE, '$1<em>$2</em>');
    text = text.replace(AUTOLINK_RE, '$1<a href="$2">$2</a>');
    return text;
  }

  function renderDenMd(value) {
    if (!value) return '';
    var lines = String(value).split(/\r?\n/);

    var htmlParts = [];
    var para = [];
    // Currently-open list tag: 'ul', 'ol', or null. Same reasoning
    // as den_md.py: tracking type (not just "is a list open") lets
    // a switch from bullet to numbered close/open in one pass.
    var listType = null;
    var lastLiLines = [];

    function flushParagraph() {
      if (!para.length) return;
      var joined = para
        .filter(function (l) { return l.trim(); })
        .map(function (l) { return inlineMd(escapeHtml(l.trim())); })
        .join(' ');
      if (joined) htmlParts.push('<p>' + joined + '</p>');
      para = [];
    }
    function flushLastLi() {
      if (!lastLiLines.length) return;
      var body = lastLiLines
        .map(function (l) { return inlineMd(escapeHtml(l)); })
        .join('<br>');
      htmlParts.push('<li>' + body + '</li>');
      lastLiLines = [];
    }
    function closeListIfNeeded() {
      if (listType) {
        flushLastLi();
        htmlParts.push('</' + listType + '>');
        listType = null;
      }
    }
    function openListIfNeeded(kind) {
      if (listType === kind) return;
      // Different list type (or paragraph) open — close it first,
      // then start the new list fresh.
      closeListIfNeeded();
      flushParagraph();
      htmlParts.push('<' + kind + '>');
      listType = kind;
    }

    for (var i = 0; i < lines.length; i++) {
      var line = lines[i].replace(/\s+$/, '');
      if (!line.trim()) {
        if (listType) flushLastLi();
        else          flushParagraph();
        continue;
      }
      var mBullet  = BULLET_RE.exec(line);
      var mOrdered = ORDERED_RE.exec(line);
      var mCont    = CONT_RE.exec(line);
      if (mBullet) {
        openListIfNeeded('ul');
        flushLastLi();
        lastLiLines = [mBullet[1].trim()];
      } else if (mOrdered) {
        openListIfNeeded('ol');
        flushLastLi();
        lastLiLines = [mOrdered[1].trim()];
      } else if (listType && mCont) {
        lastLiLines.push(mCont[1].trim());
      } else {
        closeListIfNeeded();
        para.push(line);
      }
    }

    if (listType) {
      flushLastLi();
      htmlParts.push('</' + listType + '>');
    } else {
      flushParagraph();
    }
    return htmlParts.join('');
  }

  window.renderDenMd = renderDenMd;
})();
