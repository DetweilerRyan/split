# Naming: reasons and sources

Why [naming.md](naming.md)'s rules are as they are. Read it only when changing or questioning a rule there.

## The document

- **Its own document,** as the owner chose on [#243](https://github.com/DetweilerRyan/split/pull/243#issuecomment-7497612676), 2026-12-07. The owner asked where the rules should live "so that it doesn't need to become a review feedback item again in the future". The owner also asked that it "reference relevant code design principles".
  - **Not chosen:** a section of `types-and-schemas.md`, which the owner turned down. A section of `code-design-principles.md`, whose principles each say how to decide, not what to call things. A section of `testing-conventions.md`, read only when writing tests, after the code is named.
  - **Its index trigger is broad,** any name, so later naming rules have a home.

## A dependency's type

- **The case:** #243's token route took a `LiveblocksTokens`, whose one method issues a token. The owner, on [#243](https://github.com/DetweilerRyan/split/pull/243#issuecomment-7497263985): "it is named like it is a collection of tokens not as a service for requesting tokens."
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
- **The `open<Type>` rule was removed** on [#243](https://github.com/DetweilerRyan/split/pull/243#issuecomment-7500069420). The owner asked why `openTokenIssuer` was a factory. The seams now read their client when called, so building one can't throw, and the routes pass them as plain objects. No code took a factory, so the rule had nothing to name.
- **`SecretKeyRefusedError` became `ServerNotSetUpError`** in the same change. One error now covers a missing, malformed or refused key, which both routes answer alike. The name still says what went wrong.
- **What would reopen it:** a second service behind one of these types would confirm the rule. A type that only ever wraps one service, and gains nothing from a role name, would question it.

## Older names

- **Renames of older types** are [#244](https://github.com/DetweilerRyan/split/issues/244), as the owner asked. It lists `RateService` and `IdentityProvider`, and why `RoomProvider` keeps its name.
