# `linkHref`: reasons

Why [`linkHref.ts`](linkHref.ts) takes and refuses what it does. [Its readme](linkHref.readme.md) says how to use it.

- **Why text and not a `URL`** is in [the types guide's sidecar](../../../docs/engineering/types-and-schemas.meta.md#values-with-rules), with the owner's rule.
- **An address is compared with the parser's own writing of it,** not checked part by part as text. The parser drops a tab or a newline anywhere, and space or a control character at either end. It reads a backslash as a slash, lowers the scheme and host, and rewrites a host given in another form. So a check of the text can pass something a browser reads as another address.
  - On the URL standard's issue 893, about a filter that reads text one way and a parser that normalises it into something else, [an editor of the standard wrote](https://lists.w3.org/Archives/Public/public-webapps-github/2026Jan/0025.html): "If I were to write a URL filter, I would never attempt to filter unparsed inputs."
  - [Sonar's account of parsing differentials](https://www.sonarsource.com/blog/security-implications-of-url-parsing-differentials/) says to normalise before any check, and to check and use with one parser.
  - Comparing with `href` does both: what was checked is, character for character, what a browser opens.
- **The scheme is read from the parsed `URL`.** [OWASP's redirect guidance](https://cheatsheetseries.owasp.org/cheatsheets/Unvalidated_Redirects_and_Forwards_Cheat_Sheet.html) says to compare the parsed scheme against an allowlist, and not to match a prefix of the text.
- **Only `http:`, `https:` and `tel:`,** the three the app linked to on 2026-12-22. Another scheme in an `href`, such as `javascript:` or `data:`, can run code.
- **No user name or password.** The parser takes the last `@` before the host, so `https://bank.example@evil.example/` opens `evil.example` and reads as the bank's. On 2026-12-22 the app made no link with one.
- **A `tel:` address is checked by a pattern,** since the parser doesn't check it. `tel:` isn't one of the standard's special schemes, so what follows it is kept as written. In Node 26 on 2026-12-22, `tel:1"><script>` and `tel:1 2` each read back unchanged. Digits and `+` were all the app's phone link held that day.
- **Not `z.url()`.** In zod 4.6.7 on 2026-12-22 it took an address with space around it, or a tab inside, and gave back the address rewritten. A schema built on it took what this one must refuse, which a property test found. The schema sets `format: 'uri'` as metadata instead, so a JSON Schema made from it still says the text is a URL.
- **Left as they are:**
  - **One spelling for each parsed form, not for each page.** `/a` and `/%61` are both as the parser writes them. Telling them apart from the same page needs the server.
  - **A look-alike host.** The parser writes `аpple.com`, with a Cyrillic letter, as `xn--pple-43d.com`. Which name to show a person is the browser's call, as [Chrome's IDN policy](https://chromium.googlesource.com/chromium/src.git/+/refs/heads/main/docs/idn.md) describes.
  - **Another engine's parser.** Engines differ at the edges in which characters they percent-encode, as [a thread on the standard's issue 379](https://lists.w3.org/Archives/Public/public-webapps-github/2021Feb/0943.html) records. On 2026-12-22 no store held a `LinkHref`: each browser made and checked its own. An independent review of [#511](https://github.com/DetweilerRyan/split/pull/511) reparsed about 19 million addresses in Chromium, WebKit and Firefox, and none changed on a second parse.
  - **No limit on length.** A 1 MB address parsed and compared equal in Node on 2026-12-22, and nothing had measured a cost.
- **What would reopen it:**
  - a link to another scheme, such as `mailto:`;
  - a `LinkHref` stored on one device and checked on another;
  - a `URL` the platform can freeze or compare by value.
