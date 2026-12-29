# Naming: reasons and sources

Why [naming.md](naming.md)'s rules are as they are. Read it only when changing or questioning a rule there.

## The document

- **Its own document,** as the owner chose on [#243](https://github.com/DetweilerRyan/split/pull/243#issuecomment-7497612676), 2026-12-07. The owner asked where the rules should live "so that it doesn't need to become a review feedback item again in the future". The owner also asked that it "reference relevant code design principles".
  - **Not chosen:** a section of `types-and-schemas.md`, which the owner turned down. A section of `code-design-principles.md`, whose principles each say how to decide, not what to call things. A section of `testing-conventions.md`, read only when writing tests, after the code is named.
  - **Its index trigger is broad,** any name, so later naming rules have a home.

## A dependency's type

- **The case:** in #243's review, on 2026-12-07, its token route took a `LiveblocksTokens`, whose one method issued a token. The owner, on [#243](https://github.com/DetweilerRyan/split/pull/243#issuecomment-7497263985): "it is named like it is a collection of tokens not as a service for requesting tokens."
- **The decision,** in the same comment: `RoomTokenIssuer`, `RoomProvisioner`, and a vendor-neutral error, which became `SecretKeyRefusedError`.
  - **Not chosen:** `LiveblocksTokenIssuer`, `LiveblocksTokenService`, `LiveblocksAuth` with `authorize`, `RoomGateway`, `RoomAdmin` and `RoomRegistry`.
  - **`RoomStore` was turned down:** "let's not overload "Store" since it's already a commonly used term for frontend react state managment."
- **Research,** done at the owner's request on 2026-12-07:
  - **Agent nouns:** [Effective Go](https://go.dev/doc/effective_go#interface-names): "one-method interfaces are named by the method name plus an -er suffix or similar modification to construct an agent noun: `Reader`, `Writer`, `Formatter`, `CloseNotifier` etc." The rule is Go's; the reason, a name that says what the thing does, isn't.
  - **No `Service`:** [Chromium's service guidelines](https://chromium.googlesource.com/chromium/src/+/80.0.3987.132/services/README.md): "Avoid the usage of `"Service"` in interface names", with "`GoatTeleporter`, not `GoatTeleporterService`". [Coding Horror](https://blog.codinghorror.com/i-shall-call-it-somethingmanager/) makes the same case against `Manager`.
  - **The role, as the user sees it:** [Fowler, Role Interface](https://www.martinfowler.com/bliki/RoleInterface.html): "A role interface is defined by looking at a specific interaction between suppliers and consumers." [Required Interface](https://martinfowler.com/bliki/RequiredInterface.html) says the client specifies it.
  - **The technology in the implementation's name:** [Xebia, How to name abstract types](https://xebia.com/blog/how-to-name-abstract-types/) and [OctoPerf, Impl classes are evil](https://blog.octoperf.com/impl-classes-are-evil/) name implementations after their technology, such as `MySqlPersonRepository`.
  - **"Issuer" over "Provider":** an issuer is who creates a token, as in JWT's `iss` claim. "Provider" often means an identity provider in auth.
  - **No consensus beyond these:** hexagonal-architecture writers disagree on port names. Some suggest `ForStoringRooms`, while others say such names are rarely used.
- **The `open<Type>` rule was removed** on [#243](https://github.com/DetweilerRyan/split/pull/243#issuecomment-7500069420). The owner asked why `openTokenIssuer` was a factory. From 2026-12-08, when #243 merged, the seams read their client when called, so building one couldn't throw. The routes passed them as plain objects. No code took a factory, so the rule had nothing to name.
- **`SecretKeyRefusedError` became `ServerNotSetUpError`** in the same change. On 2026-12-08, one error covered a missing, malformed or refused key, which both routes answered alike. The name still said what went wrong.
- **A `deps` or `config` type may be named for what its module is about when two of its functions share it,** the session's call on [#381](https://github.com/DetweilerRyan/split/pull/381), 2026-12-12. On that day `getExchangeRate` and `refreshExchangeRate` shared `ExchangeRateDeps`. A name after either function would misname the other, and two copies of one type would be one fact in two places.
- **What would reopen it:** a second service behind one of these types would confirm the rule. A type that only ever wraps one service, and gains nothing from a role name, would question it.

## A domain state's name

- **The case:** on 2026-12-10, #316's room snapshot held Liveblocks' connection status (`connecting`, `connected`, `reconnecting`, `disconnected`) and its awareness `peers`. The new bar keyed its offline cues to `disconnected`. Reading Liveblocks 3.25.1 showed that a phone that loses signal goes to `reconnecting` and stays there while it retries; `disconnected` is only `@idle.failed`, when Liveblocks gives up. So a phone without signal would never have shown as offline. The library's word had been taken to mean what a person means by it.
- **What else the reading found,** in `@liveblocks/core` and `@liveblocks/yjs`:
  - after `lostConnectionTimeout`, 5 s by default, Liveblocks sends `lost-connection` with `lost`, clears its list of the others and emits an others `reset`, and later sends `restored`, or `failed` when the status goes to `disconnected`;
  - the Yjs awareness emits no `change` on that `reset`, so a list built from its `change` events kept the old peers by accident.
- **The decision:** the owner's, from a Claude Code session on 2026-12-10, recorded on [#316](https://github.com/DetweilerRyan/split/issues/316). On 2026-12-10, the domain described who is in the room in a person's words, as `WhoIsHere`: `opening`, `online`, `reconnecting`, and `offline` with who were here. A pure function in `src/sync/whoIsHere.ts` mapped Liveblocks' status, its `lost-connection` events and the awareness onto it. The owner asked for this rule so the next state is named the same way.
- **The principles it links,** and why each fits:
  - _core and shell_ says the domain is "named in the domain's own words", which this rule applies to states;
  - _honest types_ writes the states as a union's cases, which is where the names end up;
  - _deep modules_ has the adapter hide what callers needn't carry: here, the library's states and quirks, such as the silent reset.
- **What would reopen it:** a library whose states are the domain's own, such that translating them adds nothing but a copy of the same words.
- **Comments are covered, and a lint rule checks names,** from [#336](https://github.com/DetweilerRyan/split/issues/336) on 2026-12-10. The owner asked for the rule over the domain's identifiers, and left open whether the naming rule covers comments. [The rule's sidecar](../../scripts/lint/naming.meta.md) has both.

## A service's name

- **A service is named for what it does for the app, outside its own machinery.** A document, a script or a test project named for a product has to be renamed when the product changes, and teaches a reader a vendor where they need an outcome. Convex's name had reached the domain's comments, a test project, a script and sandbox setup's messages within one pull request, as a review of [#533](https://github.com/DetweilerRyan/split/pull/533) found on 2026-12-29.
  - **Option not taken: "room server".** Rooms are all the service keeps on 2026-12-29, and the name would be wrong the day it keeps something else.
  - **Option not taken: "the backend".** That takes in the app's own server, which Next.js runs.
  - **Option not taken: naming the replacement wherever the product it replaces was named.** That carries the old leak forward.
  - **Cost:** a reader learns once that the data service is Convex. [`convex/README.md`](../../convex/README.md) and [the procedure](convex.md) say so.
- **No lint rule checks it outside `src/domain/`,** where `naming/no-library-words` does. Prose and script names are out of that rule's reach.

## Older names

- **Older types were renamed to the rule** on [#244](https://github.com/DetweilerRyan/split/issues/244), as the owner asked on [#243](https://github.com/DetweilerRyan/split/pull/243#issuecomment-7497612676), rather than left as they were. [#244](https://github.com/DetweilerRyan/split/issues/244), closed 2026-12-08, listed `RateService` and `IdentityProvider`.
- **`RoomProvider`, named for Yjs's provider, kept its name** on #244, closed 2026-12-08. "Provider" is Yjs's own word for what connects a document to its sync, and it names no service, as [#244](https://github.com/DetweilerRyan/split/issues/244) decided.
