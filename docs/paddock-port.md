# Porting the Paddock designs to the Django site

What the Django templates and views in the `paddock` app must print for
the two Paddock designs in this sandbox to work on saturday-racing.com.
Everything here is checked by the sandbox's tests (`tests/parade-ring.spec.js`,
`tests/tipping-ring.spec.js`, and both pages in `tests/a11y.spec.js`).

The members in the sandbox (GalwayGer, RaceReader, PaddockTeam, SligoSue,
FormFinder) are made up. No real member's name, words or picture is in
this repository, and the pages' CSRF tokens are placeholders.

**Ported 2026-12-06** to the Django repo (`racing/saturday`, app `paddock`),
and live on saturday-racing.com since 2026-12-07. The previous designs, and
the `TIPPING_RING_DESIGN` / `PARADE_RING_DESIGN` switches, were removed on
2026-12-07: every race channel wears the premium dress, and the Parade
Ring has only this page. The CSS, the two scripts and the
images are copied byte for byte. Change them here, then copy them across,
so the two repos stay the same:

- `static/paddock/css/paddock_premium.css`, `static/paddock/css/parade-ring.css`, `static/paddock/css/racing-rail.css`, `static/paddock/css/paddock-sidebar.css`
- `static/paddock/js/tipping-ring.js`, `static/paddock/js/parade-ring.js`, `static/paddock/js/racing-rail.js`
- `static/paddock/img/hero-dusk.webp`, `static/paddock/img/parade-ring/*`

What each template prints is set out below. The Django tests are
`paddock/tests/test_designs.py`.

**The top bar on every tab (2026-12-07).** On the site, the Tipping Ring,
the Commons, the Form Room and the Paddock's plain pages all wear the
Parade Ring's top bar: the same markup (`paddock/_bar.html`, drawn by the
`paddock_bar` tag) and the same rules, copied from `parade-ring.css`
(section 4 and its breakpoints) into the site's own
`static/paddock/css/paddock-bar.css`. So a change to the bar here means
the same change there: the site's `paddock/tests/test_bar.py` fails while
the two differ. The site's bar adds a member's notifications bell, sends
search to the Parade Ring (`?search=1` opens it there), and on a channel
page its menu button opens the channel rail on phones. The sandbox's race
channel pages still show the bar they were captured with.

**The racing rail (2026-12-07).** Today's racing in a Paddock rail is one
widget: a Next off card (the next race, its countdown and tips, and the
two after it), the day's meetings as pills, and the chosen meeting's races
one line each, named short (the race type, without the sponsor; the full
name on hover, and a division as a tag). On the site it is
`paddock/_racing_rail.html`, drawn by `paddock/racing_rail.py` (the
`racing_rail` tag), on every channel page. The sidebar around it (search,
channel lists, house rules) is one paper look for every channel page,
`paddock-sidebar.css`; `paddock_premium.css` only places it on a race page. The rail
remembers the meeting picked for the day (a race page shows its own), keeps
its scroll from page to page, and its search box filters every meeting's
races. The sandbox's race channel page carries the markup the template
prints for that day's races; `tests/racing-rail.spec.js` checks it.
`tipping-ring.js` reads the race's meeting for the hero from the widget
(`.rr-pill[data-current]`).

## The Tipping Ring race channel (premium)

Files: `static/paddock/css/paddock_premium.css`, loaded after `paddock.css`
(with `static/paddock/img/hero-dusk.webp`), and `static/paddock/js/tipping-ring.js`,
loaded with `paddock.js` (it waits for the page to load, so the order of the
two tags doesn't matter). The script only reads what the page prints. It
never makes up a figure.

`panels/_race.html` (or the channel template) must print:

1. **Each runner row**, `<li class="pd-runner" data-runner="{{ r.id }}" …>`, with:
   - `data-tips`: how many Paddock tips the runner has
   - `data-age`: from `Runner.age`
   - `data-weight`: from `Runner.weight`, as `11-12`
   - `data-form`: from `Runner.form`
   - `data-or`: from `Runner.or_rating`, empty if there is none
   - `data-headgear`: from `Runner.headgear`, empty if there is none

   The tip bar inside the row, `.pd-runner__bar`, has `role="img"` and
   `aria-label="N% of Paddock tips"`.
2. **The race line**, `<p class="pd-chanhead__race" data-fences="{{ race.num_hurdles }}" data-prize="{{ first prize }}">`.
   Leave either one empty when it isn't known. The chip is then left out.
3. **Mr Fox's view**, only when the race has `ai_winner`:
   ```html
   <section class="pd-foxview" data-pick="{{ ai_winner runner id }}" aria-label="Mr Fox’s view">
     <p class="pd-foxview__kicker">Mr Fox’s view</p>
     <p class="pd-foxview__text">{{ ai_winner_reasoning }}</p>
   </section>
   ```
   With no pick, leave the section out. The box then shows "The market"
   (the favourite and the second favourite, from the runners' odds), with
   no Fox picture and no Fox badge.
4. **The message stream**, `id="pd-stream"`, gets `tabindex="0"`, so it can
   be scrolled from the keyboard.
5. **The chat messages** come from the `#pd-boot` JSON `messages`, as now.

The name cell is the row's one `<span>` without a class. A runner with no
silk has a `<span class="pd-runner__silk">` in place of the image, so the
CSS can't count spans to find the name.

Changes to the site's own files:

- `paddock/static/paddock/js/paddock.js`: in `dayHTML`, take
  `role="separator"` off the day `<li>`. A list may only hold list items,
  and axe reports it. The sandbox copy (`static/paddock/live/paddock.js`)
  already has this fix.

The chat's Chat / Threads / Tips buttons are built by the page script.
They read what `paddock.js` already draws: every `.pd-msg` for Chat,
`.pd-msg--tip` for Tips, and the threads bar (`data-threads-bar`,
`data-thread-count`) for Threads. The template needs nothing extra. The
counts follow the room as messages arrive. On the live site every tip is
a tip message in the room, so Tips matches the field's "Paddock tips".

The desktop is calm by design. The field, chat and rail sit side by
side only from 1440px, where the field gets about 700px; narrower,
the rail sits beside one column with Field and Chat tabs. The other
meetings are listed once, in the rail (the hero's "Also today" is
hidden). The rail is a plain list, the cards share one neutral edge,
and gold is kept for buttons, Mr Fox and the leader. In the chat column
a tip card leaves out the jockey and trainer, which the field shows.
None of this needs anything from the template.

Behaviour to keep: `body[data-race="open"]` is set until the advertised
off. After that, the Tip buttons (`.pp-btn--tip`, `.pp-tipbtn`) are hidden,
matching `Race.picks_open`.

The talking points come from the card. When Mr Fox's pick is the
favourite, his view already covers it, so the points show the second
favourite instead of repeating the favourite.

A signed-in member who hasn't tipped gets the tip sheet (`#pd-tipsheet`,
from `panels/_mytip.html`) instead of sign-in links. "Tip this race" and
each runner's "+" become `button[data-act="tip"]`, which `paddock.js`
already opens. The "+" also chooses that runner in the sheet. Once the
tip is posted, `paddock.js` disables those buttons and the premium CSS
hides them. The runner is marked "Your tip". The template needs nothing
extra: the script looks for `#pd-tipsheet`. Below 1100px the premium CSS
hides the race panel while Chat shows, so the script moves the sheet to
`<body>`. Otherwise it would open unseen and block the page.

Two fixes the live channel needs as well (the member preview found them):

- `channel.html`: the message box's Tip button,
  `<button class="pd-compose__tip" …>`, needs `aria-label="Post a tip"`.
  On phones `paddock.css` hides its "Tip" text, which leaves the button
  with no name.
- `paddock.css`: `.pd-compose__hint` is `#9A9EA6` on white, 2.7:1. The
  premium CSS uses `#686d76`, which passes AA.

To preview the signed-in page, open
`paddock/c/thurles-2026-12-03-1130/member/`. It shows FormFinder, who
hasn't tipped yet. `tools/build-race-member.mjs` builds it from the
channel page with the member markup from `channel.html` and
`panels/_mytip.html`. `tools/serve.mjs` answers its messages, tip and
likes under `/sr/member/` the way the live API does. The race was on
3 December, so open it with `?at=2026-12-03T11:05:00Z` to see it before
the off. The sandbox server adds the clock for that one visit; the page
files don't contain it. Run `node tools/build-race-member.mjs` after
changing the channel page; a test fails if you forget.

Not shown, because the site doesn't store it: price moves and trainer
strike rates.

## The Parade Ring

Files: `static/paddock/css/parade-ring.css` and
`static/paddock/js/parade-ring.js`. On the site they're
`paddock/templates/paddock/parade_ring.html`, drawn by
`paddock/parade_ring_page.py`. A channel's "See them all in the Parade
Ring" link opens it as `?channel=<slug>`: the script keeps that filter
(it's in `query`, and `channel` names it) and says "in #General" over the
list. Old `?page=` links open the same view from the top.

`#pr-data` (print it with `json_script`) carries:

| key | value on the site |
|---|---|
| `api` | `{% url 'paddock:api_parade_ring' %}` |
| `page` | `{% url 'paddock:parade_ring_today' %}`: the Racing today card on its own (`.pd-pcard.pd-racetoday`), read every minute |
| `login`, `live` | the sign-in URL, and the site origin: `''` on the site itself, so every path stays on it and the footer says "Updated 14:48" |
| `query`, `total`, `more`, `older` | on the site: the view the page was drawn for (`area=commons&q=…`), its total, whether there's a next page and how many older conversations are left out. For that view the script keeps the page's list as it stands |
| `me` | `null` when signed out; when signed in, `{id, name, initials, colour, url, shown}`, where `shown` is the member's `show_online` |
| `csrf` | `{{ csrf_token }}` |
| `urls.prefs` | `{% url 'paddock:api_notification_prefs' %}` |
| `urls.here` | `{% url 'paddock:api_here' %}` |
| `badges` | `parade_ring.view_badges(viewer)`: `{mine, mentions}` |
| `channel` | on the site, when the page is filtered to one channel: `{slug, label}`; otherwise `null`. The sandbox leaves it out |
| `threads`, `filters`, `sorts`, `captured`, `today`, `avatars` | the first page's list, as `serialize()` gives it, so the page reads before the first refresh |

On the site, `filters` is `{}` and `sorts` is `{active: [ids]}`: the page
is already drawn for its own address, so the script doesn't filter it again.

The script reads the list from the API with `credentials: 'same-origin'`.
It posts as `parade.js` does (JSON, `X-CSRFToken`):

- Save: `POST save_url {on}` → `{ok, saved}`.
- Delete own thread: `POST delete_url {}` → `{ok, outcome: 'thread'|'opening'}`.
  The warning is the one `parade.js` shows.
- Hide me / Show me: `POST urls.prefs {show_online}` → `{show_online}`.
- Still here: `POST urls.here` every two minutes while the page is in view.
- Start a thread: a member who may post gets `#pr-thread` (only the Django
  page prints it) with a channel `<select>` of the threads URLs
  (`startable_channels`), a title and an opening post. The script posts
  `{title, body, key}` to the chosen channel, as `parade.js` does, and opens
  the new thread. "Start a thread" in New conversation is then a
  `button[data-act="thread-new"]`.

The views carry `data-show` (`''`, `mine`, `mentions`, `following`,
`saved`, `unanswered`), and the script sends `show=` and `older=1` to the
API. For a member, the template should print the member views as
`?show=…` links. Signed out, they link to sign in (as the sandbox page
does), and Unanswered is open to everyone. The "Include older" row reads
`hidden_older`. The "30 days" in its text is `STALE_DAYS`.

Edit appears only while `can_edit` is true, and links to the
conversation's `#edit`. A report is made from inside the conversation,
on the message.

The address follows the view. Picking a topic, area, sort, search or
view updates the address (`?topic=tips&show=unanswered&sort=replies`) and
the tab title. Opening that address shows the same view, and Back and
Forward step through the views. In Django the view should read the same
parameters, so a shared link opens the same list without JavaScript.
Opening a member's own view signed out (`?show=saved`) offers sign in and
drops `show` from the address.

To preview the signed-in states: `paddock/parade-ring/member/` is the
same page with RaceReader in `#pr-data`. `tools/build-parade-member.mjs`
builds it, and `tools/serve.mjs` answers its API under `/sr/member/`.
Run `node tools/build-parade-member.mjs` after changing the page; a test
fails if you forget.
