# `linkHref`

[`linkHref.ts`](linkHref.ts) gives `LinkHref`: the address of a link a person can follow, as text with a brand. Only `linkHrefSchema` makes one.

## The problem it solves

An address has to be carried from where it's made to where it's shown, and neither a `URL` nor a plain string does that well.

- **A `URL` makes poor data.** Whoever holds one can change it, two for one address are never `===`, and storage and a server component's props refuse one.
- **A plain string can hold anything,** `javascript:alert(1)` included.

A `LinkHref` is text that was checked once. It can be compared, stored and passed anywhere, and put in a link.

## How to use it

```ts
// Text from outside: check it, and handle the text that isn't one.
const menu = linkHrefSchema.safeParse(typed);
if (menu.success) open(menu.data);

// An address you build: make a `URL`, then pass on its `href`.
function ticketLink(site: string, ticket: string): LinkHref {
  const url = new URL('/tickets', site);
  url.searchParams.set('id', ticket);
  return linkHrefSchema.parse(url.href);
}

// Its parts: make a `URL` where you need them, and let it go.
const { hostname } = new URL(ticketLink(site, ticket));
```

- **It takes:**
  - an `http:` or `https:` address with no user name or password;
  - a `tel:` address of digits and `+`.
- **It takes each only as the URL parser writes it.** `https://tickets.example` is refused, and `https://tickets.example/` taken.
- **It refuses** every other scheme, and any text the parser would read as one of these and write another way:
  - a scheme or host in capitals;
  - space, a tab or a newline, at either end or inside;
  - a backslash for a slash;
  - a host as full-width letters, or as a number in another base;
  - a port that's the scheme's own.
- **It guarantees** that `new URL(href).href === href`, so what was checked is what a browser opens.
- **It doesn't promise:**
  - that two addresses for one page are equal: `/a` and `/%61` are both taken;
  - that the host is the one a person reads: a look-alike letter arrives as `xn--…`;
  - that another browser's parser writes the address the same.

## Rules

- **Carry a `LinkHref`,** not a `URL` or a plain string, as [types and schemas](../../../docs/engineering/types-and-schemas.md#values-with-rules) says.
- **Make a `URL` only to check an address, to write it as a browser reads it, or to build one.** Pass on `linkHrefSchema.parse(url.href)`.
- **To take what a person typed, parse it with `new URL` first.** Decide from the `URL`'s parts whether it's wanted, then give its `href` to the schema.
- **Use `safeParse` on text from outside,** and `parse` on an address built from parts the code controls.
- **Check one where it enters, never while a component renders.**
- **Compare two with `===`.**
- **Put one in a React `href` as it is.** Escape it as any text in HTML written by hand: it can hold `'` and `&`.

## Adding a scheme

1. Add it to `isLinkHref`.
2. Check its form there if it isn't `http:` or `https:`. The parser leaves what follows any other scheme as it's written, a space or a `<` included.
3. Add what it takes and refuses to [`linkHref.test.ts`](linkHref.test.ts), and a generator for it to [`linkHref.property.test.ts`](linkHref.property.test.ts).

## Changing this document

The reasons for what it takes and refuses are in [linkHref.meta.md](linkHref.meta.md). Read it only when changing or questioning the module.
