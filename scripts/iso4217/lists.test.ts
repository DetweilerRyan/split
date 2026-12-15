import { describe, expect, it } from 'vitest';

import {
  type Previous,
  generate,
  previousIn,
  readHistoric,
  readListOne,
  readListThree,
} from './lists.ts';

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
        { code: 'CLF', offered: false, minorUnits: 4 },
        { code: 'EUR', offered: true, minorUnits: 2 },
        { code: 'XAU', offered: false, minorUnits: undefined },
        { code: 'JPY', offered: true, minorUnits: 0 },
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
    expect(readListOne(xml).codes[0]).toStrictEqual({ code: 'CLF', offered: false, minorUnits: 4 });
  });

  it.each(['false', 'FALSCH'])('reads IsFund="%s" as no fund', (value) => {
    const xml = LIST_ONE.replace('<CcyNm IsFund="true">', `<CcyNm IsFund="${value}">`);
    expect(readListOne(xml).codes[0]).toStrictEqual({ code: 'CLF', offered: true, minorUnits: 4 });
  });

  it('refuses an IsFund value that is neither true nor false', () => {
    const xml = LIST_ONE.replace('<CcyNm IsFund="true">', '<CcyNm IsFund="ja">');
    expect(() => readListOne(xml)).toThrow(
      new Error(
        `List One marks "CLF" IsFund="ja", which is neither true nor false. Check SIX's list, then teach isFund in scripts/iso4217/lists.ts the new value.`,
      ),
    );
  });

  it('offers a code when any of its entries is no fund and has minor units', () => {
    const xml = LIST_ONE.replace(
      '<Ccy>XAU</Ccy>\n\t\t\t<CcyNbr>959</CcyNbr>',
      '<Ccy>CLF</Ccy>\n\t\t\t<CcyNbr>959</CcyNbr>',
    )
      .replace('<CcyNm>Gold</CcyNm>', '<CcyNm>Peso</CcyNm>')
      .replace('<CcyMnrUnts>N.A.</CcyMnrUnts>', '<CcyMnrUnts>4</CcyMnrUnts>');
    expect(readListOne(xml).codes).toStrictEqual([
      { code: 'CLF', offered: true, minorUnits: 4 },
      { code: 'EUR', offered: true, minorUnits: 2 },
      { code: 'JPY', offered: true, minorUnits: 0 },
    ]);
  });

  it('offers a code whose first entry has no minor unit, when a later one has', () => {
    const xml = LIST_ONE.replace('<Ccy>XAU</Ccy>', '<Ccy>JPY</Ccy>');
    expect(readListOne(xml).codes).toStrictEqual([
      { code: 'CLF', offered: false, minorUnits: 4 },
      { code: 'EUR', offered: true, minorUnits: 2 },
      { code: 'JPY', offered: true, minorUnits: 0 },
    ]);
  });

  it('reads a fund marked after another attribute, and minor units of two digits', () => {
    const xml = LIST_ONE.replace('<CcyNm IsFund="true">', '<CcyNm lang="es" IsFund="true">')
      .replace('<CcyMnrUnts>0</CcyMnrUnts>', '<CcyMnrUnts>10</CcyMnrUnts>')
      .replace(' Pblshd=', '\n  Pblshd=');
    expect(readListOne(xml)).toStrictEqual({
      published: '2026-09-17',
      codes: [
        { code: 'CLF', offered: false, minorUnits: 4 },
        { code: 'EUR', offered: true, minorUnits: 2 },
        { code: 'XAU', offered: false, minorUnits: undefined },
        { code: 'JPY', offered: true, minorUnits: 10 },
      ],
    });
  });

  it('reads an entry with no minor units element as having no minor unit', () => {
    const xml = LIST_ONE.replace('<CcyMnrUnts>0</CcyMnrUnts>', '');
    expect(readListOne(xml).codes[3]).toStrictEqual({
      code: 'JPY',
      offered: false,
      minorUnits: undefined,
    });
  });

  it('refuses minor units that are neither a number nor N.A.', () => {
    const xml = LIST_ONE.replace('<CcyMnrUnts>N.A.</CcyMnrUnts>', '<CcyMnrUnts>n/a</CcyMnrUnts>');
    expect(() => readListOne(xml)).toThrow(
      new Error(
        `List One gives "XAU" the minor units "n/a", which is neither a number nor N.A. Check SIX's list, then teach entryMinorUnits in scripts/iso4217/lists.ts the new value.`,
      ),
    );
  });

  it('refuses a code whose entries give it different minor units', () => {
    const xml = LIST_ONE.replace(
      '<CtryNm>FRANCE</CtryNm>\n\t\t\t<CcyNm>Euro</CcyNm>\n\t\t\t<Ccy>EUR</Ccy>\n\t\t\t<CcyNbr>978</CcyNbr>\n\t\t\t<CcyMnrUnts>2</CcyMnrUnts>',
      '<CtryNm>FRANCE</CtryNm>\n\t\t\t<CcyNm>Euro</CcyNm>\n\t\t\t<Ccy>EUR</Ccy>\n\t\t\t<CcyNbr>978</CcyNbr>\n\t\t\t<CcyMnrUnts>3</CcyMnrUnts>',
    );
    expect(() => readListOne(xml)).toThrow(
      new Error(
        `List One gives "EUR" different minor units in different entries: "2" and "3". Check SIX's list, then decide which the app uses.`,
      ),
    );
  });

  it("doesn't count an entry with N.A. as differing from one with a number", () => {
    const xml = LIST_ONE.replace('<Ccy>XAU</Ccy>', '<Ccy>EUR</Ccy>');
    expect(readListOne(xml).codes[1]).toStrictEqual({ code: 'EUR', offered: true, minorUnits: 2 });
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

/** What an earlier run knew, with no minor units, as a file written before they were recorded. */
function knew(known: readonly string[]): Previous {
  return { known, minorUnits: {} };
}

describe('generate', () => {
  const one = readListOne(LIST_ONE);
  const three = readListThree(LIST_THREE);

  it('writes the offered codes, the known codes and their minor units, sorted, with the days the lists were published', () => {
    expect(generate(one, three, {}, knew([])).text).toBe(`{
  "$comment": "Generated by scripts/iso4217/iso4217.ts from SIX's ISO 4217 lists. Don't edit it by hand: scripts/iso4217/README.md says how to generate it again.",
  "listOnePublished": "2026-09-17",
  "listThreePublished": "2026-01-01",
  "offered": [
    "EUR",
    "JPY"
  ],
  "known": [
    "BGN",
    "CLF",
    "DEM",
    "EUR",
    "JPY",
    "XAU"
  ],
  "minorUnits": {
    "BGN": 2,
    "CLF": 4,
    "DEM": 2,
    "EUR": 2,
    "JPY": 0,
    "XAU": 2
  }
}
`);
  });

  it('keeps a code an earlier run knew that neither list holds, and says which it added', () => {
    const generated = generate(one, three, {}, knew(['EUR', 'HRK', 'JPY']));
    expect(previousIn(generated.text).known).toStrictEqual([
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
        { code: 'JPY', offered: true, minorUnits: 0 },
        { code: 'EUR', offered: true, minorUnits: 2 },
      ],
    };
    expect(generate(listOne, three, {}, knew([])).text).toContain(
      '"offered": [\n    "EUR",\n    "JPY"\n  ],',
    );
  });

  it('lists the codes it kept in alphabetical order, whatever order it knew them in', () => {
    expect(generate(one, three, {}, knew(['ZWD', 'HRK'])).kept).toStrictEqual(['HRK', 'ZWD']);
  });

  it('keeps the minor units an earlier run gave a code List One gives no number', () => {
    const previous = {
      known: ['BGN', 'HRK', 'XAU'],
      minorUnits: { BGN: 2, HRK: 3, XAU: 0 },
    };
    const generated = generate(one, three, {}, previous);
    expect(previousIn(generated.text).minorUnits).toStrictEqual({
      BGN: 2,
      CLF: 4,
      DEM: 2,
      EUR: 2,
      HRK: 3,
      JPY: 0,
      XAU: 0,
    });
    expect(generated.changed).toStrictEqual([]);
  });

  it("takes List One's minor units over an earlier run's, and says which changed", () => {
    const previous = { known: ['EUR', 'JPY'], minorUnits: { EUR: 2, JPY: 2 } };
    const generated = generate(one, three, {}, previous);
    expect(previousIn(generated.text).minorUnits).toMatchObject({ EUR: 2, JPY: 0 });
    expect(generated.changed).toStrictEqual([{ code: 'JPY', from: 2, to: 0 }]);
  });

  it("gives a withdrawn code the historic table's minor units, rather than 2", () => {
    const generated = generate(one, three, { DEM: 0 }, knew([]));
    expect(previousIn(generated.text).minorUnits).toMatchObject({ BGN: 2, DEM: 0 });
  });

  it("takes the historic table's minor units over an earlier run's, and says which changed", () => {
    const previous = { known: ['BGN', 'DEM'], minorUnits: { BGN: 2, DEM: 2 } };
    const generated = generate(one, three, { BGN: 2, DEM: 0 }, previous);
    expect(previousIn(generated.text).minorUnits).toMatchObject({ BGN: 2, DEM: 0 });
    expect(generated.changed).toStrictEqual([{ code: 'DEM', from: 2, to: 0 }]);
  });

  it("takes List One's minor units over the historic table's", () => {
    const generated = generate(one, three, { JPY: 2 }, knew([]));
    expect(previousIn(generated.text).minorUnits).toMatchObject({ JPY: 0 });
  });

  it('gives a code the table names that only an earlier run knew its minor units', () => {
    const generated = generate(one, three, { HRK: 3 }, knew(['HRK']));
    expect(previousIn(generated.text).minorUnits).toMatchObject({ HRK: 3 });
  });

  it("refuses a historic table naming codes it doesn't know", () => {
    expect(() => generate(one, three, { DEM: 0, ZZZ: 0, QQQ: 3 }, knew([]))).toThrow(
      new Error(
        'scripts/iso4217/historic-minor-units.json gives minor units to "ZZZ", "QQQ", which neither list nor the current file knows. Check the code.',
      ),
    );
  });
});

/** A historic table, written as the committed one is, holding `entries`. */
function table(entries: readonly unknown[]): string {
  return JSON.stringify({ $comment: 'Withdrawn codes.', codes: entries });
}

describe('readHistoric', () => {
  it('reads each code with its minor units, leaving its source and note aside', () => {
    const text = table([
      { code: 'ITL', minorUnits: 0, source: 'https://example.com/a1.xml' },
      { code: 'ROL', minorUnits: 2, source: 'https://example.com/bsi', note: 'Sources disagree.' },
    ]);
    expect(readHistoric(text)).toStrictEqual({ ITL: 0, ROL: 2 });
  });

  it('refuses a code listed twice', () => {
    const entry = { code: 'ITL', minorUnits: 0, source: 'https://example.com/a1.xml' };
    expect(() => readHistoric(table([entry, { ...entry, code: 'ESP' }, entry]))).toThrow(
      new Error(
        'scripts/iso4217/historic-minor-units.json lists "ITL" more than once. Keep one entry each.',
      ),
    );
  });

  it.each([
    ['is no JSON', 'ITL: 0'],
    ['has no codes array', JSON.stringify({ $comment: 'x' })],
    ['has no comment', JSON.stringify({ codes: [] })],
    ['gives a code no source', table([{ code: 'ITL', minorUnits: 0 }])],
    [
      'gives a source that is not https',
      table([{ code: 'ITL', minorUnits: 0, source: 'http://example.com/a1.xml' }]),
    ],
    [
      'gives minor units that are no whole number',
      table([{ code: 'ITL', minorUnits: 0.5, source: 'https://example.com' }]),
    ],
    [
      'gives negative minor units',
      table([{ code: 'ITL', minorUnits: -1, source: 'https://example.com' }]),
    ],
    [
      'holds a code that is not three upper-case letters',
      table([{ code: 'itl', minorUnits: 0, source: 'https://example.com' }]),
    ],
  ])('refuses a table that %s', (_case, text) => {
    expect(() => readHistoric(text)).toThrow(
      new Error(
        'scripts/iso4217/historic-minor-units.json isn\'t a "codes" array of entries, each with a three-letter "code", whole "minorUnits" and an https "source". Fix it, then run this again.',
      ),
    );
  });
});

describe('previousIn', () => {
  it('reads no codes when there is no file yet', () => {
    expect(previousIn(undefined)).toStrictEqual({ known: [], minorUnits: {} });
  });

  it('reads the known codes and their minor units, whatever else the file holds', () => {
    expect(
      previousIn(
        '{"offered": ["EUR"], "known": ["DEM", "EUR"], "minorUnits": {"DEM": 2, "EUR": 2}}',
      ),
    ).toStrictEqual({ known: ['DEM', 'EUR'], minorUnits: { DEM: 2, EUR: 2 } });
  });

  it('reads no minor units from a file written before they were recorded', () => {
    expect(previousIn('{"offered": ["EUR"], "known": ["DEM", "EUR"]}')).toStrictEqual({
      known: ['DEM', 'EUR'],
      minorUnits: {},
    });
  });

  it.each([
    ['is no JSON', "export const KNOWN_CURRENCIES = ['DEM'];\n"],
    ['has no known array', '{"offered": ["EUR"]}'],
    ['holds a known code that is not three upper-case letters', '{"known": ["DEM", "eur"]}'],
    [
      'gives a code minor units that are no whole number',
      '{"known": ["EUR"], "minorUnits": {"EUR": 2.5}}',
    ],
    ['gives a code negative minor units', '{"known": ["EUR"], "minorUnits": {"EUR": -1}}'],
    [
      'gives minor units to a code that is not three upper-case letters',
      '{"known": ["EUR"], "minorUnits": {"eur": 2}}',
    ],
  ])('refuses a file that %s, rather than forgetting what it knows', (_case, file) => {
    expect(() => previousIn(file)).toThrow(
      new Error(
        'The current file has no "known" array of codes, or gives a code minor units that aren\'t a whole number, so what it knows can\'t be kept. Restore it from git, then run this again.',
      ),
    );
  });
});
