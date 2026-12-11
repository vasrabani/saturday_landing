# Porting The DEN, premium, to the Django site

What the Django `den` app needs for the premium layer in this sandbox
(`den/`, `static/den/css/den_premium.css`, `static/den/js/den_premium.js`)
to work on saturday-racing.com. Reviewed and fixed on 11 December 2026;
checked by `tests/den.spec.js` at the four widths and by `tests/a11y.spec.js`.

## The change

1. Copy `static/den/css/den_premium.css` and `static/den/js/den_premium.js`
   byte for byte to `den/static/den/css/` and `den/static/den/js/`.
2. In `den/templates/den/chat.html` (and nowhere else: every rule is scoped
   to `body.den-page`, which only that template sets), load them last:
   - after `market_pulse.css`:
     `<link rel="stylesheet" href="{% static 'den/css/den_premium.css' %}?v=1">`
   - after `den_palette.js`:
     `<script src="{% static 'den/js/den_premium.js' %}?v=1" defer></script>`
3. Add `premium.kept` to `DenEvent.EVENT_CHOICES` (with a migration: the
   choices change only, no data is touched). Until it is there the server
   drops the event with a 204, so nothing breaks either way.
4. `collectstatic` on deploy, and `migrate` for step 3.

The DEN's own files (`den.css`, `den_tokens.css`, `market_pulse.css`,
`den.js`, `den_md.js`, `den_palette.js`) are unchanged, and were the same in
both repos on 11 December 2026 (the sandbox holds them in
`static/den/live/`).

## How the layer reads the page, and what keeps it honest

The layer rebuilds each answer from the card the server sends, by its
classes. Its `BUILD` list in `den_premium.js` names every card it rebuilds,
the server card it reads, and the function that draws it. A card it cannot
read, or that is missing what it cannot be drawn without (`need()`: a
horse, the races, the runners), stays as the server sent it. Nothing breaks
for the reader; the page sends one `premium.kept` event a visit naming the
card. So a template change that the layer was not told of shows up in the
DEN's events (`/admin/den/denevent/?event_type=premium.kept`) rather than
only by eye.

Cards left as sent on purpose are not reported: an empty card (`.pulse__empty`,
`.rx__empty`, `.den-tr__empty`), a featured Big Race (its own design), a
runner in depth (`.rx--runner`), and the Cubs' own cards the layer does not
touch (My Alerts, the veto card, the live racecard, Honest Record).

When a DEN card template changes, change its build function in the sandbox,
add the case to `tests/den.spec.js` (its "beyond the recording" tests show
how to change a recorded answer the way the template now prints it), and
copy the two files across.

## Signed in, evening, dark: what the recording never showed

The recording is a visitor's afternoon. These were found in review and are
covered by tests that change the recorded answers as the templates print
them:

- A Cub's Race Explorer rows (`_race_explorer_field.html` with
  `d.can_deep`) are buttons into the runner in depth; the rebuilt row keeps
  each one's `data-race-*`.
- Top Rated's lead (`.den-tr__lead`) holds the head whatever tab is open,
  and its article link (`.den-tr__cta`) is the card's way on.
- Streamed answers are left alone until they finish; an answer in words is
  dressed as the Wire's front page or the Pack's card only when it answers
  Today's Headlines or Pack Agreement.
- The day bar after the last race (`.den-day__done`) wears the night pill.
- Pick Winner cards kept as sent hold their light colours on a phone set to
  dark, and their gold is the darker gold ink.
- New chat brings back the page's own welcome, with Start My Day.

## Later: the cards printed by the templates themselves

Reading cards by their classes is the one way the layer can go stale. The
lasting fix is for the DEN's card templates to print the premium cards
directly, card by card, deleting each build function as its template takes
over. The `premium.kept` events say which card to do first.
