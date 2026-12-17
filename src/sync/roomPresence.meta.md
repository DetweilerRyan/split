# Room presence: reasons

The reasons for [room presence](roomPresence.readme.md), from the trial on [#462](https://github.com/DetweilerRyan/split/pull/462) on 2026-12-17.

## Asked for

The owner asked in a Claude Code session: "i'd want to explore showing who's here too before we merge 448. i want to make sure it works before we commit to this approach (convex + custom crdts)". They then tried a bare page on two real phones: "i've checked them all except for 4 and it works well", and later "check 4 works". The fourth check was sleeping past a pass, with passes cut to a minute.

## Decisions

- **Our own, not `@convex-dev/presence` 0.4.1.** It works the same way. But it brings about 1,900 lines and a background worker, and its call to leave takes no pass.
- **Our own check for a dead connection.** `convex` 1.51.2's client waits 60 s (`serverInactivityThreshold` in its `web_socket_manager.ts`). The owner noticed on real phones: "changing networks too some time to reconnect".
- **Several signals, not `online` alone.** The owner asked: "can't we at least listen to online/offline events on the window?" A move from Wi-Fi to mobile data may fire neither, and Safari has no `navigator.connection`.
- **An `online` event of our own,** because it's the only way in to the client's reconnecting at once. Without it the client waits up to 24 s after a long time offline.
- **Leaving is a request of its own, with `keepalive`.** A message sent on the connection as a page closed never arrived, in Chromium or WebKit.
- **People, not phones.** The owner: "i reloaded on both clients and it had three people in the room for about 30 seconds". A reloaded page is a new phone.

## Measurements

Simulated in Chromium and WebKit against a local backend.

| What was measured                             |       Before |          Now |
| :-------------------------------------------- | -----------: | -----------: |
| Seeing a change after a silent network change | 10.5 to 15 s | 3.9 to 7.5 s |
| The same, once the page is touched            |              |        3.1 s |
| Waking past a pass, told it's online          |  0.1 to 26 s | 0.1 to 0.3 s |
| Waking past a pass, not told                  |    4 to 15 s | 3.1 to 3.3 s |
| A closed page leaving the list                |         20 s |  under 0.1 s |

- **Not measured:** a signal so weak that answers take over 3 s. It may drop a connection that still works. The doubling wait limits that.
- **Calls to Convex:** 8 phones say they're here about 5,800 times an hour. Convex's free plan [includes a million calls a month](https://docs.convex.dev/production/state/limits).
