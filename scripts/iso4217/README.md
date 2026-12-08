# ISO 4217 generator

[`iso4217.ts`](iso4217.ts) writes [`src/domain/money/iso4217.ts`](../../src/domain/money/iso4217.ts): the currency codes the app decodes, and the ones it offers in its pickers. It reads them from the lists of ISO 4217 codes that SIX publishes for ISO. The app checks codes against this module rather than the browser's `Intl`, since each browser lists different codes. [`types-and-schemas.meta.md`](../../docs/engineering/types-and-schemas.meta.md#the-first-codecs-on-183) says why.

## Running it

Run it from the repository root when SIX publishes a change, then commit the module it writes. Nothing runs it automatically.

```bash
node scripts/iso4217/iso4217.ts
```

- **With no arguments,** it downloads both lists from SIX: [List One](https://www.six-group.com/dam/download/financial-information/data-center/iso-currrency/lists/list-one.xml) and [List Three](https://www.six-group.com/dam/download/financial-information/data-center/iso-currrency/lists/list-three.xml). The [sandbox kit](../../.sbx-kits/splitsmart/README.md#network-and-credentials) allows `www.six-group.com` for this.
- **With two paths,** it reads List One and List Three from those files instead, in that order. Use this when the download fails.

It prints the codes it added, and the codes it kept that neither list holds any more. Read both before you commit.

When it adds a code, `npm run oxcrap` fails on `isValidCurrency` in `src/domain/money/currency.ts`. oxCrap counts its membership test as one branch per code, so its `@crap-allow` numbers grow with the list. Update them to the ones oxCrap prints, as [CRAP testing practices](../../docs/engineering/testing/crap-testing-practices.md#allowing-a-function-over-the-limits) says.

## What it writes

- **`KNOWN_CURRENCIES`,** the codes that decode:
  - List One's codes, the current ones, such as EUR;
  - List Three's codes, the historic ones, such as DEM, and BGN since 2026;
  - every code the module listed before, so no code a room holds ever stops decoding.
- **`OFFERED_CURRENCIES`,** the codes a person can choose for a receipt: List One's, leaving out two kinds.
  - **Funds,** which List One marks `IsFund="true"`, such as CLF and USN. They're units of account, not money a receipt is paid in.
  - **Codes with no minor unit,** which List One gives as `N.A.`: precious metals such as XAU, bond-market units, the SDR (XDR), the ADB unit (XUA), the SUCRE (XSU), the testing code (XTS) and "no currency" (XXX). A receipt can't be split into their minor units.

## Changing this document

The owner's decision behind the generator is on [#257](https://github.com/DetweilerRyan/split/pull/257#issuecomment-7521863177). The tests beside the script say what it does with each kind of entry.
