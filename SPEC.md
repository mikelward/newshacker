# newshacker — SPEC

## Overview

**newshacker** is a mobile-friendly, responsive web **reader for [Hacker News](https://news.ycombinator.com)**, built with React + TypeScript and deployed on Vercel. The goal is to deliver a clean, fast, thumb-friendly reading experience that keeps the familiar HN orange look while trimming the interface down to the features that matter on a phone.

Primary domain: **newshacker.app**. `hnews.app` is also owned and redirects (301) to `newshacker.app`.

"Hacker News" and "Y Combinator" are trademarks of Y Combinator; newshacker is an unofficial third-party client and is not affiliated with or endorsed by YC. The app is always described as a *reader for Hacker News*, never as "Hacker News" itself, and does not use HN's logo as its own.

## Language & spelling

All user-visible copy, identifiers, comments, and documentation use **US English** (e.g. *favorite*, not *favourite*; *color*, not *colour*). This applies to code (variable and component names, localStorage keys, CSS class names) as well as to product text.

## Primary design problem

The existing HN mobile site crams many small, adjacent tappable elements onto each row (title, domain, author, "hide", "past", "web", flag, comments count). On a 6" phone that produces frequent mis-taps. The UX goal of newshacker is to **reduce the number of tap targets per row and give the ones that remain plenty of room**, while keeping the HN look.

We achieve that by:

1. **At most three tap zones per row**, always in the same positions: the row body (title + meta) as a single stretched link on the left, a right-side icon button, and a reserved slot in between for at most one additional action. No hide, no past, no web, no flag, no inline author link, no rank number, no separate comments button. The shipped UI uses only two (row body + right-side button); voting currently lives on the thread page rather than the row (see *Thread action bar*).
2. **Large, well-spaced hit areas.** Minimum 44×44px per touch tappable (Apple HIG / WCAG 2.5.5 AAA — the project floor), ≥8px dead space between adjacent targets. Story rows sit higher at 48px; the thread action bar drops to 36px under a precise pointer (see *Thread action bar*), by pointer type rather than viewport width. **The floor is a property of the target, not of the ink** — a control may paint smaller than 44px as long as its hit area still measures it (maintainer, 2026-09-03). The comment card's footer icons are the case that uses this: they paint 36px on every device and a pseudo-element restores the missing 8px of height as hit area on touch, so the target stays a full 44×44 while the band no longer sets the card's vertical rhythm at 44. The band's height comes from those buttons rather than from the 13px meta text inside them, so at 44px it left 13px of empty button under the toggle glyph — 17px below a collapsed comment's last ink against 11.75px above its first, which is what read as bottom-heavy. Painting 36 brings that to 12px. The expansion is vertical only: widening it would eat the 2px separating neighboring toolbar buttons, which are three *different* actions.
3. **Metadata is display-only.** Domain, points, comment count, and age are plain text inside the row's stretched link; only the row body and the right-side icon button are distinct tap targets today.
4. **The right-side button is a real icon button** on the right, not an inline text link — visually obvious and easy to aim for. On feed views it toggles pinned state (Pin/Unpin); on library views (/pinned, /favorites, /done, /hidden) it toggles the view's own state (see *Library views* under *Story row layout*).
5. **Obvious zones, not clever ones.** A reader should be able to glance at the row and know, without reading, what each tap will do.

## Goals

- Mobile-first responsive layout; also usable on desktop.
- Fast, minimal-JS bundle; good Lighthouse scores.
- Cream background and compact typography reminiscent of HN, with brand orange (`#ef5f00`, a slightly darker shade than HN's `#ff6600` so we don't read as a clone) reserved for the logo mark (a white "n" on an orange tile with a home-indicator pill at the bottom) and accents rather than painting the whole header. The sticky header uses the page surface tokens (`--nh-bg` / `--nh-text`) so the bar, the body, and the mobile browser URL-bar tint all agree. Tap targets are **fewer, larger, better-spaced** than HN's own mobile site.
- Read the main HN story feeds (top, new, best, ask, show, jobs).
- View a story's comment thread (read-only for MVP).
- Optional: log in and upvote stories via HN's existing web endpoints (from the thread page action bar; the story rows stay a two-tap-zone read surface).

## Non-Goals (MVP)

- Submitting new stories.
- Flagging stories or comments.
- Moderation features (hide, mark as dupe, etc.).
- Push notifications.
- Background sync of offline votes/comments.

Deferred rather than ruled out (see *Planned / not yet implemented*
above for the shape we expect to ship):

- **Voting / unvoting** — waiting on the per-item `auth`-token scraper.
- **Submitting comments and replies** — possible future feature once
  voting is stable. Out of scope today.

## Users

- Anonymous readers who just want to browse HN on a phone.
- Logged-in HN users who want to read and upvote from mobile.

## Feature List

### Pinned vs. Favorite vs. Done — three intents, three buckets

"Pin", "Favorite", and "Done" are deliberately separate so no single
action has to do double duty.

- **Pinned (📌)** is your **active reading list**. You pin from a story row
  (pin button, swipe-left, or long-press → Pin). Pins stay until you remove
  them — explicit in, explicit out. The verb pair "Pin / Unpin" makes the
  intent obvious in both directions, which "Star / Unstar" never quite did.
- **Favorite (heart)** is a **permanent keepsake**. You favorite from the
  **article comments view** (thread page) on feeds — a row-level heart on a
  feed would add a fourth tap target and undo the whole "fewer, larger tap
  zones" rule. On the `/favorites` library view the row's right-side slot
  carries an orange filled heart that unfavorites (see *Library views*
  below). Favorites never auto-expire and are not swept. The intent is
  "I loved this and want to remember it", not "I want to come back to this
  soon".
- **Done (check)** is your **completion log**. You mark done from the
  **article comments view** (thread page, action bar) on feeds; on the
  `/done` library view the row carries an orange filled check that unmarks
  done (see *Library views* below). Tapping Done also unpins the story —
  Pin is the active queue, Done is where items go when they leave the
  queue, and a story can't be in both.
  Done stories are filtered out of every feed (same as Hidden, but
  permanent instead of the Hidden list's 7-day TTL). The intent is
  "I engaged with this thread and I'm finished with it", not "not
  interested" (that's Hide) and not "keepsake forever" (that's Favorite).
  Favorites are orthogonal — favoriting and marking done are independent.

**Pin is a shield against every swipe, not just Hide.** On a pinned
row both swipe directions are suppressed — swipe-right (the Hide
gesture) and swipe-left (the Pin gesture). The latter matters
because `addPinnedId` re-writes the entry with a fresh timestamp;
without this shield, a stray swipe-left on a pinned row would
silently reorder the pinned list to the top. The row menu's
"Hide" item is also hidden on pinned rows. A pinned story leaves
the reading list by one of exactly two routes:

- **Done** (normal lifecycle). Marking a story Done from the thread
  action bar also removes the pin (see *Pinned vs. Favorite vs. Done*
  above). Done is where reads go when they leave the queue.
- **Unpin** (explicit, rare). The pin button flips to "Unpin" when
  the row is pinned — tapping it removes the pin without implying
  completion. Useful when a reader pinned a story and later decided
  they don't want to read it after all.

Hide, Sweep, and per-row swipe-right are *never* allowed to remove a
pin. The sweep button already says "Hide unpinned" and skips pinned
rows by construction; the row-level suppression keeps the model
symmetric — a reader can't touch a pin except by Pin/Unpin itself or
by completing the story via Done.

**Hide also shields against Pin, by the same logic.** On a currently
hidden row — visible on `/hidden`, and occasionally on `/favorites`
if a story is both a keepsake and dismissed — swipe-left and the row
menu's "Pin" item are suppressed. `LibraryStoryList` withholds the
`onPin`/`onUnpin` callbacks when `hiddenIds.has(story.id)`, which
is enough to block both entry points in one place. Pinning a story
that's already hidden would reintroduce exactly the pin ∩ hidden
collision the shield rule exists to prevent; a reader who wants a
hidden story back on their reading list unhides it first (via the
row's recover action on `/hidden`, or the feed-header Undo button)
and then pins it.

**The shields are also enforced at the store layer, not just in the row UI.** `usePinnedStories.pin` removes the id from Done and Hidden first; `useHiddenStories.hide` removes it from Pinned first; `useDoneStories.markDone` removes it from Pinned first (and has done so since the Done lifecycle landed). Hide ↔ Done coexistence is *allowed* — Done's "completion log" filter supersedes Hide's "never show again" filter anyway, and a story you read and then hid is a real state. Putting the enforcement in the hooks (rather than the lib-level `add*Id` helpers) means cloud sync's apply path can still write server state as-is without recursive cleanup; server-side merge enforcement is a separate (still-pending) follow-up. The row-level UI guards stay in place as the first line of defense, and these store-layer clears are the second — closing the gap a future caller (sync race, scripted mutation, new UI surface) could otherwise drift through.

**Suppressed gestures rubber-band; they don't silently absorb.** A
blocked swipe (swipe-right on a pinned row, swipe-left on a hidden
row) still tracks the finger — the row translates as the gesture
moves — and snaps back on release. The reader sees the row
acknowledge the gesture, then refuse it, so the shield feels
responsive rather than broken. Implementation-wise, this comes for
free from `useSwipeToDismiss`: the gesture activates whenever any
handler is wired (long-press always is), and on `pointerup` the
direction whose commit-handler is `undefined` falls through to the
hook's `setOffset(0)` snap-back with its existing 200ms CSS
transition. No second hook mode, no per-row flag.

**Every swipe reveals a label that names its outcome.** Behind each
row sit two absolutely-positioned status labels, clipped by the
list-item's `overflow: hidden` and covered by the row's opaque
background at rest; they peek out as the row translates. Each edge
labels what the swipe in that direction will do:

- Left edge (revealed when the finger pushes right): `Pinned` on
  pinned rows (shield), otherwise `Hide` when `onHide` is wired
  (action).
- Right edge (revealed when the finger pushes left): `Hidden` on
  hidden rows (shield), `Pinned` on pinned rows (shield — swipe-left
  is now blocked too; see above), otherwise `Pin` when `onPin` is
  wired (action).

Pinned rows therefore carry `Pinned` on *both* edges; any swipe
reveals the shield label and the gesture rubber-bands.

Shield and action labels share one visual style (small uppercase
muted caption) — the word carries the meaning, not the color.
Readers get both the rubber-band physics and a reason for it in one
gesture: "Pinned" explains why the swipe snapped back; "Hide"
previews what the committed swipe will do. No new DOM elements on
rows that don't need them; the hints render conditionally from
`pinned`, `hidden`, `onHide`, and `onPin` props in `StoryListItem`.
When a row is already opened (article or comments), that same row menu
also includes **Mark unread**, which clears the story's opened entry
from `newshacker:openedStoryIds` (both halves) so the opened dim
treatment is removed immediately and the story drops from `/opened`
without waiting for TTL expiry. Unopened rows do not show this item.

Hidden rows show only on `/hidden` (they're filtered from every
feed). They render with the standard opened/unopened coloring — no
separate "hidden" dim class. The dim modifier existed briefly to
flag pin ∩ hidden collisions on the home feed; under the shield rule
those collisions can't happen, so the extra visual signal has
nothing to say.

A pin ∩ hidden pair can still exist even though the shield rule bars
creating one locally: cross-device sync merges the pinned and hidden
lists independently, and legacy storage from before the shield rule
can carry one too. Such a pair self-heals — the hidden-store's 7-day
TTL expires the hide, leaving just the permanent pin — and until it
does, hide wins the display: both the home feed's off-feed pinned
block and the `/pinned` library filter out any id that is also
live-hidden, so the story shows only on `/hidden` (with a working
Unhide) in the meantime. (A one-shot migration that actively dropped
the pin was retired after 2026-05-15, once every pre-shield hide had
expired.)

The four lists live side by side in the drawer ("Favorites", "Pinned",
"Done", "Hidden") and each has its own localStorage key
(`newshacker:favoriteStoryIds`, `newshacker:pinnedStoryIds`,
`newshacker:doneStoryIds`, `newshacker:hiddenStoryIds`) so one is never
silently interpreted as another. The pinned-stories module performs a
one-shot rename of the legacy `newshacker:savedStoryIds` key so existing
readers don't lose their list. The hidden-stories module does the same
one-shot rename of the legacy `newshacker:dismissedStoryIds` key to
`newshacker:hiddenStoryIds`, which is the current key — the vocabulary
switched from "ignore/dismiss" to "hide" to match HN's own term.

**When the device cannot store the list:** on a browser that refuses
`localStorage` writes — an exhausted per-origin quota, a private window —
a pin, unpin, favorite or hide still takes effect and reads back for the
rest of the session; the store keeps the refused change rather than
letting the row snap back with nothing to say why. What it keeps is the
*change* — the pin, the unpin — not the list that change produced, and it
is replayed onto whatever the device finds stored once storage answers
again: by the next write to that list, or by the next read that finds the
key readable (there is no timer). So an edit made during the outage and
one made in another tab both survive, and what is already stored is never
overwritten by a list assembled while the device was reading nothing.
**It does not survive a reload** — nothing reached disk — so the device
falls back to whatever it last managed to store, plus whatever cloud sync
brings back for a signed-in reader. **And the reader is told**, once per
session, by a toast naming what they can act on: out of storage, storage
blocked, or neither identified. Out of space and blocked access both hold
until the user does something, so they surface on the first refusal; an
unidentified failure could be a one-off and waits to see it repeat.

**Retention today:** Favorite, Pinned, and Done entries (and their
tombstones) are all permanent; Hidden entries (and tombstones) expire
after 7 days. Only Favorite is clearly intended to be forever — see
`TODO.md § Retention policy` for a standing item to reconsider TTLs
for Pinned, Done, and tombstones once we have real usage data.

**Pinned offline warm:** Pinning a story, loading a pinned row from a
library view, or seeing a synced pin on `/pinned` seeds the thread cache
immediately from the row data and then warms the full story, first page of
top-level comments, and AI summaries in the background. The pinned offline
sync (`src/lib/pinnedOfflineSync.ts`) also runs in the foreground at app boot
(after persister rehydrate), on feed/home views, on window focus, whenever the
pinned set changes — same-tab via the change event (which is how a pin made on
*another* device arrives via cloud sync — see *Cross-device sync* below) and
cross-tab via the key-filtered `storage` event (a pin made in another open
tab, for when `queryCacheSync` can't deliver that tab's warmed data) — and
when connectivity returns:
it refreshes stale, missing, or invalidated pinned roots (invalidated =
`prefetchPinnedStory`'s thin feed-row seed whose full-item fetch failed, e.g.
a pin made while offline — the seed sits fresh-but-comment-less until a
successful fetch clears the flag), capped to the newest 30 pins and
one 30-comment batch, so pinned data stays fresh without a background timer,
and — so a cross-device pin is fully readable offline without ever being
opened here — downloads any AI summary (article or comments) that has **never
been cached** on this device and tops up any **missing first-page top-level
comments** (only the absent ids, aggregated into a **single capped 30-id
comment batch per sync run** across everything the run touches — fill stories
and refreshed roots alike: a mixed run merges the fill ids into the root
batch's comment batch rather than issuing a second `/api/items` call.
Pin-time comment batches are best-effort and can fail silently, and without
the top-up such a thread stayed comment-less offline until its root went
stale; ids past the cap wait for a later run — the affected stories are
un-throttled once the batch settles, so the next trigger picks up the tail
instead of waiting out the 6 h window, and each successful batch makes
progress, so repeated triggers converge). **A pin this device has never
downloaded — the cross-device arrival — asks for both summaries blind, in
parallel with the root batch rather than after it.** The precise path
can't ask until the root lands (it keys off `url` / `text` /
`descendants`), which puts two round trips end to end at exactly the
moment the reader is about to tap in; with nothing cached there is
nothing to be precise about. Both endpoints resolve the story
server-side and reject an ineligible one (`no_article`, `low_score`, no
comments) from validation branches that sit *before* the rate-limit gate
and any Gemini/Jina call, so a story that turns out to have no article or
no discussion costs one function invocation, no quota and no model spend;
everything else was going to be fetched a moment later anyway. Those ids
skip the root batch's own summary step, since a blind fetch that *failed*
leaves no cached data and would otherwise be re-asked inside the same
run. The pinned-set-change
trigger runs one macrotask deferred: local pin handlers dispatch the change
event synchronously *before* firing the pin-time warm, so an inline sync
would double-fetch every local pin; one tick later the pin-time root fetch is
in flight and the sync's in-flight guard skips the story.
**A pin this device already had is held until the persisted cache has
restored.** The listeners go up in the entry module, before
`PersistQueryClientProvider` restores, and the boot `/api/sync` prime
(see *The pull is primed at boot* below) merges its answer into the
pinned store inside that window — emitting a change event even for an
unchanged snapshot. Judged against a cache that hasn't restored yet,
every existing pin looks cold: up to 30 roots already on disk get
re-downloaded, each with two blind summary requests, and each stamped
with the 6 h attempt throttle that would then suppress the real
post-restore run. So `startPinnedOfflineSync` snapshots the ids this
device already knew about and skips exactly those — without marking them
attempted — until `notePinnedCacheHydrated()` releases them, which
`main.tsx` calls from *both* the restore-success and restore-failure
callbacks (a failed restore means the cache really is empty, so the
answer is to proceed, not to stay switched off for the session). An id
that arrives *during* the hold is the cross-device pin the prime exists
to deliver: nothing persisted can be waiting for a story this device
wasn't tracking, so it is warmed immediately. The sync path never *refreshes* an
already-cached summary (freshness stays owned by the warm-summaries cron and
the normal thread-open refetch), which is what keeps the earlier "no surprise
Gemini spend on routine app opens" rule intact: a missing summary is fetched
at most once per story per device (per-story attempts are throttled to one
per 6 h, network blips excepted), and it's almost always a Redis cache hit
because the device that pinned (or the cron / warm-on-view path) already
generated the record — a Gemini generation only happens for a story nothing
has ever summarized. Tapping a pinned article can paint from cache even while
the full item refresh is still in flight. Cost: this reuses existing APIs —
at most one Firebase item request for pin-time id-only warms, one
`/api/items` story batch per sync run, one capped `/api/items` comment batch,
and summary endpoint requests only for never-cached summaries (bounded by the
newest-30 cap and the per-story throttle), with no new infrastructure.
Reliability: the warm is best-effort and fail-open; if any request fails, the
pinned row still renders and the thread falls back to whatever cache is
already present or the normal online fetch path. A root batch, summary
prefetch, or comment batch (the root path's follow-up batch and the fill
path's top-up alike) that dies on a statusless network blip clears the
affected stories' attempt throttle so the next trigger (reconnect, focus,
change event) retries; a comment batch that *resolves* but with `null` slots
for some requested ids (`/api/items` reports partial upstream failure as an
HTTP 200 with nulls) likewise clears just the stories whose requested
comments didn't land, and a null *root* slot clears that story's mark the
same way; an HTTP-status failure keeps the 6 h throttle so a
struggling backend isn't re-asked on every sync pull.

**Cross-device sync:** all four lists — Pinned, Favorite, Hidden, Done —
ride `/api/sync` (Upstash Redis, per-user, per-id last-write-wins,
fail-open) for signed-in users. Max 10k entries per list, enforced
server-side with most-recent-first eviction.

**The pull is primed at boot.** `/api/sync` is authenticated by the
session cookie alone, so the GET does not have to wait for the persisted
query cache to rehydrate from IndexedDB and for React to mount far enough
for auth to resolve — a few hundred milliseconds on a phone, all of it
spent before the request that carries a pin made on another device even
goes on the wire, and all of it in front of the item and summary fetches
that pin then needs. `primeCloudSyncPull()` (called from `main.tsx`)
fires it from the entry module and merges the answer into the local
stores as soon as it lands — the stores are what the UI reads and what
the pinned offline warm listens to, so that is the moment a pin from
another device both exists here and starts downloading. `startCloudSync`
then consumes the same response instead of making its own (the merge is
idempotent; its second pass is what sets the push watermarks).

**The snapshot is bound to the session that asked for it.** The GET is
authenticated by the cookie at send time and the response carries no
identity of its own, so a hung request that lands after a sign-out or an
account switch would otherwise write the previous account's lists into
stores the current one reads. A generation counter — bumped whenever a
sync runtime starts, or a running one stops (the boot-time no-op stop,
before auth resolves, doesn't bump and so can't invalidate the prime it
races), **and whenever a login or logout completes** (`useAuth` calls
`noteCloudSyncAuthChange`: a login replaces the cookie while `runtime`
may still be null on a cold boot, and the new account's start would
otherwise find a prime matching its own generation, apply the previous
account's lists, and adopt them as its push watermarks) — is captured
when the prime fires and re-checked before either merge, and again
*after* the response settles: a login or logout bumps the counter the
moment the cookie changes, while React's `useCloudSync` effect is still
a tick from stopping or replacing the runtime, so runtime identity alone
would still call that snapshot current. A snapshot fired under a different generation, one whose generation moved
while it was in flight, or one older than 60 s,
is not applied and `startCloudSync` pulls fresh instead. So is one that
failed: a prime that errors falls back to a normal pull rather than
skipping the initial merge, which would otherwise leave remote changes
missing until a later reconnect or visibility trigger. The prime is
consumed by whichever start reaches it first, whatever the outcome, so
one snapshot can never be applied twice or handed on. The prime is gated
on
`newshacker:cloudSyncSeen` — a boolean, never a username — set when a
pull returns data and cleared on a 401, so a signed-out reader pays one
401 on their next boot and nothing after that. No extra request in the
normal case. A localStorage failure on that hint (privacy mode, quota,
blocked storage) is otherwise invisible — it silently disables priming
for the life of the device, or leaves a signed-out one re-asking every
boot — so it's recorded on the cloud-sync debug snapshot and rendered as
a "Boot hint" row on `/debug`. Sanitized: the operation and the DOM
exception name, no key or value.

**A persisted cache that won't restore says so on `/debug`.** Every
storage-level failure in `idbPersister` fails open to "no persisted
cache", which is exactly what a device that has never persisted one
looks like — and React Query discards the blob and refetches either way,
so the two are indistinguishable from the outside though only one is a
bug. A restore that *throws* (a half-written or corrupt payload) is
therefore recorded: React Query only logs the cause in dev builds and
`PersistQueryClientProvider`'s `onError` takes no arguments, so the
persister's own `restoreClient` wrapper captures it and re-throws (React
Query still discards the blob and fires `onError`, which is what
releases the pinned-sync restore gate), with `main.tsx`'s `onError`
recording a cause-less entry as the backstop for a throw from `hydrate`.
`/debug` renders it above the deployment section — outside the
`/api/status` gate, since a device whose cache won't restore may not
reach the network either. **The error's name only, never its message**:
V8 quotes a slice of the offending input in `JSON.parse` messages, and
the persisted blob holds query data including the signed-in `['me']`
record. The name is what answers the question — `SyntaxError` means the
payload is corrupt, a storage error means the device is.

**`/debug` also reports what the persisted cache costs this device.** The
persisted blob is one JSON string holding the whole dehydrated query
cache: boot must read + parse all of it before any query paints or
fetches (`PersistQueryClientProvider` holds `isRestoring` until then),
and every throttled snapshot re-serializes all of it — both costs scale
with accumulated cache size, which a fresh device or sandbox can't
reproduce. A *Persisted cache* section (outside the `/api/status` gate,
same reasoning as the restore alert) renders: restore duration and blob
size, snapshot writes this session with the latest snapshot's size, and
a live census of the query cache by key family (`comment: N`,
`itemRoot: N`, …) — the census is what shows *what* the cache is full of,
e.g. per-comment entries — those accumulate in memory during a reading
session, but only pinned stories' comments arrive from the persisted
blob (see *Comment bodies persist to disk only for pinned stories*). Sizes, durations, and counts only — never cache
contents (the blob holds query data, the signed-in `['me']` record
included). The section also lists the **last five thread opens**
(session memory only, bounded, never persisted or sent): each as
`#id · N ms wait · root cached/not cached`, where the wait runs from the
thread component mounting to its first commit with content (errors and
not-found states don't record; a successful retry records the full
wait), and cache provenance is judged at commit time from the query's
`dataUpdatedAt` so a root supplied by the persisted blob hydrating
mid-wait counts as cached, not fetched — except on the page-load open,
where only data predating navigation start counts as cached, because the
entry module's deep-link prefetch is itself a fetch inside the measured
wait. The open the page itself loaded
on (reload of an `/item` URL, deep link, PWA relaunch — identified by
the initial URL, not a time window) additionally carries
`M ms since page load`: the wall-clock total from navigation start,
which includes the JS parse, cache restore, and hydrate work that
happens before the component exists. The list is deliberately not
live-synced across tabs — opening a thread in the same tab unmounts
`/debug` first, so the reader always arrives after the opens they're
diagnosing.

### MVP (read-only)

1. **Story feeds**
   - Default (and `/`) is the HN front page (Top); the drawer's Home picker can swap `/` to render `/hot` instead, persisted per-device. URL stays `/`.
   - Tabs / routes also available for: New, Best, Ask, Show, Jobs.
   - **Initial paint is exactly one page (30 stories), matching HN's own web front page.** Additional pages are revealed only when the reader taps the explicit **More** button at the end of the list — no infinite scroll, no auto-prefetch of the next page. Each page is 30 stories. The button disappears when the feed's id list has been exhausted. Hidden stories still count against the 30 (we slice the 30-id window before filtering), so a heavily hidden session can leave fewer than 30 rows on screen; the reader recovers by tapping More.
   - **Pinned stories pinned to the top — but pinning a body row doesn't yank it out from under you.** On a fresh paint, every pinned story is prepended to the top of the feed list in the same row layout — one unified list, pinned rows first (oldest-pinned first), followed by the normal feed. No section header, no duplication: a pinned story is rendered exactly once. This holds regardless of where HN ranks the pin — a story that dropped off HN's front page entirely, *and* a story HN still ranks on a later (not-yet-loaded) page, both surface at the top immediately on first paint. (Previously only "off-feed" pins — those absent from HN's whole id list — were lifted to the top, so a pin sitting on page 2+ stayed invisible until the reader tapped **More**; that was a bug.) **Pinning a row that's already rendered in the body, however, keeps it at its natural feed position** — the click marks it pinned but does not jump it into the top block under the reader's eye. **Consolidation lands on the next feed refetch, not on a local action.** The in-session "stay in body" hold is released on the next feed refetch — a pull-to-refresh, a window-focus refetch, the on-mount refetch, or a **More** page — at which point every in-body pin surfaces in the top block. This fires on *any* refetch, including one that returns byte-identical data: consolidation is keyed off the items query's fetch timestamp (`dataUpdatedAt`), not the item-array reference, because React Query's structural sharing keeps that reference stable across a no-op refetch and array identity would silently miss it. **Sweep deliberately does *not* consolidate:** tapping Sweep hides the unpinned rows around a body pin but leaves the pin exactly where it sits — nothing snaps up, nothing reorders under the reader on a local action. (This is a deliberate change from the earlier "Sweep consolidates" behavior, chosen to match Readmo; restoring a local reorder on Sweep would be a one-line change if that reads better.) (Unpinning a pinned row in either location follows the inverse rule: a top-block pin falls back into the body at its natural position when HN still ranks it; a body-pinned row simply loses the marker and stays where it is.) This keeps the reader's active reading list reachable from the home view without jumping to `/pinned`, while preserving scroll context when they're triaging mid-feed. Item data for a pin already in the loaded feed window is reused, so pinning a visible row doesn't refetch or flicker; only pins outside that window cost a fetch. **A pin outside that window paints from the persisted `['itemRoot', id]` cache the pin warm already filled, so the block renders from disk and the fetch below is only ever a refresh.** Without that, the block was keyed on the whole missing-id list: one arriving pin — a cross-device pin landing from `/api/sync`, typically — changed the key and left *every* pinned row with no data until a fresh `/api/items` round trip landed, i.e. a second of skeletons for rows the app had in hand the whole time. A fresher source reporting the story **dead or deleted removes the row** rather than being skipped: "it's dead now" is an answer, and newer than anything on disk, so the cached copy must not stand in for it. Cost: one extra `/api/items` batch call per feed load when the reader has pins not already loaded — often zero, and a single request for the handful of pins a typical reader keeps, but **chunked at 30, not capped at one**: pins are uncapped (see below), and `getItems` splits the missing ids into `ceil(n / 30)` calls fired in parallel, so 90 off-window pins is three requests. Rides the existing items proxy; no new infra, and $0/month at this project's traffic (see *Float pinned stories onto the feeds* in `IMPLEMENTATION_PLAN.md` for the invocation math). **Failure surface:** any one chunk rejecting fails the whole batch, and the block filters ids it couldn't resolve rather than rendering a placeholder for them. A pin with a warmed `['itemRoot', id]` cache entry still paints from disk, so the failure is invisible; a **cold** pin — just synced from another device, or predating the warm — has nothing to fall back on and **disappears from the feed** until a later refresh succeeds. The main feed itself still renders either way. The `/tuning` Preview opts out of the top block (it leaves pinned rows in their natural position so the rule's full output stays visible).
   - **Feed refresh status (opening after a while).** The persisted React Query cache paints the last-seen list instantly on open, then the feed refetches in the background **when the cached list has gone stale** — every refetch trigger (mount, tab refocus, reconnect) is gated on the app-wide 5-minute `staleTime` (the cache TTL), so opening or refocusing a feed whose snapshot is older than that picks up new stories, while navigating back to a list you were reading seconds ago stays quiet instead of re-checking. (Pull-to-refresh and **More** bypass the TTL to force a check.) The mount trigger deliberately uses React Query's stale-gated `refetchOnMount: true`, *not* `'always'`: the earlier `'always'` ignored the TTL and re-checked on every remount — since opening a story unmounts the feed, that flashed the refresh strip on every "back", far more often than readers expected. A thin status strip at the foot of the list — just above the More / Back-to-top row, so the load-related affordances sit together — reports that background refresh so a stale snapshot is never shown silently: a quiet *"Checking for new stories…"* (with spinner) while the refresh is in flight, and a *"Couldn't load new stories."* row with a **Retry** button when it failed. The strip only appears while rows are already on screen — the first-ever load still owns the loading skeletons / error / empty states. The id-list query (`['storyIds', …]`, the one read that hits Firebase directly rather than the `/api/items` proxy) retries a few times with exponential backoff + jitter (configured via `setQueryDefaults` in `main.tsx`; only statusless network blips retry — never a response that carried an HTTP status, see `feedQueryRetry`) before the failed state shows, so a momentary blip on open self-heals; the "More" page fetch keeps its deliberate bail-on-failure behavior and is not retried. The detection of "showing stale rows because the background refresh failed" relies on the fact that React Query keeps a query's status at `success` (so `isError` stays false) when it already has data and only a refetch fails — see `deriveRefreshState` in `src/hooks/useStoryList.ts`. The `/tuning` Preview opts out of the strip. Cost / reliability: no new network beyond the refetch that already happened; the retry is bounded and scoped to the tiny id-list JSON, so no extra item-proxy or summary spend.
   - **`/offline` — cached stories on this device.** A local-only list of story `itemRoot` cache entries, rendered with the same row layout as the home feed and sorted newest-cache-first. It does not fetch new stories to populate itself; opening a story still follows the normal thread route, which renders whatever cached comments/summaries are present. Hidden and Done stories are filtered out like the home feed, while pinned rows keep the normal Pin/Unpin affordance. Cost: zero network and no new infrastructure for the list itself; it only inspects the local React Query cache. Reliability: if the cache is empty or the browser evicted entries, the page shows an empty state rather than promising unavailable content.
   - Each list item shows: title, domain, points · age, and the comments count — all display-only plain text inside the row's stretched link. The comments segment renders as `"N comments"` normally, and flips to `"N/M comments"` when the reader has unseen comments to catch up on (N = new count since last visit, M = total). The "N new" piece deliberately rides inside the comments segment instead of adding a fourth meta item, per the fewer-tap-targets / lower-density goal.
   - See *Story row layout* for tap-target rules.
   - **Minimum-upvote visibility (`score > 1`).** Every feed filters out stories whose `score` is ≤ 1. HN submissions start at score 1 (the submitter's implicit self-upvote), so `> 1` means "at least one other person has upvoted this." The primary motivation is **signal-to-noise**: this is especially load-bearing for `/new`, which on raw HN is mostly instant self-submits and brand-new drops most readers don't care about — requiring one organic upvote before we surface a story turns `/new` into a meaningful "rising" feed instead of a firehose. On `/top`, `/best`, `/ask`, `/show`, `/jobs`, `/hot` the filter is effectively a no-op because HN's own ranking (or, for `/hot`, the predicate's `descendants ≥ 10` gate on the velocity branch and `descendants ≥ 100` gate on the big-story branch) already pushes score-1 items out — a brand-new self-submit hasn't accumulated either kind of discussion yet, so it can't pass the predicate even though the velocity branch itself no longer enforces a score minimum. The filter is live and per-render: a story excluded on one fetch is pulled back in automatically as soon as a later feed refresh shows its score has risen. There is no persistent "hidden by score" list. As a side benefit, this also closes the "submit-a-link-to-get-a-Gemini-summary" abuse path — the summary endpoints enforce the same `> 1` floor, and a story the feed never renders never triggers a warm.
   - **`/hot` — heavily filtered view.** A route that lists *only* stories matching the same `isHotStory` predicate that drives the row-level Hot flag — `(velocity ≥ 15 points/h ∧ descendants ≥ 10) ∨ (score ≥ 200 ∧ descendants ≥ 100)` (`isHotStory` in `src/lib/format.ts`, defaults in `src/lib/hotThresholds.ts`). Same single predicate for the row flag and the list filter, so the two never disagree; tuning one tunes both. **Per-user tuning** lives in the `<ListToolbar>` collapsible card pinned above the `/hot` list — see *Hot rule card* below. Candidates are the union of `/top` and `/new` source-id slices, deduped across pages. **Pagination is deliberately different from the other feeds**: where `/top`, `/new`, `/best`, `/ask`, `/show`, `/jobs` are 30 *rendered rows* per page, a `/hot` page is 30 *source IDs from each source feed* per page (so up to 60 candidates, usually 0–25 rendered rows after dedup and the `isHotStory ∧ score > 1 ∧ !hidden ∧ !done` filter). Each "More" tap advances both source feeds 30 IDs in lockstep, the page batches `/api/items` for the new candidates, and renders whatever survives the filter. A page may yield 4 rows or 25 — that's the point; auto-filling to 30 hot rows would force hidden pagination and undo the explicit-More rule everywhere else. **One exception, to keep More from reading as a dead button:** if a tapped page survives the filter to *zero* new **renderable** rows, the tap keeps advancing pages until at least one renderable row surfaces or both source feeds are exhausted. "Renderable" is the full render-time test, not just `isHotStory`: the chase counts the rows the list will actually show after its `score > 1 ∧ !hidden ∧ !done` filter too — so a page whose only hot row is one the reader has hidden or marked done does **not** stop the chase (otherwise the renderer would drop that row and the tap would surface nothing). This is "reveal *something* per tap," not "fill to a row count" — a tap still stops at the first page that yields a renderable row (so it might add 1 row or 20), it just never strands the reader on a tap that revealed nothing while more pages remain. The chase decides off each page's fetched data as it lands, so it stays a single user gesture. Once both source feeds are exhausted the More button doesn't disappear — it stays as the disabled, grayed "No more stories" affordance (see *Bottom action bar* below). **Pinned stories still pin to the top** exactly as they do on `/top`: a pin is the reader's reading list, not the predicate's, so every pin is lifted to the top block and removed from the body — a pin that has dropped off both source feeds (or cooled below the hot threshold) stays anchored on `/hot` until the reader explicitly unpins or marks it done. Empty state: one line ("Nothing hot right now.") with a link to `/top`; no spinner, no auto-retry — pull-to-refresh (or a browser reload on desktop) is the recovery path. The `<ListToolbar>` stays visible above the empty state, so a user who has accidentally turned both rule branches off (or set thresholds too high) can fix it without leaving the route. **Reachable from the left-nav drawer's Feeds section**, slotted between Top and New so it sits next to the closest-related feed; `/` keeps rendering Top by default, and the drawer's *Home* picker (`useHomeFeed`, localStorage key `newshacker:homeFeed`) lets a reader promote `/hot` (or any future home option) to `/` without renaming the route — deep links like `/top` and `/hot` remain explicit for shareability, only `/`'s content tracks the preference. **Home discovery banner.** A one-row dismissible promo link lives inline in `<ListToolbar>` when the home feed is `top` (the default) — same bar as Undo / Sweep, not a separate row above the list. The link is a stretched `<Link>` to `/hot` ("Try the Hot view"); to its right sits a 40×40 transparent dismiss button (`×`) shaped like `.list-toolbar__button`, then the existing right-aligned Undo / Sweep group. Once dismissed, the flag persists to `localStorage` under `newshacker:homePromoHotDismissed` (`'1'` ⇒ dismissed) and the link never re-renders for that device — the rest of the toolbar (Undo / Sweep) stays in place, and there is no un-dismiss path, no expiry, no cross-tab sync (the second tab would just hide a link the first tab already hid, which is fine). Suppressed automatically when the reader has already promoted `/hot` to home (`homeFeed === 'hot'`), since the destination they're being nudged to is already the page they're on. No interstitial, no toast, no badge on the drawer entry — this is the one nudge. Revisit removing it once `/hot` adoption is high enough that the nudge is no longer doing work. **Cost:** one extra `<feed>stories.json` ID-list fetch per page (tiny JSON array, edge-cached by Firebase) and up to 30 extra `/api/items` lookups vs. a normal feed page (~2× the items-proxy traffic per `/hot` load), all on the existing items proxy with no new infra, no new vendor, $0/month at any traffic this project will see. **Reliability:** if either source feed errors, the page degrades to whichever survived rather than blanking — the predicate applies the same way over whichever candidate set survives, so a single source feed still surfaces both fast risers and big stories from that side.
   - **Hot rule card.** A compact transparent toolbar pinned above the `/hot` list view — this is the shared **list toolbar** (`<ListToolbar>` in `src/components/ListToolbar.tsx`, see *List toolbar*) carrying the Hot customize button on the left, alongside the Undo and Sweep buttons that every list view shares on the right. Full-width and edge-to-edge with the same 12px gutter as `.story-row`'s padding so the customize button aligns to every story row's content edge. Collapsed (default), the customize button is a single 40×40 borderless icon button (Material Symbols `tune`, accessible name "Customize Hot rule"). Tapping the button reveals the customize panel inline below, where two `<fieldset>`s — **Top** (high-score branch: `score ≥ topScoreMin ∧ descendants ≥ topDescendantsMin`) and **New** (fast-rising branch: `velocity ≥ newVelocityMin ∧ descendants ≥ newDescendantsMin`) — each carry an enable checkbox + two `<input type="range">` sliders, plus a "Reset to defaults" button. Each branch can be turned off individually; off means that disjunct of the OR evaluates to `false` (so it stops contributing rows, narrowing `/hot`). Both off → `/hot` is empty, the customize button picks up a small orange warning dot (the cue without forcing the panel open), and the panel — when expanded — surfaces an inline "Both rules are off — turn one on to see stories" hint. **Comparisons are `≥`** (not `>`), so dragging an individual slider to 0 effectively removes that gate from its branch while keeping the other gate active. **Persistence:** localStorage key `newshacker:hotThresholds`, written via `setStoredHotThresholds` (which always stamps `at: Date.now()` for last-write-wins). On read, values are clamped to bounds *and* snapped to the slider's `step` — a hand-edited or older synced `topScoreMin = 201` is normalized to 200 before reaching the `<input type="range" step={10}>` so the thumb always lands on a representable position. Pristine devices have no record and fall back to `DEFAULT_HOT_THRESHOLDS` (the production defaults), so unconfigured users see today's behavior unchanged. **Cross-device sync:** signed-in users sync the record via the existing `/api/sync` endpoint as a singleton LWW field alongside `avatar` (`SyncState.hotThresholds`); a fresh device picks up the saved rule on first pull. No new endpoint, no new env vars, no new infra; new failure mode is "KV down → fall back to localStorage", which already exists for the four lists. **Toolbar placement** is a sibling of `<StoryListImpl>`, not a wrapper — so the empty-state, error-state, and skeleton renders below it and the toolbar stays visible in every state. **TODO(naming):** the labels "Top" and "New" collide with HN's `/top` and `/new` feed names; chosen deliberately to defer the bikeshed, revisit once a clearer convention surfaces. **Future work:** a freeform expression editor (the one `/tuning` uses) could replace the four-slider shape for power users — deferred until there's actual demand, since allowing arbitrary user-typed JS expressions to be synced cross-device would require either a structured DSL (replace `new Function()` with a JSON AST + interpreter) or accepting the cross-user-injection risk on devices that pull a synced expression. Not worth the engineering until someone asks.

2. **Thread view**
   - Story header (title, link, points, author, age, text if self-post). The title itself is a secondary tap target for the article URL (opens in a new tab); the HN-orange "Read article" button on the action bar below stays the primary affordance. Self-posts render the title as plain text since there is no external article. See *Thread action bar* for details.
   - **Article summary card** (AI, Gemini 2.5 Flash-Lite) above the action row, for any story with something to summarize — link posts (summarized from the fetched article via Jina) and self-posts (Ask HN / Show HN / text-only, summarized directly from `text`). Auto-runs on load. Stories with neither a `url` nor a `text` body (rare) don't render the card.
     **The summary is a single sentence in the third person, naming its subject** — a claim about the subject rather than a description of the article ("The article argues that…"). It previously asked for the point *in the author's voice*, which reads correctly on the first-person essays HN skews toward but wrong on the news articles and press releases it also carries: there the author is a reporter writing about someone else, so the summary adopted the *subject's* voice and said "We have…" instead of naming who. For a **self-post the submitter is the subject**, so the sentence names them by HN username ("hnuser is looking for a tool that…"), falling back to "the submitter" when the story carries no author rather than letting the model invent a handle. Where a linked article is a first-person account whose writer is never named, the summary may call them "the writer" — same reason.
   - **Comment summary card** (AI, Gemini 2.5 Flash-Lite) between the meta line and the comment list, for any story with at least one top-level comment — including self-posts (Ask HN, Show HN). Renders 3–5 short insights. Auto-runs on load. Reuses the same card visual as the article summary.
   - Nested comments, each collapsed by default with a 3-line body preview. See *Comment row layout*. Top-level comments load a page at a time as the reader scrolls, but every top-level kid is reserved up front as a fixed-height placeholder so the scroll height doesn't keep growing — see *Comment batching → Infinite scroll*.
   - Deep-linkable: `/item/:id` — `:id` may be a story or a comment.
     Comments render a **filtered comments-page view** rooted at the
     focused comment: a header carrying the article context (eyebrow
     "Comment on", root-story title as a heading link resolved by
     walking up the `parent` chain, opt-in "Summarize article" button —
     see below), then the comment subtree itself, rendered via the
     same `<Comment>` the story view uses. The focused comment opens
     in its expanded state (body unclamped, action toolbar visible,
     "Comment on" eyebrow text); its replies render in the normal
     collapsed-with-3-line-preview state, just as they would when an
     expanded comment is encountered in a story thread. The eyebrow
     stays "Comment" while the parent walk is in flight or if it
     can't reach a story. Story-only chrome — title link, story
     action bar, comments-summary card — is omitted. Parent-comment
     escape is a known TODO (see `Thread.tsx`); for now the only
     upward link is to the root story.
   - **Article SummaryCard on the comment view is lazy.** Below the
     story-title heading, the comment view renders a small
     "Summarize article" button instead of the auto-running SummaryCard
     used on story pages. Tapping the button mounts the same
     `<SummaryCard>` (which auto-fetches via `useSummary`) and the
     button is replaced by the result. Rationale: the reader on a
     focused-comment view came for the comment, not the article — so
     auto-firing a Jina + Gemini summary on every comment-page visit
     would surface AI compute the reader didn't ask for and would warm
     summaries for stories that may never get a story-page visit.
     Server-side caching by `storyId` means popular-story summaries
     stay free, but the gate keeps the cold-compute path off the
     default path on the comment view. Suppressed entirely when the
     root story has no `url` and no self-post body (nothing to
     summarize), so the affordance only appears when it's actionable.
     The CommentsSummaryCard is intentionally not surfaced on the
     comment view — its content is "what the wider thread is saying",
     which is a different question from the focused comment.

3. **User view (minimal)**
   - `/user/:id` shows karma, created date, about text, and the user's
     5 most recent comments **grouped by the article they were posted
     on**. Each group has the root story's title as a heading link to
     `/item/<storyId>`; under the heading, the comment snippets render
     as plain-text cards linking to `/item/<commentId>`. Comments
     whose root story can't be resolved render in an unheaded fallback
     group rather than getting dropped. Submitted stories are skipped
     from the inline list (they may still appear as the parent story
     for other comments). A "View all comments on Hacker News →" link
     below the list points at `news.ycombinator.com/threads?id=<id>`
     for the full history.
   - Implementation: one `/api/items` batch fetch of the first 15 IDs
     from the user's `submitted` list, filtered to non-dead,
     non-deleted comments. Then a parent-chain walk fetches one
     additional `/api/items` batch per level (deduped, capped at 10
     levels) to resolve each comment's root story; comments under the
     same story share a group. The section is hidden entirely when
     the user has no submissions; an inline error state with Retry
     covers a fetch failure on the recent-items batch.
   - Cost note (per AGENTS.md rule 11): one extra `/api/items` call
     per parent-chain level on top of the recent-items batch — in
     practice 1–3 extra batches per user-page load, since most HN
     comments are 1–3 levels deep and the walk dedupes parent IDs
     across the 5 visible comments. Same edge cache, same proxy, no
     new infra. Free-tier safe at any traffic the app is realistically
     going to see.
   - Deferred enhancements (TODO): surfacing the parent comment a
     reply was made to inline above each snippet; rendering the cards
     with an expand-in-place affordance instead of always navigating
     to the focused comment view at `/item/<commentId>`.

4. **Navigation & Chrome**
   - Sticky header with the orange "n" tile mark (home-indicator variant), wordmark, and current feed name.
   - Top nav tabs for feed switching, integrated into the header.
   - Back button on thread/user pages.
   - Screen transitions: a new screen slides in (an eighth of the width plus a fade, 250 ms), matching the Android apps; Back and forward don't animate, leaving the phone's back-swipe animation to the browser. React's `<ViewTransition>` drives it (`PageTransition`); see NAVIGATION.md.

### Accounts (shipped)

5. **Login via HN**
   - Users sign in with their existing news.ycombinator.com username and
     password — we do **not** maintain our own identity system. Credentials
     are posted through our `/api/login` serverless function to
     `https://news.ycombinator.com/login` (form body `acct=<u>&pw=<p>&goto=news`).
     On success HN returns a `Set-Cookie: user=<username>&<hash>` header;
     we capture the value and re-set it on our own origin as an HTTP-only,
     Secure, SameSite=Lax cookie named `hn_session`, alongside an
     equally HTTP-only `hn_session_sig` cookie: an HMAC-SHA256 of that
     value keyed by the server-only `SESSION_SECRET`. The browser cannot
     send cookies to news.ycombinator.com from our origin, so every future
     write (vote, etc.) goes through a serverless function that attaches
     the HN cookie server-side. The raw HN cookie value is **never**
     exposed to client JS.
   - The username is parsed from the HN cookie value (`username&hash`,
     ampersand-separated) and returned in the login response. `GET /api/me`
     returns `{ username }` when the session cookie carries a matching
     signature, `401` otherwise — used on client boot to rehydrate auth
     state without a round trip to HN.
   - **Signed sessions.** Every endpoint that trusts the username in
     `hn_session` without asking HN (`/api/me`, `/api/sync`,
     `/api/connect-token`, `/api/admin-telemetry-action`) first checks
     `hn_session_sig` against its own HMAC of the cookie value
     (constant-time compare). A missing or mismatched signature reads as
     signed out, so only a cookie `/api/login` issued after HN confirmed
     the password is accepted. Endpoints that forward the cookie to HN
     (vote, favorites, `/admin`) still send the raw HN value. If
     `SESSION_SECRET` is unset in a deployed environment, login answers
     `503` and every cookie reads as signed out, with an error in the
     function log; local dev and tests fall back to a built-in dev-only
     key. Rotating `SESSION_SECRET` signs everyone out once; they sign in
     again as usual.
   - **Auth survives transient failures and refreshes in the background.**
     The `['me']` query is persisted, so a returning reader paints
     signed-in instantly. Only a real `401` (the origin's proof the
     session cookie is gone) flips them to signed-out; any *ambiguous*
     `/api/me` failure — offline, a deploy-window 5xx, a service-worker
     error page mid-update — keeps the last known-good user instead of
     blanking the header to the anonymous avatar. (Previously a single
     failed `/api/me` overwrote the signed-in state with "anonymous" and,
     because the query was fresh for an hour with no background re-check,
     stayed stuck there until the reader manually signed in again.)
     Recovery needs no user action: the query re-checks on tab refocus and
     on reconnect (both stale-gated to at most once an hour), and the
     reconnect refetch rides the same connectivity-recovery probe the feed
     uses, so a logged-in state a boot-time blip couldn't confirm self-heals
     the moment the network returns. A cached, pinned thread renders from
     the persisted cache regardless of auth state — reading offline never
     depends on `/api/me` answering.
   - **An unexpected sign-out says so.** When the server answers `401` in a
     browser that was signed in and never tapped **Log out**, a notice under
     the header reads "You were signed out. Sync is off." with **Sign in** and
     a dismiss button. It survives reloads until one of them is used. The
     browser remembers only that it should be signed in, never as whom.
   - **A security check on sign-in is named.** If the host's bot check answers
     instead of `/api/login`, the form says so and offers **Reload** rather
     than a generic failure.
   - `POST /api/logout` clears both cookies. Since the HN cookie lives on
     news.ycombinator.com, logging out of newshacker does not log you out
     of HN itself (by design).
   - Credentials pass through our server in plaintext over TLS, as the
     only way HN accepts them. We do not log, store, or cache the password
     anywhere; only the resulting opaque HN cookie is persisted (as the
     `hn_session` cookie on the user's browser). The login page carries
     a short, honest disclosure to that effect.
   - **Login dialog (modal).** Logged-in actions reachable from inside
     a feed or thread (Upvote on the thread action bar, Upvote /
     Downvote on a comment) open a global modal sign-in dialog rather
     than yanking the reader to `/login` and losing their place. The
     dialog hosts the same `<LoginForm>` the `/login` route uses
     (single source of truth — no duplicated state machine for
     username / password / error / submit) and carries the same trust
     disclosure. Opened by the caller via `useLoginDialog()`
     (`openLoginDialog({ reason })`); `reason` becomes the heading
     ("Sign in to upvote", "Sign in to vote") so a reader who taps a
     button two seconds after page load isn't asked "Sign in to
     Hacker News" out of context. Dismissed via the close button,
     scrim tap, Escape, or a successful login. If the viewer is
     already authenticated when `openLoginDialog` is called, the
     provider silently no-ops — the caller doesn't have to check
     first. The dialog mounts once at the App level inside the
     `LoginDialogProvider`, just below `ToastProvider`. Direct visits
     to `/login` still render the full-page form (deep-link / shared
     URL case); the dialog is the in-place complement.

6. **Account UI** (header chip, not drawer). The sticky header
   gains a single always-visible account control on the far right — one
   extra tap target, 48×48 hit area, on every page. Surfacing auth
   state in the header (rather than behind the drawer) means a first-time
   visitor can see "this app has a login" without exploring the menu.
   - **Logged out:** a text `Sign in` button that navigates to `/login`.
   - **Logged in:** a 32 px circular **initial avatar** — the user's
     first letter on a color-hashed disc (color deterministically
     derived from the username hash, chosen from a non-orange palette
     so it never clashes with the brand mark's orange `n`). Tapping
     opens a small popover with the username, karma (via the existing
     Firebase `getUser` path, cached through React Query), a link to
     `/user/:username`, and a `Log out` button. Closes on Escape,
     outside press, or after a menu selection. Dismissal is the shared
     dropdown contract (`usePopoverDismiss`, also used by the overflow
     menu): **the first press outside only dismisses** — its trailing
     click is swallowed, so it never also activates whatever was tapped.
   - **Profile picture on top of the initial.** The letter-on-color
     disc is the baseline (offline, zero requests, deterministic), but
     a real picture can be layered over it. By default the header
     avatar tries `https://github.com/<hnUsername>.png?size=64` —
     GitHub's public, unauthenticated, CDN-served avatar endpoint —
     assuming the HN username is also a GitHub username. If the
     request 404s (no such GitHub user) or otherwise fails, the
     `<img>` errors, is unmounted, and the letter underneath is
     already painted, so there's no visual fallback flicker.
     Users can override this via the header menu's **Edit avatar**
     item: they can enter a different GitHub username, switch to
     Gravatar (enter an email — hashed with SHA-256 in the browser
     before the request), or turn pictures off entirely. Preferences
     live in `newshacker:avatarPrefs` (shape
     `{ source: 'github' | 'gravatar' | 'none', githubUsername?, gravatarEmail?, gravatarHash?, at? }`,
     where `at` is the Date.now() of the last save, used for
     cross-device LWW). For signed-in users, the `source`,
     `githubUsername`, `gravatarHash`, and `at` travel over
     `/api/sync` alongside Pinned/Favorite/Hidden so a picture
     override set on one device propagates to every other device.
     The raw `gravatarEmail` is intentionally **never** sent — only
     the SHA-256 hash leaves the device, so Gravatar email doesn't
     land on our server. On a new device the edit form's email field
     will be empty (we can't un-hash); the user can retype it if they
     want it echoed back for display, but the picture itself already
     works from the synced hash.
     The picture is rendered **only on the header avatar** — not on
     commenters or story posters, because HN usernames ≠ GitHub
     usernames in the general case and showing a stranger's face on
     another commenter would be a confident misattribution.
   - **Cost/reliability (rule 11).** Zero new infra and no new
     server-side dependencies. One extra public GET per session from
     the user's browser to github.com (or gravatar.com), both
     free-tier-forever CDN endpoints at any plausible scale for this
     app. New failure modes: both endpoints can 404 or time out; both
     degrade cleanly to the existing letter circle via `<img onError>`.
     Minor privacy consideration: fetching the picture tells
     github.com / gravatar.com that a user visited newshacker and
     what their HN username is; this is acceptable because the user
     is the one whose avatar is being shown (no third-party
     commenter avatars, so no fan-out across an entire thread).
   - **Why not also in the drawer.** The drawer's `App` section
     already carries static entries (Settings, Help, About); the header
     chip is the single canonical auth surface and the drawer stays
     focused on navigation.

7. **Voting & unvoting stories (shipped).** Each HN story page carries a
   per-user, per-item `auth` token in its vote link
   (`vote?id=<id>&how=up&auth=<token>&goto=news`). To cast a vote we
   need the user's session cookie (already have, from Login) **and**
   the per-item `auth` token, scraped from the rendered HN HTML for
   that item. `/api/vote` does the scrape + forward; the client calls
   it optimistically — the **Upvote button on the thread page action
   bar** (see *Thread action bar*) flips to orange on tap, a
   localStorage-backed per-user set (`newshacker:votedStoryIds:<user>`)
   keeps the arrow orange across reloads, and a failure (401 session
   expired, 502 HN HTML changed or item locked) rolls the local state
   back and toasts. Unvote uses the same endpoint with `how=un`. HN
   does not expose "which items have I voted on" via the Firebase API,
   so the local set is best-effort — a vote cast on another device
   shows the arrow as un-voted here; tapping it then 502s (HN's item
   page won't render a `how=up` link for an already-voted item) and we
   toast the failure. Acceptable for the MVP.
   - **Why on the thread page, not the row.** The story row is a
     focused browsing surface with exactly two tap zones (row body,
     pin). Adding a third target there — tiny by necessity, on the
     left of a scrolling list — would both mis-tap frequently and
     encourage hit-and-run voting without reading. The thread page
     already carries the reader's full context (title, domain, AI
     article summary, AI comment summary, the comments themselves),
     so an intentional tap on an action-bar button there is both
     easier to hit and a more deliberate act.
   - **Not yet shipped (follow-ups):** voting on individual comments
     (same mechanism, different tap target — see *Comment row layout*
     for the reserved slot), downvoting comments (only available to
     accounts with enough karma on HN, so the client needs to decide
     when to render the second arrow), and a pending/animation state
     during the in-flight POST (see `TODO.md` §
     *Optimistic-action feedback*).
   - **Cost/reliability (rule 11):** no new infra; two HN fetches per
     vote (item-page scrape + vote replay). Free on Vercel Hobby.
     Fragile point: HN HTML markup — the anchor scraper breaks if HN
     restructures vote links. Blast radius is small (the vote toast
     errors out; the read path is untouched). Per SPEC Non-Goals,
     there is no offline queue for votes — a vote attempted while
     offline toasts immediately and does not retry on reconnect.

### Planned / not yet implemented

8. **Cross-device sync of Pinned / Favorite / Hidden / Avatar prefs
   (shipped).** Each of the three lists plus the avatar-prefs record
   mirrors to a `/api/sync` serverless endpoint backed by the
   existing Upstash Redis (the same store powering the AI summary
   cache). Identity is the HN username from the signed `hn_session`
   cookie (see *Signed sessions*) — no separate signup. Lists are `{ id, at, deleted? }` tuples;
   "deleted" is a tombstone so an unpin on device A cannot be
   resurrected by device B's stale local pin. Merge is last-write-
   wins per id, with the latest `at` winning. Avatar is a single
   record `{ source, githubUsername?, gravatarHash?, at }` with LWW
   on the single `at`; the raw `gravatarEmail` is **deliberately
   never sent**, so a user's email doesn't end up on our server and
   the switch-device flow shows the hashed picture but an empty
   email field in the edit form. Device-local defaults have no `at`
   (treated as 0 for LWW), so the server's record always wins on
   first login from a new device — solving "I set my override on
   my laptop but my phone still shows the default GitHub handle."
   The client pulls on sign-in and on reconnect, and debounces local
   changes (~2 s) into a single POST for whatever changed since the
   last successful push. **The debounce is flushed the instant the tab
   hides** (`visibilitychange` → `hidden`, plus a `pagehide` fallback
   for iOS/bfcache): a change made moments before the reader leaves —
   e.g. marking a story done, which navigates back to the list and
   often precedes a tab-switch — is POSTed right away instead of being
   lost in the debounce window if the browser freezes or discards the
   page. Only the flush POST is sent with `keepalive: true` (so an
   in-flight request survives unload); the regular debounced POST is a
   normal fetch. keepalive bodies share a ~64 KB browser budget — far
   below the 256 KiB the endpoint accepts — so an oversized flush delta
   (a heavy reader with thousands of entries) falls back to a normal
   POST rather than failing client-side; that still completes when the
   page merely backgrounds. A hide with nothing pending sends nothing.
   The flush deliberately does **not** fire when a sync POST is already
   in flight: `/api/sync` merges with a non-atomic get/merge/set, so the
   client keeps at most one POST in flight at a time (the `pushInFlight`
   lock), and a second overlapping request could clobber the edit it's
   meant to save. The narrow consequence — an edit made *during* an
   in-flight push, immediately followed by a tab close — syncs on the
   next app open instead of during that unload; it's never lost locally.
   Closing that window would need an atomic server-side merge (see
   `TODO.md` § "Atomic /api/sync merge"). Fails open: if the sync
   endpoint is down, `localStorage` keeps working exactly as today —
   sync is purely additive. A store outage answers `503`, never empty
   lists, so a client can't mistake it for a successful sync. When the
   host's bot check is what blocks sync, a notice under the header says
   so and offers **Reload**. `/debug` counts waiting changes even while
   signed out, or says it can't know if this browser has never completed
   a sync.
   - **Opened/read history is out of scope for v1, and may stay that
     way.** The `newshacker:openedStoryIds` store grows fast (one
     entry per story tapped, unbounded in principle) and its
     semantics are "noisy recent activity" rather than "curated
     intent", so the utility of syncing it is unclear — it's not a
     committed follow-up, just an open decision. `TODO.md` keeps
     notes for a future self in case we ever do decide to tackle it
     (cap ~5 k ids per user, probably whole-blob LWW per device
     rather than per-id tombstones, since losing a read mark in a
     conflict is cheap).
   - **Cost/reliability (rule 11):** reuses existing Upstash Redis; at
     ~1 KB × 3 lists + a <200-byte avatar record per user, thousands
     of users still fit the free tier. New failure mode: sync
     endpoint down — localStorage still works, no user-visible
     breakage. No additional external API calls and no new failure
     modes introduced by the avatar extension (same endpoint, same
     store, same fail-open behavior).

9. **Favorites round-trip with Hacker News (shipped).** For
   logged-in users, the newshacker favorite heart is mirrored to HN
   best-effort in both directions.
   - **Bootstrap pull.** On sign-in and app start, the client calls
     `/api/hn-favorites-list`, which scrapes
     `news.ycombinator.com/favorites?id=<user>` with the HN session
     cookie and returns the deduplicated story IDs. The client merges
     those IDs into the local `favoriteStoryIds` store with `at: 0`,
     so any subsequent local action wins the last-write-wins race.
     Local tombstones are preserved — an unfavorite recorded locally
     isn't resurrected by an HN entry the user hasn't yet had a
     chance to push.
   - **Write queue.** Each user-originated favorite/unfavorite is
     enqueued into a per-user `newshacker:hnFavoriteQueue:<user>`
     localStorage queue (coalesced — a favorite+unfavorite pair for
     the same id cancels before it ever reaches HN). A client-side
     worker drains the queue through `POST /api/hn-favorite`, which
     scrapes the per-item auth token off the item page and forwards
     the fave action to HN. On transient failures the entry backs off
     (2 s → 5 min capped) and retries; after 10 attempts it's
     dropped with `lastError` recorded. A 401 from HN stalls the
     worker until the next sign-in.
   - **Local wins.** Local favorites state remains authoritative for
     the UI. A queued write that eventually gets dropped doesn't roll
     local state back — the only observable effect is that HN's
     favorites page stays out of sync until the user retaps. This is
     the deliberate counterpart of the optimistic tap.
   - **Logged-out users** are unaffected: the queue is never
     consulted, the bootstrap pull never runs, favorites stay
     local-only exactly as before.
   - **Cost/reliability (rule 11):** 2 HN fetches per enqueued action
     (scrape + fave) + 1 Vercel invocation. Bootstrap is bounded at
     20 HN pages (600 favorites) per sign-in. No new infra — reuses
     the existing `hn_session` cookie. Fragile point: HN HTML shape
     changing; blast radius = HN round-trip stops and local state
     keeps working.

10. **Submitting comments and replies** is out of scope today (see
    *Non-Goals* below) but is a candidate for a future phase once voting
    is stable. Writing comments uses the same HN cookie + per-item `auth`
    token pattern as voting.

## Data Sources

### Read API — Firebase

Base: `https://hacker-news.firebaseio.com/v0`

| Endpoint | Purpose |
|---|---|
| `/topstories.json` | Top 500 story IDs |
| `/newstories.json` | New stories |
| `/beststories.json` | Best stories |
| `/askstories.json` | Ask HN |
| `/showstories.json` | Show HN |
| `/jobstories.json` | Jobs |
| `/item/<id>.json` | Story, comment, poll, or job |
| `/user/<id>.json` | User profile |

Story/comment shape (fields we care about): `id`, `by`, `time`, `title`, `url`, `text`, `score`, `descendants`, `kids`, `type`, `dead`, `deleted`.

### Write "API" — scraping HN HTML

HN does not expose a write API. Login and voting are done by driving the normal web forms:

- **Login**: `POST https://news.ycombinator.com/login` with `acct`, `pw`, `goto=news` → sets a `user` cookie.
- **Vote**: `GET https://news.ycombinator.com/vote?id=<id>&how=up&auth=<token>&goto=news` with the `user` cookie.
- **Auth token**: scraped from the rendered HTML of a story listing or item page. We'll parse with a light HTML parser (e.g. `node-html-parser`) on the server.

## Architecture

```
+-----------------+       +----------------------+       +-----------------------+
|  React SPA      | <---> |  Vercel Serverless   | <---> |  news.ycombinator.com |
|  (Vite)         |       |  Functions (/api/*)  |       |  + Firebase HN API    |
+-----------------+       +----------------------+       +-----------------------+
```

- **Client**: React + TypeScript, Vite, React Router, TanStack Query for data fetching/caching.
- **React Compiler**: enabled for all builds (default `infer` mode) so components and hooks are auto-memoized — we no longer hand-write `useMemo`/`useCallback`/`React.memo`. `@vitejs/plugin-react` v6 runs the JSX transform through oxc and dropped its `babel` option, so the compiler is wired as a separate `@rolldown/plugin-babel` pass using the plugin's exported `reactCompilerPreset()` helper (see `vite.config.ts`; the wiring is regression-guarded in `vite.config.test.ts`). No `target` override — the default targets React 19 and imports the memo cache from `react/compiler-runtime` (no `react-compiler-runtime` shim). The Rules-of-React ESLint rules (`eslint-plugin-react-hooks` `recommended-latest`, already active) are the compile-time guard that keeps new code compilable; `npm run react-compiler:check` runs the healthcheck (176/176 components compiled cleanly at adoption). The compiler pass is skipped under Vitest (`!isTest` in `vite.config.ts`), so tests assert behavior, not the memoized output. **Cost/reliability:** build-time only — zero runtime cost and no new external calls or services (per CLAUDE.md rule 11). The one measurable cost is a slower build: `@rolldown/plugin-babel` dominates the Babel pass (~67% of build time; local `vite build` went from roughly 3s to ~6s). This lands on CI and the Vercel build, never on the user's device — the shipped bundle is smaller-or-equal and faster at runtime. New failure mode is confined to build time (a future component the compiler can't compile fails the build rather than shipping broken), which the ESLint rules surface first.
- **Read path**: client calls Firebase HN API directly (CORS-enabled, cacheable).
- **Write path** (login/vote): client calls our own `/api/login`, `/api/vote`, `/api/me`. Serverless function sets an **HTTP-only** cookie on our own origin that contains the HN `user` cookie value. On subsequent writes the function reads our cookie, attaches it as `Cookie: user=...` to the HN request.
- **No DB** — state lives in HN's cookie + client query cache.

## Story row layout

This is the single most important UI decision in the app, so it is specified in full.

```
┌──────────────────────────────────────────────────────────┐
│                                                          │
│   Story title goes here, wrapping to two lines           │
│   if needed.                                             │   ☆
│   example.com · 3h · 412 points · 5/128 comments · hot   │
│                                                          │
└──────────────────────────────────────────────────────────┘
   ^                                                          ^
   |                                                          |
  Row tap → thread (/item/:id)                               Pin toggle:
  (title + meta share one stretched link)                   pin / unpin
```

Tap zones — there are never more than three, and the shipped UI uses two:

- **Row body** — the title and meta line share a single stretched `<Link to="/item/:id">`, so a tap anywhere on the row opens the thread. The article itself is opened from a prominent "Read article" button on the thread page. Self-posts behave the same way (they've never had an external article to begin with).
- **Right-side icon button** — a real icon button on the right, not an inline text link. Has its own 48×48px hit area and ≥8px horizontal gap from the row body. On **feed views** (Top / New / Best / Ask / Show / Jobs / Hot, and the pinned rows prepended to the home feed) this is the **Pin/Unpin** button and tapping toggles pinned state. On **library views** (/pinned, /favorites, /done, /hidden) every visible row already has the state the view is filtered to, so the right-side slot carries the view-contextual inverse — orange filled pin / heart / check / visibility-off respectively — and tapping removes the story from that library. See *Library views* below.

A third slot is reserved between the row body and the right-side icon button for at most one additional per-row action. On **narrow viewports** the slot stays empty so phones keep the two-tap-zone shape. On **wide viewports (≥960px) feed rows** it fills with a **Done** icon button (Material Symbols `done`, outline → `check_circle` filled on toggle) sitting immediately to the left of Pin/Unpin — same toggle semantics as the thread action bar's Done (untoggled → marks done, which also unpins; toggled → unmarks). **All library views** (`/pinned`, `/favorites`, `/done`, `/hidden`, `/opened`) keep the slot empty because the right-side button already names the row's intent — including `/pinned`, where the right-side button stays Pin/Unpin (the view's contextual inverse) rather than swapping for a custom `rightAction`. The library-vs-feed signal is an explicit `isLibraryRow` prop on `<StoryListItem>` that `<LibraryStoryList>` always sets, not the presence of `rightAction` (which `/pinned` doesn't pass). The slot was unused before — voting took it in an earlier design and has since been moved to the thread page action bar (see below) — and any further use has to clear a high bar: the action has to be something the reader actually wants to do from a scrolling feed without opening the story, not merely something we're capable of adding.

**Voting deliberately lives on the thread page, not the row.** An earlier draft reserved a third tap zone on the left for the vote arrow (visible only when logged in). We dropped it: the row stays a pure browsing surface, and upvoting becomes an intentional act on the page where the reader has context — title, domain, points, article summary, comment summary, comments themselves. See *Thread action bar* below.

Everything else is display-only:

- Points, age, comment count — plain text inline in the metadata row inside the row link.
- **"N new" comment badge.** When the reader has previously opened the thread, the row's meta line gains a trailing ` · N new` segment equal to `max(0, current descendants − descendants at last open)`. The snapshot is taken when the row is tapped (and refreshed every time the thread page loads or refetches), so revisiting the thread clears the badge naturally. Storage rides on the existing `newshacker:openedStoryIds` entry as a new `seenCommentCount` field; no new localStorage key, no network call, inherits the same 7-day TTL as the rest of the opened-story state. Zero cost / reliability impact.
- **Hot flag.** A lowercase orange `hot` segment is appended to the meta line (`… · 5/128 comments · hot`) when a story is either a **fast riser** (`velocity ≥ 15 points/h ∧ descendants ≥ 10`) or a **big story** (`score ≥ 200 ∧ descendants ≥ 100`, any age). Both branches and all four numbers are user-tunable via the `<ListToolbar>` on `/hot` (see *Story feeds → Hot rule card*); the row pill respects the same overrides so the flag and the `/hot` filter never disagree. It's plain text inside the same stretched link as the rest of the meta, so no new tap target and the "at most three tap zones" rule is unchanged. Purely client-side (`isHotStory` in `src/lib/format.ts`), derived from data already in the feed item, so no new network calls, storage, or cost. **Suppressed on `/hot`** — every row there matches the predicate by construction, so a redundant `hot` flag on every row is pure noise; the affordance moves up to the page title / route. **`/new`-source debug segment (temporary).** As a debugging affordance for the `/hot` view's source-feed mix, rows that came from `/new` and were *not* also in the `/top` slice for that page render a `new` segment in the same meta slot instead — rendered identically to the `hot` segment (lowercase orange text inline in the meta line, no chip / pill / background), only the label differs — so the reader can see at a glance how many fast-risers `/new` is actually contributing vs. how many `/hot` rows are already on Top. The `new` segment is `/hot`-only and explicitly temporary; it may be dropped (or hidden behind a debug flag) once the predicate's thresholds settle. On every other feed (including `/new` itself) the row continues to show `hot` when `isHotStory` is true.
- Domain — plain text in the metadata row, not a link. (We intentionally do not let users tap a domain to filter by site; that's a power-user feature incompatible with the "few targets" goal.) **The display domain is always trimmed to the registrable domain** (`fingfx.thomsonreuters.com` → `thomsonreuters.com`, `sport.bbc.co.uk` → `bbc.co.uk`, `old.reddit.com` → `reddit.com`) — subdomains rarely carry reader-facing identity on a small row, and the thread page still shows the full hostname for anyone who wants the detail. The trim is ccTLD-aware (`9news.com.au` stays `9news.com.au`, never `9news`) and preserves owner-identifying subdomains on a hand-curated list of compound effective TLDs (`jasoneckert.github.io` stays intact). If the registrable domain itself exceeds 22 characters we fall back to a trailing-ellipsis truncation. The compound-eTLD list is a pragmatic subset of the Public Suffix List — a future change may swap it for the full PSL; the length cap is the backstop either way.

What is deliberately **not** rendered:

- Rank numbers (visual noise; never tapped).
- "hide", "flag", "past", "web", "via" links.
- Inline author link. The author appears on the thread page, where there's room for it as a distinct tap zone.

Spacing / sizing:

- **Row height tracks the text size; only the 48px tap floor is fixed.** The
  row's type is set in `rem`, so the row grows and shrinks with the Text size
  setting instead of holding a fixed height while the type changes inside it.
  Its breathing room — 6px above the title and below the meta — sits **inside**
  that floor rather than on top of it: the right-side icon button carries the
  48px hit area as a child of the row, so it alone already holds the row's
  content box at 48px, and vertical padding on the row would stack on top and
  pin every row to 60px however small the text got. That is what made small
  sizes read as mostly whitespace. (These numbers correct a stale "16px padding,
  72px min height" that no longer described the code.)
- Min hit area per tap zone: 48×48px.
- Min dead space between adjacent tap zones: 8px.
- Pressed state (subtle background darkening) on every tap zone so the user sees which region received their tap.

Thread page mirrors the same discipline: a single primary "Read article" button at the top of a story view (hidden for self-posts), with Upvote (logged-in only), Pin/Unpin, Done, and a vertical-ellipsis (⋮) **More actions** button laid out beside it on the icon row, and a single primary tap target per comment row. See *Comment row layout* below.

### Library views

The library views — `/pinned`, `/favorites`, `/done`, `/hidden` — reuse the exact feed row layout (same row body on the left, same right-side icon button on the right, same `StoryListItem` component), with one deliberate swap: the **right-side button is whatever action the view implies**, not Pin/Unpin.

| View         | Right-side button          | Icon (Material Symbols)        | Tap → |
|--------------|----------------------------|--------------------------------|-------|
| `/pinned`    | Pin/Unpin (unchanged)      | `push_pin` — always filled     | unpin |
| `/favorites` | Unfavorite                 | `favorite` — always filled     | unfavorite |
| `/done`      | Unmark done                | `check_circle` — always filled | unmark done |
| `/hidden`    | Unhide                     | `visibility_off` — always filled | unhide |

The icon is always painted in HN orange (`.pin-btn--active`) because every visible row on a library view already has the state in question — the button is the "undo" for the filter the reader used to land on this view. After tapping, the row disappears from the list (it no longer matches the filter). Rule of thumb: the right-side button on a library row mirrors the bar button that puts a story into the library (Favorite heart on thread → Unfavorite heart on `/favorites`, Done check on thread → Unmark-done check on `/done`, and so on).

**What this buys us.** One visual language between feed rows and library rows — a reader who knows what the right-side button does on `/top` knows what it does on `/done`, because the geometry and pressed-state are identical. It also kills the old below-the-row "Forget" / "Unpin" text button that used to hang off library rows, and trims `/pinned`'s redundant double-affordance (the pre-refactor UI had both an active orange pin *and* a text Unpin beneath every row, doing the same thing).

**Tap-zone accounting is unchanged.** Still at most three zones per row, still two in the shipped UI (row body + right-side button). Swapping the action behind the right-side icon is a per-view re-skin, not a new tap target — and the corollary under CLAUDE.md rule 5 (Favorite / Upvote stay off feed rows) still holds: the heart only appears as a row-level button once you're already *inside* the Favorites library, never on a feed row.

**Things you lose.** On `/done`, `/favorites`, `/hidden` you can no longer pin a story with a single row tap — the right-side slot is the view-contextual action. Pin/Unpin is still one long-press away via the overflow menu (`StoryRowMenu`), and stays on the thread action bar. `/pinned` keeps the single-tap pin/unpin because that *is* the view-contextual action.

**Per-view "Forget all" toolbar.** `/done`, `/opened`, `/hidden` still render the standard chunky action button above the list for the bulk-clear action ("Forget all done", "Forget all opened", "Forget all hidden"), using the shared `.nh-action-btn` style (same visual vocabulary as the thread action bar; see `src/styles/global.css`). `/favorites` and `/pinned` don't have this toolbar — Favorites is the keepsake list (forgetting in bulk is never the right default) and Pinned auto-prunes nothing but can be emptied one row at a time.

> **Forget all writes tombstones, it does not wipe the store.** For the two cloud-synced views (`/done`, `/hidden`) the bulk clear tombstones every live id — the same `{ id, at, deleted: true }` shape a single-row forget writes (see *Sync* above) — rather than emptying the localStorage array. A bare wipe looks correct locally but leaves `/api/sync`'s per-id last-write-wins merge nothing to compare against, so the next pull merges the server's still-live entries back into an empty local list and the whole list reappears: the user's "Forget all" silently undoes itself on a signed-in device. `entryStore.forgetAll()` is the tombstoning bulk op the pages call; `entryStore.clearIds()` remains the hard local wipe and is for local-only resets (tests, sign-out cleanup) only. `/opened` is unaffected — it isn't synced.
>
> **A tombstone is stamped past the entry it replaces, not at `Date.now()`.** Both `mergeEntries` implementations (client `src/lib/cloudSync.ts`, server `api/sync.ts`) accept an incoming entry only when it is *strictly* newer, and `at` is wall-clock time from whichever device wrote it. An entry synced from a device whose clock runs ahead therefore sits in this device's future, and a tombstone stamped at our `now` would lose its own merge — the removal would round-trip straight back off the server. So `removeId` / `removeIds` stamp `max(now, replaced.at + 1)`, per id. This applies to single-row forgets as much as to "Forget all".

**`/hidden` is a recovery view, not a complete hidden-state log.** The page intentionally drops stories the reader has *also* opened (their hidden id is still in the store; it just doesn't render here). The reasoning: the "I want to recover what I swiped past too quickly" use case is the only one this view is for — once a reader has opened a hidden story, they've already seen its title and can find it again via /opened or /pinned, so leaving it on /hidden adds clutter without adding recovery value. The empty-state copy ("Stories you swipe away or scroll past without opening appear here") and the `HiddenPage.test.tsx` "shows hidden-but-not-opened stories" regression test both encode this. Other library views (`/done`, `/pinned`, `/favorites`) don't apply an analogous filter — only `/hidden` is shaped around recovery.

> **Naming history (why the filter still makes sense).** This page was originally `/ignored`, reading from a `dismissedStories` store, and the function was literally named `readIgnoredIdsNewestFirst`. Under "ignored" semantics — "I haven't engaged with this story" — the opened-filter is self-evident: opening *is* engagement, so an opened story is no longer "ignored" and drops off. Commit `60c82a7` renamed *just the vocabulary* to "hide/hidden" to match upstream HN's term for the same triage action, without revisiting the underlying behavior. The recovery semantic outlived the rename, which is why "hidden" can read as a slight misnomer here ("I marked this hidden, why isn't it on /hidden?"). The behavior is correct for its actual use case; the name is the part that drifted.

### Thread action bar

Row order, left-to-right: **Read article** (hidden on self-posts) → **Upvote** → **Pin/Unpin** → **Done** → **More actions ⋮**. **On wide viewports (≥960px) two more icons appear between Done and ⋮: Favorite (heart) and Share.** These are surfaced inline only when there's room; below 960px they live in the overflow menu instead (see *Tapping ⋮* below). The width gate is pure width — `useWideViewport()` matches `(min-width: 960px)` with no `hover`/`pointer` condition — so the expanded strip shows on touch tablets in landscape too, not just mouse desktops. **Open on Hacker News stays in the overflow menu at every width**, so the ⋮ button never disappears.

Each icon button is 44×44px (22px glyphs) with ≥8px spacing on touch — the Apple HIG 44pt / WCAG 2.5.5 (AAA) tap-target floor. (CSS px is density-independent: with the `width=device-width` viewport, 1 CSS px ≈ 1 Android dp ≈ 1 iOS pt, so 44px ≈ 44dp ≈ ~7mm on a phone — at the recommended physical target. 44px is the smallest defensible touch size; don't go below it. The earlier 56px / 48px read as oversized.) On pointer-capable devices — gated `@media (hover: hover)`, i.e. a mouse or trackpad — the bar shrinks a touch more: 36×36 icon buttons with 20px glyphs (~55% of the button, slightly above 50% so they don't read as undersized) and a 36px min-height on the text buttons. The Read article / Back to top slot is **left uncapped** so it stretches to fill the row and the bar stays full-width edge to edge. The shrink is gated on **pointer type, not viewport width**, so a mouse user gets the denser bar even in a narrow window (a width gate left narrow desktop windows showing the chunkier touch sizing). Touch-primary devices keep the 44px floor at every width — so unlike the bar's *layout* (Favorite/Share inline, which is width-gated via `useWideViewport` because surfacing extra buttons is about horizontal room), the *sizing* is pointer-gated; the two media concerns are deliberately independent. The Upvote button uses HN's triangle shape (solid `▲`), colored `--nh-meta` by default and `--nh-orange` when voted; tapping while signed in flips local state optimistically and POSTs `/api/vote` in the background, rolling back and toasting on failure. See item 7 under *Features* for the full round-trip. **Logged-out viewers see the same button** — tapping it opens the global **Login dialog** with a "Sign in to upvote" heading rather than silently dropping the action (see *Login dialog* below). The earlier design hid Upvote when logged out, which left readers wondering whether voting was supported at all; surfacing it consistently is the better discovery cue, and the dialog gates the actual write.

**Read-article "read" state.** The HN-orange Read article button drops to the neutral secondary palette once the reader has opened the article at least once in this browser (tracked by `articleOpenedIds` in the `useOpenedStories` hook, persisted to `localStorage` under `newshacker:openedStoryIds`). Layout, icon, label, and href are unchanged — only the colors shift — so a re-visit still surfaces the link without visually shouting "read this!" at someone who already has. Implemented as a `.thread__action--read` modifier stacked on top of `.thread__action--primary`; ordering in `Thread.css` matters (read overrides primary). Tapping the button still calls `markArticleOpenedId`, which is a no-op if the id is already set. Matches the feed row's "visited" treatment where opened stories fade the title.

**Title also opens the article.** The `<h1>` headline is wrapped in an `<a>` to `item.url` when the story has an external URL — same `target="_blank"`, same `markArticleOpenedId(item.id)` side effect — so a reader who reaches for the title instead of the button gets the same behavior (and the "read" fade still kicks in on the button). The link stays styled as a heading at rest (inherits color, no underline) and tints HN-orange on pointer hover / press; the `:hover` rule is gated behind `@media (hover: hover)` to avoid sticky touch-hover (see CLAUDE.md § CSS gotchas). Self-posts render the title as plain text — no URL, no link.

The **Pin/Unpin** button (Material Symbols `push_pin`, outline → filled on toggle) is the same pinned state as the row-level pin on feeds; label and tooltip flip between "Pin" and "Unpin" based on current state. Reachable from the thread page so stories opened directly from a share link (where there's no feed row to tap) can be pinned and unpinned in the same place. The **Done** button (Material Symbols `done`, outline → filled on toggle) sits immediately right of Pin/Unpin and marks the thread complete: the story is filtered out of every feed (see *Pinned vs. Favorite vs. Done* above) and added to the synced Done list. Tapping Done on a pinned story also unpins it; Done and Pin are mutually exclusive. Tapping **Mark done** also closes the thread, following the same ladder as the browser Back button (`closeArticleView` in `src/lib/`): **(1)** when `window.history.length > 1` the browser has another entry — an in-app feed *or* an external page the reader arrived from (e.g. a deep link opened from Readmo in the same tab) — so `navigate(-1)` back to it; **(2)** otherwise (a lone entry — cold deep link / fresh tab, and unchanged through a `replace`-based redirect) `window.close()` the tab, which dismisses a script-opened tab or an Android Custom Tab straight back into the app that opened us; **(3)** if the browser refuses to close it (notably iOS Safari, or a user-opened primary tab), fall back to the home feed (`/`). We key off `history.length` (which counts real session entries, cross-origin included) rather than `location.key` (non-`default` after a `replace`) or the Navigation API's `canGoBack` (blind to cross-origin entries). So "I'm done" always leaves the thread — back where you came from when that's possible, otherwise closing the tab into the OS's previous window/activity. This mirrors the "mark read" gesture on Apollo-style Reddit clients: the Done tap is "I'm finished, move on". **Unmark done** does *not* navigate — the user is usually on the thread deliberately to revisit a completed item, so yanking them away would be hostile. Browser back is the recovery path for an accidental mark-done; there is no Done toast — the button state (and the story's disappearance from feeds) is the single source of truth, matching Pin.

The action bar also appears at the **bottom** of the thread, after the comments list. Same layout and handlers for Vote/Pin/Done/⋮ — reaching Pin/Done at the end of a long discussion shouldn't require scrolling all the way back to the top. The primary-slot button differs: the top bar shows **Read article** (when the story has a url, HN-orange primary styling), the bottom bar shows **Back to top** (always, including on self-posts, but in the secondary/neutral style — *not* orange). The HN orange is reserved for the top bar because "go read the article" really is the primary action on that page; Back to top at the bottom is a utility, not the main CTA, so it sits visually on the same tier as Vote/Pin/Done. Back to top still fills the same primary-slot width as Read article does at the top (a `.thread__action--stretch` modifier, which shares --primary's `flex: 1; min-width: 0` but drops the orange), so Pin/Done/⋮ end up at the same x-position in both bars and the reader's thumb doesn't have to hunt for them. "Back to top" uses Material Symbols `vertical_align_top` and calls `window.scrollTo({ top: 0, behavior: 'smooth' })`, which major browsers short-circuit to an instant scroll when `prefers-reduced-motion: reduce`. The overflow menu is shared (one `StoryRowMenu`) so either ⋮ button opens the same sheet. Test ids on the bottom bar carry a `-bottom` suffix (e.g. `thread-done-bottom`, `thread-back-to-top-bottom`); the top bar keeps the original unsuffixed ids.

**Right-aligned actions.** `.thread__actions` sets `justify-content: flex-end`, so the icon buttons always hug the trailing edge of the bar. On a URL-backed story the primary/stretch slot's `flex: 1` already consumes the free space, so the alignment is a no-op there; but an **Ask HN / self-post top bar has no primary button** (Read article is hidden), and without `flex-end` the icon buttons (Upvote/Pin/Done/⋮) would fall back to `flex-start` and sit flush-left. The bar reads the same either way — actions anchored to the right.

**Single-row invariant.** Both bars are laid out to fit on a single row at every realistic phone width (≥320px). The stretch slot (`flex: 1; min-width: 0`) absorbs the width pressure by ellipsis-truncating its label via `.thread__action-label { overflow: hidden; text-overflow: ellipsis; white-space: nowrap }` — so on a Pixel-10-class phone the label may render as `Back to to…`, but ⋮ stays visible in the same row as Pin and Done. An earlier design force-wrapped the primary slot to its own row at `≤480px` via `flex-basis: 100%`; that was removed because (a) it gave every common phone a gratuitous 2-row bar, and (b) it still let the top and bottom bars wrap inconsistently whenever their two labels had different natural widths. `Thread.toolbarLayout.test.tsx` pins the new invariant down across a 320–1024px viewport matrix, including a raw-CSS check that blocks `flex-basis: 100%` from coming back on these classes.

Tapping ⋮ opens the overflow menu (the same `StoryRowMenu` component used for long-press on a list row) with secondary actions for the story. The menu renders as an anchored dropdown popover next to the ⋮ button on every device — pointer and touch alike — right-aligned, flipped above when there isn't room below, and dismisses on click-outside or Escape. **The first tap outside an open menu only dismisses it** — that gesture's trailing click is swallowed, so it never also activates whatever sits underneath (a story row's stretched link, a neighboring row, a toolbar button); a second tap is needed to act. Menu items size up on touch (48px tap targets, matching the per-row touch-target rule) and shrink to a denser layout inside `@media (hover: hover)` where a cursor doesn't need the extra room. The sheet variant — a full-width panel sliding up from the bottom with a darkened backdrop and a Cancel button — remains as the fallback for the rare case where no anchor element is available (e.g. a programmatic open with no trigger). Secondary actions:

- **Favorite / Unfavorite** — the keepsake toggle (heart). On wide viewports this is an inline icon on the bar (see row order above); below 960px it lives here in the overflow. See *Pinned vs. Favorite vs. Done* above for the distinction between queue (Pin), keepsake (Favorite), and completion (Done).
- **Share** — invokes the Web Share API (or copies the link to the clipboard as a fallback) via the `useShareStory` hook. Always shares the on-site `/item/:id` thread URL (never the external article source), for every story including self-posts — this routes recipients to newshacker and gives the rich `/item/:id` Open Graph preview, which a raw article URL would bypass. On wide viewports this is an inline icon on the bar; below 960px it lives here in the overflow.
- **Save to reading app** (opt-in, one service) — a single read-later entry, labeled **Save to Instapaper** / **Save to Readwise Reader** / **Save to Raindrop** depending on the reader's choice. It opens the chosen service's own public "save this page" deep link (`https://www.instapaper.com/hello2?url=…&title=…`, `https://wise.readwise.io/save?url=…`, `https://app.raindrop.io/add?link=…&title=…`) in a new tab via `window.open`, resolved by `readLaterTarget` in `src/lib/readLater.ts`. The service's page saves the article (prompting login/signup if the reader isn't signed in). This is deliberately a **plain deep link, not the Web Share API** — `navigator.share` is unavailable on most desktop browsers, whereas a save URL works everywhere — and it saves the **external article URL** (unlike Share, which shares our `/item/:id` discussion URL), because the target is a reading app that renders the article itself, not a person. **Which service appears (if any) is a per-device setting** — a single-select dropdown on the Settings page (**Read later → Save to**: None / Instapaper / Readwise Reader / Raindrop), **defaulting to None**, so no read-later entry shows until the reader opts in by picking their app. At most one service is ever active. The entry is also **only shown for stories with a safe http(s) article URL** — self-posts (Ask/Show HN) have nothing to save, so `readLaterTarget` returns null and the caller omits it. **Stays in the overflow menu at every width** — a low-frequency action that doesn't earn a permanent bar slot. Zero infrastructure, no API call, no stored credentials, no cost. Pocket is intentionally not offered (Mozilla shut it down in July 2025); more services slot in by extending the `readLater` service list. The setting persists under `newshacker:readLaterService` (see *Reading settings*).
- **Open on Hacker News** — opens `https://news.ycombinator.com/item?id=:id` in a new tab. Lets users jump to the canonical HN page (e.g. to upvote/comment from their HN account, while we don't yet support write actions). **Stays in the overflow menu at every width** — it's a low-frequency "go to the source" escape hatch, not worth a permanent slot on the bar.

There is no app-wide "Share page" button — sharing a story is reachable from the thread bar / overflow here, and per-story share on feeds lives in the row long-press menu (`StoryListItem`). The header carries only Menu, Search, the offline pill, and the account menu.

## Comment row layout

Comments match the "fewer tap targets" rule: the whole row is one tap zone that toggles expand/collapse. Interactive children (the author link, the bottom-right expand/collapse button, and on expanded comments the upvote / downvote / **Reply on HN** buttons) keep their own tap behavior via a `closest('a, button')` bail-out in the row's click handler; the row handler also stops propagation so tapping a nested reply only expands that reply, not its ancestors. The toolbar's own wrapper stops propagation too, so a tap in the strip's dead space between buttons doesn't leak up to the row and collapse the comment.

Collapsed state (default):

```
┌──────────────────────────────────────────────────────────┐
│ First three lines of the comment body are shown here     │
│ as a preview, clipped with an ellipsis if longer than    │
│ three lines…                                             │
│ alice · 4m · 12 replies                              [+] │
└──────────────────────────────────────────────────────────┘
```

Expanded state:

```
┌──────────────────────────────────────────────────────────┐
│ Full comment body, un-clamped, wraps to as many lines    │
│ as the comment actually needs.                           │
│ alice · 4m · 12 replies              [↑] [↓] [↩]    [−] │
│   ┌────────────────────────────────────────────────────┐ │
│   │ nested reply (collapsed, 3-line preview)           │ │
│   └────────────────────────────────────────────────────┘ │
└──────────────────────────────────────────────────────────┘
```

The card has a single bottom **footer row** (`.comment__footer`) with three slots, in order:

1. **Meta** (left, always). `flex: 1` so it absorbs the row's free space and ellipses on narrow viewports / deeply nested replies. Author link in `--nh-meta` weight 600, then plain text " · age · N replies" (reply count omitted when there are none), all on one 13px baseline. Sits on the bottom-left of the card — the same position the meta has always occupied.
2. **Action toolbar** (right of meta, expanded only). Three icon buttons in this order: **Upvote** (▲), **Downvote** (▼), **Reply on HN** (`news.ycombinator.com/reply?id=:id`, opens in a new tab). Hidden entirely when the comment is collapsed. Reply is a working link that hands off to HN (newshacker doesn't submit comments itself). Buttons have no individual borders — the strip reads as a single toolbar rather than a row of separate controls — and each paints 36×36 with a hit area that measures ≥44×44 on touch (see *Design principles* 2), so the icons stay tappable without the band setting the card's height at 44. Each carries a tooltip + `aria-label`. The four icons (these three + the toggle) sit together in the right-hand corner of the card so the action affordances are grouped, with an 8px gap separating the toolbar from the toggle so the expand/collapse reads as a distinct control rather than a fourth action.
3. **Expand/collapse toggle** (far right, always). Real `<button>` carrying `aria-expanded` and the keyboard-accessible `Expand comment` / `Collapse comment` label. Same shape as the toolbar buttons — 36px of paint, a ≥44×44 touch target. Pinned to the right via the meta's `flex: 1` (and a `margin-left: auto` belt-and-braces in case the meta is ever empty). The button stays at the bottom of the `.comment` block, so when the comment expands and the body un-clamps + children render below, the toggle visually moves down with the growing card.

Card behavior:

- **Body** clamped to 3 lines collapsed (CSS `-webkit-line-clamp: 3`, paired with a matching `max-height` so block-level `<pre>`/`<code>` content — which line-clamp alone doesn't bound — can't overflow the preview) at 15px to match the AI summary card; un-clamped when expanded.
- **Background** tints to `--nh-pressed` on the expanded comment so the active node stands out in a long thread.
- **Cursor** is `pointer` collapsed and `default` (reading state) when expanded.
- **Vote behavior.** Upvote and Downvote share the thread action bar's optimistic-vote path: tapping while signed in flips local state immediately, POSTs `/api/vote` in the background, and rolls back + toasts on failure. The voted button paints in `--nh-orange` (shape stays solid — HN's own shape+color convention, matching the story vote button). Switching direction (up → down, or down → up) chains two API hits — `un` then the new direction — because HN models it that way; if the second leg fails after a successful `un` the UI lands at neutral locally rather than restoring the original direction, so the client can't display a vote HN no longer has. A logged-out tap on either button opens the global **Login dialog** ("Sign in to upvote" / "Sign in to vote") instead of silently dropping the action — see *Login dialog* below.
- **Downvote is karma-gated and time-windowed by HN.** The `how=down` anchor is only rendered on HN's item page for viewers above a karma threshold (historically ~500) and not for the viewer's own posts, and HN also stops rendering the downvote anchor once a comment is past its downvote window (comments are only downvotable for a limited time after posting; HN's exact threshold is undocumented). For any of these cases the scrape step in `/api/vote` returns 502 (the expected anchor is absent) and the hook toasts. We deliberately don't pre-check any of this — it would cost an extra item-page fetch per Downvote button render for a minority case — and we also don't try to distinguish karma-gate from too-old from a genuine HN error in the toast; the user sees an action-specific message ("Downvote unavailable on this item. It may be too old, your karma may not qualify, or you may have already voted.") that they can act on, without us pretending to know which of the causes applies. Historically the toast surfaced the raw "Could not find vote link on Hacker News item page" scraper message, which was accurate but unhelpful; the handler now returns a reader-friendly string per `how`.
- **Children.** Immediate children render below as their own collapsed `<Comment>` nodes — i.e. each child is itself a 3-line preview until tapped.

Spacing tokens:

- The comment's vertical padding is asymmetric on purpose — `8px` top / `--comment-stack-gap` bottom. The top edge sits directly above body text and reads best with a comfortable 8px gap; the bottom edge sits below the footer row, whose toggle and toolbar buttons each carry 8px of internal vertical padding inside a 36px band (the touch target is restored past the paint rather than by growing it — see *Design principles* 2). That internal padding already provides visual breathing room below the icons, so a smaller card `padding-bottom` keeps the bottom from reading heavier than the top — symmetric 8/8 made the bottom feel weighted. The band's height is the dominant term, not this padding: while it was 44px even a 4px `padding-bottom` left 17px below a collapsed card's last ink against 11.75px above its first. The gap between any two comment borders — whether the next comment is a sibling or the first nested reply — comes from the same `--comment-stack-gap` token, used by both `.comment`'s padding-bottom (sibling case) and `.comment__children`'s margin-top (nested case), so the two transitions can't drift apart. Tune the rhythm in one place.
- Horizontal gutter is a single `--comment-gutter` token (12px) applied as `.comment`'s left and right padding. `.comment__children`'s horizontal margin is **asymmetric** on purpose: `margin-left` is 0 (so a nested reply sits inside the parent's left padding, and stacked left indents are the visual cue for reply depth), and `margin-right` is `calc(var(--comment-gutter) * -1)` (so the nested list pulls back out of the parent's right padding and reaches the thread's right edge). Without the negative right margin, each nesting level would shrink the reading column by another gutter on the right, compounding into a lopsided right-hand margin that has nothing to do with depth. The left indent accumulates with nesting; the right gutter stays constant.

Deleted, dead, and empty comments are not rendered at all — including their subtrees — so a thread never shows "[deleted]" placeholder rows.

Leading quote paragraphs (lines a commenter prefixes with `> ` to re-quote their parent) are stripped from the rendered body. The parent comment is already visible directly above, so the first line of the preview shouldn't be a duplicate of it — the reply's own content shows first instead. Stripping stops at the first non-quote paragraph, and a comment that is nothing but quotes is left alone rather than rendered empty.

## Top bar controls

The sticky header carries the menu button (left), the newshacker brand link, and a small action group on the right: the Offline / Down chip (when offline or the backend is erroring on the core data plane), the Search button, and the account menu. The Undo and Sweep buttons used to live here on feed pages; they have moved to the **list toolbar** below the header (see *List toolbar* below). There is no header Refresh button — the pull-to-refresh gesture on touch and the browser reload (Ctrl/Cmd+R, Ctrl+Shift+R for a hard reload) on desktop cover that path, and an idle feed page never visibly drifts inside a session because feed queries refetch on mount and on tab refocus.

There is **no header Share button**. An earlier design put a Share-page button to the right of Search on every route; it was removed because sharing is really a per-story act, and the two real entry points cover it without a global button: the **thread action bar** (inline Share icon on wide viewports, "Share" overflow item on narrow — see *Thread action bar*) and the **story-row long-press menu** on feeds (`StoryListItem`'s "Share"). Both go through `useShareStory`, which always shares the on-site `/item/:id` thread URL (never the external article source), opening the OS share sheet via `navigator.share` (Web Share API) or copying the link with a `Link copied` toast where share isn't supported. The shared link's iMessage/Slack/Twitter preview comes from server-side Open Graph tags — see *Link preview metadata*.

`document.title` is still set per-route via the `useDocumentTitle` hook so the **browser tab** (and the server-side OG title) read the actual content rather than the static fallback. On `/item/:id` the format is `<story title> - newshacker` (lowercase brand to match the rest of the UI vocabulary; for comment-focus deep links, the parent story title is used). Routes without an opinion (`/pinned`, `/about`, etc.) keep the static `newshacker — a reader for Hacker News` from `index.html`.

- **Offline / Down chip** — appears in the header whenever the
  app's evidence-based connectivity tracker (`src/lib/networkStatus.ts`)
  reports something other than `online`. Three states, labeled only from
  evidence: **`offline`** ("Offline", `data-testid="offline-indicator"`) —
  the device reports no network, or a request threw with no response; a
  throw is the *absence* of a response and never blames the backend.
  **`down`** ("Down", `data-testid="down-indicator"`) — the
  backend answered a **5xx on the core data plane** (Firebase reads /
  `/api/items` via `trackedFetch(..., { coreRead: true })`), which is proof
  it is reachable but erroring; a 5xx from a non-critical endpoint
  (summaries, search, telemetry) never flips the whole app. Offline wins
  when both hold. Either chip links to `/offline`, so tapping it opens
  stories already cached on this device instead of acting as a dead status
  label.
  - **No flapping while offline.** The tracker keeps two signals —
    `browserOnline` (`navigator.onLine` + events) and `fetchOnline`
    (`trackedFetch` flips it on a network-error throw or any response) —
    and ANDs them: either one reporting offline means offline; both must
    agree before showing online, and the OS signal can only ever make the
    app *more* pessimistic. A Workbox-cache-served GET that resolves looks
    like a successful fetch, which would otherwise flip the chip back
    online while the device is genuinely offline (the read path then
    bounces it online↔offline on every cache hit). To stop that, once a
    request fails the tracker is "awaiting liveness": an ambiguous
    (cache-eligible GET-200) success can no longer clear the chip — only a
    **cache-bypassing** success may (a non-GET the server accepted, since
    Workbox runtime caching is GET-only; a GET with a status outside the
    SW's `cacheableResponse` allowlist; or a liveness probe). Recovery is
    confirmed by probing `/api/me` (a pure origin-reachability check — its
    handler only reads the session cookie and returns 200/401 with **no
    upstream dependency**, so a slow/down Redis or HN never makes a
    reachable origin look offline; deliberately **not** in the SW's
    runtimeCaching, plus `cache: 'no-store'`, so it always hits the
    network). Any HTTP response — even 4xx/5xx — proves reachability.
  - **Probe triggers.** Immediately on the offline transition (so a
    transient blip recovers in ~one round trip), every 30s while in doubt,
    on regained tab focus/visibility, when a bounded core read is still
    unsettled after 3s (the **hedge** — lie-fi makes requests hang rather
    than fail, so without it the first offline evidence waits out
    cap + probe ≈ 13s; with it the chip flips in ~hedge + probe ≈ 8s;
    writes/auth are never hedged), and on Network Information API
    `connection change` events (Android Chrome; feature-detected, absent on
    iOS Safari) — the event is ONLY a cue to probe, never truth, and closes
    the no-traffic gap where entering a tunnel goes unnoticed until the
    next user action. Bursts coalesce to one probe in flight.
  - **Read cap + timeout ambiguity.** Core reads are capped at 8s, just
    above the SW's 6s NetworkFirst cache-fallback window (keep
    hedge 3s < SW 6s < cap 8s; ordering regression-guarded in
    `vite.config.test.ts`). A timeout is AMBIGUOUS — offline and
    merely-slow look identical — so it never flips the chip by itself; the
    probe decides.
  - **`down` is sticky against noise.** Sequence counters stale-guard both
    directions: a probe failure that settles after newer success evidence
    can't re-latch offline, and a probe success that settles after newer
    5xx evidence can't clear `down` (health-up ≠ reads-up). Only the
    rate-bounded re-tests — the 30s recovery probe, focus regain, and the
    browser `online` reconnect event (all rare and user-salient) — may
    clear `down` and unpause reads; machine-chatty triggers (hedges,
    connection-change probes) never do. A **cache-bypassing** core-read
    success (a non-5xx status outside the SW's cacheable allowlist) clears it
    too — that *is* reads being up — but a plain GET 200 cannot: it may be
    the SW's NetworkFirst cache fallback answering after its 6s window while
    the real request timed out, which proves nothing about the data plane.
  - **Query-layer pausing.** With the probe configured, React Query's
    `onlineManager` is paused whenever the tracker isn't fully `online`
    (offline OR down), so a struggling backend is never retry-stormed;
    the probe triggers above guarantee the resume path. Without a probe
    (tests/SSR) it falls back to the browser signal only. **Cost:**
    negligible — probes are single tiny GETs, coalesced, mostly while the
    chip is showing, and while genuinely offline they fail without reaching
    the server. No new infrastructure — `/api/me` already exists.

Icons are inlined monochrome SVG (Apache 2.0, Google Material Symbols, outlined weight, viewBox `0 -960 960 960`, drawn with `fill="currentColor"`). No icon font, CSS, or web request is used to load them at runtime.

## List toolbar

Every list view — feed pages (`/top`, `/new`, `/best`, `/ask`, `/show`, `/jobs`, `/hot`, `/`) and library pages (`/pinned`, `/favorites`, `/done`, `/hidden`, `/opened`, `/offline`) — renders a **list toolbar** (`<ListToolbar>` in `src/components/ListToolbar.tsx`) directly above the story list. The bar sits in the same logical column as the list rows (full width, hairline bottom border, `--nh-bg-card` background, 12px content gutter matching `.story-row`'s padding) and stays visible across every render state — loading skeletons, error, empty, populated — so the controls never disappear underneath the content. The `/tuning` Preview is the one exception (it mounts `<StoryListImpl readOnly>`, which suppresses the toolbar since the page has its own controls and no sweep affordance applies).

**Sticky pinned just below the header.** The toolbar is `position: sticky` with `top: var(--app-header-height)` (`56px`, defined in `src/styles/global.css`) and `z-index: 9` — one tier below the `<AppHeader>`'s `z-index: 10` — so it stays parked directly beneath the header as the reader scrolls a long list. This is what makes the Sweep button reachable without first scrolling back to the top: on `/top` or `/hot` you can pull-to-refresh, scroll through 30+ stories, decide you're done with what you've seen, and tap Sweep right where it's always been. The header paints over the toolbar's top edge if the two ever hairline-overlap (the chrome variants differ by 1px — `mono`/`duo` headers are 57px tall, `classic` is 56px, so the toolbar sits flush in classic and is masked by the header in mono/duo), so the seam never reveals the page background. Don't add a second sticky element between the header and the toolbar — three stacked sticky strips collapse the reading area to a phone-unfriendly degree. The Hot customize panel on `/hot` is a sibling **inside** the same sticky `<section>`, so when it's expanded the whole expanded bar sticks together; that's acceptable because the panel is opt-in (tap to expand) and a reader who's actively configuring filters isn't simultaneously scrolling. Closing the panel before scrolling returns the bar to a single 48px-tall sticky strip.

The toolbar always carries two right-aligned icon buttons, in order **Undo → Sweep unpinned**. Both stay in place (never shift) so the layout doesn't jump; each is disabled when the action is unavailable rather than being hidden. On `/hot` the bar also carries a left-aligned **Customize Hot rule** button (with the expandable panel below it — see *Story feeds → Hot rule card*); on every other list view the left slot is empty.

- **Undo** (Material Symbols `undo`) — restores the most recent hide action: either the last swipe-to-hide, the last menu "Hide", or the last sweep (the whole batch at once). One level of undo only; recording a new hide replaces the stored batch — **except** that consecutive auto-dismiss-on-scroll hides within a 2s window (`DISMISS_BATCH_WINDOW_MS`) share one batch keyed per burst, so a single Undo restores the whole run the reader just scrolled past. A keyless hide (swipe / Sweep / menu) always replaces the batch, so a manual dismissal between two scroll hides can't be folded into the burst. After restoring, Undo scrolls the list back up to the topmost restored row **when that row is off-screen above the fold** — so undoing a scroll-past burst returns the reader to where they were reading, while undoing a swipe/Sweep (whose rows are still on screen) never jerks the viewport. Disabled when there is nothing to undo. Not persisted across reloads. The undo state is global (lives in `FeedBarContext`) so it survives navigation between list views — a hide on `/top` followed by a jump to `/pinned` keeps Undo armed on the latter's toolbar.
- **Sweep unpinned** (Material Symbols `sweep`) — hides every visible unpinned story in one shot. Disabled when there are no unpinned stories to hide; library views never register a sweep handler, so the button is permanently disabled there (consistent placement across views beats hiding it on each library page). Tapping it plays the **same** slide-right + fade-out as `useSwipeToDismiss` (200ms ease-out, translate by the row's full width so each row leaves the viewport the way a manually swiped row would) on every swept row *together* (one gesture, not a staggered cascade — "sweep" is a single motion), and the actual hide + undo-batch record commits when the animation finishes, so the rows slide in place instead of popping. Readers with `prefers-reduced-motion: reduce` skip both the animation and the delay and see the rows disappear instantly. Double-tap is ignored while a sweep is already playing out.

Testids are stable: the toolbar's buttons keep `undo-btn` and `sweep-btn` (unchanged from when they lived in the header); the feed footer's redundant sweep entry point keeps `sweep-btn-bottom`.

No hide/sweep toast: the Undo button is the recovery path. Hiding is deliberate by default (swipe right, broom, or menu Hide); the optional **Auto-dismiss on scroll-past** setting (off by default — see *Reading settings*) additionally hides an unpinned row once it scrolls off the top of the viewport. There's no hide toast in either case. Pin/unpin don't toast either; the pin button's pressed state is the single source of truth for pinned state.

## Bottom action bar (list views)

Every scrolling list view — feed pages (`/top`, `/new`, `/best`, `/hot`, etc.) and library pages (`/pinned`, `/favorites`, `/done`, `/hidden`, `/opened`, `/offline`) — ends in a **bottom action bar** that visually mirrors the list toolbar above (see *List toolbar*): same `--nh-bg-card` background, same compact 40×40 icon button shape. **By default** the bar sits at the end of the list as if it were another row — no sticky/fixed positioning — so the reader scrolls past it the same way they scroll past the last story. **No `border-top` on the footer** in this default position — the last `.story-list__item` already carries a `border-bottom`, which serves as the single divider line (mirrors the top toolbar's `border-bottom` against a no-`border-top` first story; adding both ends would double the rule). The optional **Sticky bottom toolbar** setting (off by default — see *Reading settings*) instead pins the bar to the foot of the viewport (`position: sticky; bottom: 0`, `.story-list__footer--sticky`) so Back to top / More / Undo / Sweep stay in reach without scrolling to the end; in that mode it gains a `border-top` divider (it now floats over a row) and the Sweep visibility observer shrinks its bottom edge by the bar's height (`useStickyFooterInset`) so a row tucked behind the pinned bar isn't counted fully visible.

**Slots, left → right, always in this order:**

1. **Back to top** (left, icon only on feed footers). Material Symbols `vertical_align_top`, neutral styling, calls `window.scrollTo({ top: 0, behavior: 'smooth' })` (browsers short-circuit this to an instant scroll when the user has `prefers-reduced-motion: reduce` set). Always rendered. It sits leftmost to match the thread bottom bar's leftmost Back to top, so a reader who has learned the thread bar already knows where this button is. Implemented by the shared `<BackToTopButton>` component; testid `back-to-top` on feeds and library pages alike. **Variant differs by footer:** on feed footers it renders icon-only (40×40 borderless square — same shape as `.list-toolbar__button`) so the More button — which stretches to fill the middle slot — sits visually between an icon on each side. Library footers render the labeled variant (icon + "Back to top" text, full-width with a hairline border) because Back to top is the bar's only button there and a labeled full-width target reads better than an icon stranded on the left edge.
2. **More** (middle, text). Load-next-page. A bordered text button that stretches to fill the row's free space between Back to top and the right-aligned Undo + Sweep group. **Always rendered on a populated feed**, so reaching the end is explicit feedback rather than a vanished control (a removed button read as "the button did nothing"): labeled "More" and tappable while another page is available, then a grayed, **disabled** "No more stories" once the feed's id list is exhausted (on `/hot`, when both source feeds are exhausted). Mid-fetch it shows "Loading…" and is disabled. Library pages never render this — they're bounded lists, not paginated feeds. Accessible-name-based test target (`More` while loadable, `No more stories` when exhausted); no specific testid.
3. **Undo** (right, icon only). Second entry point for the undo action; shares the curved-arrow glyph, tooltip (`"Undo hide"` / `"Nothing to undo"`), `aria-label`, and disabled-when-nothing-to-undo state with the list toolbar's Undo button above. It's the *same* undo — clicking it restores the most recent hide (single swipe-to-hide, menu Hide, or the whole sweep batch). Testid `undo-btn-bottom` (the list toolbar's Undo button keeps the unsuffixed `undo-btn`). Feed-only — library pages never render this slot.
4. **Hide unpinned** (right, icon only). Second entry point for the sweep action; shares the broom glyph, tooltip (`"Hide unpinned"` / `"Nothing to hide"`), `aria-label`, and disabled-when-nothing-to-hide state with the list toolbar's Sweep button above. It's the *same* sweep — clicking it hides the currently fully-visible unpinned rows. Testid `sweep-btn-bottom` (the list toolbar's Sweep button keeps the unsuffixed `sweep-btn`). Feed-only — library pages never render this slot.

Undo and Sweep are wrapped in a right-aligned action group (`.story-list__footer-right`, `margin-left: auto`) that mirrors the top toolbar's `.list-toolbar__right` group, so the pair hugs the trailing edge of the bar no matter what sits between it and Back to top (More present or absent).

Library pages therefore show only the Back-to-top slot; feed pages show all four — and once the feed's id list has been exhausted the middle slot stays put as the disabled "No more stories" button rather than collapsing, so the bar reads Back-to-top + (grayed) end-of-feed + Undo + Hide-unpinned. Reaching the end of any long scroll surfaces Back to top right where the reader stopped, matching where the thread page puts it.

## Settings page (`/settings`)

A dedicated settings route, linked from the drawer's **App** section (first
entry, above Help / About). It collects the lower-frequency,
"set-and-forget" preferences so the slide-out drawer stays a fast nav surface
for the high-frequency appearance picks (mode, app-bar style, text size) that
remain inline in it. Same simple-content-page shell as `/about` / `/help`
(`SettingsPage` + `SettingsPage.css`), with a back link to `/top` (a full
44px tap target, not just the text line). Sections:

- **Appearance** — mode (light/dark/system), app-bar style (mono/duo/classic),
  and text size (a stepper over the px ladder). These are
  **also** in the drawer for quick access; both surfaces render the shared
  pickers from `appearanceOptions.ts` + `appearanceIcons.tsx` over the same
  `useTheme` / `useChrome` / `useFontSize` hooks, so they can never drift.
- **Reading** — the Home feed picker (Top/Hot — **also** in the drawer, sharing
  `HOME_FEED_OPTIONS` over `useHomeFeed`) plus the two per-device toggles below
  (the toggles moved here from the drawer; the Home picker is mirrored).
- **Hot rule** — the same threshold editor (`HotRuleEditor`, shared with the
  `/hot` toolbar panel; both edit the one `newshacker:hotThresholds` record via
  `useHotThresholds`). See *Hot rule card*.
- **Account** — who is signed in, and whether sync is working (last synced,
  blocked, or failed); signed out, it says sync is off and links to sign-in.
- **Connected apps** — issue an app token to a companion app (Readmo). **Only
  shown when signed in** (the token acts as your HN identity). See *Connecting a
  companion app*.
- **More** — links to Help, About, and Debug.

Everything on the page except *Account* and *Connected apps* is per-device and stored in
`localStorage`; the appearance/reading/hot sections fetch nothing. *Connected
apps* is the one server-backed section — it lists/mints/revokes tokens for the
signed-in user via `/api/connect-token`, and is simply absent when logged out.

**Where `/debug` is reached.** `/debug` is reachable from the About page's
**Version** section and from this Settings *More* list — **not** from the
drawer's App section, which keeps only the high-frequency nav (Settings,
Help, About). The About Version line shows the build age (e.g. `Built 5d ago`,
from the baked-in `buildCommitTime` so it renders without a network call;
falls back to `Build info unavailable` when git metadata is absent) followed
by a link to `/debug` for the full deployment detail.

### Reading toggles

Two per-device toggles, both **off by default** so the shipped behavior is
unchanged until a reader opts in. Each is a labeled checkbox stored as a
localStorage flag and broadcast via a custom change event (mirrors `useTheme`);
the hooks live in `src/hooks/useFeedSettings.ts` over `src/lib/feedSettings.ts`.

- **Hide stories as you scroll past** (`newshacker:hideOnScroll`). When on, an
  unpinned story is hidden the moment it scrolls fully off the **top** of the
  viewport after having been fully visible — the reader scrolled past it without
  pinning. It's driven by the same Sweep `IntersectionObserver` (extended to
  report a row that leaves via the top edge), reuses `hideMany` + the Pin shield
  (pinned rows are never auto-hidden), and records undo through the 2s
  burst-batch window above. Rows still below the fold are never auto-hidden;
  only ones actually scrolled past. A row's "seen" mark is cleared when it
  leaves the DOM, so an Undo-restored row remounted above the viewport isn't
  instantly re-hidden. Undoing such a burst also **scrolls the list back up to
  the topmost restored row** (the earliest one you'd scrolled past) when it
  lands above the fold, so the rows it brought back are actually in view.
- **Sticky bottom toolbar** (`newshacker:stickyBottomBar`). Pins the bottom
  action bar to the foot of the viewport instead of letting it flow at the end
  of the list — see *Bottom action bar*.

Both settings are independent and apply to every scrolling feed view. Matches
readmo's *Reading* / *Bottom toolbar* settings (same defaults), so the two apps
stay behavior-equivalent.

A separate **Read later** section (placed just above the companion-app
connection, see *Connecting a companion app*) carries the **Save to**
single-select dropdown (`newshacker:readLaterService`, a string-enum pref over
`createPersistentValue`, not a checkbox flag): None (default) / Instapaper /
Readwise Reader / Raindrop. It governs whether the thread overflow menu shows a
read-later "Save to …" entry, and for which service — see *Thread action bar*.
Default None means no entry until the reader opts in; at most one service is
active at a time. (Matches readmo's *Read later* settings section.)

The appearance pickers — mode (light/dark/system), app-bar style
(mono/duo/classic), and text size (the px ladder) — plus the Home feed
picker (Top/Hot) appear in **both** the drawer (quick access, highest-frequency)
and the Settings page, rendered from shared option modules (`appearanceOptions`
/ `appearanceIcons`, `HOME_FEED_OPTIONS`) so they can't drift. The checkbox-style
reading toggles and the Hot rule editor live **only** on `/settings`.

### Connecting a companion app

A signed-in user can mint an **app token** that lets a trusted first-party
companion app — **Readmo**, our RSS reader — act as their HN identity against
`/api/sync` **server-to-server**. This is what makes "dismiss a Hacker News
story in Readmo → it's marked Done here too" work: Readmo derives the numeric HN
item id from the story and writes it into this user's `done` sync list.

- **Why a token, not the cookie.** The `hn_session` cookie is `HttpOnly` +
  `SameSite=Lax`, so it won't ride a cross-site request from Readmo's origin,
  and third-party-cookie blocking (Safari/Firefox/Brave by default, and any
  hardened profile) would make a browser-to-browser bridge silently fail on much
  of the audience. A bearer token carried on a **server-to-server** call from
  Readmo's backend sidesteps all of that — it works identically on every
  browser, platform, PWA, and 3rd-party-cookie setting.
- **Issuance (`/api/connect-token`).** `POST` mints a token and returns it
  **once** (`nht_…`); `GET` lists existing tokens **redacted** (id / label /
  last4 / createdAt — never the secret or its hash); `DELETE {id}` revokes one.
  Auth is the same signed `hn_session` check as `/api/me` and `/api/sync`
  (no HN round-trip). Only the token's **SHA-256 hash** is stored
  (`newshacker:apptoken:<hash>` → username, plus a redacted per-user list at
  `newshacker:apptokens:<username>`), so a Redis dump never yields a usable
  token. Capped at 20 tokens/user.
- **Consumption (`/api/sync` bearer branch).** `/api/sync` now accepts
  `Authorization: Bearer <token>` as an alternative to the cookie: it hashes the
  token and looks up the owner. A valid cookie still **wins** when both are
  present. No CORS/SameSite change was needed — the token travels on a
  server-to-server request, not a browser cross-site fetch. A bearer caller
  also gets `account: { username, browserPushedAt? }`: whose account the token
  is for, and when a signed-in newshacker browser last pushed, so the app can
  show both. That time is one extra number in the existing sync record.
- **UI.** The *Connected apps* Settings section (`<ConnectedApps>`), shown only
  when signed in: a **Generate token** button reveals the new token once with a
  **Copy** action and a "you won't see it again" note, above a list of existing
  tokens each with **Revoke**. Buttons meet the 44px touch floor.
- **Cost/reliability (rule 11):** reuses the existing Upstash Redis (a couple of
  small keys per user) — **$0**, no new infra or third-party call. New failure
  mode: token store down → issuance and the bearer branch both return 503, i.e. the mirror no-ops; cookie sync and the whole read path
  are unaffected. Revocation is immediate (deletes the hash lookup).
- **TODO — consider B3 (OAuth-style linking).** Today's flow is **B2**: the user
  copy-pastes the token into Readmo. A future **B3** would replace the paste with
  a one-tap authorize handshake (Readmo → `/authorize` consent → code exchange),
  so the token never touches the user or Readmo's client. B3 issues tokens
  through **this same** `apptoken:` store and `/api/sync` bearer branch, so it's
  a pure front-end addition on top — no rework of what shipped here. Worth doing
  only if the paste UX proves annoying or a second companion app appears.

## Visual Design

- Primary color: `#ef5f00` (newshacker brand orange — a slightly darker shade of HN's `#ff6600`, deliberately distinct so we don't read as a clone) — reserved for the logo mark (the "n" on an orange tile with a home-indicator pill at the bottom, in the header and the favicon/PWA icon), focus rings, and accents. The sticky header bar itself uses `--nh-bg` / `--nh-text` (cream / near-black) so the bar, the page body, and the mobile browser's URL-bar tint all read as a single surface.
- Background: `#f6f6ef` (HN cream) for the page, white for cards/rows.
- Text: `#000` primary, `#4a4a4a` read/opened titles, `#828282` metadata. The opened-title color sits between primary and meta so a row the reader has already opened is clearly de-emphasized without fading into the meta line below it — `#4a4a4a` (nudged darker from the earlier `#5a5a5a`) keeps read-but-pinned rows comfortably readable while staying clearly below the `#000` unread titles. The read/unread distinction works the same way in both light and dark: the `--nh-read` vs. `--nh-text` color gap plus the standard `500`/`400` title-weight step. Titles stay at standard weights (no `550`/`450` intermediates) so glyphs render crisp rather than synthesized, and the read/unread treatment is identical across the two color schemes rather than leaning on weight in one mode and color in the other.
- Font: self-hosted **Roboto** (Fontsource `@fontsource-variable/roboto`, variable `wght` axis), bundled so the UI renders in a consistent face on every device instead of whatever sans the OS maps. The `--font` token is `'Roboto Variable', var(--font-system)`, where `--font-system` (`-apple-system, Segoe UI, Roboto, Helvetica Neue, Arial, sans-serif`) carries the first paint until the woff2 loads and remains the fallback if it can't. HN's Verdana looks dated on mobile; we don't use it.
- **Text size.** A reading-text ladder running **14, 15, 16, 17, 18, 19, 20, 22, 24, 26, 28, 30, 32 px**, default 16, labeled by the px values themselves. It reaches **2×** the default — the magnification WCAG 1.4.4 asks for — where the three named steps it replaced spanned 1.06× and were not a large-text mode at all; steps widen past 20px because below that a reader is still nudging and above it another 1px is a change nobody can see. Relative names were dropped because they have to be re-coined every time the ladder grows, and "Large" had already stopped meaning large. A stored value from the old scale keeps the size it was worth (small → 15, medium → 16, large → 17) and an off-ladder value snaps to the nearest rung, ties rounding up, so nobody's setting is lost or quietly shrunk. It is a **stepper** — smaller / current / larger — in the drawer's appearance area, below the Theme/app-bar pickers, with the readout showing the size as a capital **A** rendered at roughly it, so the control demonstrates what it sets; each end goes inert rather than wrapping, and the readout is announced on change. A segmented row of one button per rung was the alternative and does not survive a 13-rung ladder: too many tap targets for one setting, and the glyph ramp is capped by the tap target's own height, so the top rungs would all draw the same size. The stepper costs random access, which the pinch gesture below pays for by being the fast path. It sets `--nh-font-size` (the rem anchor on `<html>`, default 16px), and the reading surfaces — story rows, comments, thread title/body — size their type in `rem`, so the setting scales **what you read** while the px-sized chrome (header, drawer, toolbar, dialogs) stays put and tap targets hold their floor. Persisted per-device in `localStorage` under `newshacker:font-size` (16px owns the bare `:root`, no attribute, mirroring how `system`/`mono` are the attribute-less theme/chrome defaults), applied before first paint via the inline boot script in `index.html`, and synced across tabs via the `newshacker:fontSizeChanged` event.
- **Pinch with two fingers to resize the text.** Anywhere in the app, the text
  resizes continuously under the fingers and settles on a rung when they lift,
  so the whole ladder is one gesture rather than several taps — the trade that
  makes the stepper's lack of random access affordable. Only the release is
  persisted, so a gesture is one stored change however far it travels. Overshoot
  is remembered rather than clamped, so pinching back returns where the fingers
  ask; a third finger banks the size but not the suppression, and the remaining
  two pick up from where they are when it lifts; a system interruption keeps
  what is on screen, since silently reverting would undo a change the reader
  watched happen.
- **The pinch suppresses browser zoom per gesture, and the viewport is
  deliberately NOT locked.** Page zoom and the pinch compete for the same two
  fingers, and scaling the page leaves the reader panning sideways across a
  magnified column instead of reflowing to the viewport — so on the gestures it
  claims, newshacker wins. `user-scalable=no` would be the wrong way to win it:
  a blanket lock buys nothing that canceling the claimed gestures doesn't
  already do, is ignored by Safari regardless, and costs the two things that
  make the override defensible.
  - **A pinch on something only magnification can help still gets the
    browser's.** Nothing a reader reads here is that today — comment HTML
    carries no images and a linked article opens outside the app — so the rule
    is written for what would arrive: a real graphic marks itself zoomable, and
    app chrome that merely happens to be drawn with an image is not a
    photograph and is treated as text. **Where the browser would not have
    magnified it anyway, the pinch resizes text rather than doing nothing** —
    standing aside on a surface with no zoom to hand over would suppress the
    resize and deliver no magnification, which is worse than either outcome
    alone.
  - **Zoom still works if the script doesn't.** A meta lock applies before any
    JS runs and regardless of whether it ever does; this doesn't.
- **A multi-touch gesture stands the single-pointer ones down.** The row swipe,
  pull-to-refresh and every button track pointer events while the pinch reads
  touch events, and the two streams cannot see each other: canceling a touch
  event leaves the pointer stream flowing, and the browser reports nothing
  wrong, so a pinch starting on a story row would otherwise commit that row's
  swipe on release, or activate whatever a finger was resting on. A single
  broadcast tells them to abandon what they were tracking. Activation is
  suppressed at the document rather than per component, because there is no one
  place that activates and the next plain button written would silently lack
  it; keyboard activation is spared, having no pointer behind it to abandon.
- **The text ladder is not a general magnifier**, and isn't meant to replace
  one: it reflows text, so it does not enlarge chrome. That is why the browser
  keeps the gestures above rather than newshacker taking all of them.
- **Tap targets: a ≥44×44px hit area on touch (project floor; story rows sit higher at 48px) — the paint may be smaller where the hit area is restored, as the comment footer's icons do; 36px under a precise pointer for the thread action bar and the comment footer; ≥8px spacing between any two distinct targets.**
- **At most 3 tappable zones per story row**, 2 in the shipped UI (row body + right-side icon button). Anything else is display-only. The right-side button is Pin/Unpin on feed views and the view's own "undo" toggle on library views (see *Library views*). Upvoting is not on the row today; it lives on the thread page (see *Thread action bar*).
- Layout: single column, centered on desktop. Max-width `720px` up to a viewport of `960px`, then `860px` at `≥960px` so a laptop/desktop monitor doesn't leave the layout feeling like a phone-stretched-wide. Same cap for feed and thread. Collapsed comments keep the same 3-line `-webkit-line-clamp` at every width — the wider column already fits more characters per line, so the same 3 lines surface meaningfully more text on desktop without touching the clamp. Iterating on the clamp (or widening the thread more than the feed) is open follow-up in `TODO.md § Desktop layout`.
- Active/pressed state on every tappable zone (subtle background darkening) so the user sees which region received their tap.
- **Tooltip on every button, touch, desktop, and keyboard.** Every interactive `<button>` in the app (icon-only and text alike) routes through the shared `<TooltipButton tooltip="…">` component. It shows the same styled floating tooltip in three modes: (a) on a touch or pen pointer, a 500 ms hold shows the tooltip for ~1.2 s and swallows the follow-up click so the user can inspect a control without firing it; (b) on a mouse pointer, a 500 ms hover shows the tooltip and holds it until the cursor leaves or the button loses focus (no auto-hide timer, no click-swallowing); (c) when the button receives `:focus-visible` (keyboard tabbing), the same tooltip is shown after the same 500 ms delay and hides on blur. Mouse-click focus does NOT trigger the tooltip (the `:focus-visible` match is false, so tabbing through is discoverable but clicking to activate doesn't flash the label). These three paths are the touch / mouse / keyboard trio of the same affordance. Native `title` is no longer emitted by default (it would double-overlap our portal tooltip on desktop); icon-only buttons carry an `aria-label` for screen readers. The tooltip is portaled into `document.body`, position-flipped when there isn't room above, and `position: fixed` with px offsets (no `vh`) so the mobile address bar collapsing doesn't misalign it. iOS Safari doesn't fire `contextmenu` on long-press, so the native callout / selection magnifier is suppressed via CSS instead (`touch-action: manipulation; -webkit-touch-callout: none; user-select: none; -webkit-tap-highlight-color: transparent`). Android Chrome's `contextmenu` (which does fire) is `preventDefault`-ed while the long-press is pending. No haptic feedback.

- **Right-click opens the row menu on desktop** — the mouse equivalent of the touch long-press on a story row. Gated on `(hover: hover)` so mobile touch long-press (which already opens the menu via our swipe/long-press hook) isn't double-triggered by the synthetic `contextmenu` some mobile browsers still fire. The anchor is the row itself. Whether the menu came from a right-click or a long-press, it renders as the anchored popover described under *Thread action bar* — the popover is the default on both pointer and touch devices.

- **Comment-card +/− expand icon (all devices).** Each comment card's footer row carries a small +/− icon button (Material Symbols `add` when collapsed, `remove` when expanded) pinned to the bottom-right. Visible on every device so the expand/collapse control is obvious regardless of whether the reader taps the card body or aims for the icon. Using +/− rather than a chevron keeps the affordance neutral on both orientations and leaves room to iterate on the exact shape later — see `TODO.md § Desktop layout` for the open question of whether a chevron or directional expand icon would read better once we have usage data.

## Threshold tuning telemetry

Operator-only telemetry pipeline behind `/admin`, used to tune the *production defaults* for the `isHotStory` thresholds in `src/lib/hotThresholds.ts` (currently `(velocity ≥ 15 points/h ∧ descendants ≥ 10) ∨ (score ≥ 200 ∧ descendants ≥ 100)` — see *Story feeds → /hot*). The recorded `isHot` field always reflects the *production* rule (`DEFAULT_HOT_THRESHOLDS`), not the reader's per-user `<ListToolbar>` overrides — keeping the data interpretable in aggregate, since per-user customizations would otherwise make every event uniquely interpretable. Captures `{action, id, score, time, descendants, type, isHot, sourceFeed, eventTime, articleOpened, title}` the first time a story is pinned or hidden on each device. Subsequent toggles on the same id don't re-fire — the first action is when the reader formed an opinion, and that's the only event that carries threshold signal.

**Emission gate.** Every Pin or Hide on a feed view (Top, New, Best, Ask, Show, Jobs, Hot, plus the pinned rows prepended to the home feed) and the thread page's Pin button funnels through `recordFirstAction` in `src/lib/telemetry.ts`. The hide also covers swipe-to-hide and the row's `⋮` menu Hide. Sweep is deliberately **not** instrumented — bulk-clearing the visible deck isn't a per-story rejection signal, and including it would skew the "what score did I reject at" distribution heavily toward whatever's currently on screen rather than what the reader actually decided about. Library views (`/pinned`, `/done`, `/hidden`) aren't instrumented either; the per-story decision happens upstream on the feed.

The client decides whether to fire by checking the build-time `VERCEL_ENV` (mirrored into the client bundle as `__DEPLOY_ENV__` via `vite.config.ts`):
- **production:** emit only when `useAuth().isAuthenticated` is true (i.e. `/api/me` says the reader has a live `hn_session`).
- **preview:** emit always — the Vercel preview URL is the operator's own staging surface, so collecting from any visitor (including anonymous reviewers) helps top up sparse datasets.
- **development / test:** never emit. Local `npm run dev` shouldn't accumulate junk into a shared Redis; tests don't want a live POST in the way.

**Storage.** `POST /api/admin-telemetry-action` `LPUSH`es a JSON-encoded event into a Redis list, then `LTRIM`s to keep the most recent 10 000 per bucket. Buckets follow the same per-user-anywhere pattern as `api/sync.ts`'s `newshacker:sync:<username>`:
- `telemetry:user:<username>` — every logged-in event, regardless of which environment it came from. So a logged-in pin on a preview deploy contributes to the same bucket as a logged-in pin on production. (Eventually-separate preview Redis is tracked in `TODO.md`; the per-user bucket scheme means that even before that lands, your data isn't being polluted by anonymous preview visitors — only the `anon` bucket is.)
- `telemetry:preview:anon` — anonymous events (only accepted on preview). Single shared bucket; no per-visitor identification because a per-browser id would be overkill at preview's audience size.

**Auth model on the endpoints.** `POST /api/admin-telemetry-action` takes the username from the signed `hn_session` cookie (see *Signed sessions*), the same check as `/api/me`, with no HN round-trip on this hot path; an unsigned cookie counts as anonymous. `GET /api/admin-telemetry-events` round-trips to HN to confirm identity (per `AGENTS.md` rule 13) because the read path returns operator data.

**Local mirror.** Every emitted event is also appended to a per-device localStorage ring buffer (`newshacker:telemetry:events`, capped at the last 2 000 entries). The `/admin` view reads server *and* local, deduping on `eventTime|id|action`, so the page renders something even when the server endpoint is unreachable (e.g. a fresh device before the first round-trip lands, or a 503 from Redis). First-per-story dedup is per-device only — first-pinning the same story on two devices yields two events. Accepted noise.

**`/tuning` page.** Standalone operator-only view (linked from `/admin`, same HN-round-trip auth gate) that renders the threshold-tuning UI in a dedicated layout — `/admin` would otherwise crowd this view against the per-vendor status section. Captures (per event): `action`, `id`, `score`, `time`, `descendants`, `type`, `isHot`, `sourceFeed`, `eventTime`, `articleOpened`, `title`. Layout, top to bottom — analytics first, then the **controls + Preview pair anchored together at the bottom** so dragging a slider re-filters the list directly below the controls without scrolling back and forth between the knob and the rule's output. **Collapsibility is consistent**: every analytics section is a `<details open>` so the operator can fold reference material out of the way; the controls and Preview are plain always-visible `<section>`s because they're the working pair you can't tune without:

- **Live counts** (collapsible, open by default) of pinned and hidden events that match the expression. A good rule maximizes pin-matches (you'd see what you wanted) while minimizing hide-matches (you wouldn't be surfaced what you'd already dismissed).
- **Distribution** (collapsible, open by default): two scatters — score-vs-age and comments-vs-age. Pin events render as triangles, hide events as circles; events that match the current expression carry a green outline. Dashed orange reference lines mark the slider values.
- **Pin / hide percentiles** (collapsible, open by default): P25 / median / P75 for score, age-at-action, and comments — computed separately per action.
- **By type** (collapsible, open by default): counts of pin vs. hide events per HN type (`story`, `job`, `ask`, `show`, `poll`).
- **Article opened first** (collapsible, open by default): pinned-after-opening and hidden-after-opening ratios, surfaced because pin-after-reading is a stronger "yes" than pin-from-headline.
- **Threshold expression + sliders** (always visible — working tool, not reference). A free-form text input takes a JS-style boolean expression (default `(velocity >= velocity_threshold && descendants >= min_descendants) || (score >= big_score && descendants >= big_descendants)` — the current `isHotStory` rule with the constants exposed; matches the `≥` semantics the production `evalHot` uses). Seven sliders feed values into the expression so the operator can tweak constants without retyping: `velocity_threshold`, `min_descendants`, `big_score`, `big_descendants` (used by the current default), plus `young_age`, `young_threshold`, `normal_threshold` (legacy score-based rule constants — kept exposed so the operator can recreate `score >= normal_threshold || (age < young_age && score >= young_threshold)` or any hybrid in the input without re-typing the constants). The expression compiles via `new Function(...)` — acceptable on this admin-only page, which is gated behind `/api/admin`'s HN round-trip and only ever served to the verified admin. Identifiers exposed: `score`, `age` (hours), `descendants`, `type`, `isHot` (current production rule, *not* the operator's per-user `<ListToolbar>` overrides), `velocity` (`score/age`), `commentVelocity` (`descendants/age`), plus the seven slider variables. **Placed immediately above the Preview** so the knob the operator is dragging is adjacent to the list it's reshaping; the analytics sections are reference material that gets scrolled past on most visits.
- **Preview (live)** (always visible — working tool, not reference), anchored directly under the controls: renders what `/hot` would show right now under the current rule, fed by the same live `/top ∪ /new` candidate window `/hot` itself uses (shared `['feedItems', 'hot']` React Query cache). Re-filters as the operator adjusts the expression or sliders without re-fetching HN. **Pinned-or-done rows that the rule wouldn't surface** appear with a red exclamation right-action icon — either is a "you cared about this story, the rule missing it is suboptimal tuning" cue, weighted equally because both pin and done mean the operator engaged. **Hidden rows that the rule *does* surface** appear with a *yellow question mark* right-action icon — the inverse polarity, signalling "the rule is promoting a story you said no to, consider tightening". The two-color palette (red exclam vs. yellow question) is the primary loosen-vs-tighten cue; the operator picks the polarity out from color before the eye resolves the shape. Yellow over red on the question mark because the false-positive case is the less urgent of the two — red is reserved for the rule missing a story the operator explicitly cared about. Glyph shape (exclam vs. question) is the secondary cue: exclam = loosen ("look at this, you cared but the rule missed"), question = tighten ("are you sure? you said no but the rule wants to promote it"). The constraint that the row must still be in `/top ∪ /new` (i.e. fetched into the candidate window) holds for all three signals: a fully off-feed pinned, done, or hidden story doesn't appear, since `useHotFeedItems` only fetches from `/top ∪ /new` and `includeOffFeedPinned={false}` skips the StoryListImpl overlay. **Done rows are kept visible here** (unlike `/hot`, which strips them) so the operator with an active reading habit doesn't see a near-empty Preview while the rule is still matching plenty of trending stories — the question the page is answering is "what does this rule surface", not "what's left of my inbox". **Hidden rows are kept visible only when the rule matches them** (the candidate-pool predicate doesn't widen for hidden); a hidden story the rule correctly excludes stays excluded — both signals agree, no surface needed. **Every Preview row is fully read-only**: every row-level mutation affordance is suppressed — the right-side icon is a no-op (`onToggle: () => {}`), the long-press / right-click row menu doesn't open at all (StoryListImpl's `readOnly` cascades to StoryListItem's `readOnly`, which sets `useSwipeToDismiss`'s `onLongPress` to `undefined`), swipe-left / swipe-right gestures don't bind (with `onSwipeLeft`, `onSwipeRight`, *and* `onLongPress` all undefined, `useSwipeToDismiss`'s `hasAnyHandler` gate becomes false and no pointer events bind — the row doesn't even rubber-band), and the bulk Sweep button at the bottom doesn't render. The hollow push_pin variant (rule-matches + neither pinned nor done) renders without `pin-btn--active` so its color reads as inactive grey rather than HN orange — the operator's eye picks out "engaged" rows from "rule-matches-untouched" rows by color. Operators tune via the controls immediately above, not by pinning / unpinning rows from the tuning view. Paired with the controls directly above so the slider thumb and the list it reshapes share the viewport — the static analytics live above the controls because they're scrolled past on most visits.
- **Export local JSON** / **Clear local buffer** buttons, rendered after the Preview as a footer row. Server data is untouched by the latter — only the device's local ring buffer is wiped.

**Cost / reliability (rule 11).** One Redis `LPUSH` + `LTRIM` per pin or hide that the client decides to emit (post-dedup). At ~50 actions/day for a heavy user that's ~100 ops/day — well under the Upstash free tier's daily limit. No new infra (existing Redis), no new vendor. Failure modes: telemetry endpoint down → fail-open client side, local ring buffer still grows; `/admin` view down → it just doesn't render the section. Nothing user-facing breaks at any point in the pipeline.

## Operator analytics dashboard

`/admin` renders a small analytics section that aggregates the structured `summary-outcome`, `comments-summary-outcome`, and `warm-run` log lines `api/summary.ts`, `api/comments-summary.ts`, and `api/warm-summaries.ts` already emit. Five cards, each independently queried so a single failure can't take the rest of the dashboard down:

- **Cache hits** — `cached` / `generated` / `rate_limited` / `error` counts and the cache-hit ratio over the last hour. The headline number is `cached / total` — the slice of summary requests served without burning a Gemini call. Phase 2's "cache-hit collapse" alert (see `OBSERVABILITY.md`) keys off the same data.
- **Token spend** — sums Gemini and Jina token counts across **both** the user path (`/api/summary` + `/api/comments-summary`, logged on `summary-outcome` / `comments-summary-outcome`) **and** the warm cron (`/api/warm-summaries`, logged on `warm-story` lines for the article and comments tracks) over the last 24 h. Gemini is split input vs output so the cost math uses each rate correctly (input is ~4× cheaper than output on Flash-Lite). Jina's billed count is logged as `jinaTokens` on user-path lines and as `tokens` on warm-cron article-track lines; the APL sums both and adds them. Below the token totals: a per-API estimated cost (≈ $X/day · $Y/year) for Gemini and Jina, plus a Total. Rates are hard-coded constants in `AdminPage.tsx` (`GEMINI_INPUT_USD_PER_M` = $0.10, `GEMINI_OUTPUT_USD_PER_M` = $0.40, `JINA_USD_PER_M` = $0.02 — Flash-Lite + Jina paid tier as of April 2026); update the constants when providers shift pricing. Free-tier Jina is $0 below 10 M tokens/month — the displayed Jina figure is the would-be-paid cost so the operator can see when they'd cross the line.
- **Top failure reasons** — top 5 `reason` values for `outcome == "error"` over the last 24 h (e.g. `story_unreachable`, `summarization_failed`, `source_captcha`).
- **Rate-limited** — count of `outcome == "rate_limited"` events over the last hour. Surfaces the 429-burst signal without the operator having to grep Axiom; pairs with the rate-limit-burst alert in `OBSERVABILITY.md`.
- **Warm cron — last run** — most recent `warm-run` line in the last 6 h with its `durationMs`, `processed`, and `storyCount`. Confirms the cron is actually running and lets the operator spot ticks that are about to hit the 50 s wall-clock guard.

**Backing endpoint.** `GET /api/admin-stats`. Same auth gate as `/api/admin` (HN round-trip — see *Threshold tuning telemetry → Auth model*). Reads `AXIOM_API_TOKEN` and `AXIOM_DATASET` from server env, never returns either to the client (per `AGENTS.md` rule 12 — `/api/admin-stats` only ever reports `tokenConfigured: boolean` and the dataset *name*). Each card runs a separate APL query against `https://api.axiom.co/v1/datasets/_apl?format=tabular` with a 5 s per-card hard timeout; failures are reported as `{ ok: false, reason }` so the UI renders a tasteful "Unavailable: axiom_http_502" instead of taking the page down. Every query also pins `['vercel.projectName'] == "newshacker"` (overridable via `AXIOM_PROJECT_NAME`) — Vercel's Axiom integration ships logs from *every* accessible Vercel project into the same dataset, so without that filter a multi-project Axiom would mix unrelated lines into the rollups; this matches the same scoping CRON.md's APL templates already use.

**Configuration.** When either env var is missing the section renders a "Analytics not configured. Set `AXIOM_API_TOKEN` and `AXIOM_DATASET` …" hint instead of fetching. `/debug` does not surface the Axiom config — keeping rule 12's "sensitive operator data lives behind `/admin` and nowhere else" intact even though the *boolean* would technically be safe.

**Cost / reliability (rule 11).** Axiom's free Vercel-integration tier covers the query API (and ~500 GB/month ingest, orders of magnitude above this project's volume). The dashboard issues five small aggregation queries per `/admin` page load; the operator hits `/admin` a few times a day. Effectively $0/month. Reliability impact: adds Axiom as a runtime dep of the analytics section only — service-health, Jina balance, and identity all keep painting if Axiom is down. Per-card timeout caps the worst-case page latency at the slowest query (5 s) since cards fire in parallel.

## Search

`/search` is a full-text search over Hacker News stories. The page is a search input on top, a Relevance / Date sort toggle, and a list of `StoryListItem` rows underneath — same row chrome as every other feed, so pin/unpin, swipe-to-hide, long-press menu, and "N new comments" indicators all work identically on a result row.

**Entry point.** A search-glass icon (Material Symbols `search`) lives in the right-actions group of `AppHeader`, on both feed pages (offline → search → refresh → undo → sweep → account) and non-feed pages (offline → search → account). The button suppresses itself on `/search` so it never navigates to the page you're already on.

**URL state.** Everything the page needs is in the query string: `/search?q=<text>&sort=<relevance|date>`. Reload, share, and back/forward all round-trip the search exactly. Typing into the input debounces by 250 ms before flushing to the URL (`replace: true`, so the back button still points at wherever the reader entered search from).

**Sort.** Two segmented buttons. **Relevance** (default) hits Algolia's `/search`, **Date** hits `/search_by_date`. Toggling swaps endpoints, resets to page 0, and re-renders the existing list — no full reload.

**Pagination.** 30 results per page (`SEARCH_PAGE_SIZE`, matching `PAGE_SIZE` in feed views). A **More** button appears below the list when Algolia reports more pages; tapping it appends the next page.

**Scope.** Stories only — Algolia `tags=(story,job)` covers plain HN stories, Ask HN, Show HN (carried as sub-tags of `story`), and job posts. Polls and bare comments are excluded because we have no row component for them. Searching surfaces the *story*, not individual matched comments — the thread page is where comment-level reading happens.

**Data source.** Public Algolia HN Search API (`https://hn.algolia.com/api/v1/{search,search_by_date}`), called directly from the client. No `/api/search` proxy: Algolia is CORS-friendly, requires no auth, and the response already carries everything `StoryListItem` needs (title, url, author, points, num_comments, created_at_i), so we don't round-trip back through `/api/items` to hydrate rows. Adapter `algoliaHitToHNItem` in `src/lib/algolia.ts` maps a hit to the existing `HNItem` shape — `kids` is absent, which is fine for list rendering; the thread page re-fetches via the normal `itemRoot` path when the reader opens a result.

**Cost / reliability (rule 11).** Algolia HN Search is free and public; **$0/month at any traffic newshacker is plausibly going to serve**. It has powered HN's own search for ~10 years and there are no published per-IP rate limits at normal request rates. New failure mode: if Algolia is down or rate-limits us, `/search` shows an error state with a Retry button; the rest of the app is unaffected because feeds and threads still come from Firebase. If abuse later forces server-side rate limiting, the same client hook can be repointed at a new `/api/search` proxy without changing anything else.

## Link preview metadata

When somebody pastes a newshacker URL into iMessage, Slack, Discord, Twitter, Facebook, etc., the chat platform's crawler fetches the URL and reads `<meta>` tags from the HTML head — the Open Graph protocol (`og:title`, `og:description`, `og:image`, `og:url`) plus Twitter Cards (`twitter:card`, etc.). The preview the recipient sees is whatever those tags say.

Because newshacker is a Vite SPA, the bare `index.html` is what crawlers receive by default — every URL gets the same generic preview. To get per-item previews (story title + article age for `/item/:id`), `vercel.json` carries a header-conditional rewrite: requests whose `user-agent` matches a known social-media or search-engine crawler (facebookexternalhit, Twitterbot, Slackbot, Discordbot, TelegramBot, LinkedInBot, SkypeUriPreview, Embedly, RedditBot, Bluesky, Applebot, Googlebot, Bingbot, DuckDuckBot, Yandex, Baiduspider, VKShare, W3C_Validator, opengraph) on `/item/:id` are rewritten to `/api/og?id=:id` instead of `/index.html`. Real users still hit the SPA — they never go through `/api/og`.

**WhatsApp is matched by anchored regex, others are excluded.** WhatsApp's preview crawler UA starts with `WhatsApp/2.x.x` (no Mozilla prefix), but the WhatsApp Android / iOS in-app browser is `Mozilla/5.0 … WhatsApp/…` — naive substring match on `whatsapp` would trap real users in a meta-refresh loop. The regex therefore opens with `whatsapp/.*` as its first alternation (anchored at the start of the value, which Vercel's `has.value` matches against the whole header string). `mastodon`, `pinterest`, `quora`, `tumblr` are excluded entirely: their preview crawlers and in-app browsers share enough of the UA shape that there's no clean discriminator, and we'd rather miss those previews than break in-app browsing. `api/og-rewrite.test.ts` locks the regex down against a corpus of crawler and real-browser UAs so a future edit can't accidentally re-trap a real user.

`/api/og` is a Node serverless handler that fetches the HN item from Firebase and returns a small HTML document containing the OG / Twitter meta tags plus a `<meta http-equiv="refresh">` that bounces accidental human visitors back to the SPA route. If the upstream fetch fails or the item is dead/deleted, it falls back to the generic site-level preview so the share never looks broken. HTML-sensitive characters are escaped (`escapeHtml` in `api/og.ts`) — story titles come from HN user input, so the OG tags are a script-injection surface if you forget. The description is the article age only ("2h ago", "3d ago", etc.) — story title is the headline, so the description doesn't need to repeat author/score/comment count.

**Image: static brand icon, not a dynamic render.** `og:image` points at `/icon-256.png` (a 256×256 PWA icon) paired with `twitter:card="summary"` so platforms render the smaller-thumbnail layout instead of letterboxing a square into a wide hero slot. **We use a 256px icon rather than the 512px one because WhatsApp ignores `twitter:card` and picks its layout from the image's pixel dimensions**: a 512×512 square trips WhatsApp's "large enough for a hero banner" threshold and fills a giant preview box (the brand logo blown up huge), whereas a sub-300px image drops it to the compact left-thumbnail card — matching what `twitter:card="summary"` already gives the platforms that honor it (iMessage, Slack, etc.). **256 specifically, not something smaller, because Facebook/Open Graph documents a 200×200 minimum for share images** ([Meta sharing docs](https://developers.facebook.com/documentation/sharing/webmasters/images)); a sub-200px image risks Messenger/Facebook rejecting or omitting the thumbnail. 256 threads the needle — ≥200 for Facebook, <300 for WhatsApp's compact card. `icon-256.png` is generated by `scripts/generate-icons.mjs` alongside the other sizes. Both the static tags in `index.html` and the `/api/og` render carry the 256px image and `og:image:width`/`height` = 256. An earlier iteration prototyped `@vercel/og` to render a story-title-on-cream PNG at 1200×630, but Vercel's Edge bundler doesn't ship the module for non-Next.js Vite projects (it errors with `unsupported modules: @vercel/og` at deploy time). Re-add when a build-time prerender path lands; until then the static brand card is enough. **TODO (follow-up):** for link-type `/item/:id` stories, consider fetching the linked article's own `og:image` (its hero image) and using that as the preview, falling back to the brand icon for self-posts (Ask HN) and articles with no usable image — a relevant hero beats a generic logo, at the cost of an extra crawler-only fetch and new failure modes.

**Routes other than `/item/:id`** use the static OG tags in `index.html`. They're identical across the SPA, so the preview shows the same generic newshacker card whether the link is to `/`, `/pinned`, `/about`, etc. — that's fine, because the only route people meaningfully share to a wider audience is `/item/:id` (a specific story).

**Cost / reliability (rule 11).** `/api/og` is only invoked by crawlers — a handful of calls per shared link, not per human view. At plausible newshacker traffic, that's a few hundred Node-function invocations per month, well inside Vercel hobby tier's 100k/month free quota; **estimated cost $0/month**. New failure modes: if `/api/og` errors, the rewrite still returns the response — its own error path falls back to the default preview, not a 500. If a crawler we haven't allow-listed shares a link, they get the static `index.html` OG tags — degraded but not broken. The crawler UA regex in `vercel.json` is the only place to add new bots; bump it when something popular shows up that we missed.

## Routes

| Path | View |
|---|---|
| `/` | story list (top feed, rendered inline — URL stays `/`); brand/home link in the header points here |
| `/:feed` | story list (`feed` ∈ top, new, best, ask, show, jobs) |
| `/hot` | filtered story list — Top ∪ New, only stories matching `isHotStory` (see *Story feeds*); reachable from the left-nav drawer's Feeds section, between Top and New |
| `/item/:id` | story + comments |
| `/user/:id` | user profile |
| `/favorites` | favorite stories (permanent) |
| `/pinned` | pinned stories (active reading list) |
| `/opened` | recently opened stories (7-day history) |
| `/hidden` | recently hidden stories (7-day history) |
| `/login` | HN login form |
| `/settings` | per-device settings — Reading toggles, Hot rule editor, and links to Help / About / Debug; linked from the drawer's App section — see *Settings page* |
| `/search` | full-text search over HN stories — see *Search* |
| `/admin` | operator-only dashboard (quota / billing for Jina, Gemini, Redis; link to `/tuning`; analytics rollup over the structured `summary-outcome` / `comments-summary-outcome` / `warm-run` log lines via Axiom — see *Operator analytics dashboard*) — gated server-side on an HN round-trip that confirms the `hn_session` cookie is real **and** belongs to `ADMIN_USERNAME` (defaults to `mikelward`); not linked from the UI |
| `/tuning` | operator-only Hot threshold tuning view (interactive expression + sliders, score and comments scatters, event list) — same auth gate as `/admin`; not linked from the UI |

**Secondary routes are code-split.** The entry bundle carries only the
surfaces a reader hits on a normal visit — the feeds, `/item/:id`, and
the library views (`/pinned`, `/favorites`, `/done`, `/hidden`,
`/opened`, which share the feeds' components anyway). Everything else
(`/user/:id`, `/settings`, `/search`, `/help`, `/about`, `/login`,
`/offline`, `/debug`, `/admin`, `/tuning`) loads its chunk on first
navigation via `React.lazy`, behind a single `Suspense` boundary whose
fallback is the same `aria-busy` "Loading…" paragraph those pages
already show while their data loads. The operator pages alone were ~8%
of the previous single-chunk bundle, paid by every visitor. The service
worker precaches all chunks, so installed-PWA readers and offline
navigation never pay the extra request; a first-time web reader pays one
same-origin round trip on these rarely-entered routes.

## Accessibility

- Semantic HTML (`<main>`, `<nav>`, `<article>`).
- Visible focus styles.
- `prefers-reduced-motion` respected for the collapse animation and the tooltip fade-in.
- Color contrast ≥ 4.5:1 for body text. Brand orange `#ef5f00` hits only ~3.3:1 on white, so it's never used for body text — only as a background behind white glyphs (the logo tile behind the white "n"), as an outline color (focus rings, borders, the Classic preset's disc ring), or as the *wordmark* in the Duo preset. WCAG 1.4.3 exempts logotypes from the text-contrast minimum, and "newshacker" in the header is the wordmark side of the logo, not running text — the 3:1 non-text threshold applies instead, which `#ef5f00` on `--nh-bg` clears in both light and dark modes.
- Every icon-only `<button>` has an accessible name — either via `aria-label` or a `visually-hidden` caption inside the button. The long-press tooltip (see *Visual Design*) is visual-only; screen readers rely on the accessible name, not the transient tooltip DOM.

### Keyboard shortcuts

newshacker is keyboard-navigable on every list page (`/`, `/:feed`, `/hot`, and the library views `/pinned`, `/favorites`, `/done`, `/hidden`, `/opened`). The active row is whichever row body has DOM focus — no parallel "selected row" state, no localStorage mirror; `:focus-visible` paints the active treatment (a 3px brand-orange bar across the row's top edge and the pressed-grey background, matching the thread keyboard-focus marker on `/item/:id`), so the indicator only appears for keyboard users and clicking with a mouse never leaves a row stuck in the highlighted state.

| Key | Action |
|-----|--------|
| `j` / `↓` | Focus the next row. If nothing is focused, focus the first row. |
| `k` / `↑` | Focus the previous row. If nothing is focused, focus the first row. |
| `Enter` | Open the focused row's comments (native `<Link>` activation). |
| `Space` | Open the row's actions menu (the same menu touch users get from long-press). |
| `o` | Open the focused row's article URL in a new tab (no-op on self-posts). |
| `p` | Toggle pin on the focused row. |
| `d` | Dismiss (hide) the focused row. Focus moves to whatever takes the vacated slot. |
| `?` | Open the keyboard-shortcuts help overlay. |
| `Esc` | Close the menu / overlay (existing behavior). |

- **No auto-focus on initial load.** The page renders with focus untouched. The first press of `j`, `k`, `↑`, or `↓` focuses the first visible row. Route changes between feeds reset to the same behavior — landing on `/new` from `/top` leaves the page at scroll top with nothing focused until a key is pressed. This avoids stealing focus from screen readers and avoids viewport jumps for readers who arrived via a deep link expecting to read the page header first.
- **Bail-out conditions** (every handler exits early): focus is in an `<input>` / `<textarea>` / `<select>` / `[contenteditable]`; any dialog or menu is already open (`StoryRowMenu`, `LoginDialog`, `AppDrawer`, `HeaderAccountMenu`, the shortcuts overlay — they all set `role="dialog"` or `role="menu"`); a modifier key (Cmd/Ctrl/Alt) is held; or the event has already been `defaultPrevented`. So Cmd-click on a row link, browser find, form typing, and "open another modal first" all keep working unchanged.

The thread / comments page (`/item/:id`) reuses the same letter keys with a thread-scoped meaning so muscle memory carries over from the list pages.

| Key | Action |
|-----|--------|
| `j` / `↓` | Scroll the next visible comment up to just below the sticky header. No-op at the bottom of the thread. |
| `k` / `↑` | Scroll the previous visible comment up to just below the sticky header. At the top of the thread, scrolls all the way to the page top. |
| `Enter` | Expand or collapse the active (topmost-on-screen) comment. No-op when focus is already on a button or link — native activation wins there. |
| `o` | Open the story's article URL in a new tab. Story view only; no-op on self-posts and on the focused-comment view (`/item/<commentId>`). |
| `p` | Toggle pin for this story. Story view only. |
| `d` | Mark this story done (closes the thread, navigating back). Story view only. |
| `u` | Go up one level. On a focused-comment view (`/item/<commentId>`) jumps to the immediate parent comment or story; on a story view (nothing above it) it falls back to going back. |
| `b` | Go back the way the Back button would (`closeArticleView`): pop `navigate(-1)` to the previous page when one exists (an in-app feed or the external site the reader arrived from), else `window.close()` the tab (dismissing a new tab / Android Custom Tab into the opener), else fall back to the home feed. |
| `?` | Open the keyboard-shortcuts help overlay. |
| `Esc` | Close the menu / overlay (existing behavior). |

- **Visible comments only.** `j`/`k` walk every rendered card — top-level cards on a fresh thread, *and* nested replies as soon as their parent is expanded. `<Comment>` only mounts its `comment__children` subtree when the parent is expanded, so "rendered" already means "visible"; a collapsed subtree doesn't show up as keyboard stops. Press `Enter` to expand a card and `j` immediately starts walking its replies.
- Comments are not focusable rows the way list rows are. The "current" comment for `j`/`k`/`Enter` is whichever rendered card is currently nearest the top of the viewport, recomputed on every press, so manual scrolling and keyboard scrolling compose without surprise. After each successful `j`/`k`/`Enter` the active card gets a 3px brand-orange bar across its top (the `.is-keyboard-focused` class, layered on top of the collapsed/expanded left stripe via stacked inset box-shadows) so the reader can see which card Enter will toggle. The bar is a pure visual cue — it persists until the next keyboard press and is **not** cleared by mouse scrolling, so the indicator can be temporarily out of sync with what Enter would actually toggle if the reader scrolls past it with the wheel; the next `j`/`k` realigns it. Pressing `k` at the very top of the thread (the scroll-to-page-top branch) clears the indicator, since no card is "active" up in the story header.
- The same bail-out conditions apply: typing in an input, an open dialog/menu, modifier keys, or a pre-defaulted event all skip the handler. Browser find (`Cmd-F`), HN's reply link, the help overlay, and the row-action menu remain reachable. The `?` overlay itself is context-aware — opening it on `/item/:id` shows the thread shortcuts (Next comment / Expand or collapse / Mark done) instead of the list shortcuts.
- **`u` / `b` work on every thread view**, story and focused-comment alike — unlike `o`/`p`/`d`, which are story-only. `b` is browser back (`navigate(-1)`, the same pop mark-done uses); with no back entry it closes the tab, falling back to `/` only when the browser won't close it (see `closeArticleView`). `u` goes up the content hierarchy: on `/item/<commentId>` it navigates to the immediate parent (`item.parent`, a comment or the root story), so repeated `u` walks a deep reply back up toward the story; on a story view it has nowhere higher to go and falls back to `b`.

## Performance Targets

- First Contentful Paint < 1.5s on a 4G mobile profile.
- JS bundle (initial) < 150KB gzipped.
- Story list render < 100ms after data arrives.

## Error Handling

- Network/Firebase errors: inline retry button.
- **Per-comment load failure:** a comment whose fetch fails (or whose id Firebase transiently resolves to null — which happens during HN API hiccups even for ids taken from a live `kids` array) renders a compact "Couldn't load this comment." card with an inline **Retry** button, in the same footprint as the loading card. It must *not* render as a perpetual "…" loading card, and a transient null must *not* be cached as fresh data (`useCommentItem` throws on null so React Query treats it as a retryable error rather than persisting an empty comment for the 7-day staleTime).
- Missing/dead/deleted stories: show `[deleted]` / `[dead]` placeholder, don't 500. Deleted, dead, and empty *comments* are filtered out of the thread entirely.
- Vote/login failures (stretch): toast with HN's returned message when possible.

## Testing

- Unit: Vitest + React Testing Library for components, pure functions (time formatting, auth-token scraper, URL domain extractor).
- Integration: MSW to mock Firebase responses; test the story list and thread view end-to-end.
- Serverless: Vitest with `supertest`-style calls against the handler functions; mock `fetch` for HN.
- Smoke: one Playwright test that loads the homepage against a preview deploy (stretch).

## PWA & Offline

newshacker is installable as a Progressive Web App on desktop and mobile, and supports offline reading of previously-seen content.

### Install identity
- Web app manifest (via `vite-plugin-pwa`): name "newshacker", theme `#ef5f00`, background `#f6f6ef`, `display: standalone`, `start_url: /` (matches the *Routes* table — `/` is the home and renders Top inline; an installed PWA cold launch lands there too instead of diverging onto `/top`).
- Icons (generated once by `scripts/generate-icons.mjs`, checked into `public/`): `icon-192.png`, `icon-512.png`, `icon-512-maskable.png`, `apple-touch-icon.png` (180), `favicon.svg`, `favicon-maskable.svg`, `favicon-32.png`. The mark is an orange rounded-square tile with a white "n" biased toward the top and a small white home-indicator pill near the bottom edge — the iOS / Android gesture bar people see every day, so the "mobile-first" signal is in the mark, not just the copy. At favicon scale the pill survives as a thin horizontal stroke; at 192/512 it reads plainly. Can never be mistaken for the HN `Y` logo. The maskable variant is rasterized from a separate `favicon-maskable.svg` that uses a full-bleed orange tile (no rounded corners, since the launcher applies its own shape mask) and pulls the glyph + pill into the 80% adaptive-icon safe zone so aggressive OEM crops can't clip them.
- `index.html` declares the manifest, apple-touch-icon, and `apple-mobile-web-app-*` meta tags so iOS home-screen installs get a native-feeling shell.

### Service worker
- Registered with `registerType: 'autoUpdate'`: a new build downloads in the background and the new service worker silently activates on the next navigation. No prompt, no toast, and no automatic reload of the page the user is currently viewing without a user gesture (the PTR-triggered reload described below is user-initiated). The 'prompt' variant was tried first — it strands updates on devices whose users never accept the prompt, which broke the rollout of the `/api/telemetry` wiring (devices kept running the pre-deploy bundle and never emitted telemetry). A reader app has no in-progress state to lose on refresh, so silent updates are the safer default.
- **Pull-to-refresh also force-checks for updates.** The browser only re-checks `/sw.js` on a full page navigation, and our custom PTR (with `overscroll-behavior-y: contain`) overrides the browser's native swipe-to-reload in regular tabs; installed standalone PWAs have no reload UI at all. Without an explicit trigger, a session parked on one SPA route can sit on a stale bundle until the tab is closed — the Vercel-preview-after-force-push failure mode. PTR's refresh handler therefore also calls `registration.update()` and, if a newer SW activates (`controllerchange`), reloads the tab. Implementation in `src/lib/swUpdate.ts`; see *Pull-to-refresh* under *Navigation* for details.
- **Passive surfaces for updates** (`src/components/AppUpdateWatcher.tsx`, mounted once inside `ToastProvider`):
  - **`controllerchange` → update-available toast.** A global listener on `navigator.serviceWorker` fires whenever a newer SW claims the tab. The watcher shows a sticky toast — "New version available · Reload" — that dismisses only when the user taps the action or a newer toast replaces it. This covers the new-tab case (user opens a second tab while an older SW is still controlling the origin; the new SW installs + claims shortly after the page loads; the toast appears and the user taps to reload) and cross-tab propagation (tab A's PTR swaps the SW; tab B's watcher surfaces the toast). A first-ever SW activation on a truly fresh visit (no prior controller at mount) is suppressed — the rendered bundle is already current, nothing to nudge. PTR's own `swUpdate` handler also observes the event and auto-reloads; in that case the toast paints for a blink before the reload replaces the DOM, which is acceptable.
  - **`visibilitychange` return-from-hidden → passive ping.** When the tab regains visibility after being hidden for ≥30 s (`pingServiceWorkerForUpdate()` in `swUpdate.ts`), we fire `registration.update()` and forget. If a new SW is discovered it installs + claims via the same `autoUpdate` path, the `controllerchange` listener above shows the toast, and the user gets a non-disruptive nudge when they come back to the tab. Short alt-tabs (under the threshold) don't trigger a ping. The hidden-since timestamp is seeded from the visibility state at mount, so a tab restored already-hidden (browser session restore of a background tab, where no `hidden` event fires after the listener attaches) still pings on its first return.
  - **Periodic passive ping while visible.** A tab kept open and in view but never navigated/PTR'd (an installed PWA, or a parked desktop tab) would otherwise never re-check `/sw.js` — none of the triggers above fire for it. A `registration.update()` every 30 min **while the tab is visible** (the interval is torn down while hidden and re-armed on return) bounds how long such a tab can sit on a stale build; any update found surfaces through the same `controllerchange` toast. Negligible bandwidth — one conditional GET against the tiny `/sw.js` per interval, paused entirely while backgrounded.
  - **Startup ping on mount.** One `registration.update()` fires when the watcher mounts. The browser runs its own SW update check on a cold navigation, but its timing is throttled and an installed PWA the OS killed and relaunched can't rely on it firing promptly — so without this a freshly-opened app could sit on a stale bundle until the 30 min periodic ping comes around. The mount check guarantees a re-check of `/sw.js` at the moment the user opens the app; any newer SW found surfaces through the same `controllerchange` toast (no forced reload). One conditional GET per launch — negligible bandwidth.
- **Stale-entry / stale-chunk recovery** (`src/lib/staleEntryRecovery.ts` + inline boot guard in `index.html`). On the first load after a deploy, the SW can briefly serve the *previous* build's precached `index.html`, which references that build's content-hashed entry (`/assets/index-<oldhash>.js`). That hash is gone from the current deployment, so the entry module fails to load — and because it's the *entry itself* that failed, no React is alive to catch it and the page paints blank until a manual refresh. Recovery is a one-shot auto-reload (what the manual refresh would do) guarded by **two disjoint `sessionStorage` budgets** so it can never loop:
  - **Entry-load failures** (`nh:entry-reload`). A tiny **inline** `<script>` in `index.html`'s `<head>`, placed *before* the Vite-injected entry `<script type="module">` so it runs first and can catch the entry itself (a module can't catch its own load failure). Capture-phase `error` listener; if the failing target is a `<script>`/`<link>` under `/assets/`, it reloads once, keyed on `nh:entry-reload`. The entry module clears that key at its very top (reaching the clear proves the entry loaded), which re-arms the budget for a later upgrade in the same session and tears the inline guard down. Loop-safe: a permanently-broken entry never reaches the clear, so the single reload stands.
  - **Post-boot failures** (`nh:chunk-reload`). `window` listeners installed by the entry for `vite:preloadError` (preventDefault + reload), `unhandledrejection` with a chunk-load signature, and capture `error` for hashed-asset script/link elements — covering dynamic imports / lazy routes / preload. A **separate** budget key, cleared only when a lazy route mounts successfully (`clearChunkReloadBudget`), never on boot (clearing on boot would loop the reload for a genuinely-gone chunk, since the entry always boots fine). Every code-split route's loader (see *Routes* — `lazyPage` in `App.tsx`) clears this budget once its chunk resolves, re-arming the one-shot reload for a later deploy's stale chunk in the same session.
  - Both budgets **fail closed**: if `sessionStorage` is unavailable, no reload fires (an un-recordable reload could loop). The two keys and their clear helpers are independent — spending or clearing one never touches the other.
  - **Rewrite hardening.** Vercel's SPA fallback (`vercel.json`) excludes the hashed-assets path — `/((?!api/|assets/).*)` → `/index.html` — so a *missing* `/assets/*` after a deploy returns a real **404**, not `index.html` (HTML) with status 200. Existing assets are served statically before the rewrite, so this only changes the missing-asset case; without it the worst case is HTML executed as JS. This half helps every client immediately; the inline boot guard only protects an upgrade *from* an index.html that already carries it, so the first fully-protected upgrade is the one after this ships.
- Disabled in `npm run dev` (devOptions.enabled: false) so iteration is unaffected. Active in `npm run build && npm run preview` and in production.

### Caching strategy
- **App shell**: precached at build time so the app boots offline. Navigation falls back to precached `index.html`; React Router takes over client-side.
- **HN items** (`/item/:id.json`): NetworkFirst with 6s timeout (the timeout sits strictly between the connectivity tracker's 3s hedge probe and its 8s client-side read cap — keep hedge < SW window < cap, regression-guarded in `vite.config.test.ts` — so the SW gets its chance to answer from cache before the client aborts the read), **no expiration** (neither time- nor LRU-count-based). Pinned items are meant to be kept forever (see *Retention today* above and CLAUDE.md golden rule 9). The SW running in `generateSW` mode has no way to learn which item ids are pinned at request time, so a per-entry exemption isn't possible; any finite `maxAgeSeconds` or `maxEntries` lets the cache evict a pinned story the reader hasn't re-opened recently. Cache Storage is bounded by the browser's per-origin quota (multi-GB on modern engines), so the practical worst case for a heavy reader is tens of MB of small JSON — well below quota. The original rule was 7-day / 500-entry, which silently dropped any pinned story more than a week old. The earlier StaleWhileRevalidate handler was replaced by NetworkFirst because SWR replays the cached response synchronously and only updates the SW cache in the background — React Query's refetch (5 min staleTime) saw the same stale bytes every cycle, so the thread root kept painting the descendants/kids snapshot from when the user first opened the story even though new comments had landed. The matching `/api/items` rule below chose NetworkFirst for the same reason; NetworkFirst still falls back to the cache when the user is genuinely offline so `/pinned` reads keep working after the timeout falls through.
- **Feed lists** (`topstories`, `newstories`, etc.): NetworkFirst with 6s timeout, 1-day TTL, 10 entries. The longer-than-3s timeout stops ordinary mobile-data latency from flipping the strategy to "serve last-known list" on reload; 6s keeps the hedge < SW window < read-cap ordering above.
- **AI summary** (`/api/summary`): StaleWhileRevalidate, **no expiration**. Same rationale as `hn-items`: a pinned story's summary must outlive any time window or LRU position. Server-side, summary records live in KV for **30 days** and freshness is owned by the warm-summaries cron (see *Scheduled warming and change analytics* below) rather than a short per-record TTL. The user-facing handler returns any present record unconditionally; a store read *error* (Redis unreachable), or a cache miss while the write breaker is open (a recent write failed), returns 503 rather than generating a summary it can't cache (the circuit breaker).
- **AI comment summary** (`/api/comments-summary`): StaleWhileRevalidate, **no expiration**. Mirrors the article summary rule so a pinned story keeps both summaries available offline forever. Server-side, comment-summary records also live in KV for **30 days** and freshness is owned by the same warm-summaries cron.
- **Summary React Query cache (client):** both hooks use a **30-minute `staleTime` / 7-day `gcTime`** split. Freshness (30 min) matches the cron's default `WARM_REFRESH_CHECK_INTERVAL_SECONDS` — so we never ask for a version newer than what the cron could have produced, but we do ask often enough to surface cron-regenerated updates. Retention (7 d) is the in-memory + persister window for non-pinned stories the reader has touched recently; pinned stories are locked at `gcTime: Infinity` separately (see `pinnedQueryRetention.ts`). We intentionally do not stretch this to match the SW cache's no-expiration retention — keeping every cold-read summary in the persisted blob indefinitely would still grow it without bound and slow every snapshot serialize (the ~5 MB QuotaExceededError risk went away with the move to IndexedDB, but unbounded retention for *unpinned* drive-by reads still buys nothing). On the next refetch after the RQ window expires, the SW cache still serves the bytes, so there's no user-visible regression.
- **Items batch proxy** (`/api/items`): NetworkFirst with 6s timeout (same ordering rationale as HN items), 1-day TTL, 50 entries. The batch URL keys on the exact id set, which means a refresh of the same feed page hits the same cache entry — SWR here would silently repaint yesterday's score/comment counts. NetworkFirst still falls back to the cache when the user is genuinely offline, so `/pinned` and friends keep working.
- **Library views** (`/pinned`, `/favorites`, `/opened`, `/done`, `/hidden`): rows prefer the exact `/api/items` batch when it is available, but fall back to persisted `itemRoot` entries for the same ids after React Query cache restore completes. This keeps libraries useful offline even when the exact batch URL was never cached or has expired. Cost: local cache inspection only, no new network or infrastructure. Reliability: if neither the batch nor an item root exists, the page shows the normal empty/error state.

**Shared server-side cache (Redis via Vercel Storage Marketplace).**
`/api/summary` and `/api/comments-summary` use a **shared Redis store**
(provisioned through Vercel's Storage Marketplace, which auto-injects
`KV_REST_API_URL` / `KV_REST_API_TOKEN` into every deployment) as the
cross-instance cache. The handler reads the key on entry and returns
immediately on hit; on miss it generates via Gemini and writes the
result. **Both article and comment summaries** live 30 days and rely
on the cron for in-window freshness — the cron re-hashes the source
(article body for `/api/summary`, top-20-transcript for
`/api/comments-summary`) and only burns Gemini tokens when the hash
changes. See *Scheduled warming and change analytics* below.
Reads from a
function in the same AWS region as the Redis primary are single-digit
ms — fast enough that the per-instance in-memory `Map` we used to keep
alongside the previous edge-CDN layer was removed (it just created
incoherent state across instances without a meaningful latency win at
~5 ms Redis reads).

**Current topology: single primary, no replicas.** Both the Vercel
functions and the Redis primary live in AWS `us-east-1` (Virginia), so
cross-component latency is dominated by the function cold-start, not
the Redis hop. Readers in other regions still end up running the
function in `iad1` (Vercel's default) and paying one cross-region hop
for the response itself — that's a Vercel concern, not a Redis one.
Because there are no replicas yet, the practical benefit over the
previous edge CDN at single-region, single-digit daily traffic is
modest: we save a few Gemini calls on the rare cross-region-new-reader
case, we gain a foundation for the follow-up work listed below, and
we lose the CDN's zero-function-invocation fast path. Accepted trade;
see IMPLEMENTATION_PLAN.md § Phase 6 for the follow-ups this unlocks.

**Eventual topology (when justified by traffic).** Redis Cloud and
Upstash both support read replicas in additional regions. Adding a
replica in e.g. `eu-west-1` or `ap-southeast-2` would let Vercel
functions in those regions read from a nearby replica (~5 ms instead
of ~100–200 ms cross-Atlantic). Today, with traffic almost entirely
on `us-east-1`, an extra replica is pure cost; if `summary_layout` or
a future server-side latency metric shows a material share of reads
from far regions, revisit. Writes always go to the primary; the cache
is eventually consistent across replicas (sub-second), which is fine
for a TTL'd summary — a replica briefly serving the previous value
after a new write is indistinguishable from a slightly-earlier cache
hit.

Both summary endpoints set `Cache-Control: private, no-store` on every
response so neither the edge CDN nor the browser HTTP cache pins
results — the function must always run so Redis is the freshness
boundary. The service worker caches `/api/summary` and
`/api/comments-summary` independently per its own Workbox runtime
rules (status-based, not header-based), so offline reads still work
as documented above.

`/api/items` is unchanged — it still uses the edge CDN (`s-maxage=60`)
because its short TTL and per-batch URL keying make CDN absorption the
right tool there.

The handler is **fail-open**: if Redis is unreachable, the request
falls through to live Gemini generation rather than erroring. The
cache is a latency optimisation, not a correctness boundary.

**Per-IP rate limiting on cache misses.** Both `/api/summary` and
`/api/comments-summary` share a single per-IP bucket that counts only
*cache misses* — i.e., only calls that would actually pay Gemini +
Jina. Cached responses are free and never touch the bucket. The bucket
is shared across the two endpoints so that a single thread view
(article summary + comments summary) counts as 2 units against one
bucket, which matches the cost model.

Two fixed-window tiers are enforced, both env-var tunable without a
deploy:
- **Burst:** `SUMMARY_RATE_LIMIT_BURST` cold calls / 10 min / IP
  (default 20).
- **Daily:** `SUMMARY_RATE_LIMIT_DAILY` cold calls / 24 h / IP
  (default 200).

Either limit can be disabled independently by setting the matching
env var to `0` or `off`. Over-limit responses return
`HTTP 429 { error: 'Too many requests', reason: 'rate_limited',
retryAfterSeconds: N }` plus a `Retry-After: N` header; the UI renders
a short "Too many requests — try again later." message in the
affected summary card.

**Emergency cost throttles.** Two operator env vars sit above the
rate limiter as blunt levers for a runaway generation bill, both read
per request (so they take effect on the next Vercel redeploy) and
honored identically on `/api/summary`, `/api/comments-summary`, and
the warm cron:
- **`SUMMARY_MIN_SCORE`** raises the eligibility floor. The anti-abuse
  minimum is `score > 1` (see *Minimum-upvote visibility*); this env
  var replaces the `1` with its integer value, so `SUMMARY_MIN_SCORE=100`
  only generates for stories above 100 points. Unset (or blank/
  non-numeric) keeps the original `> 1`. It raises the floor for
  generation only — the feed's own `score > 1` visibility rule is
  unchanged, so the site still lists stories it will no longer
  summarize on demand.
- **`SUMMARY_GENERATION_DISABLED`** (`1`/`true`/`yes`/`on`) is the kill
  switch: every new summary refuses with `503 generation_disabled`
  before any Gemini or Jina call, and the cron skips its whole tick
  before the feed load or any other I/O — ahead of the feed fetch (so a
  slow/unreachable feed can't `502` a kill-switched cron), the write
  probe, and every per-story read/fetch. Such a tick emits no per-story
  lines; its `warm-run` log carries `generationDisabled: true`.
  **Cached summaries keep serving** — the switch gates the miss path
  only, so the site degrades to "no new summaries" rather than going
  dark. It differs from unsetting `GOOGLE_API_KEY` (which also stops
  generation) by being summary-specific and by skipping the cron's
  reads/fetches entirely rather than 503-ing after them.

Client IP is read from `x-real-ip` (set by Vercel's proxy from the
actual peer, so a client can't influence it) with `x-forwarded-for`'s
leftmost entry as a fallback — preferring XFF would let a client on a
generic proxy chain prepend a fresh fake value per request and land
every request in its own bucket. IPv4 addresses are bucketed exactly
(including IPv4-mapped IPv6, `::ffff:a.b.c.d`, which buckets by the
embedded dotted quad); other IPv6 addresses are reduced to their `/64`
prefix so a single subscriber can't trivially cycle source addresses
within the subnet their ISP delegated them. If neither header is present (localhost, unusual
proxy), the handler **fails open** and skips the check rather than
blocking. The rate-limit gate runs only after every free validation
branch (story eligibility, API-key presence, and — for
`/api/comments-summary` — existence of usable comments), so requests
that 400 / 404 / 503 for other reasons don't consume quota; only
requests that would actually reach the paid Gemini/Jina call get
counted. The backing counter uses the same Upstash Redis store as
the summary cache, with an `INCR` + conditional `EXPIRE` per enabled
tier. With both burst and daily tiers on, that's typically 2
commands steady-state (one `INCR` per tier) and 4 in the first
window after a counter rolls (adding one `EXPIRE` per tier); the
Upstash REST client issues each as its own HTTP request rather than
pipelining. If Redis itself is unreachable or errors mid-check, the
handler fails open per tier and lets the request through — an
abuse-prevention loss is strictly preferable to an outage on the
feature.

Cost and reliability (rule 11): current setup is the free tier
(~30 MB storage, no HA) — ample for the ~1 KB per key, ~50 key working
set we'll see at this traffic. Free tier is single-instance, so a
provider outage takes the cache offline until it recovers; the
fail-open path keeps the feature working (at cold-Gemini latency)
during that window, so no user-visible breakage, just slower
summaries. Paid tiers with HA / replicas are a few dollars per month
and a straight upgrade when the traffic or feature set justifies it
(e.g. if the follow-up items below start writing session or
rate-limit state to the same store, where fail-open is less
acceptable). New failure modes added by this change: one — Redis
provider unreachable. No new request paths to monitor beyond the
already-present Gemini and Jina dependencies.
- **HN write endpoints** (`news.ycombinator.com`): never cached — votes and login must never reuse a stale response.

The SW runtime cache is **additive** to the existing React Query persister (non-pinned stories: 7-day retention in memory, but **comment bodies are excluded from the persisted blob** — see below; pinned: indefinite, comments included). RQ hydrates the UI on cold boot; the SW covers fetches RQ decides to make.

**Comment bodies persist to disk only for pinned stories.** The dehydrate filter (`shouldDehydrateAppQuery` in `useAuth.ts`) drops `['comment', id]` queries from the persisted snapshot unless the pin machinery locked them at `gcTime: Infinity` (see *Pinned cache is never evicted* below — that lock covers top-level and nested comments alike, so the existing invariant doubles as the membership test). The general 7-day comment retention still applies **in memory**, so thread re-opens within a session hydrate instantly; what changed is the disk side: the blob previously grew by one query per comment ever rendered (~7,000 queries / ~7 MB on a real long-lived profile), and boot must read, parse, and hydrate the whole blob before any query may resolve — the measured cost behind "opening a story took 2 s on a reload" — while every throttled snapshot re-serialized all of it. Unpinned comments lost across a restart re-fetch through the normal batch path, usually answered by the SW's HTTP cache, so the trade is a cheap network re-read against a boot tax that grew with every thread ever read. An existing oversized blob self-heals: the first post-deploy boot restores it once, and the next snapshot writes the trimmed set. **Unpinning does not immediately un-persist** a story's comments: the gcTime lock is deliberately monotonic (see *Pinned cache is never evicted* — lowering on unpin was already rejected there as not worth a mechanism), so they keep persisting until the next reload reseats them at the default gcTime and the following snapshot drops them. The bound is one session's pins, and the worst case equals the pre-trim behavior of persisting every comment.

**Persister medium: IndexedDB** (`src/lib/idbPersister.ts`, database `newshacker`, store `rq-persist`, key `newshacker:rq-cache` — the key keeps the old localStorage name so the persisted shape is identical either side of the migration). The persister blob previously lived in localStorage, whose ~5 MB per-origin quota was the binding constraint on how much pinned content could survive offline and whose synchronous writes serialize the whole cache on the main thread on every throttled (1 s) snapshot. IndexedDB's quota is browser-managed (typically hundreds of MB to GBs, same order as the Cache API the SW already relies on) and its writes are async. On first boot the old localStorage blob is **moved** (copied once, then the localStorage key is deleted — freeing the 5 MB budget); if IndexedDB already has a value, it wins and the lingering localStorage copy (a service-worker-cached old bundle in another tab can still write one) is discarded. Engines without IndexedDB — and sessions where `indexedDB` exists but refuses to **open** (storage-blocked webviews, private-mode quirks, where localStorage often still works) — fall back to the localStorage backend under the same key, so persistence continues and a later boot with working IDB migrates; the failed open is cached, so a session stays on one backend, never a mix. A transaction that fails *after* a successful open is instead fail-open (reads → empty cache, writes → no-op — switching that one snapshot to localStorage would leave a newer blob for the next boot's migration to discard): the persisted cache is an optimization, never a correctness boundary, so a broken IndexedDB degrades gracefully instead of crash-looping. Cost: zero — client-side storage only, no new infrastructure or external calls. Reliability: one new local failure mode (IDB unavailable/corrupt), handled by the localStorage fallback and fail-open paths above; worst case is the pre-existing behavior of refetching on boot.

**Feed freshness override.** The app-wide React Query defaults (`staleTime: 5 min`, `refetchOnWindowFocus: false`) are tuned for comment threads and AI summaries — once those land, users don't expect them to re-fetch on every tab switch. The feed queries (`['storyIds', feed]` and `['feedItems', feed]`) opt into `refetchOnMount: 'always'` and `refetchOnWindowFocus: true`, so a browser reload or a tab refocus always re-checks the network. Without this, the persisted cache would hydrate the UI with a hours-old list that the 5-minute staleTime still considers fresh.

### Comment batching
Comments use `src/lib/commentPrefetch.ts`'s `prefetchCommentBatch` helper everywhere we know a set of ids we're about to need. One helper, three callers:

- **Thread load** (`useItemTree`): when the root item resolves, warm the first 30 top-level kids via one `/api/items?fields=full` call. A 20-comment thread drops from 21 requests (1 root + 20 items) to 2 (1 root + 1 batch). **The batch is fired, not awaited**: the whole thread UI gates on the root query resolving, so awaiting the batch inside `loadRoot` made every cold open pay two serial round trips before anything but the skeleton painted — now the story header/text/action bar commit after one round trip with comment cards loading beneath. The stampede that await used to prevent (each mounting `<Comment>` firing its own single-item Firebase fetch) is prevented differently: the batch registers each id in an in-flight registry synchronously before fetching, and `useCommentItem`'s queryFn **joins** the registered batch slot instead of fetching singly; a null slot (batch failure or upstream null) falls through to the single-item path, whose throw-on-null retry semantics keep owning the error case. Registry entries live until the batch's cache writes land, so there is no window with neither a slot nor a cached value. Load-more (`Thread.tsx`) and reply expansion (`Comment.tsx`) still wait on the same helper before mounting the next page of observers; the pin/favorite prefetchers were already fire-and-forget inside their own root query functions — no completion boundary existed there to preserve — and their batches now register in the same in-flight map, so pinning from the feed and immediately opening the thread joins the pin-time batch instead of re-fetching.
- **Infinite scroll** (`Thread.tsx` `onLoadMore`): each new page of 20 top-level comments fires another batch for the ids that aren't already cached. Mega-threads stay fast all the way down. **The full set of top-level kids is rendered up front, not just the loaded page** — every kid past the loaded window renders as a fixed-height `<CommentPlaceholder>` (`min-height` ≈ a collapsed comment) below an `IntersectionObserver` sentinel, so the thread's scroll height is established from the total kid count at load time rather than growing page-by-page as the reader scrolls. When the sentinel comes into view it loads (and batches) the next 20, converting that many placeholders into real comments in place. This is why the scrollbar no longer keeps growing as you scroll a long thread; the trade-off is that placeholder height is an estimate, so a real card swapping in still nudges layout slightly — but below the fold, near the sentinel, not by appending at the bottom. Heights are only a guess because comments are variable-height, so the bar is *stable*, not pixel-deterministic. (Nested children are unaffected — they still fetch lazily on expand.) **Pagination is driven by the sentinel's live position, not just an `isIntersecting` edge** (`useInfiniteScroll`): because the full scroll height is reserved up front, a reader on a slow connection can scroll past the 1px sentinel before a page finishes loading; a plain `isIntersecting` check would then never fire again (the sentinel sits above the viewport and never re-enters), permanently stranding the rest of the thread on gray placeholders. Instead, an intersection (or the sentinel landing above the viewport top) kicks off a catch-up loop that keeps loading pages — re-measuring `getBoundingClientRect().top` against the viewport height after each page (and after a frame, so the freshly revealed comments are laid out) — until the sentinel drops back below the fold. The live measurement is deliberately *not* taken from the observer entry, whose `rootBounds` is offset ~400px above the real viewport by the prefetch `rootMargin`. A normal in-view prefetch loads exactly one page (the sentinel is still below the fold after it), so a visible sentinel never dumps the whole thread at once.
- **Comment expand** (`Comment.tsx` toggle): clicking a collapsed comment first batches its children, then flips `isExpanded`. Recursively-rendered `<Comment>` observers hydrate from cache instead of each firing a Firebase fetch. Re-expanding is free (cached ids are filtered out before the batch runs).

The helper is best-effort — on failure (`/api/items` 5xx, offline at pin time) the per-comment `useCommentItem` falls back to individual Firebase fetches, so nothing breaks visibly. Two failure-isolation rules keep one bad upstream minute from snowballing:

- **The batch fetch carries an 8-second deadline** (`COMMENT_BATCH_TIMEOUT_MS`, via `AbortSignal.timeout`). Thread's infinite-scroll `onLoadMore` (and `Comment.tsx` reply expansion) wait on the batch before mounting the next page of `<Comment>`s, so without a deadline a hung `/api/items` request left the reader staring at placeholder skeletons until the browser's own fetch timeout (often minutes). `loadRoot` fires the batch without awaiting it (see *Thread load* above), so for the thread-load batch the deadline instead bounds how long mid-batch observers wait on their joined registry slots before falling back. On abort the prefetch is swallowed like any other failure and the per-comment fallback takes over.
- **`/api/items` never edge-caches a degraded batch.** A failed upstream fetch still yields a `null` entry in the response body, but the handler flips `cache-control` to `no-store` for that response — otherwise the shared `s-maxage=60, stale-while-revalidate=300` edge cache would serve the failure-nulls to *every* user for up to ~6 minutes after a transient Firebase hiccup ("lots of empty comments tonight"). Genuine Firebase nulls (deleted/unknown ids) are stable and keep the normal cacheable header. When **every** id in the batch fails upstream, the handler returns **503** (`no-store`) instead of a 200 of failure-nulls: the batch carries no data at all, and the client's connectivity tracker only latches `down` (pausing the query layer, showing the Down pill) on a core-read 5xx — a 200 would hide a Firebase outage as an empty-but-online feed. A partial failure keeps the degraded 200 + `no-store`, since some rows are usable and one flaky item must not flip the whole app. Cost: effectively zero — the header only changes on batches that hit an upstream error, so edge hit rate is unaffected in the steady state; during an upstream incident, retries go to origin instead of being served poisoned nulls, which is the point.

### Deep-link boot prefetch
`/item/:id` is the one route whose content the URL fully determines, and
it's how a companion app (Readmo) hands a story over. Opened cold, that
used to reach the network only at the end of a chain the reader watches:
parse and run the bundle → mount React → wait out the IndexedDB restore
(React Query holds every *observer's* fetch while `isRestoring`) → fetch
the item → and only then, because the summary card doesn't exist until
the item reports a `url` or a `text` body, fetch the summary. Four waits,
of which the URL already told us enough to skip the first three.

`prefetchDeepLinkedItem` (`src/lib/deepLinkPrefetch.ts`, called from
`main.tsx` at module scope) reads the id off `location.pathname` and
fires all three — `['itemRoot', id]` (with its usual first-page comment
batch riding along), `['summary', id]`, `['comments-summary', id]` — in
parallel, before React mounts. The keys are the ones `useItemTree` /
`useSummary` / `useCommentsSummary` already use, so the observers that
mount a moment later attach to these in-flight fetches rather than
starting their own, and `hydrate` overwrites a query only when the
persisted copy is *newer* than what's in the client — a cached thread
still hydrates from disk, and a fresher live response isn't clobbered.

Cost: three requests the thread page was about to make anyway, so the
normal case adds nothing. Two cases pay a little — a re-open inside the
30-minute summary freshness window re-asks for a summary the cache would
have served, and a deep link to a *comment* (indistinguishable from a
story by URL) asks for two summaries that don't exist. Both reject from
Redis-backed validation that sits before the rate-limit gate and any
Gemini/Jina call: one Vercel invocation each, no quota, no model spend.
Concretely: deep links are the share / companion-app path rather than
routine navigation, so call it 50 cold opens a day for a heavy single
user; taking *all* of them as wasteful gives ≤100 extra invocations a
day, ~3k/month. Vercel Pro includes 1M function invocations a month, so
that's ~0.3% of the included quota — **$0/month**, and it would take
roughly 300× this traffic to reach the paid threshold at all. Upstash
sees ≤2 reads per call, ~6k/month against a free tier measured in tens
of thousands of commands a day: also $0. The cold-pin warm under
*Pinned offline warm* has the same shape and a tighter bound (only pins
this device has never downloaded, ≤30 per run, once per 6 h per story).

A failed prefetch is invisible — the thread's own query fetches and
reports as it always did, and a failure can't take a hydrated thread off
the screen, because the thread's error screen only renders when there is
no data at all (see *Offline UX*).

### Home-feed id-list boot prefetch
The same reasoning as the deep-link prefetch above, applied to the other
route a reader arrives on cold. `['storyIds', 'top']` is the first link
in the home page's serial chain — the `/api/items` batch cannot start
until it answers — so it is fetched from `main.tsx` at module scope via
`prefetchHomeFeedIds` (`src/lib/feedBootPrefetch.ts`) rather than from a
React effect. It used to run from a `<BootPrefetch>` component, which is
as early as React can manage but still spends the whole initial mount of
the app tree before the request reaches the wire; that component is gone.
`prefetchQuery` is not held by `isRestoring` the way an observer is, so
this also skips the IndexedDB restore wait, and `hydrate` overwrites only
when the persisted copy is newer, so a restored list still wins if this
request is slower.

How much it is worth is a function of how slow the device is, because
what it removes is mount time, not network time. On a fast desktop the
id-list request left ~80 ms earlier; at 6× CPU throttle — a mid-range
phone — it left **500 ms** earlier (~1160 ms → ~660 ms from navigation).
Measured against a stubbed backend, a 3 s delay on this one request moves
first paint by very nearly 3 s, so it is on the critical path essentially
1:1.

Cost: no new request. This is the fetch `<BootPrefetch>` already made on
every boot, at the same frequency, moved earlier — one Firebase read, no
new infrastructure, **$0**. It fires on every route rather than only `/`,
exactly as `<BootPrefetch>` did, so arriving on a thread and navigating
home still finds the list warm; the 5-minute `staleTime` keeps a
same-session re-entry from re-asking. A failure is invisible: the query
is left in its error state and the feed's own observer retries under the
id-list retry policy (`feedQueryRetry`).

### Trending-score drive-by warm
- As a row with `score > 100` **scrolls fully into the viewport**, `StoryList` calls `prefetchFeedStory` (in `src/lib/feedStoryPrefetch.ts`). It delegates to the same `prefetchPinnedStory` used at pin-time, so the warm shape is identical: `['itemRoot', id]`, the first 30 top-level comments (one shared `/api/items?fields=full` batch), the article AI summary, and the comments AI summary. Tapping a popular headline renders the thread, summaries, and early comments without a round-trip.
- **The viewport gate is what bounds this, and it was the home page's single biggest cost.** The warm used to fire for every row of the *loaded page* that cleared the score threshold, not every row on screen — and on `/top` nearly every front-page story clears 100 points, so opening the app fired all 30 at once. `prefetchPinnedStory` fetches each root with a **single-item** Firebase read (`getItem`), so that was 30 direct HN requests, plus a comment batch and two summary calls apiece, all issued in the same moment as the feed's own id-list and items requests and competing with them for the connection. Measured against a stubbed backend at 6× CPU throttle, moving the gate to the viewport took a home-page load from ~143 requests to ~27 and first paint from ~3.9 s to ~2.8 s. A drive-by warm only pays for itself on a row the reader can tap, and a row below the fold is not one of those — so this now uses the same `inViewIds` signal *Warm-on-view server summary cache* below already used. The cost is a reader who taps within a few hundred ms of a row entering the viewport: the warm is in flight rather than complete, and the thread opens on a normal fetch. `StoryList.warmTrending.test.tsx` guards the gate.
- Tracked per-session via a `Set` in `StoryList` so a row re-entering the viewport doesn't re-fetch, and `prefetchFeedStory` short-circuits outright if `['itemRoot', id]` is already cached.
- Summary endpoints are shared-cached in KV (see *Shared server-side cache* below), so a trending story typically costs one Gemini call per hour globally even if thousands of clients warm it.

### Warm-on-view server summary cache
- When a story row scrolls fully into the viewport, `StoryList` fires fire-and-forget requests to `/api/summary?id=…` and `/api/comments-summary?id=…` via `warmFeedSummaries` (`src/lib/feedSummaryWarm.ts`). Both endpoints short-circuit on a KV hit without touching Gemini, so the steady-state cost is one Redis read per view; only the first viewer of a not-yet-cached story pays a Gemini generation, and every subsequent viewer (and every subsequent page load) is served from KV.
- Covers the long tail of stories the scheduled warmer doesn't touch (anything outside the top-30). Impressions pace the cost for those.
- Complemented by `/api/warm-summaries` (next section) for the hot top-30 slice, where the cron keeps records fresh even before a user scrolls the row into view.

### Scheduled warming and change analytics
- **What it does.** `/api/warm-summaries` is a Vercel cron that runs every 5 minutes against `?feed=top&n=30`, fetches the feed, takes the first N eligible ids (`score > 1`, not dead/deleted), and for each one runs **two independent tracks in parallel**:
  - **Article track.** For link posts, re-fetches the article via Jina Reader (markdown), SHA-256 hashes it, compares against `articleHash` on the stored record. Unchanged → bump `lastCheckedAt`. Changed → regenerate the one-sentence summary via Gemini and overwrite the record. Jina is a hard dependency for the link-post path — there's no server-side raw-HTML fallback (see TODO.md § "Article-fetch fallback" for the rationale). For self-posts (no `url`, body in `text`), the track skips Jina entirely and hashes the stripped plain-text body itself; Gemini is then prompted with a self-post-specific variant that references the post title and the submitter's username, and asks for their claim / question directly (see *Thread view* for the third-person rule both prompts share). Stories with neither `url` nor `text` log `skipped_no_content`.
  - **Comments track.** Fetches the top-20 top-level kids, builds the exact same transcript `/api/comments-summary` would feed to Gemini, SHA-256 hashes it, compares against `transcriptHash` on the stored record. Unchanged → bump `lastCheckedAt`. Changed → regenerate the insights via Gemini and overwrite the record.
  One HN item fetch serves both tracks (article needs `url`, comments needs `kids` + `title`). Each track has its own cache record and its own tiered-backoff state so a chatty thread and a stable article don't block each other.
- **Query params.** `?feed=top|new|best|ask|show|jobs` (default `top`) and `?n=<int>` (default `WARM_TOP_N`, hard ceiling 100). The cron URL in `vercel.json` is explicit — `/api/warm-summaries?feed=top&n=30` — so a future second cron (e.g. `?feed=new&n=10`) reuses the same handler without a code change.
- **Why both a cron and impression-driven warming exist.** The on-view warmer pays for what users look at; it can't keep a popular summary fresh if nobody has loaded the story page for it since an edit. The cron handles the top-30 slice where "the card matches the current article / the bullets match the current thread" matters most, without waiting for a user to trip the cache miss. Outside top-30, impressions still pace everything.
- **Shared cache records** (Upstash JSON, 30-day TTL, written by both user-facing handlers and the cron):
  - Article: `newshacker:summary:article:<id>` → `{ summary, articleHash, firstSeenAt, summaryGeneratedAt, lastCheckedAt, lastChangedAt }`
  - Comments: `newshacker:summary:comments:<id>` → `{ insights, transcriptHash, firstSeenAt, summaryGeneratedAt, lastCheckedAt, lastChangedAt }`

  Legacy pre-schema entries (plain summary string / bare `string[]` of insights) are treated as absent on read and silently overwritten by the next regeneration. The user-facing endpoints return any present record unconditionally — the cron owns freshness — but a store read *error* (Redis unreachable), or a cache miss while the write breaker is open (a recent `store.set` failed), returns 503 `store_unreachable` rather than generating (the circuit breaker; see the Upstash reliability note).
- **Tiered backoff (the knobs these analytics exist to tune).** The article and comments tracks have diverged: articles use a flat fresh/stable split, comments use a doubling-width ladder keyed off HN `story.time`. Bucket widths match the analytics `ageBand` axis below so the "when do polls stop being worth it" question is answered by the same histogram on both sides.
  - `WARM_REFRESH_CHECK_INTERVAL_SECONDS` (default **30 min**): article re-check cadence while content is "fresh". Also the fallback comments cadence when HN `story.time` is missing.
  - `WARM_STABLE_CHECK_INTERVAL_SECONDS` (default **2 h**): re-check cadence once content has been unchanged for ≥ `WARM_STABLE_THRESHOLD_SECONDS`. Both tracks. Stable wins even inside a short comments tier.
  - `WARM_STABLE_THRESHOLD_SECONDS` (default **6 h**): how long unchanged before we treat content as stable and back off to the longer interval. Both tracks.
  - `WARM_MAX_STORY_AGE_SECONDS` (default **32 h**): stop re-checking the article track entirely past this. Past this point the user-facing `/api/summary` still serves the cached summary until Upstash itself evicts the record at the 30-day boundary. *Article track only.*
  - `WARM_MIN_DELTA_BYTES` (default **256**): the delta guard. When the article body hash differs but the byte length moved by fewer than this against the last regeneration, treat it as dynamic-page noise (rotating timestamps, ad slots, related-items widgets) and skip the Gemini call, logging `skipped_minor_delta`. The record is preserved except `lastCheckedAt`, so a *monotonic* drift (a growing in-body counter) accumulates against the fixed baseline and eventually crosses the threshold. `reports/2026-04-29-cache-strategy.md` measured ~60% of article `changed` ticks as sub-100-byte noise — over half of cron Gemini spend. It is a byte-length proxy, not a content diff, with two accepted misses: a short real edit under the threshold, and — because the byte delta stays near zero — a same-length full rewrite, which is caught only by a later above-threshold edit — not by accumulation, and not by the max-age cutoff (which returns `skipped_age` before fetching, so `/api/summary` serves the stale record for its remaining TTL rather than refreshing). Both are the deferred content-aware gate's job: the correction/lede/title signals are logged on the skip line as its input (`TODO.md`). *Link posts only* — the noise it absorbs is a property of Jina-fetched external pages; a self-post body comes straight from HN `text`, so any change there is a real author edit and always regenerates. *Comments track is left ungated too — its kids accumulate continuously, so a change is real growth, not noise.*
  - `WARM_COMMENTS_MAX_AGE_SECONDS` (default **32 h**): the comments-track twin — stop checking a thread past this. *Comments track only.*
  - `WARM_TOP_N` (default **30**): how many feed ids to consider per tick when `?n=` isn't supplied.
  - **Comments tier ladder (compile-time constant `COMMENTS_TIERS`, not env-tunable).** Story-age keyed, doubling widths; first match wins:

    | story age | interval |
    |---|---|
    | 0 – 1 h | 15 min |
    | 1 – 2 h | 30 min |
    | 2 – 4 h | 60 min |
    | 4 – 8 h | 120 min |
    | 8 – 16 h | 240 min |
    | 16 – 32 h | 480 min |

    The ladder is hardcoded on purpose — ladder shape is a structural choice (matches the analytics buckets), not something worth tuning via env per deploy. Only the 32 h stop-age is env-tunable.
  - `WARM_COMMENTS_MIN_KIDS` (default **5**): the cron refuses to create a `first_seen` comments-summary record until a thread has at least this many usable top-level comments. Stops us from burning Gemini tokens on 2-comment threads whose insights will be unrecognisable 20 minutes later. *Gates cron first_seen only — user-facing `/api/comments-summary` is not min-gated, so a reader navigating to a thin Ask-HN thread still gets whatever summary is possible.*
- **Auth.** Vercel Cron passes `Authorization: Bearer $CRON_SECRET`. The handler requires a match whenever `CRON_SECRET` is set; missing `CRON_SECRET` falls through to open access for local dev.
- **Structured JSON logs (per story-and-track + per run).** Each story emits **two** lines per tick (one per track):
  ```
  {type: "warm-story", track: "article"|"comments", storyId, outcome,
   ageMinutes?, stableForMinutes?, sinceLastCheckMinutes?,
   storyAgeMinutes?, ageBand?, deltaBytes?,
   // article track:
   summaryChanged?, contentBytes?, tokens?, urlHost?,
   // comments track:
   insightsChanged?, commentCount?, transcriptBytes?}
  ```
  `storyAgeMinutes` is `now − story.time` (HN submission age, not cache age — they differ when the cron first saw the story after it was submitted). `ageBand ∈ {0-1h, 1-2h, 2-4h, 4-8h, 8-16h, 16-32h, 32h+}` is the doubling-width bucket derived from `storyAgeMinutes`. Both fields are present on every log line where the HN item is in hand and carries a `time` field; absent on the pre-fetch fallbacks (`skipped_budget`, pool-level `error`). `ageBand` widths line up 1:1 with the comments tier intervals, so grouping logs by `ageBand` tomorrow answers both "how often do things change at each age?" and "was the matching tier's poll rate appropriate?". `deltaBytes` is `|contentBytes_now − contentBytes_prev|` on article `changed` entries (and the transcript-bytes analogue on comments `changed`) — one column instead of a self-join for separating "real edit" (multi-KB delta) from "in-body timestamp / cache-buster noise" (tens-of-bytes delta). Persisted on the record so the very next `changed` tick can compute it; absent only on the one post-deploy `changed` against a record that predates the persistence.
  where `outcome ∈ {first_seen, unchanged, changed, skipped_age, skipped_interval, skipped_low_score, skipped_no_content, skipped_low_volume, skipped_unreachable, skipped_payment_required, skipped_budget, skipped_store_unreachable, skipped_minor_delta, error}`. `skipped_store_unreachable` (both tracks) is the circuit breaker firing — the record store threw on read, or a write earlier in the run failed (the write breaker), so the story is skipped without generating (see the Upstash reliability note below). `skipped_minor_delta` (article track only) is the delta guard firing: the hash differed but the body moved less than `WARM_MIN_DELTA_BYTES`, so Gemini was skipped; the line still carries `deltaBytes`, `contentBytes`, Jina `tokens`, and the correction/lede/title signals. `skipped_payment_required` is the Jina-specific twin of `skipped_unreachable` for when Jina returns 402 / 429 — kept distinct so "our paid article-fetch quota is empty" is one grep away from "this host blocked us". The enrichment fields exist so the analyst can separate real changes from noisy ones. `contentBytes` lets you spot "hash flipped but the body barely moved" (in-body timestamp / cache-buster noise that survived Jina's scrub) vs "hash flipped with a multi-KB delta" (real edit). `tokens` is Jina Reader's own billed token count (from the `usage.tokens` field of its JSON response — we request `accept: application/json` for exactly this reason) and is the authoritative per-fetch cost number; it's present on `first_seen` / `unchanged` / `changed` (and on `error` if Jina succeeded but Gemini failed — tokens were still billed), and absent on the skipped_* outcomes where we didn't call Jina. `urlHost` is `story.url`'s lowercased hostname and rides along on every article-track log where the HN item was in hand — `first_seen` / `unchanged` / `changed` and the in-function `skipped_*` outcomes. The two pre-fetch fallbacks miss it by construction: `skipped_budget` (wall-clock budget blown in `handleWarmRequest` before the story is picked up) and the pool-level `error` (processStory threw before the item load resolved). So `grep urlHost` gives a near-complete per-publisher breakdown. On the comments side, `commentCount < 20` flags mass-deletions / empty-bodied slots, and `transcriptBytes` serves the same role as `contentBytes`. Each run emits a summary `{type: "warm-run", durationMs, processed, storyCount, outcomes: {article: {...}, comments: {...}}, topNRequested, feed, knobs, articleTokensTotal}` — `articleTokensTotal` is the sum of the per-story `tokens` fields across the run, so you can watch total Jina spend per tick without post-processing the per-story lines. Grep the per-story lines out of Vercel logs after a week and you have per-track scatterplots of (age, did-it-change) that tell you whether the stable / max-age knobs can be pushed further out without missing real changes.
- **Cost/reliability (rule 11).**
  - **Jina** (article track only). 5-min cadence × top 30 stories = up to 8,640 calls/day worst case (every story at the fresh interval, every tick). With the 30-min fresh interval, a hot story settles at ~48 Jina calls/day; the 6-h stable threshold knocks the long tail down to ~12/story/day. Realistic ballpark: **1,500–3,000 Jina calls/day, ~45k–90k/month**. Jina's free-tier grant is a **one-time 10M-token allotment per API key that does not refresh** (daily or monthly); once drained you top up in blocks at roughly $0.02/M tokens or rotate to a new key. Budget ~5,000 tokens per Reader call as a planning figure (mid-single-digit-thousand, varies with article length), so at 1,500–3,000 calls/day you're burning ~7.5–15M tokens/day — the 10M grant drains in **roughly a day or two of steady cron traffic**, not weeks. At that volume ongoing use costs ~225–450M tokens/month, i.e. **~$5–10/month in top-ups** at $0.02/M; the 402 / 429 handling (below) is the graceful-degradation path between top-ups. **Measured, this projection holds** — the 24h census in `reports/2026-04-29-cache-strategy.md` recorded 12.93M Jina tokens/day, inside the 7.5–15M band above, for **~$8/month**. It is the only line of this cost model that measurement confirmed; the Gemini estimate below it was low.
  - **HN Firebase** (both tracks). 5-min cadence means up to 288 ticks/day × 30 stories = 8,640 story-item fetches/day (free). Comments track adds up to 20 child-item fetches per processed story; realistic steady-state ~5–10k/day. HN API is free and unauthenticated, no rate-limit concern at this scale.
  - **Gemini.** Fires only on actual content change (article-hash for articles, transcript-hash for comments). Articles churn ~10–30% of ticks; comments churn more on young threads but settle once HN-rank reshuffles stop (and the min-kids gate stops us from regenerating thin-thread noise). **This was estimated at ~$3–5/month realistic / ~$15 worst-case, and production measurement says otherwise.** `reports/2026-04-29-cache-strategy.md` censused 24 hours of cron-only Gemini usage on this same configuration: **5,440,518 prompt + 31,283 output tokens/day** (article 5.04M/16.6K, comments 398K/14.7K — the article track is 12.7× the comments track on prompt tokens). At the $0.10/M input, $0.40/M output rates recorded for flash-lite elsewhere in this document, that is **$0.557/day, ~$17/month** — above what was called the worst case. Note the report computes at $0.075/$0.30 and flags that rate as unconfirmed; at its pair the same census is ~$12.50/month. Budget on the higher, confirm against Google's current published pricing. Over half of the article-track spend was regeneration on sub-noise content deltas; the `WARM_MIN_DELTA_BYTES` delta guard (specified in that report) now skips those, logging `skipped_minor_delta` — expect the article `changed` count, and the cron's Gemini prompt tokens, to drop by roughly half. Confirm the drop against 24–48 h of post-deploy `warm-story` logs.
  - **Upstash.** Two keys per story instead of one, and `processStory` reads *both* for every selected id on every tick, unconditionally — the backoff gate runs on what those reads return, so it cannot save the read. That is 288 ticks/day × 30 stories × 2 GETs = **17,280 commands/day, ~520k/month**, before record writes, the rate limiter's `INCR`/`EXPIRE`, telemetry `LPUSH`/`LTRIM`, or user-facing summary reads. This bullet previously said "well under free-tier quotas"; that was wrong — it is roughly 1.7× the 10k commands/day free allowance cited elsewhere in this document. At Upstash's pay-as-you-go rate (~$0.20 per 100k commands) that baseline is **~$1/month** — minor, but a real line rather than a free one, and it rises with reader traffic since warm-on-view adds two reads per visible row. **The reader write-probe** (below) adds one `SET` per cache miss that reaches generation — placed after the eligibility and rate-limit gates, so rejected/over-quota requests issue none. A miss recurs only until the 30-day record caches, so probe volume tracks *distinct summaries generated*, not visits: one extra command per generation, negligible against the read baseline above and comfortably inside pay-as-you-go (~$0.20/100k). It does not move the free-vs-paid decision — the cron read baseline (~1.7× the free allowance) already does. **Reliability — the circuit breaker.** An unreachable Redis now fails **closed**, not open. Both stores' `get` let a Redis error propagate; `processStory` distinguishes a read *error* from a genuine miss and skips **both** tracks with `skipped_store_unreachable`, generating nothing. The user-facing `/api/summary` and `/api/comments-summary` likewise return **503 `store_unreachable`** on a read error instead of falling through to generation. This is deliberate: a summary generated during an outage can neither be cached (the write fails too) nor rate-limited (the limiter shares this Redis and fails open), so it is thrown away and regenerated on the next request/tick — unbounded, throwaway Gemini spend. **This replaced the earlier fail-open behavior** (`get` did `.catch(() => null)`, a null record was indistinguishable from a never-seen one, so every eligible story took the `first_seen` path and regenerated each tick), which turned a real Upstash outage into an unbounded Gemini bill — a runaway that `WALL_CLOCK_BUDGET_MS` could not bound (it caps how many stories a tick *starts*, not what the in-flight ones spend, and nothing bounded the damage across ticks). **A store that serves reads but rejects writes** (Redis at `maxmemory` with `noeviction`, a quota'd tier that reads free but bills writes) is the harder case the read-side breaker misses: the read is a genuine miss, generation succeeds, the write fails, and nothing is ever cached — a *per-request* runaway, not a one-off race. A **write breaker** closes it: a failed `store.set` opens a module-scoped breaker (60 s cooldown, per warm instance), during which a cache miss fails closed — **503 `store_unreachable`** on `/api/summary` and `/api/comments-summary`, `skipped_store_unreachable` on the cron — instead of generating. On the **per-request reader endpoints** the breaker's cooldown alone was not enough: it only *allows* a retry after 60 s, so a store that keeps rejecting writes would resume generation optimistically and drip one generation per cooldown per warm instance (and one per cold instance, whose module state starts with the breaker closed). So the reader miss path **probes writes before generating** (`SummaryStore.probe`, one `SET`/`EX` on a **fresh key each call** — so an allocation rejection under `noeviction` fails it exactly as a new record would — the same pattern as the cron): on a miss it proves a write succeeds before paying for Jina/Gemini, and on probe failure it re-opens the breaker and fails closed. A sustained write-only outage therefore generates *nothing* for every failure the probe can observe — Redis unreachable, an auth failure, a command-count quota, or a `maxmemory`/`noeviction` allocation rejection — leaving only cheap probe writes. **Two residuals remain, both bounded by the write breaker** (the failed real `set` still trips it) to one generation per cooldown per instance — never the per-request runaway: a same-instant race (concurrent misses whose probes all succeed just before Redis starts rejecting the real `set`, each generating once), and a strictly size-proportional byte quota with room for the tiny probe but not the KB record (implausible for summary-sized records). Closing either fully — global request serialization for the race, a record-sized probe that still could not guarantee the *next* variable-size record fits — is not worth the cost for these edges (`TODO.md` → *Decisions needing review*). The **cron** needs the probe up front for a different reason: it runs up to `CONCURRENCY` (5) stories × 2 tracks concurrently and a per-story breaker check can't bound that first wave (all ten snapshot it closed before the first `set` rejects), and the 60 s cooldown is shorter than the 5-minute tick so it never carries forward. So the cron **probes writes once before the pool** (`SummaryStore.probe` — one sentinel `SET`/`EX` on the shared Redis): if the probe throws, the breaker is tripped before any worker starts, so every story in the tick skips `skipped_store_unreachable` with nothing generated. The per-story breaker then remains only as the mid-tick safeguard for a write that starts failing *after* a healthy probe — worst case one concurrency window before the queued remainder skips. Deploying with **no** Upstash configured (`store === null`) is a separate, deliberate no-cache mode and is unaffected by the breaker.
  - **Vercel Cron.** Sub-daily cadence requires Pro ($20/month — already paid for this project). 5-min vs 10-min doubles the invocation count but not the per-story work (backoff gates it).
  - **New failure modes:** (1) cron silently fails — mitigated by the per-run `warm-run` log; absence is easy to notice. (2) Jina down / blocking this host → article track logs `skipped_unreachable`, keeps the stored record, next tick retries (≤5 min recovery). Jina 402 / 429 (paid quota exhausted) → article track logs `skipped_payment_required` and the user-facing `/api/summary` returns HTTP 503 with `reason: "summary_budget_exhausted"`, surfaced in the UI as "Summaries are temporarily unavailable". Comments track is unaffected. (3) HN Firebase slow → both tracks degrade gracefully. (4) Runaway work — guarded by `WALL_CLOCK_BUDGET_MS = 50 s`, Jina per-fetch timeout 15 s, and concurrency cap of 5 stories-at-a-time.
- **What's explicitly not done.** Regenerating summary / insights when only the model output drifts but the source hash is unchanged — by construction we trust that unchanged source implies still-correct output. Flagging / moderation / submission are out of scope (AGENTS.md rule 7). Finer per-track knob splits beyond the comments tier ladder + min-kids pair aren't implemented yet; planned as TODOs once analytics justify.
- Session-scoped dedup via a `Set` in `StoryList` prevents the same row firing twice as it scrolls back into view. Self-posts (Ask HN / Show HN / text-only) warm `/api/summary` as well — the endpoint summarizes directly from `text` (no Jina round-trip), so the article-summary KV entry is populated for them too. Only stories with neither `url` nor `text` (rare: a titled-only stub) skip `/api/summary` entirely; `/api/comments-summary` still warms for them.
- Score-gated to `> 1` on the client (cheap short-circuit) and on the server (authoritative). Combined with the feed-level `score > 1` visibility rule, a score-1 row never renders and therefore never triggers a warm.

### Pin/Favorite offline prefetch
- Pinning a story calls `prefetchPinnedStory` — stores the item root, the article AI summary (self-posts included: like the feed warmer, the warm fires whenever the story has a `url` *or* a non-empty `text` body, since `/api/summary` summarizes self-posts from `text`; only a titled-only stub skips it), the AI comment summary (when the story has kids), **and the first 30 top-level comments** (via the shared `prefetchCommentBatch`) in the persisted cache at pin time. `prefetchFavoriteStory` follows the same rule.
- Pins that arrive *without* a local pin gesture (cloud sync from another device, or a pin made while offline) get the same shape from the pinned offline sync — see *Pinned offline warm* under *Pinned vs. Favorite vs. Done* for the trigger moments (app boot, home view, focus, pinned-set change, reconnect), caps, and cost/reliability notes.
- Favoriting a story calls `prefetchFavoriteStory` — same shape at warm time, but with one deliberate difference in what survives a restart: a favorite's **root and both AI summaries** persist (they ride the normal 7-day window and are small), while its **comment bodies are session-only** — the pinned-only comment-persistence rule (see *Comment bodies persist to disk only for pinned stories*) applies to favorites too, on purpose. Favorites can arrive in bulk via HN sync (hundreds at once), and persisting every favorite's comments would rebuild exactly the unbounded blob that rule exists to prevent; the offline-reading guarantee is Pin's job (CLAUDE.md rule 9 — Pinned is the reading list, Favorite the keepsake). Offline, a favorited-but-unpinned story shows its title/text and both summaries — the comments summary carries the discussion's gist — and pinning it is the one-tap upgrade to full offline discussion.
- Top-level comments are fetched in a single `/api/items?ids=…&fields=full` batch (our edge-cached proxy), not per-comment against Firebase. This means one extra HTTP request per pin, ~30-60 KB typical. HN ranks `kids` roughly best-first, so slicing to 30 is a "top voted by HN's ranking" proxy for mega-threads.
- Nested replies are pre-fetched opportunistically on expand (see *Comment batching* above), not at pin/favorite time. Pinned-and-never-opened threads still have all their top-level comments offline; nested subthreads become available as the user has expanded them online at least once.
- When new comments arrive upstream after the pin, old cached comments are **not** invalidated — each comment lives under its own cache key. SWR surfaces the cached copy offline; next online visit refreshes silently.
- **Pinned cache is never evicted on the client.** The four query types a pinned story owns — `['itemRoot', id]`, `['summary', id]`, `['comments-summary', id]`, and the per-comment `['comment', kidId]` entries warmed by `prefetchCommentBatch` (including replies expanded later or top-level comments fetched by load-more) — are locked at React Query `gcTime: Infinity` while the story is pinned. The persister's `maxAge` is also `Infinity`, so the persisted blob is never discarded by age and a pinned story survives an arbitrarily long offline gap. The lock fires at four moments: pin time (via `prefetchPinnedStory` — which also scans already-cached comments and walks their parent chains, so nested replies the reader expanded *before* pinning get the lock too, not just the root's top-level kids), on every `PINNED_STORIES_CHANGE_EVENT` / `storage` fan-out (so a pin in tab A re-walks tab B's cache, pre-pin descendants included), after persister rehydrate (via the `PersistQueryClientProvider` `onSuccess` callback, since rehydrated queries default to the 1-hour app-wide gcTime), and — critically — on every QueryCache `'added'` / `'updated'` event for a pinned-relevant key (via `subscribeToPinnedCacheLocking`). The cache subscriber closes two races the change-event listener alone misses: (a) cross-tab `queryCacheSync` writes — when tab A's broadcast lands in tab B via `setQueryData`, the receiving query is otherwise created with the default finite gcTime; (b) late comment batches on an already-pinned thread — `Thread.tsx` load-more and `Comment.tsx` reply expansion call `prefetchCommentBatch` long after the pin event has fired, so plumbing a `gcTime` argument through every call site isn't enough; only re-checking on each new addition is. The subscriber walks the comment's `parent` chain to decide pinned ancestry (top-level: `parent === storyId`; nested: climb cached comment entries until a story or a broken chain). `Math.max`-merging in React Query's `updateGcTime` means a later observer attaching with the regular 7-day window can't shrink the lock back down. **Bumping `CACHE_BUSTER`** still wipes the entire persisted blob (data shape changed, hydrating it would crash readers) — the pin entries themselves live under a separate localStorage key (`newshacker:pinnedStoryIds`) and are unaffected, so a buster bump just forces pinned stories to refetch on next observation. Server-side cache (`/api/summary`, `/api/comments-summary`) keeps its 30-day Upstash TTL — the server has no signal that a story is pinned for an anonymous reader, and the warm-summaries cron already keeps the top-30 fresh, so a pinned story falling out of Upstash's TTL just regenerates on next observation. Cost: client-side storage (the IndexedDB persister blob) is the only new pressure. Feed-warmed (non-pinned) stories continue to expire normally via per-query `gcTime`, so an active feed-browser doesn't accumulate caches forever.

### Offline UX
- `useOnlineStatus` hook drives:
  - A small "Offline" pill in the header.
  - An offline-specific message on the thread page when the item isn't in cache: "This story is not available offline. Pin it while online to keep a copy." No retry button while offline. **"Isn't in cache" is the whole condition** — the thread's error screen renders only when there is no `data` to show. React Query keeps `data` and flips `status` to `'error'` when a fetch fails on a query that already has one, so gating on `isError` alone replaced a readable pinned thread with an error the moment any background refresh failed. A failed refresh leaves the cached story on screen (the summary cards next to it already work this way).
  - An offline-specific message in the AI summary card when no cached summary exists. The same message pattern applies to the AI comment summary card.
  - The feed footer's refresh-failed strip: while offline it reads "Offline — showing cached stories." with **no Retry button** (same no-retry-while-offline rule as the thread page — a retry is guaranteed to fail, and reconnect refetches the feed automatically via `refetchOnReconnect` + the tracker's recovery probe). Back online, the strip keeps the "Couldn't load new stories. — Retry" form.
- Write actions (vote, login — once implemented) check `navigator.onLine` and show a toast instead of issuing a request that's guaranteed to fail.
- **React Query `networkMode: 'offlineFirst'`** (set globally in `main.tsx`). The default 'online' mode pauses queries whenever React Query's `onlineManager` reports offline, which leaves uncached thread/summary reads on a never-resolving loading skeleton. `'offlineFirst'` lets the queryFn run regardless, so the Workbox SW cache can answer from Cache API when it has an entry, and a true miss rejects fast enough for the offline error UI above to render.
- **Evidence-based connectivity tracker** (`src/lib/networkStatus.ts`). `navigator.onLine` on mobile lags badly behind reality — walking into a tunnel can leave it stuck at `true` for tens of seconds (sometimes it never flips, and it can flicker), so the header pill would appear long after Brave's own offline banner. We keep two independent signals and AND them: `online = browserOnline && fetchOnline`. Either one flipping to false flips the pill immediately; both have to agree online before the pill hides again, and the OS signal can only ever make the app more pessimistic — it can never prove we're online.
  - `fetchOnline`: every app fetch goes through `trackedFetch`, which flips `fetchOnline` to false the instant a request throws a hard network error (`TypeError` / "Failed to fetch" / `NetworkError` and the equivalent strings other runtimes use) and back to true the instant any response comes back (even a 500 proves we reached a server). `AbortError` is ignored so a superseded query doesn't masquerade as a connectivity drop, and our own read-cap `TimeoutError` is ambiguous — it triggers a probe instead of flipping anything.
  - `browserOnline`: `navigator.onLine` plus `online`/`offline` window events.
  - AND-ing protects both directions: a SW-served cache hit while genuinely offline won't falsely flip us online (browser still says offline), and a stuck `navigator.onLine=true` in a tunnel won't hide the pill while real fetches keep failing (`fetchOnline` is false).
  - A third state, **`down`** (backend-unreachable), sits on top of the offline axis: a 5xx on the core data plane (reads marked `coreRead: true` — Firebase feeds/items and `/api/items`) is proof the backend is reachable but erroring. A thrown fetch is the absence of a response and never blames the backend; a 5xx from a non-critical endpoint never flips the whole app. See the *Offline / Down chip* section under *Header* for the full probe/hedge/stale-guard design.
  - With the probe configured (`/api/me`, set in `main.tsx`), the tracker pauses React Query's `onlineManager` whenever it isn't fully `online` — offline **or** down — so a struggling backend is never retry-stormed. Pausing on fetch evidence used to be unsafe (a transient `fetchOnline=false` with no matching browser `online` event wedged the feed on the loading skeleton); it is safe now **only because** the probe machinery guarantees a traffic-free resume path: an immediate probe on the offline transition (a transient blip recovers in ~one round trip), the 30s recovery interval, focus/visibility probes, and browser `online` events. Without a configured probe (tests / SSR) the old rule stands: `onlineManager` follows the browser signal only, and the pill reacts to fetch failures UI-only.
  - Automatic retries are bounded (exponential backoff + jitter on the feed queries) and only ever follow **true statusless network blips** (a thrown fetch, a read-cap timeout) — never a response that carried an HTTP status: a 4xx won't change on retry, and retrying a 5xx storms a backend that just said it's struggling (the `down` state + rate-bounded recovery probe own that path). See `isRetryableFetchError`, `feedQueryRetry` and the app-wide `retry` default in `main.tsx`.

### Pull-to-refresh
- **Feed pages** (`/top`, `/new`, `/best`, `/ask`, `/show`, `/jobs`, `/hot`) and
  the **library pages** (`/pinned`, `/favorites`, `/opened`, `/hidden`)
  support a pull-to-refresh gesture that re-runs the list's underlying
  React Query fetches. Feed lists refetch both `['storyIds', feed]` and
  `['feedItems', feed]`; library lists refetch their single
  `['libraryStoryItems', …]` query. `/hot` refetches both source feeds
  (`['storyIds', 'top']`, `['storyIds', 'new']`) and the merged
  `['feedItems', 'hot']` batch so the union view re-renders in one pass. Cache invalidation is implicit —
  React Query's own refetch path honours the SW's
  StaleWhileRevalidate/NetworkFirst strategies.
- **PTR also checks for a newer app bundle** (`src/lib/swUpdate.ts`,
  `checkForServiceWorkerUpdate()`). On every PTR the refresh
  handler calls `registration.update()` in parallel with the feed /
  cloudSync refetches. If a newer SW is discovered, it installs via
  the existing `autoUpdate` (skipWaiting + clientsClaim) path and
  claims this tab; we listen for the resulting `controllerchange`
  and then `window.location.reload()` so the user sees the new
  HTML and JS, not just the new SW serving stale rendered output.
  If nothing has changed, `registration.update()` is a cheap
  conditional GET against `/sw.js` and no reload happens. 5 s
  timeout on the activate-wait so a wedged install never pins the
  spinner. This exists because the browser normally only re-checks
  `/sw.js` on a full page navigation, and our custom PTR overrides
  the browser's native swipe-to-reload — without this hook, a
  session parked on one SPA route (or an installed standalone PWA
  with no reload UI at all) can sit on a stale bundle until the
  user closes the tab. This is the failure mode that made Vercel
  preview testing after a force-push unreliable. Safe today because the app has no in-progress
  user input to lose on reload; see `TODO.md` under *PWA / offline*
  for the note to revisit if we ever add commenting or posting.
- Gesture shape: arm when the document is at `scrollTop === 0` and the
  pointer travels downward more than it does sideways. A horizontal-
  first drag aborts so `useSwipeToDismiss` owns per-row swipes. Pull
  translation has a 0.5× rubber-band factor and caps at 96 px; release
  past 64 px fires the refresh, shorter pulls snap back. The spinner
  stays visible for at least 400 ms (even on an instant cache hit) so
  the user actually perceives the refresh.
- Replaces the browser's native PTR, which disappears in
  `display: standalone` PWA mode. `overscroll-behavior-y: contain` on
  the wrapper prevents the native PTR from racing ours at the top of
  the scroll.
- **Cost / reliability (rule 11):** no new infrastructure and no new
  external API calls — pull-to-refresh just retriggers the fetches the
  list already knows how to run. Client-only gesture; no bundle-size
  concern beyond the ~2 KB hook + component. Reliability impact: the
  same HN Firebase / `/api/items` dependencies as the baseline load.
  A user who pulls-to-refresh while offline gets the existing offline
  error state (via React Query's `networkMode: 'offlineFirst'`) and the
  small header "Offline" pill — no regression. The added SW update
  check is a conditional GET against `/sw.js` (same-origin, already on
  the Vercel edge CDN) — effectively free, and gated to the PTR
  gesture so it doesn't fire in a background loop.

## Deployment

- Vercel project connected to the repo. `main` → production, all branches → preview.
- Environment variables (only needed for stretch features):
  - `HN_COOKIE_NAME=user` (matches HN's cookie name)
  - `SESSION_COOKIE_NAME=hn_session` (our own cookie name on our origin;
    its signature cookie is the same name plus `_sig`)
  - `SESSION_SECRET` (**required** in Production and Preview: the key that
    signs session cookies; see *Signed sessions*)
  - `ADMIN_USERNAME=mikelward` (HN username permitted to load
    `/api/admin` and see `/admin`; defaults to `mikelward`)

**Crawler exclusion.** `public/robots.txt` (served by Vercel at
`/robots.txt`) carries `User-agent: *` / `Disallow: /api/`. The API
routes serve no indexable content, and each `/api/summary` hit does real
work — a summary generation for an eligible story plus an Upstash command
on every request — so a compliant crawler enumerating story ids there is
pure cost (AhrefsBot did exactly this, walking `/api/summary?id=N` across
the HN id space). `vercel.json`'s SPA catch-all rewrite lists `robots.txt`
in its negative lookahead alongside `api/` and `assets/`, so the static
file is served rather than rewritten to `index.html`. This does **not**
touch the social-preview path (*Link preview metadata*): those crawlers
request `/item/:id` and are rewritten server-side to `/api/og` — they
never request an `/api/` URL, so the disallow rule doesn't reach them.
robots.txt binds only compliant bots; a Vercel Firewall rate-limit on the
`/api/` paths is the enforcement backstop for the rest.

## Analytics

Vercel Web Analytics is mounted at the app root (`<Analytics />` from
`@vercel/analytics/react` in `src/App.tsx`) to answer basic audience
questions: visitors, pageviews, country, OS/browser, device type. It is
cookieless (no consent banner needed in common jurisdictions) and
self-hosted under `/_vercel/insights/*`, so no new third-party origin is
added and ad-blocker breakage is the only user-visible failure mode —
the app itself is unaffected if the beacon is blocked or Vercel's
endpoint is down.

Cost and reliability (per AGENTS.md rule 11): Pro plan includes 25k
events/month; at current single-digit traffic this is effectively free.
Beyond 25k, custom events are billed at Vercel's posted rate — revisit
event volume before adding high-frequency custom events.

The thread page also emits a `summary_layout` custom event once per
summary card after data arrives, carrying bucketed card width,
summary length, reserved and rendered content heights, and (for the
comments card) insight count. It exists to retune the
skeleton-reservation constants in `Thread.tsx` from real usage data;
see `SUMMARIES.md` for the dashboard workflow.

The same payload is also POSTed fire-and-forget to `/api/telemetry`,
which `HINCRBY`s a joint-distribution counter in the existing Upstash
Redis store (key `newshacker:summary_layout:counts`). Vercel Web
Analytics only exposes marginal per-property breakdowns in its UI,
which isn't enough to tune per-viewport skeleton reservations — the
self-hosted counter is read by `scripts/analyze-summary-layout.mjs`
(`npm run analyze:telemetry`) and produces a joint breakdown plus
recommended new constants. Per AGENTS.md rule 11: Upstash reuses the
existing summary-cache database, adds ~1 `HINCRBY` per summary card
mount (well under the free-tier 10k commands/day at foreseeable
traffic), and the client POST is non-blocking so a `/api/telemetry`
outage is invisible to users.

## Open Questions

- Rate limiting: HN will throttle scraped requests. For MVP the read path doesn't touch HN's HTML (Firebase is the source), so this only matters once voting is enabled.
- Do we keep comments out of MVP entirely or show them read-only? *Decision: read-only threads are in MVP; writing is not.*
