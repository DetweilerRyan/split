# ISO 4217 generator

[`iso4217.ts`](iso4217.ts) writes [`src/domain/money/iso4217.json`](../../src/domain/money/iso4217.json): the currency codes the app decodes, the ones it offers in its pickers, and each code's minor units. It reads them from the lists of ISO 4217 codes that SIX publishes for ISO, and withdrawn codes' minor units from [a reviewed table](#the-historic-table). `src/domain/money/currency.ts` imports the file. It checks codes against it, and takes each currency's decimals from it, rather than from the browser's `Intl`, since browsers differ on both. [`types-and-schemas.meta.md`](../../docs/engineering/types-and-schemas.meta.md#the-first-codecs-on-183) says why.

## Running it

Run it from the repository root when SIX publishes a change, then commit the file it writes. Nothing runs it automatically.

```bash
node scripts/iso4217/iso4217.ts
```

- **With no arguments,** it downloads both lists from SIX: [List One](https://www.six-group.com/dam/download/financial-information/data-center/iso-currrency/lists/list-one.xml) and [List Three](https://www.six-group.com/dam/download/financial-information/data-center/iso-currrency/lists/list-three.xml). The [sandbox kit](../../.sbx-kits/splitsmart/README.md#network-and-credentials) allows `www.six-group.com` for this.
- **With two paths,** it reads List One and List Three from those files instead, in that order. Use this when the download fails.

It prints the codes it added, the codes it kept that neither list holds any more, and the codes whose minor units changed, such as when the historic table and the earlier file disagree. Read all three before you commit. A changed number changes how every room in that currency rounds and splits.

It stops with an error, writing nothing, when List One gives a code two different numbers of minor units, or minor units that are neither a number nor `N.A.`. It also stops when [the historic table](#the-historic-table) is missing or malformed.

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
- **`minorUnits`,** each known code's number of decimals, which the app rounds, splits and shows amounts to:
  - **List One's `CcyMnrUnts`,** when an entry for the code gives a number, such as JPY 0, EUR 2 and KWD 3. Funds have one too, such as CLF 4.
  - **Otherwise the historic table's number,** from [`historic-minor-units.json`](historic-minor-units.json), since List Three gives none. [The historic table](#the-historic-table) says what it holds.
  - **Otherwise the number the file gave the code before,** so a code keeps its decimals when SIX withdraws it, or lists it as `N.A.`.
  - **Otherwise 2.** That covers historic codes no source gives a number, mostly ones withdrawn before 2001, and codes List One gives only as `N.A.`, such as XAU and XXX. Both runtimes the app is tested on gave every `N.A.` code 2 decimals before the file recorded them.

## The historic table

[`historic-minor-units.json`](historic-minor-units.json) holds the minor units ISO gave withdrawn codes. A person edits it by hand, and the generator reads it.

- **Each entry holds a code, its minor units and an https `source`,** and may hold a `note`.
- **List a withdrawn code the file knows whose ISO number isn't 2.**
- **List a code ISO gave 2 only when a runtime or another source gives another number, with a note saying which.** MRO's note says CLDR, which runtimes use, gives 0. ROL's says OpenJDK gives 0.
- **Take the number from archived SIX or ISO XML where an edition lists the code.** The Wayback Machine holds SIX's `list_one.xml` from 2015 and ISO's `table_a1.xml` from 2013. Otherwise take it from ISO's Table A.1 as BSI published it, [archived in 2004](https://web.archive.org/web/20040702015452id_/http://www.bsi-global.com:80/Technical%2BInformation/Publications/_Publications/tig90x.doc).
- **Never take it from CLDR or a runtime's `Intl`.** CLDR's `digits` differ from ISO's.
- **Give a code no ISO source lists 2, when another source gives another number.** Cite that source, and say in a note that no ISO source confirms it, as for BYB, which only OpenJDK lists, as 0.
- **A withdrawn code ISO gives as `N.A.`,** such as XFO and XFU, needs no entry. It gets 2, as a current one does.

The generator refuses a table that isn't that shape, that lists a code twice, or that names a code it doesn't know.

## Changing this document

The owner's decisions behind the generator are on #257: [a fixed list](https://github.com/DetweilerRyan/split/pull/257#issuecomment-7521863177), and [a JSON file](https://github.com/DetweilerRyan/split/pull/257#issuecomment-7525169022). The decision to take decimals from ISO 4217's minor units is on [#258](https://github.com/DetweilerRyan/split/issues/258#issuecomment-7526880502), and the decision to keep a reviewed table for withdrawn codes is on [#273](https://github.com/DetweilerRyan/split/pull/273#issuecomment-7528142598). [`types-and-schemas.meta.md`](../../docs/engineering/types-and-schemas.meta.md#the-first-codecs-on-183) records both, with what was chosen for codes ISO gives no number. The tests beside the script say what it does with each kind of entry.
