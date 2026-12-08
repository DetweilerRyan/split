import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { type Previous, generate, previousIn, readListOne, readListThree } from './lists.ts';

/**
 * Three upper-case letters, the shape of every code SIX lists: mostly from a small pool, so a code
 * often has several entries, as EUR has one for each country that uses it.
 */
const code = fc.oneof(
  fc.constantFrom('AAA', 'BBB', 'CCC', 'DDD'),
  fc.string({ unit: fc.constantFrom(...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'), minLength: 3, maxLength: 3 }),
);

/**
 * How an entry marks a fund, not at all or with `IsFund` as SIX spells it, and whether that makes
 * the currency a fund.
 */
const fundMark = fc.constantFrom(
  { mark: undefined, fund: false },
  { mark: 'true', fund: true },
  { mark: 'WAHR', fund: true },
  { mark: 'True', fund: true },
  { mark: 'false', fund: false },
  { mark: 'FALSCH', fund: false },
);

/**
 * How an entry gives its minor units: as its code's number, as `N.A.` for gold, or with no
 * element at all.
 */
const minorUnitsForm = fc.constantFrom('number', 'N.A.', 'missing');

/**
 * An entry of List One: a code, or none as for Antarctica, a fund or not, and how it gives its
 * minor units. A code may have several entries, one for each country that uses it.
 */
const entry = fc.record({
  code: fc.option(code, { nil: undefined }),
  fund: fundMark,
  minorUnits: minorUnitsForm,
});

type Entry = {
  readonly code: string | undefined;
  readonly fund: { readonly mark: string | undefined; readonly fund: boolean };
  readonly minorUnits: 'number' | 'N.A.' | 'missing';
};

/** The number of minor units a code's numbered entries give it: the same for every entry. */
type UnitsOf = (code: string) => number;

/** An entry of List One as SIX writes it. */
function listOneEntry({ code: ccy, fund, minorUnits }: Entry, unitsOf: UnitsOf): string {
  if (ccy === undefined) {
    return '<CcyNtry><CtryNm>ANTARCTICA</CtryNm><CcyNm>No universal currency</CcyNm></CcyNtry>';
  }
  const name = `<CcyNm${fund.mark === undefined ? '' : ` IsFund="${fund.mark}"`}>Name</CcyNm>`;
  const units = {
    number: `\n\t<CcyMnrUnts>${unitsOf(ccy)}</CcyMnrUnts>`,
    'N.A.': '\n\t<CcyMnrUnts>N.A.</CcyMnrUnts>',
    missing: '',
  }[minorUnits];
  return `<CcyNtry>\n\t<CtryNm>X</CtryNm>\n\t${name}\n\t<Ccy>${ccy}</Ccy>\n\t<CcyNbr>001</CcyNbr>${units}\n</CcyNtry>`;
}

function listOneXml(entries: readonly Entry[], unitsOf: UnitsOf): string {
  const written = entries.map((one) => listOneEntry(one, unitsOf));
  return `<ISO_4217 Pblshd="2026-09-17"><CcyTbl>${written.join('\n')}</CcyTbl></ISO_4217>`;
}

/** An entry of List Three as SIX writes it, with no minor units. */
function listThreeEntry(ccy: string): string {
  return `<HstrcCcyNtry><CtryNm>X</CtryNm><CcyNm>Old</CcyNm><Ccy>${ccy}</Ccy><WthdrwlDt>2002-03</WthdrwlDt></HstrcCcyNtry>`;
}

function listThreeXml(codes: readonly string[]): string {
  return `<ISO_4217 Pblshd="2026-01-01"><HstrcCcyTbl>${codes.map(listThreeEntry).join('')}</HstrcCcyTbl></ISO_4217>`;
}

/**
 * What the generator reads: List One's entries, with the minor units each code's numbered entries
 * give it, List Three's codes, and what an earlier run knew: its codes, some with minor units.
 */
type Lists = {
  readonly one: readonly Entry[];
  readonly unitsOf: UnitsOf;
  readonly three: readonly string[];
  readonly previous: Previous;
};

/** Minor units as SIX gives them: mostly 0, 2 or 3, rarely 4, as for CLF. */
const units = fc.constantFrom(0, 2, 3, 4);

/** What an earlier run knew: its codes, each with minor units or none, as before they were recorded. */
const previous: fc.Arbitrary<Previous> = fc
  .array(fc.tuple(code, fc.option(units, { nil: undefined })), { maxLength: 20 })
  .map((codes) => ({
    known: codes.map(([known]) => known),
    minorUnits: Object.fromEntries(
      codes.flatMap(([known, minor]) => (minor === undefined ? [] : [[known, minor]])),
    ),
  }));

/** List One's entries, with at least one code, and List Three's codes, with at least one. */
const lists: fc.Arbitrary<Lists> = fc.record({
  one: fc
    .tuple(code, entry, fc.array(entry, { maxLength: 20 }))
    .map(([first, rest, entries]) => [{ ...rest, code: first }, ...entries]),
  unitsOf: fc.func(units),
  three: fc.array(code, { minLength: 1, maxLength: 20 }),
  previous,
});

/** The codes the generated file offers, and the minor units it gives each code it knows. */
function writtenIn(text: string) {
  return z
    .object({ offered: z.array(z.string()), minorUnits: z.record(z.string(), z.number()) })
    .parse(JSON.parse(text));
}

function generated({ one, unitsOf, three, previous: before }: Lists) {
  return generate(
    readListOne(listOneXml(one, unitsOf)),
    readListThree(listThreeXml(three)),
    before,
  );
}

/** The codes `input` knows, in List One, List Three or an earlier run, sorted. */
function knownCodes(input: Lists): readonly string[] {
  const every = [
    ...input.one.flatMap(({ code: ccy }) => ccy ?? []),
    ...input.three,
    ...input.previous.known,
  ];
  return [...new Set(every)].sort();
}

/**
 * The minor units the file should give `ccy`: its number, when an entry in List One gives one;
 * otherwise the earlier run's; otherwise 2.
 */
function expectedUnits(input: Lists, ccy: string): number {
  const numbered = input.one.some(
    ({ code: own, minorUnits }) => own === ccy && minorUnits === 'number',
  );
  if (numbered) return input.unitsOf(ccy);
  return input.previous.minorUnits[ccy] ?? 2;
}

describe('generate', () => {
  it('knows every code either list holds or an earlier run knew, and no other, sorted', () => {
    fc.assert(
      fc.property(lists, (input) => {
        expect(previousIn(generated(input).text).known).toStrictEqual(knownCodes(input));
      }),
    );
  });

  it('offers each code with an entry that is no fund and has minor units, sorted', () => {
    fc.assert(
      fc.property(lists, (input) => {
        const offered = input.one.flatMap(({ code: ccy, fund, minorUnits }) =>
          ccy !== undefined && !fund.fund && minorUnits === 'number' ? [ccy] : [],
        );
        expect(writtenIn(generated(input).text).offered).toStrictEqual(
          [...new Set(offered)].sort(),
        );
      }),
    );
  });

  it("gives each known code List One's minor units, else the earlier run's, else 2", () => {
    fc.assert(
      fc.property(lists, (input) => {
        const expected = knownCodes(input).map((ccy) => [ccy, expectedUnits(input, ccy)]);
        expect(Object.entries(writtenIn(generated(input).text).minorUnits)).toStrictEqual(expected);
      }),
    );
  });

  it('says which codes the earlier run gave other minor units, and no other', () => {
    fc.assert(
      fc.property(lists, (input) => {
        const changed = knownCodes(input).flatMap((ccy) => {
          const from = input.previous.minorUnits[ccy];
          const to = expectedUnits(input, ccy);
          return from === undefined || from === to ? [] : [{ code: ccy, from, to }];
        });
        expect(generated(input).changed).toStrictEqual(changed);
      }),
    );
  });

  it('writes the same file again from the file it wrote', () => {
    fc.assert(
      fc.property(lists, (input) => {
        const first = generated(input);
        const again = generated({ ...input, previous: previousIn(first.text) });
        expect([again.text, again.added, again.changed]).toStrictEqual([first.text, [], []]);
      }),
    );
  });
});

describe('readListOne', () => {
  it('refuses a code whose entries give it two numbers of minor units, wherever they are', () => {
    fc.assert(
      fc.property(lists, fc.nat(), ({ one, unitsOf }, at) => {
        const [first] = one;
        const ccy = first?.code ?? 'AAA';
        const other = (unitsOf(ccy) + 1) % 5;
        const clash = `<CcyNtry><CtryNm>Y</CtryNm><CcyNm>Name</CcyNm><Ccy>${ccy}</Ccy><CcyMnrUnts>${other}</CcyMnrUnts></CcyNtry>`;
        const numbered: Entry = {
          code: ccy,
          fund: { mark: undefined, fund: false },
          minorUnits: 'number',
        };
        const entries = [numbered, ...one].map((own) => listOneEntry(own, unitsOf));
        const index = at % (entries.length + 1);
        const xml = `<ISO_4217 Pblshd="2026-09-17"><CcyTbl>${[...entries.slice(0, index), clash, ...entries.slice(index)].join('\n')}</CcyTbl></ISO_4217>`;
        const pair = index === 0 ? [other, unitsOf(ccy)] : [unitsOf(ccy), other];
        expect(() => readListOne(xml)).toThrow(
          new Error(
            `List One gives ${ccy} different minor units in different entries: ${pair.join(' and ')}. Check SIX's list, then decide which the app uses.`,
          ),
        );
      }),
    );
  });
});
