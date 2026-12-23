# Room presence: reasons

The reasons for [room presence](roomPresence.readme.md). Where an entry cites the research, it's [this reading](https://github.com/DetweilerRyan/split/pull/463#issuecomment-7846390040), on 2026-12-18, of y-websocket, Liveblocks' client, Phoenix, Socket.IO and Convex's presence component. Each fault an entry names was found on 2026-12-17 or 2026-12-18, in a trial on real phones and four reviews of [#463](https://github.com/DetweilerRyan/split/pull/463).

## Why our own

- **The module is ours, not `@convex-dev/presence` 0.4.1.** That works the same way, but brings about 1,900 lines and a background worker, and it's a further dependency to approve. Its call to leave is guarded by a token the server gives each session.
- **It lists people, not phones.** A reloaded page is a new phone. On 2026-12-17, with phones listed, reloading two real phones showed three people in the room for about 30 s.

## Noticing a dead connection

- **The module drops a silent connection itself.** `convex` 1.51.2's client waits 60 s (`serverInactivityThreshold` in its `web_socket_manager.ts`). On real phones on 2026-12-17, a change of network took noticeably long to recover from.
- **It waits 3 s.** That's what the trial on real phones passed with.
  - **Option not taken: 5 s,** which a review suggested, since other libraries wait 10 to 30 s. Nobody else notices as fast: by the research, y-websocket takes 45 s, Phoenix about 60 s, Socket.IO 45 s, and Convex's own client 60 s.
- **The wait follows how long answers take.** With any answer setting it back to 3 s, a link that took 3.5 s was dropped on every request. [TCP's retransmission timer](https://www.rfc-editor.org/rfc/rfc6298) sets its wait from the round trips it measures, for the same reason. Of what the research read, y-websocket, Phoenix, Socket.IO and Convex's own client don't.
- **An answer's time counts from when the connection last started over.** Counted from when the request was sent, each dead connection made the next take longer to notice: 6 s, then 13 s, up to 30 s. Simulated network changes showed it.
- **An opening connection, or anything the server sends, counts as life.** Only a link that carries nothing is dead.
- **Each wait is spread by a fifth,** so phones cut off together don't all come back at once. [AWS's builders' library](https://aws.amazon.com/builders-library/timeouts-retries-and-backoff-with-jitter/) gives the reason.
  - **The spread only lengthens a wait.** Spread either way, the shortest was 2.4 s.
- **A connection that's opening gets 10 s,** since nothing arrives until it has opened, and how long it took sets the first wait. A slow first connection was dropped while it opened. [gRPC](https://github.com/grpc/grpc/blob/master/doc/connection-backoff.md) gives a connection at least 20 s to open.
  - **It gets 3 s once the phone says its network changed,** since one opening on the old network is lost.
- **How long a connection took to open is counted from when it was dialled.** Counted from when its pass came, a slow link could look fast.
- **Several signals say the network changed, not `online` alone.** A move from Wi-Fi to mobile data may fire neither `online` nor `offline`, and Safari has no `navigator.connection`.
- **The module sends the client an `online` event of its own,** the only way in to its reconnecting at once. Without it the client waits up to 24 s after a long time offline.
- **Gap:** a connection dead only towards the server. The watch never drops one once its wait reaches 15 s, as the server's pings keep arriving.

## A connection and its pass

- **A phone with no pass yet holds its connection, as one whose pass ended does.** A first pass that took over 3 s was taken for a dead connection. The new connection then asked with no pass, and was refused.
- **The watch is held only while there's no pass at all.** Held through every renewal, a renewal that hung switched the watch off.
- **A request for a pass gives up after 10 s.** It had no time limit, and a renewal that hung switched the watch off.
- **Closing a room while it asks for a pass is no error.**
- **Each workaround answers an open issue in Convex's client,** version 1.51.2.
  - **Reopen when:** an issue is fixed. Its workaround can then go.

  | Workaround                                                         | Issue                                                                                                                        |
  | :----------------------------------------------------------------- | :--------------------------------------------------------------------------------------------------------------------------- |
  | An `online` event of our own, to reconnect at once                 | [#183](https://github.com/get-convex/convex-js/issues/183): it reconnects at once only on `online`                           |
  | Asking for a pass until one comes, and ending a request that hangs | [#181](https://github.com/get-convex/convex-js/issues/181): a token request that hangs or fails stops the client for good    |
  | Holding a new connection until there's a pass                      | [#212](https://github.com/get-convex/convex-js/issues/212): a reconnect while a token is fetched sends queries with no token |
  | Dropping a silent connection ourselves                             | No client ping: the server pings every 15 s, and the client waits 60 s                                                       |

## Here, away and gone

- **A phone says it's here every 10 s, and is gone after 25 s.** Convex's presence component uses the same two, by the research.
  - **Option not taken: every 5 s, gone after 18 s.** It makes twice the calls.
  - **Cost:** a phone that only watches notices a dead connection up to 5 s later, and a phone that vanishes stays listed 7 s longer.
- **A hidden page says once that it's away, and the server keeps the time.** The research inferred from browser documentation that iOS stops a hidden page within seconds and Android within about a minute, so a phone can't keep a timer running. Not checked on a real phone.
  - **Away lasts 2 minutes,** then the phone is taken off. Someone who checks another app stays listed, as away.
  - **Option not taken: a hidden page stays listed for good.** At one call every 5 s, one forgotten tab made 720 calls an hour, about half of Convex's free million a month.
  - **Option not taken: a hidden page is taken off at once.** Someone who checks another app then vanishes for the others.
  - **Option not taken: a 2-minute timer on the phone.** Any word from the network set a hidden page saying it's here again, for good.
- **A page that's hidden never says it's here,** whatever the network says. Only the page showing again does.
- **Waking reads whether the page shows.** With `resume`, and `pageshow` from the back-forward cache, taken as the page showing, a page woken while hidden said it was here, for good.
- **Leaving is a request of its own, with `keepalive`.** A message sent on the connection as a page closed never arrived, in Chromium or WebKit.
  - **Not checked:** whether a `keepalive` request with an `Authorization` header is sent as a page closes in every browser. It was, in Chromium and WebKit under test.
  - **Option not taken: leaving on `visibilitychange` as well as `pagehide`.** It would take a phone off each time its screen locks. Going quiet covers a page that closes without either.
- **`stop` leaves after a second without the last answer,** since one asked on a connection since closed never comes.
- **No "Leave site?" prompt.** Convex's client asks while a request is unanswered, and this module sends one every 10 s. A room's changes are saved on the phone.
- **Gap:** a phone is listed again for 25 s when a "here" in flight lands after it leaves.

## Whose row it is

- **Each row on the list belongs to the holder its pass names.** With rows anyone's, any phone could take any other off, or speak as it.
- **Our server picks the id a pass is issued to,** and keeps it for the browser in a cookie it signs.
  - **Option not taken: an id the browser picks.** Anyone who learned another's id could ask for a pass under it.
  - **Cost:** it doesn't stop someone filling the list. A program that sends no cookie gets a new id each time. That needs a limit on new ids for each IP address, which a restaurant's shared network would hit too. Not built.
- **A row is found by its holder and phone together.** Found by phone alone, a row that had gone could be taken by another holder, who then locked the phone out of its own id.
- **Quiet phones are taken off before a holder's rows are counted.** Counted first, a holder alone with 8 quiet rows was refused for good.
- **A phone is always given its own row.** Past 100 phones a real one was hidden from itself, and showed nobody. [The readme](roomPresence.readme.md#what-it-doesnt-do) records what's left. How far past 100 phones to go isn't decided.
- **The list gives a phone's id only to its own browser, and the list's id is one of its own.** With every id given to everyone, and one id used for the list and for the room's changes, someone with the link could read an id and send the first change under it. The server then took the id as theirs, and dropped everything the real phone sent.
  - **Either alone closes this.** Both are made, since the second is only a rule for callers.
- **A phone's id belongs to the holder that first sent a change under it.** `rooms:take` skips a change under another holder's phone id. Tabs of one browser share a holder, so one may send another's unsent changes.
  - **Cost:** a browser that keeps no cookies, reloads with changes unsent, and had sent earlier ones under that id, loses the unsent ones.
  - **Gap:** a phone isn't told which of its changes the server dropped, so it can't send them under a new id. With ids kept from others, a forger must guess one.
- **A room holds at most 200 phones.** Without a limit the table grew with every new holder. Ably limits a channel to 200 members, by the research.
- **A job takes off, each hour, phones nobody was left to take off.** Without it the last phone in a room stayed for good.
- **`rooms:take` takes nothing from a message naming over 100 phones.** One naming 5,000 passed Convex's limit on reads, and failed.

## The pass and its cookie

- **The cookie is `HttpOnly`, and sent only to `/api/room-pass`.**
  - **Option not taken: a `__Host-` cookie,** which must be sent to every path.
- **The pass route refuses a request from another site's page,** by `Sec-Fetch-Site`. A cookie isn't sent with one, so the answer would give the browser a new id over its own.
  - **It's refused before it's counted,** so such a page can't use up a visitor's passes.
- **`Secure` doesn't rest on the request's address alone.** A proxy may pass a request on over plain HTTP. It's set on Vercel, or when `x-forwarded-proto` says HTTPS. The cookie is then named `__Secure-`, which a browser takes only over HTTPS.
- **Over HTTPS only the `__Secure-` cookie is read.** The plain one can be set by anyone on the network, or by a page of a sibling site.
- **The cookie is sent again with each pass,** so its year counts from the last visit.
- **A phone sends its last pass when it asks for another.** A browser that keeps no cookies was a new holder at each renewal, and so listed twice. It's one holder while its page is open.
- **A phone's last pass counts only for its own room, and for a day after it ends.** Counted for any room, for good, one leaked pass was a browser's id for ever. A script can read a pass, where it can't read the cookie. A phone that slept past its pass still sends it, so an ended one must count for a while.
- **Not checked:** the cookie on a deployed preview.

## The tests

- **The service tests kill and slow real connections.** With none killed, taking out the drop on silence, `hurry` or the watch on "here" left every test passing.
- **Gap:** no test shows that the hourly job is scheduled.

## Measurements

Simulated in Chromium and WebKit against a local backend, on 2026-12-17 and 2026-12-18. The first column is before the changes those two days led to, and the second after them.

| What was measured                             |       Before |        After |
| :-------------------------------------------- | -----------: | -----------: |
| Seeing a change after a silent network change | 10.5 to 15 s | 3.9 to 7.5 s |
| The same, once the page is touched            |              |        3.1 s |
| Waking past a pass, told it's online          |  0.1 to 26 s | 0.1 to 0.3 s |
| Waking past a pass, not told                  |    4 to 15 s | 3.1 to 3.3 s |
| A closed page leaving the list                |         20 s |  under 0.1 s |

- **A closed page's 20 s** was measured when a quiet phone was gone after 18 s. It's 25 s now.
- **An away phone was taken off at 125 s,** by the simulated phones.
- **A link whose answers take 3.6 s** is dropped once, then left alone, in a service test. On a real weak signal it's not measured.
- **Calls to Convex:** 8 phones say they're here about 2,900 times an hour, at one call every 10 s. Convex's free plan [includes a million calls a month](https://docs.convex.dev/production/state/limits).
- **On real phones:** on 2026-12-17 a bare page passed four checks on two real phones. The fourth was sleeping past a pass, with passes cut to a minute. Nothing after that day was run on one.
