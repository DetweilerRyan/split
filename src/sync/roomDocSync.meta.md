# `roomDocSync`: reasons

Why [`roomDocSync.ts`](roomDocSync.ts) is as it is. Read this only when changing or questioning it.

The evidence below is [the research on #535](https://github.com/DetweilerRyan/split/pull/535#issuecomment-8291934439), which read nineteen clients' sources and the guidance on retries on 2027-01-01.

## A push that failed

A failed push is one the server answered with an error that isn't a refusal, such as one its own code threw. A push the server never answered isn't one: the data service's client sends that again itself.

- **A failed push goes again for as long as the room is open.** Giving up leaves an edit on one phone that no other phone sees. The research found that sync clients send a write again without end when it failed for a passing reason. They drop only one that can never be taken.
  - **Option not taken: giving up after a number of tries.** The guidance for it is about a request with a deadline, which an edit doesn't have.
  - **Cost:** a push that fails every time is sent at the longest wait for as long as the room is open, and nothing tells the person.
  - **Reopen when:** [#551](https://github.com/DetweilerRyan/split/issues/551) designs what a person is told, and gives them something to do about it.
- **The waits to pass are 1 second, then 5, then 30, then every 60 seconds.** The module holds no wait of its own, so these are written where the room is wired. The values are a preference: the research found no measurement of one longest wait against another.
  - **Option not taken: a longest wait of 120 seconds.** The research found most clients' longest waits between 5 and 60 seconds, and three that go longer.
  - **Reopen when:** someone measures what a person sees at one wait and at another.
- **A wait has no random spread.** This is a preference for leaving the waits as they are over adding one.
  - **Option not taken: a random spread on each wait,** so phones whose pushes failed together don't all send again together. The research found its benefit measured at 100 clients contending, and unmeasured at a handful. It would also take a source of randomness as a third service.
  - **Cost:** when the server fails every phone's push at once, those phones send again at the same moments.
  - **Reopen when:** the server is seen to fail again under the pushes that come back together.
- **The waits come as a list, and one more for every failure past it.** Every failure then has a wait, whatever the list holds, an empty one included.
  - **Option not taken: one list whose last wait repeats.** An empty list has no last wait, so a read past its end needs a fallback. A fallback of 0 ms sends a failing push again at once, every time.
- **Only a taken push starts the waits over.** A refusal shows the server answered, not that what failed has passed: the server refuses while it checks an update, before it stores anything.
  - **Option not taken: a refusal starting them over too.**
  - **Cost:** the first failure after a refusal may wait longer than the first wait.

## A push the server refused

- **A refused push waits for this phone's next edit.** Sending it again unchanged would only be refused again.
  - **Option not taken: sending it again with the server's next document.** Every change anyone makes would then send it again, to be refused again.
  - **Cost:** it can wait a long time, and nothing tells the person. [#551](https://github.com/DetweilerRyan/split/issues/551) designs what they're told.

## A saved copy that lost an edit

- **Nothing detects or repairs a saved copy that lost an edit other edits build on.** Every push from it is refused as incomplete, for good. No phone's storage has been seen to lose one write. The case comes from a review of [#535](https://github.com/DetweilerRyan/split/pull/535), which removed an edit from a copy by hand.
  - **Option not taken: sending only what the copy holds whole,** and leaving what Yjs holds back on the phone. Yjs's public interface, as installed on 2027-01-01, encodes what a document holds back along with the rest.
  - **Cost:** that phone's later edits reach nobody.
  - **Reopen when:** a phone is seen with such a copy.
