// The Parade Ring as a signed-in member sees it, for the sandbox.
//
// The Django view prints the same page for everyone, with the member (or
// null) in its boot data and each conversation carrying what is theirs:
// saved and save_url, new, mine, can_edit and delete_url. The sandbox has
// no members, so this module plays one: RaceReader, one of the made-up
// members in fixtures/parade-ring-live.json. tools/build-parade-member.mjs
// uses it to write paddock/parade-ring/member/, and tools/serve.mjs to
// answer that page's API under /sr/member/ as the live API answers a
// signed-in member. Nothing here reaches the live site.

export const MEMBER = {
  id: 9002, name: 'RaceReader', initials: 'RA', colour: '#7a4b0f', url: '/cubs/racereader/', shown: true,
};

// Where the member page's script reads and writes, answered by serve.mjs.
export const MEMBER_API = '/sr/member/paddock/api/';

// What RaceReader has saved, follows and is mentioned in, and how many
// messages are new to them, by conversation id.
export const SAVED = [639];
export const FOLLOWING = [639, 9];
export const MENTIONS = [7];
export const NEW = { 639: 2, 7: 1 };

// The left rail's badges, as parade_ring.view_badges counts them: own
// conversations with something new, and unopened mentions.
export const BADGES = { mine: 0, mentions: MENTIONS.length };

// A conversation as the live API gives it to the member. A race room is
// never "mine" (parade_ring._rooms); a thread they started is, and they may
// delete it. Editing closes a while after posting (edit_until), long past
// for these.
export function decorate(thread, saved = new Set(SAVED)) {
  const mine = !thread.room && thread.author?.id === MEMBER.id;
  return {
    ...thread,
    mine,
    saved: saved.has(thread.id),
    save_url: `${MEMBER_API}c/${thread.slug}/save/`,
    // the card's message, as parade_ring._likes gives it (the sandbox keys it by conversation)
    like_url: thread.excerpt ? `${MEMBER_API}parade-ring/likes/${thread.id}/` : '',
    liked: false,
    like_own: Boolean(thread.author && thread.author.id === MEMBER.id),
    // Report opens the conversation at that message (the sandbox has no message ids: 1 a card)
    report_url: thread.excerpt && !(thread.author && thread.author.id === MEMBER.id) ? `${thread.url}#report-1` : '',
    new: mine ? 0 : (NEW[thread.id] ?? 0),
    can_edit: false,
    delete_url: mine ? `${MEMBER_API}threads/${thread.slug}/delete/` : '',
  };
}

// The member's own views, as parade_ring.browse narrows the list for them.
export function inView(show, thread, saved = new Set(SAVED)) {
  if (show === 'mine') return !thread.room && thread.author?.id === MEMBER.id;
  if (show === 'saved') return saved.has(thread.id);
  if (show === 'following') return FOLLOWING.includes(thread.id);
  if (show === 'mentions') return MENTIONS.includes(thread.id);
  return true;
}
