import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { generate, knownIn, readListOne, readListThree } from './lists.ts';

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
 * An entry of List One: a code, or none as for Antarctica, a fund or not, and its minor units, or
 * `N.A.` as for gold. A code may have several entries, one for each country that uses it.
 */
const entry = fc.record({
  code: fc.option(code, { nil: undefined }),
  fund: fundMark,
  minorUnits: fc.constantFrom('0', '2', '3', '4', 'N.A.'),
});

type Entry = {
  readonly code: string | undefined;
  readonly fund: { readonly mark: string | undefined; readonly fund: boolean };
  readonly minorUnits: string;
};

/** An entry of List One as SIX writes it. */
function listOneEntry({ code: ccy, fund, minorUnits }: Entry): string {
  if (ccy === undefined) {
    return '<CcyNtry><CtryNm>ANTARCTICA</CtryNm><CcyNm>No universal currency</CcyNm></CcyNtry>';
  }
  const name = `<CcyNm${fund.mark === undefined ? '' : ` IsFund="${fund.mark}"`}>Name</CcyNm>`;
  return `<CcyNtry>\n\t<CtryNm>X</CtryNm>\n\t${name}\n\t<Ccy>${ccy}</Ccy>\n\t<CcyNbr>001</CcyNbr>\n\t<CcyMnrUnts>${minorUnits}</CcyMnrUnts>\n</CcyNtry>`;
}

function listOneXml(entries: readonly Entry[]): string {
  return `<ISO_4217 Pblshd="2026-09-17"><CcyTbl>${entries.map(listOneEntry).join('\n')}</CcyTbl></ISO_4217>`;
}

/** An entry of List Three as SIX writes it. */
function listThreeEntry(ccy: string): string {
  return `<HstrcCcyNtry><CtryNm>X</CtryNm><CcyNm>Old</CcyNm><Ccy>${ccy}</Ccy><WthdrwlDt>2002-03</WthdrwlDt></HstrcCcyNtry>`;
}

function listThreeXml(codes: readonly string[]): string {
  return `<ISO_4217 Pblshd="2026-01-01"><HstrcCcyTbl>${codes.map(listThreeEntry).join('')}</HstrcCcyTbl></ISO_4217>`;
}

/** What the generator reads: List One's entries, List Three's codes, and the codes known before. */
type Lists = {
  readonly one: readonly Entry[];
  readonly three: readonly string[];
  readonly previous: readonly string[];
};

/** List One's entries, with at least one code, and List Three's codes, with at least one. */
const lists: fc.Arbitrary<Lists> = fc.record({
  one: fc
    .tuple(code, entry, fc.array(entry, { maxLength: 20 }))
    .map(([first, rest, entries]) => [{ ...rest, code: first }, ...entries]),
  three: fc.array(code, { minLength: 1, maxLength: 20 }),
  previous: fc.array(code, { maxLength: 20 }),
});

/** The codes the generated module offers. */
function offeredIn(text: string): readonly string[] {
  const array = /OFFERED_CURRENCIES[^=]*=\s*\[([^\]]*)\]/.exec(text)?.[1] ?? '';
  return [...array.matchAll(/'([A-Z]{3})'/g)].map((match) => match[1] ?? '');
}

function generated({ one, three, previous }: Lists) {
  return generate(readListOne(listOneXml(one)), readListThree(listThreeXml(three)), previous);
}

describe('generate', () => {
  it('knows every code either list holds or an earlier run knew, and no other, sorted', () => {
    fc.assert(
      fc.property(lists, (input) => {
        const every = [
          ...input.one.flatMap(({ code: ccy }) => ccy ?? []),
          ...input.three,
          ...input.previous,
        ];
        expect(knownIn(generated(input).text)).toStrictEqual([...new Set(every)].sort());
      }),
    );
  });

  it('offers each code with an entry that is no fund and has minor units, sorted', () => {
    fc.assert(
      fc.property(lists, (input) => {
        const offered = input.one.flatMap(({ code: ccy, fund, minorUnits }) =>
          ccy !== undefined && !fund.fund && minorUnits !== 'N.A.' ? [ccy] : [],
        );
        expect(offeredIn(generated(input).text)).toStrictEqual([...new Set(offered)].sort());
      }),
    );
  });

  it('writes the same module again from the module it wrote', () => {
    fc.assert(
      fc.property(lists, (input) => {
        const first = generated(input);
        const again = generated({ ...input, previous: knownIn(first.text) });
        expect([again.text, again.added]).toStrictEqual([first.text, []]);
      }),
    );
  });
});
