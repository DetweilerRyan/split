# ISO 4217 generator

[`iso4217.ts`](iso4217.ts) writes [`src/domain/money/iso4217.json`](../../src/domain/money/iso4217.json): the currency codes the app decodes, and the ones it offers in its pickers. It reads them from the lists of ISO 4217 codes that SIX publishes for ISO. `src/domain/money/currency.ts` imports the file, and checks codes against it rather than the browser's `Intl`, since each browser lists different codes. [`types-and-schemas.meta.md`](../../docs/engineering/types-and-schemas.meta.md#the-first-codecs-on-183) says why.

## Running it

Run it from the repository root when SIX publishes a change, then commit the file it writes. Nothing runs it automatically.

```bash
node scripts/iso4217/iso4217.ts
```

- **With no arguments,** it downloads both lists from SIX: [List One](https://www.six-group.com/dam/download/financial-information/data-center/iso-currrency/lists/list-one.xml) and [List Three](https://www.six-group.com/dam/download/financial-information/data-center/iso-currrency/lists/list-three.xml). The [sandbox kit](../../.sbx-kits/splitsmart/README.md#network-and-credentials) allows `www.six-group.com` for this.
- **With two paths,** it reads List One and List Three from those files instead, in that order. Use this when the download fails.

It prints the codes it added, and the codes it kept that neither list holds any more. Read both before you commit.

## What it writes

A JSON file, formatted as oxfmt writes it, holding:

- **`$comment`,** which says the file is generated and not to edit it by hand, since JSON has no comments.
- **`listOnePublished` and `listThreePublished`,** the days SIX published the lists it read.
- **`known`,** the codes that decode:
  - List One's codes, the current ones, such as EUR;
  - List Three's codes, the historic ones, such as DEM, and BGN since 2026;
  - every code the file listed before, so no code a room holds ever stops decoding.
- **`offered`,** the codes a person can choose for a receipt: List One's, leaving out two kinds.
  - **Funds,** which List One marks `IsFund="true"`, such as CLF and USN. They're units of account, not money a receipt is paid in.
  - **Codes with no minor unit,** which List One gives as `N.A.`: precious metals such as XAU, bond-market units, the SDR (XDR), the ADB unit (XUA), the SUCRE (XSU), the testing code (XTS) and "no currency" (XXX). A receipt can't be split into their minor units.

## Changing this document

The owner's decisions behind the generator are on #257: [a fixed list](https://github.com/DetweilerRyan/split/pull/257#issuecomment-7521863177), and [a JSON file](https://github.com/DetweilerRyan/split/pull/257#issuecomment-7525169022). The tests beside the script say what it does with each kind of entry.
