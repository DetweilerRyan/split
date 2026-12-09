import fc from 'fast-check';
import { RuleTester } from 'oxlint/plugins-dev';
import { describe, it } from 'vitest';
import { noDefaultLocale, noDefaultTimeZone } from './intl.ts';

// Random files from a small grammar that knows what it writes: for each line, whether it leaves the
// runtime's default locale or time zone in place. A line calls an Intl format, reached by name, by a
// string or through a global object, or a toLocale* method or localeCompare. Its locale and its
// options take each form the rules decide on, or one they can't see into. Look-alikes call another
// object's format, or a method of another name. The code is only parsed.

// RuleTester reports through the test runner it's given. Run its cases in place, so a failing
// case throws inside the property and fast-check can shrink it.
function inPlace(_text: string, fn: () => void) {
  fn();
}
RuleTester.describe = inPlace;
RuleTester.it = inPlace;
const tester = new RuleTester({ languageOptions: { parserOptions: { lang: 'ts' } } });

/** Whether a line reads the default locale, the default time zone, both or neither. */
type Verdict = { readonly locale: boolean; readonly zone: boolean };

/** A line of code and its verdict. */
type Line = { readonly code: string; readonly verdict: Verdict };

/** A locale argument: whether it leaves the default, and its text, or none at all. */
type Locale = { readonly text: string | null; readonly isDefault: boolean };

/** Every way to write a locale, or to leave the default in place. */
const locale = fc.constantFrom<Locale>(
  { text: null, isDefault: true },
  { text: 'undefined', isDefault: true },
  { text: 'void 0', isDefault: true },
  { text: '[]', isDefault: true },
  { text: 'locale', isDefault: false },
  { text: "'en-US'", isDefault: false },
  { text: "['de-DE', 'en']", isDefault: false },
  { text: 'locales[0]', isDefault: false },
);

/**
 * What options say about the time zone: none given, a literal with no time zone, with or without a
 * date field, one that names a time zone, or options the rules can't see into.
 */
type Options = {
  readonly text: string | null;
  readonly zone: 'missing' | 'dateFields' | 'otherFields' | 'named' | 'hidden';
};

/** Every way to write options, as each kind of call reads them. */
const options = fc.constantFrom<Options>(
  { text: null, zone: 'missing' },
  { text: 'undefined', zone: 'missing' },
  { text: '{}', zone: 'otherFields' },
  { text: "{ style: 'currency', currency: 'EUR' }", zone: 'otherFields' },
  { text: "{ hour: 'numeric' }", zone: 'dateFields' },
  { text: "{ 'dateStyle': 'long', minimumFractionDigits: 2 }", zone: 'dateFields' },
  { text: '{ timeZone: zone }', zone: 'named' },
  { text: "{ weekday: 'short', 'timeZone': 'UTC' }", zone: 'named' },
  { text: 'options', zone: 'hidden' },
  { text: "{ ...options, hour: 'numeric' }", zone: 'hidden' },
  { text: "{ [key]: 'numeric' }", zone: 'hidden' },
);

/** How a call reads its options' time zone: always as a date, only with date fields, or never. */
type ZoneUse = 'date' | 'withDateFields' | 'never';

/** A call's text before its arguments, with its locale's index and how it reads a time zone. */
type Callee = { readonly text: string; readonly localeAt: 0 | 1; readonly zone: ZoneUse };

/** Each Intl service, reached in each way the rules follow. */
const service = fc
  .tuple(
    fc.constantFrom(
      'NumberFormat',
      'DateTimeFormat',
      'Collator',
      'DisplayNames',
      'ListFormat',
      'PluralRules',
      'RelativeTimeFormat',
      'Segmenter',
      'DurationFormat',
    ),
    fc.constantFrom(
      (name: string) => `new Intl.${name}`,
      (name: string) => `Intl.${name}`,
      (name: string) => `new Intl['${name}']`,
      (name: string) => `new globalThis.Intl.${name}`,
      (name: string) => `new window['Intl'].${name}`,
      (name: string) => `self.Intl.${name}`,
    ),
  )
  .map(([name, reach]): Callee => ({
    text: reach(name),
    localeAt: 0,
    zone: name === 'DateTimeFormat' ? 'date' : 'never',
  }));

/** Each method that takes a locale, called on a value, by name or by a string. */
const method = fc
  .tuple(
    fc.constantFrom<readonly [string, 0 | 1, ZoneUse]>(
      ['toLocaleString', 0, 'withDateFields'],
      ['toLocaleDateString', 0, 'date'],
      ['toLocaleTimeString', 0, 'date'],
      ['toLocaleUpperCase', 0, 'never'],
      ['toLocaleLowerCase', 0, 'never'],
      ['localeCompare', 1, 'never'],
    ),
    fc.boolean(),
  )
  .map(([[name, localeAt, zone], computed]): Callee => ({
    text: computed ? `value['${name}']` : `value.${name}`,
    localeAt,
    zone,
  }));

/** Whether options leave the default time zone, for a call that reads one as `use` says. */
function readsZone(use: ZoneUse, given: Options): boolean {
  switch (use) {
    case 'never':
      return false;
    case 'date':
      return (
        given.zone === 'missing' || given.zone === 'dateFields' || given.zone === 'otherFields'
      );
    case 'withDateFields':
      return given.zone === 'dateFields';
    default: {
      const unhandled: never = use;
      return unhandled;
    }
  }
}

/**
 * A call with its locale and options, written as the rules read them. A missing locale leaves out
 * the options too, since they'd stand in its place. A spread, when `spread` is set, hides both.
 */
const call = fc
  .tuple(fc.oneof(service, method), locale, options, fc.boolean())
  .map(([callee, given, opts, spread]): Line => {
    if (spread)
      return { code: `${callee.text}(...args);`, verdict: { locale: false, zone: false } };
    const first = callee.localeAt === 1 ? ['other'] : [];
    const localeText = given.text ?? (opts.text === null ? null : 'undefined');
    const args = [
      ...first,
      ...(localeText === null ? [] : [localeText]),
      ...(localeText === null || opts.text === null ? [] : [opts.text]),
    ];
    const optsGiven = localeText === null ? { text: null, zone: 'missing' as const } : opts;
    return {
      code: `${callee.text}(${args.join(', ')});`,
      verdict: {
        locale: given.isDefault,
        zone: callee.localeAt === 0 && readsZone(callee.zone, optsGiven),
      },
    };
  });

/** Lines that only look like a format given no locale, which neither rule reports. */
const lookalike = fc.constantFrom<Line>(
  ...[
    'new other.NumberFormat();',
    'new formats.Intl.DateTimeFormat();',
    'new Intl.Unknown();',
    'Intl[service]();',
    "Intl.supportedValuesOf('currency');",
    "new Intl.Locale('en');",
    'value.toLocaleStringish();',
    'value.toString();',
    'toLocaleString();',
    'new DateTimeFormat();',
    "'new Intl.NumberFormat()';",
    '// value.toLocaleString();',
  ].map((code) => ({ code, verdict: { locale: false, zone: false } })),
);

/** A file of calls and look-alikes, one per line, with what each rule must report. */
const file = fc.array(fc.oneof(call, lookalike), { minLength: 1, maxLength: 6 }).map((lines) => ({
  code: lines.map((each) => each.code).join('\n'),
  locale: lines.flatMap((each, index) =>
    each.verdict.locale ? [{ messageId: 'noDefaultLocale', line: index + 1 }] : [],
  ),
  zone: lines.flatMap((each, index) =>
    each.verdict.zone ? [{ messageId: 'noDefaultTimeZone', line: index + 1 }] : [],
  ),
}));

/** Runs `rule` on `code`, expecting exactly `errors`. */
function expectErrors(
  name: string,
  rule: typeof noDefaultLocale,
  code: string,
  errors: readonly { readonly messageId: string; readonly line: number }[],
) {
  tester.run(
    name,
    rule,
    errors.length === 0
      ? { valid: [code], invalid: [] }
      : { valid: [], invalid: [{ code, errors: [...errors] }] },
  );
}

describe('intl/no-default-locale and intl/no-default-time-zone', () => {
  it('report exactly the lines that leave the default locale or time zone, however they are written', () => {
    fc.assert(
      fc.property(file, ({ code, locale: localeErrors, zone: zoneErrors }) => {
        expectErrors('no-default-locale', noDefaultLocale, code, localeErrors);
        expectErrors('no-default-time-zone', noDefaultTimeZone, code, zoneErrors);
      }),
    );
  });
});
