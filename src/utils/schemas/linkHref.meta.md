# `linkHref`: reasons

Why [`linkHref.ts`](linkHref.ts) takes and refuses what it does. [Its readme](linkHref.readme.md) says how to use it. Why a link is text and not a `URL` is in [the types guide's sidecar](../../../docs/engineering/types-and-schemas.meta.md#values-with-rules).

## What it takes and refuses

- **An address is taken only when the parser writes it back the same.** A check of the text alone can pass something a browser reads as another address. The parser drops a tab or a newline anywhere, reads a backslash as a slash, lowers the scheme and host, and rewrites a host given in another form.
  - **Evidence:**
    - On the URL standard's issue 893, about a filter and a parser that read text differently, [an editor wrote in January 2026](https://lists.w3.org/Archives/Public/public-webapps-github/2026Jan/0025.html): "If I were to write a URL filter, I would never attempt to filter unparsed inputs."
    - [Sonar's 2022 account of parsing differentials](https://www.sonarsource.com/blog/security-implications-of-url-parsing-differentials/) says to normalise before any check, and to check and use with one parser. Comparing with `href` does both.
  - **Option not taken: a schema that rewrites what it's given.** Then passing the check says nothing of the text in hand, only of the text given back.
  - **Cost:** text a browser would open, such as an address with no path, is refused until a `URL` has rewritten it.
- **The scheme is read from the parsed `URL`.** [OWASP's redirect guidance](https://cheatsheetseries.owasp.org/cheatsheets/Unvalidated_Redirects_and_Forwards_Cheat_Sheet.html), read on 2026-12-22, says to compare the parsed scheme against an allowlist.
  - **Option not taken: matching the start of the text.** The same guidance says "Do not use raw prefix or suffix matching."
- **Only `http:`, `https:` and `tel:`.** Another scheme in an `href`, such as `javascript:` or `data:`, can run code. These were the three the app linked to on 2026-12-22.
  - **Reopen when:** the app links to another scheme, such as `mailto:`.
- **No user name or password.** The parser takes the last `@` before the host, so `https://bank.example@evil.example/` opens `evil.example` and reads as the bank's.
  - **Cost:** an address that signs in with one can't be a link. On 2026-12-22 the app made none.
- **A `tel:` address is digits and `+`, checked by a pattern.** The parser doesn't check one: `tel:` isn't one of the standard's special schemes, so what follows it is kept as written. In Node 26 on 2026-12-22, `tel:1"><script>` and `tel:1 2` each read back unchanged.
  - **Cost:** a number with an extension or a pause can't be a link. On 2026-12-22 the app's phone link held digits and `+` only.

## How the schema is built

- **It's a string with a check, not zod's `z.url()`.** In zod 4.6.7 on 2026-12-22, `z.url()` took an address with space around it, or a tab inside, and gave it back rewritten. A schema built on it took what this one must refuse.
  - **Cost:** `format: 'uri'` is set by hand as metadata, so a JSON Schema made from it still says the text is a URL.

## What it doesn't promise

- **One spelling for each parsed form, not for each page.** `/a` and `/%61` are both as the parser writes them. Telling two addresses for one page apart needs the server.
- **Nothing about a look-alike host.** The parser writes `аpple.com`, with a Cyrillic letter, as `xn--pple-43d.com`. Which name to show a person is the browser's call, as [Chrome's IDN policy](https://chromium.googlesource.com/chromium/src.git/+/refs/heads/main/docs/idn.md), read on 2026-12-22, describes.
- **Nothing about another engine's parser.** Engines differ in which characters they percent-encode, as [a 2021 thread on the standard's issue 379](https://lists.w3.org/Archives/Public/public-webapps-github/2021Feb/0943.html) records. On 2026-12-22 no store held a `LinkHref`: each browser made and checked its own.
  - **Evidence:** a review of [#511](https://github.com/DetweilerRyan/split/pull/511) reparsed about 19 million addresses in Chromium, WebKit and Firefox. None changed on a second parse.
  - **Reopen when:** a `LinkHref` is stored on one device and checked on another.
- **No limit on length.** On 2026-12-22 a 1 MB address parsed and compared equal in Node, and nothing had measured a cost.
