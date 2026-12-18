# Room presence: reasons

The reasons for [room presence](roomPresence.readme.md), from the trial on [#462](https://github.com/DetweilerRyan/split/pull/462) on 2026-12-17.

## Asked for

The owner asked in a Claude Code session: "i'd want to explore showing who's here too before we merge 448. i want to make sure it works before we commit to this approach (convex + custom crdts)". They then tried a bare page on two real phones: "i've checked them all except for 4 and it works well", and later "check 4 works". The fourth check was sleeping past a pass, with passes cut to a minute.

## Decisions

- **Our own, not `@convex-dev/presence` 0.4.1.** It works the same way. But it brings about 1,900 lines and a background worker, and it's a dependency the owner hasn't approved. Its call to leave is guarded by a token the server gives each session. An earlier version of this page said it "takes no pass", which was misleading.
- **Our own check for a dead connection.** `convex` 1.51.2's client waits 60 s (`serverInactivityThreshold` in its `web_socket_manager.ts`). The owner noticed on real phones: "changing networks too some time to reconnect".
- **Several signals, not `online` alone.** The owner asked: "can't we at least listen to online/offline events on the window?" A move from Wi-Fi to mobile data may fire neither, and Safari has no `navigator.connection`.
- **An `online` event of our own,** because it's the only way in to the client's reconnecting at once. Without it the client waits up to 24 s after a long time offline.
- **Leaving is a request of its own, with `keepalive`.** A message sent on the connection as a page closed never arrived, in Chromium or WebKit.
- **People, not phones.** The owner: "i reloaded on both clients and it had three people in the room for about 30 seconds". A reloaded page is a new phone.

## After the review

An independent review of [#463](https://github.com/DetweilerRyan/split/pull/463) on 2026-12-18 found twelve problems. The owner said: "fix the review findings".

- **A phone with no pass yet holds its connection, as one whose pass ended does.** A first pass that took over 3 s was taken for a dead connection. The new one then asked with no pass, and was refused.
- **The wait follows how long answers take.** Any answer used to set it back to 3 s, so a link that took 3.5 s was dropped on every request. [TCP's retransmission timer](https://www.rfc-editor.org/rfc/rfc6298) sets its wait from the round trips it measures, for the same reason.
- **An opening connection, or anything the server sends, counts as life.** Only a link that carries nothing is dead.
- **An answer's time counts from when the connection last started over.** Counted from when the request was sent, each dead connection made the next take longer to notice: 6 s, then 13 s, up to 30 s. Simulated network changes showed it.
- **Each wait is spread by a fifth either way,** so phones cut off together don't all come back at once. [AWS's builders' library](https://aws.amazon.com/builders-library/timeouts-retries-and-backoff-with-jitter/) gives the reason.
- **No "Leave site?" prompt.** Convex's client asks while a request is unanswered, and one is every 5 s. A room's changes are saved on the phone.
- **Each row on the list belongs to the id on the pass that made it.** Any phone could take any other off, or speak as it. The id is one a browser makes and keeps to itself, and our server signs into its passes.
- **A phone is always given its own row.** Past 100 phones a real one was hidden from itself, and showed nobody.
  - The owner wasn't asked how far to go. This keeps a phone from showing nobody, and [the readme](roomPresence.readme.md#what-it-doesnt-do) records what's left.
  - **Stopping someone filling the list** needs our server to choose the id, such as from a cookie it sets. A browser picks it today.
- **Hidden tabs stay listed.** Taking them off would make someone who checks another app vanish for the others.
- **The service tests kill and slow real connections.** Before, taking out the drop on silence, `hurry` or the watch on "here" left every test passing.

## Measurements

Simulated in Chromium and WebKit against a local backend.

| What was measured                             |       Before |          Now |
| :-------------------------------------------- | -----------: | -----------: |
| Seeing a change after a silent network change | 10.5 to 15 s | 3.9 to 7.5 s |
| The same, once the page is touched            |              |        3.1 s |
| Waking past a pass, told it's online          |  0.1 to 26 s | 0.1 to 0.3 s |
| Waking past a pass, not told                  |    4 to 15 s | 3.1 to 3.3 s |
| A closed page leaving the list                |         20 s |  under 0.1 s |

- **A link whose answers take 3.6 s** is dropped once, then left alone, in a service test. On a real weak signal it's not measured.
- **Calls to Convex:** 8 phones say they're here about 5,800 times an hour. Convex's free plan [includes a million calls a month](https://docs.convex.dev/production/state/limits).
