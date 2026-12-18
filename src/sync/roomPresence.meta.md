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
- **Each wait is spread by a fifth,** so phones cut off together don't all come back at once. [AWS's builders' library](https://aws.amazon.com/builders-library/timeouts-retries-and-backoff-with-jitter/) gives the reason.
- **No "Leave site?" prompt.** Convex's client asks while a request is unanswered, and one is every 5 s. A room's changes are saved on the phone.
- **Each row on the list belongs to the id on the pass that made it.** Any phone could take any other off, or speak as it. The id is one a browser makes and keeps to itself, and our server signs into its passes.
- **A phone is always given its own row.** Past 100 phones a real one was hidden from itself, and showed nobody.
  - The owner wasn't asked how far to go. This keeps a phone from showing nobody, and [the readme](roomPresence.readme.md#what-it-doesnt-do) records what's left.
- **Hidden tabs stay listed.** Taking them off would make someone who checks another app vanish for the others. The second review changed this, below.
- **The service tests kill and slow real connections.** Before, taking out the drop on silence, `hurry` or the watch on "here" left every test passing.

## After the second review

A second review, on 2026-12-18, held that the first one's fixes were sound and reproduced four new problems. The owner said: "go ahead with the small fixes", and "our server shoudl choose the id a pass carries".

- **Our server picks the id a pass is issued to,** and keeps it for the browser in a cookie it signs. A browser picked it before, so anyone who learned another's id could ask for a pass under it. The cookie is `HttpOnly`, and sent only to `/api/room-pass`.
  - **It doesn't stop someone filling the list.** A program that sends no cookie gets a new id each time. That needs a limit on new ids for each IP address, which a restaurant's shared network would hit too. Not built.
- **A row is found by its holder and phone together.** Found by phone alone, a row that had gone could be taken by another holder, who then locked the phone out of its own id.
- **Quiet phones are taken off before a holder's rows are counted.** Counted first, a holder alone with 8 quiet rows was refused for good.
- **The watch is held only while there's no pass at all.** Held through every renewal, a renewal that hung switched the watch off, and a request for a pass had no time limit. It now gives up after 10 s.
- **A connection that's opening gets 10 s,** since nothing arrives until it has opened, and how long it took sets the first wait. A slow first connection was dropped while it opened. [gRPC](https://github.com/grpc/grpc/blob/master/doc/connection-backoff.md) gives a connection at least 20 s to open.
  - **3 s once the phone says its network changed,** since one opening on the old network is lost.
- **A wait is never shorter than it's set to.** Spread either way, the shortest was 2.4 s.
- **The 3 s stays.** The review suggested 5 s, as other libraries wait 10 to 30 s. The owner found a network change "took some time to reconnect" at Convex's 60 s, and 3 s is what the trial passed with.
- **A page hidden for 2 minutes stops saying it's here.** One forgotten tab made 720 calls an hour, about half of Convex's free million a month. This replaces "hidden tabs stay listed" above. [It didn't hold, and was replaced](#after-the-third-review-and-the-research).
- **`stop` leaves after a second without the last answer,** since one asked on a connection since closed never comes.
- **Not done:** leaving on `visibilitychange` as well as `pagehide`, which would take a phone off each time its screen locks. The 18 s covers a page that closes without either.
- **Not checked:** whether a `keepalive` request with an `Authorization` header is sent as a page closes in every browser. It was, in Chromium and WebKit under test.

## After the third review and the research

Added on 2026-12-18. A third review found the hidden-page rule didn't hold: any word from the network set a hidden page saying it's here again, for good. The owner then asked for "deep research into how others have solved these problems". [The research](https://github.com/DetweilerRyan/split/pull/463#issuecomment-7846390040) read y-websocket, Liveblocks' client, Phoenix, Socket.IO and Convex's presence component. Asked what to do, the owner said: "go ahead. drop the tick, away then gone, 10s and 25s".

- **A hidden page says once that it's away, and the server keeps the time.** This replaces the 2-minute timer on the phone above. The research inferred from browser documentation that iOS stops a hidden page within seconds and Android within about a minute, so a phone can't keep a timer running. Not checked on a real phone.
  - **Away lasts 2 minutes,** then the phone is taken off. Someone who checks another app stays listed, as away.
  - **A page that's hidden never says it's here,** whatever the network says. Only the page showing again does.
- **Every 10 s, gone after 25 s,** where it was 5 s and 18 s. Convex's presence component, `@convex-dev/presence`, uses the same two, by the research. It halves the calls.
  - **The cost:** a phone that only watches notices a dead connection up to 5 s later, and a phone that vanishes stays listed 7 s longer.
- **Nobody else notices a dead connection as fast.** y-websocket takes 45 s, Phoenix about 60 s, Socket.IO 45 s, and Convex's own client 60 s. None sets its wait from how long answers take. The 3 s stays, as the owner found 60 s too long.
- **Each workaround answers an open issue in Convex's client,** version 1.51.2. Take one out when its issue is fixed:

  | Workaround                                                         | Issue                                                                                                                        |
  | :----------------------------------------------------------------- | :--------------------------------------------------------------------------------------------------------------------------- |
  | An `online` event of our own, to reconnect at once                 | [#183](https://github.com/get-convex/convex-js/issues/183): it reconnects at once only on `online`                           |
  | Asking for a pass until one comes, and ending a request that hangs | [#181](https://github.com/get-convex/convex-js/issues/181): a token request that hangs or fails stops the client for good    |
  | Holding a new connection until there's a pass                      | [#212](https://github.com/get-convex/convex-js/issues/212): a reconnect while a token is fetched sends queries with no token |
  | Dropping a silent connection ourselves                             | No client ping: the server pings every 15 s, and the client waits 60 s                                                       |

- **The pass route refuses a request from another site's page,** by `Sec-Fetch-Site`. A cookie isn't sent with one, so the answer would have given the browser a new id over its own.
- **`Secure` no longer rests on the request's address alone.** A proxy may pass a request on over plain HTTP. It's set on Vercel, or when `x-forwarded-proto` says HTTPS. The cookie is then named `__Secure-`, which a browser takes only over HTTPS.
- **The cookie is sent again with each pass,** so its year counts from the last visit.
- **A phone sends its last pass when it asks for another.** A browser that keeps no cookies was a new holder at each renewal, and so listed twice. It's now one holder while its page is open.
- **A phone's id belongs to the holder that first sent a change under it.** `rooms:take` skips a change under another holder's phone id. Tabs of one browser share a holder, so one may send another's unsent changes.
  - **The cost:** a browser that keeps no cookies, reloads with changes unsent, and had sent earlier ones under that id, loses the unsent ones.
- **A room holds at most 200 phones.** Without a limit the table grew with every new holder. Ably limits a channel to 200 members, by the research.
- **A job takes off, each hour, phones nobody was left to take off.** The last phone in a room stayed for good.
- **How long a connection took to open is counted from when it was dialled.** A pass that came meanwhile started the count over, so a slow link could look fast.
- **Not done:**
  - a limit on new holders for each IP address, as above;
  - a `__Host-` cookie, which must be sent to every path;
  - checking any of this on real phones, or the cookie on a deployed preview.

## After the fourth review

Added on 2026-12-18. The owner asked to "run the simulated phones and an independent review", then said "go ahead with the fixes on both". The review found three things in the way of a screen, two of them from the round before.

- **The list gives a phone's id only to its own browser.** It gave every id to everyone in the room, and the readme had a screen use one id for the list and for the room's changes. Someone with the link could read an id and send the first change under it. The server then took the id as theirs, and dropped everything the real phone sent.
  - **The list's id is now one of its own,** as the readme says. Either change alone closes this; both are made, since one is only a rule for callers.
- **A phone's last pass counts only for its own room, and for a day after it ends.** It counted for any room, for good, so one leaked pass was a browser's id for ever. A script can read a pass, where it can't read the cookie. A phone that slept past its pass still sends it, so an ended one must count for a while.
- **Waking reads whether the page shows.** `resume`, and `pageshow` from the back-forward cache, were taken as the page showing. A page woken while hidden then said it was here, for good.
- **Over HTTPS only the `__Secure-` cookie is read.** The plain one can be set by anyone on the network, or by a page of a sibling site.
- **A request from another site is refused before it's counted,** so such a page can't use up a visitor's passes.
- **`rooms:take` takes nothing from a message naming over 100 phones.** One naming 5,000 passed Convex's limit on reads, and failed.
- **Closing a room while it asks for a pass is no error.**
- **Not done:**
  - **telling a phone which of its changes the server dropped,** so it could send them under a new id. With ids kept from others, a forger must guess one;
  - **a phone listed again for 25 s** when a "here" in flight lands after it leaves;
  - **a connection dead only towards the server,** which the watch never drops once its wait reaches 15 s, as the server's pings keep arriving;
  - **a test that the hourly job is scheduled,** or that an away phone goes after 2 minutes. The simulated phones saw the second, at 125 s.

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
- **Calls to Convex:** 8 phones say they're here about 2,900 times an hour, at one call every 10 s. Convex's free plan [includes a million calls a month](https://docs.convex.dev/production/state/limits).
