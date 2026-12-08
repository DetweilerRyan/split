import { describe, expect, it } from 'vitest';
import { generate, knownIn, readListOne, readListThree } from './lists.ts';

/** List One as SIX writes it, trimmed to the entries each test needs. */
const LIST_ONE = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<ISO_4217 Pblshd="2026-09-17">
	<CcyTbl>
		<CcyNtry>
			<CtryNm>ANTARCTICA</CtryNm>
			<CcyNm>No universal currency</CcyNm>
		</CcyNtry>
		<CcyNtry>
			<CtryNm>CHILE</CtryNm>
			<CcyNm IsFund="true">Unidad de Fomento</CcyNm>
			<Ccy>CLF</Ccy>
			<CcyNbr>990</CcyNbr>
			<CcyMnrUnts>4</CcyMnrUnts>
		</CcyNtry>
		<CcyNtry>
			<CtryNm>GERMANY</CtryNm>
			<CcyNm>Euro</CcyNm>
			<Ccy>EUR</Ccy>
			<CcyNbr>978</CcyNbr>
			<CcyMnrUnts>2</CcyMnrUnts>
		</CcyNtry>
		<CcyNtry>
			<CtryNm>ZZ08_Gold</CtryNm>
			<CcyNm>Gold</CcyNm>
			<Ccy>XAU</Ccy>
			<CcyNbr>959</CcyNbr>
			<CcyMnrUnts>N.A.</CcyMnrUnts>
		</CcyNtry>
		<CcyNtry>
			<CtryNm>FRANCE</CtryNm>
			<CcyNm>Euro</CcyNm>
			<Ccy>EUR</Ccy>
			<CcyNbr>978</CcyNbr>
			<CcyMnrUnts>2</CcyMnrUnts>
		</CcyNtry>
		<CcyNtry>
			<CtryNm>JAPAN</CtryNm>
			<CcyNm>Yen</CcyNm>
			<Ccy>JPY</Ccy>
			<CcyNbr>392</CcyNbr>
			<CcyMnrUnts>0</CcyMnrUnts>
		</CcyNtry>
	</CcyTbl>
</ISO_4217>
`;

/** List Three as SIX writes it, trimmed likewise. */
const LIST_THREE = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<ISO_4217 Pblshd="2026-01-01">
	<HstrcCcyTbl>
		<HstrcCcyNtry>
			<CtryNm>BULGARIA</CtryNm>
			<CcyNm>Bulgarian Lev</CcyNm>
			<Ccy>BGN</Ccy>
			<CcyNbr>975</CcyNbr>
			<WthdrwlDt>2026-01</WthdrwlDt>
		</HstrcCcyNtry>
		<HstrcCcyNtry>
			<CtryNm>GERMANY</CtryNm>
			<CcyNm>Deutsche Mark</CcyNm>
			<Ccy>DEM</Ccy>
			<CcyNbr>276</CcyNbr>
			<WthdrwlDt>2002-03</WthdrwlDt>
		</HstrcCcyNtry>
		<HstrcCcyNtry>
			<CtryNm>SAINT-BARTHÉLEMY</CtryNm>
			<CcyNm>Deutsche Mark</CcyNm>
			<Ccy>DEM</Ccy>
			<CcyNbr>276</CcyNbr>
			<WthdrwlDt>2002-03</WthdrwlDt>
		</HstrcCcyNtry>
	</HstrcCcyTbl>
</ISO_4217>
`;

describe('readListOne', () => {
  it('reads each code once, offering those that are no fund and have minor units', () => {
    expect(readListOne(LIST_ONE)).toStrictEqual({
      published: '2026-09-17',
      codes: [
        { code: 'CLF', offered: false },
        { code: 'EUR', offered: true },
        { code: 'XAU', offered: false },
        { code: 'JPY', offered: true },
      ],
    });
  });

  it('refuses a page with no entries, such as an error page', () => {
    expect(() => readListOne('<html>Not found</html>')).toThrow(
      new Error('List One has no <CcyNtry> entries.'),
    );
  });

  it('refuses a list with no publication date', () => {
    expect(() => readListOne(LIST_ONE.replace(' Pblshd="2026-09-17"', ''))).toThrow(
      new Error(
        `List One has no <ISO_4217 Pblshd="YYYY-MM-DD">. Check it's SIX's XML, not an error page.`,
      ),
    );
  });

  it("refuses a code that isn't three upper-case letters", () => {
    expect(() => readListOne(LIST_ONE.replace('<Ccy>JPY</Ccy>', '<Ccy>JP1</Ccy>'))).toThrow(
      new Error(`List One holds the code "JP1", which isn't three letters.`),
    );
  });

  it('reads IsFund="WAHR", as SIX writes it in List Three, as a fund', () => {
    const xml = LIST_ONE.replace('<CcyNm IsFund="true">', '<CcyNm IsFund="WAHR">');
    expect(readListOne(xml).codes[0]).toStrictEqual({ code: 'CLF', offered: false });
  });

  it.each(['false', 'FALSCH'])('reads IsFund="%s" as no fund', (value) => {
    const xml = LIST_ONE.replace('<CcyNm IsFund="true">', `<CcyNm IsFund="${value}">`);
    expect(readListOne(xml).codes[0]).toStrictEqual({ code: 'CLF', offered: true });
  });

  it('refuses an IsFund value that is neither true nor false', () => {
    const xml = LIST_ONE.replace('<CcyNm IsFund="true">', '<CcyNm IsFund="ja">');
    expect(() => readListOne(xml)).toThrow(
      new Error(
        `List One marks CLF IsFund="ja", which is neither true nor false. Check SIX's list, then teach isFund in scripts/iso4217/lists.ts the new value.`,
      ),
    );
  });

  it('offers a code when any of its entries is no fund and has minor units', () => {
    const xml = LIST_ONE.replace(
      '<Ccy>XAU</Ccy>\n\t\t\t<CcyNbr>959</CcyNbr>',
      '<Ccy>CLF</Ccy>\n\t\t\t<CcyNbr>959</CcyNbr>',
    )
      .replace('<CcyNm>Gold</CcyNm>', '<CcyNm>Peso</CcyNm>')
      .replace('<CcyMnrUnts>N.A.</CcyMnrUnts>', '<CcyMnrUnts>2</CcyMnrUnts>');
    expect(readListOne(xml).codes).toStrictEqual([
      { code: 'CLF', offered: true },
      { code: 'EUR', offered: true },
      { code: 'JPY', offered: true },
    ]);
  });

  it('offers a code whose first entry has no minor unit, when a later one has', () => {
    const xml = LIST_ONE.replace('<Ccy>XAU</Ccy>', '<Ccy>JPY</Ccy>');
    expect(readListOne(xml).codes).toStrictEqual([
      { code: 'CLF', offered: false },
      { code: 'EUR', offered: true },
      { code: 'JPY', offered: true },
    ]);
  });

  it('reads a fund marked after another attribute, and minor units of two digits', () => {
    const xml = LIST_ONE.replace('<CcyNm IsFund="true">', '<CcyNm lang="es" IsFund="true">')
      .replace('<CcyMnrUnts>0</CcyMnrUnts>', '<CcyMnrUnts>10</CcyMnrUnts>')
      .replace(' Pblshd=', '\n  Pblshd=');
    expect(readListOne(xml)).toStrictEqual({
      published: '2026-09-17',
      codes: [
        { code: 'CLF', offered: false },
        { code: 'EUR', offered: true },
        { code: 'XAU', offered: false },
        { code: 'JPY', offered: true },
      ],
    });
  });
});

describe('readListThree', () => {
  it('reads each historic code once', () => {
    expect(readListThree(LIST_THREE)).toStrictEqual({
      published: '2026-01-01',
      codes: ['BGN', 'DEM'],
    });
  });

  it('refuses a page with no entries', () => {
    expect(() => readListThree(LIST_ONE)).toThrow(
      new Error('List Three has no <HstrcCcyNtry> entries.'),
    );
  });

  it('skips an entry with no code', () => {
    const xml = LIST_THREE.replace('<Ccy>BGN</Ccy>', '');
    expect(readListThree(xml).codes).toStrictEqual(['DEM']);
  });

  it('names List Three when it has no publication date', () => {
    expect(() => readListThree(LIST_THREE.replace(' Pblshd="2026-01-01"', ''))).toThrow(
      new Error(
        `List Three has no <ISO_4217 Pblshd="YYYY-MM-DD">. Check it's SIX's XML, not an error page.`,
      ),
    );
  });

  it("names List Three when it holds a code that isn't three upper-case letters", () => {
    expect(() => readListThree(LIST_THREE.replace('<Ccy>BGN</Ccy>', '<Ccy>bgn</Ccy>'))).toThrow(
      new Error(`List Three holds the code "bgn", which isn't three letters.`),
    );
  });
});

describe('generate', () => {
  const one = readListOne(LIST_ONE);
  const three = readListThree(LIST_THREE);

  it('writes the offered codes and the known codes, sorted, with the days the lists were published', () => {
    expect(generate(one, three, []).text)
      .toBe(`// Generated by scripts/iso4217/iso4217.ts from SIX's ISO 4217 lists: List One published
// 2026-09-17, and List Three published 2026-01-01. Don't edit it by hand.
// scripts/iso4217/README.md says how to generate it again.

/**
 * The currencies a receipt can be in, for a person to choose from: List One's codes, leaving out
 * funds and the units with no minor unit, such as gold, the SDR and the testing code.
 */
export const OFFERED_CURRENCIES: readonly string[] = [
  'EUR',
  'JPY',
];

/**
 * Every code that decodes: List One's, List Three's, and any an earlier run listed. A room may
 * hold a code after SIX withdraws it, so no code ever leaves this list.
 */
export const KNOWN_CURRENCIES: readonly string[] = [
  'BGN',
  'CLF',
  'DEM',
  'EUR',
  'JPY',
  'XAU',
];
`);
  });

  it('keeps a code an earlier run knew that neither list holds, and says which it added', () => {
    const generated = generate(one, three, ['EUR', 'HRK', 'JPY']);
    expect(knownIn(generated.text)).toStrictEqual([
      'BGN',
      'CLF',
      'DEM',
      'EUR',
      'HRK',
      'JPY',
      'XAU',
    ]);
    expect([generated.kept, generated.added]).toStrictEqual([
      ['HRK'],
      ['BGN', 'CLF', 'DEM', 'XAU'],
    ]);
  });

  it('offers codes in alphabetical order, whatever order List One holds them in', () => {
    const listOne = {
      published: '2026-09-17',
      codes: [
        { code: 'JPY', offered: true },
        { code: 'EUR', offered: true },
      ],
    };
    expect(generate(listOne, three, []).text).toContain(
      "OFFERED_CURRENCIES: readonly string[] = [\n  'EUR',\n  'JPY',\n];",
    );
  });

  it('lists the codes it kept in alphabetical order, whatever order it knew them in', () => {
    expect(generate(one, three, ['ZWD', 'HRK']).kept).toStrictEqual(['HRK', 'ZWD']);
  });
});

describe('knownIn', () => {
  it('reads no codes when there is no module yet', () => {
    expect(knownIn(undefined)).toStrictEqual([]);
  });

  it('reads the known codes whatever spacing comes before the array', () => {
    expect(
      knownIn("export const KNOWN_CURRENCIES: readonly string[] =\n  ['DEM', 'EUR'];\n"),
    ).toStrictEqual(['DEM', 'EUR']);
  });

  it('refuses a module with no KNOWN_CURRENCIES array, rather than forgetting its codes', () => {
    expect(() => knownIn('export const OTHER = [];\n')).toThrow(
      new Error(
        "The current module has no KNOWN_CURRENCIES array, so the codes it knows can't be kept. Restore it from git, then run this again.",
      ),
    );
  });
});
