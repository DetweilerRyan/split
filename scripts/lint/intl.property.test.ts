import fc from 'fast-check';
import { RuleTester } from 'oxlint/plugins-dev';
import { describe, it } from 'vitest';

import { noDefaultLocale, noDefaultTimeZone } from './intl.ts';

// Random files from a small grammar that knows what it writes: for each line, what each rule
// reports there, if anything. A line calls an Intl format, reached by name, by a string or through a
// global object, a toLocale* method or localeCompare, a Temporal.Now method, or reads the browser's
// language; or it hands Intl on under another name. Its locale and its options take each form the
// rules decide on, or one they can't see into. Look-alikes call another object's format, or a method
// of another name. A line may sit in a block that declares a local of a global's name, which isn't
// the global. The code is only parsed.

// RuleTester reports through the test runner it's given. Run its cases in place, so a failing
// case throws inside the property and fast-check can shrink it.
function inPlace(_text: string, fn: () => void) {
  fn();
}
RuleTester.describe = inPlace;
RuleTester.it = inPlace;
const tester = new RuleTester({ languageOptions: { parserOptions: { lang: 'ts' } } });

/** The globals a line can reach a report through, as the rules follow them. */
type Global = 'Intl' | 'globalThis' | 'window' | 'self' | 'Temporal' | 'navigator';

/** What each rule reports on a line: its message id, or `null` for nothing. */
type Verdict = { readonly locale: string | null; readonly zone: string | null };

/** A line of code, the global its reports turn on, if any, and its verdict. */
type Line = { readonly code: string; readonly reaches: Global | null; readonly verdict: Verdict };

const NONE: Verdict = { locale: null, zone: null };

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
  { text: '-offset', isDefault: false },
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
  { text: "{ hour: 'numeric', timeZone: undefined }", zone: 'dateFields' },
  { text: '{ timeZone: void 0 }', zone: 'otherFields' },
  { text: '{ timeZone: zone }', zone: 'named' },
  { text: "{ weekday: 'short', 'timeZone': 'UTC' }", zone: 'named' },
  { text: 'options', zone: 'hidden' },
  { text: "{ ...options, hour: 'numeric' }", zone: 'hidden' },
  { text: "{ [key]: 'numeric' }", zone: 'hidden' },
);

/** How a call reads its options' time zone: always as a date, only with date fields, or never. */
type ZoneUse = 'date' | 'withDateFields' | 'never';

/**
 * A call's text before its arguments, with its locale's index, how it reads a time zone, the message
 * its missing zone gets, and the global it's reached through.
 */
type Callee = {
  readonly text: string;
  readonly localeAt: 0 | 1;
  readonly zone: ZoneUse;
  readonly zoneMessage: string;
  readonly reaches: Global | null;
};

/** Each way to reach `Intl`, with the global it's reached through. */
const intlReach = fc.constantFrom<readonly [(name: string) => string, Global]>(
  [(name) => `new Intl.${name}`, 'Intl'],
  [(name) => `Intl.${name}`, 'Intl'],
  [(name) => `new Intl['${name}']`, 'Intl'],
  [(name) => `new Intl[\`${name}\`]`, 'Intl'],
  [(name) => `new globalThis.Intl.${name}`, 'globalThis'],
  [(name) => `new window['Intl'].${name}`, 'window'],
  [(name) => `self.Intl.${name}`, 'self'],
);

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
    intlReach,
  )
  .map(([name, [reach, global]]): Callee => ({
    text: reach(name),
    localeAt: 0,
    zone: name === 'DateTimeFormat' ? 'date' : 'never',
    zoneMessage: 'format',
    reaches: global,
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
    zoneMessage: 'method',
    reaches: null,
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
    if (spread) return { code: `${callee.text}(...args);`, reaches: callee.reaches, verdict: NONE };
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
      reaches: callee.reaches,
      verdict: {
        locale: given.isDefault ? 'noDefaultLocale' : null,
        zone:
          callee.localeAt === 0 && readsZone(callee.zone, optsGiven) ? callee.zoneMessage : null,
      },
    };
  });

/** A Temporal.Now call, reached by name or through a global object, given a zone or none. */
const now = fc
  .tuple(
    fc.constantFrom(
      'timeZoneId',
      'zonedDateTimeISO',
      'plainDateTimeISO',
      'plainDateISO',
      'plainTimeISO',
      'instant',
    ),
    fc.constantFrom<readonly [string, Global]>(
      ['Temporal.Now', 'Temporal'],
      ["Temporal['Now']", 'Temporal'],
      ['globalThis.Temporal.Now', 'globalThis'],
    ),
    fc.constantFrom<readonly [string, boolean]>(
      ['', true],
      ['undefined', true],
      ['zone', false],
      ["'UTC'", false],
      ['...args', false],
    ),
  )
  .map(([name, [reach, global], [arg, missing]]): Line => {
    const reads = name === 'timeZoneId' || (name !== 'instant' && missing);
    return {
      code: `${reach}.${name}(${arg});`,
      reaches: global,
      verdict: { locale: null, zone: reads ? 'now' : null },
    };
  });

/** A read of the browser's language, or of another of `navigator`'s properties. */
const navigatorRead = fc
  .tuple(
    fc.constantFrom('language', 'languages', 'onLine', 'clipboard'),
    fc.constantFrom<readonly [(name: string) => string, Global]>(
      [(name) => `navigator.${name};`, 'navigator'],
      [(name) => `navigator['${name}'];`, 'navigator'],
      [(name) => `globalThis.navigator.${name};`, 'globalThis'],
    ),
  )
  .map(([name, [read, global]]): Line => ({
    code: read(name),
    reaches: global,
    verdict: {
      locale: name === 'language' || name === 'languages' ? 'language' : null,
      zone: null,
    },
  }));

/**
 * `Intl`, one of its formats, `navigator`, `Temporal` or `Temporal.Now` handed on under another
 * name, where the rules can't follow it.
 */
const alias = fc.constantFrom<Line>(
  ...(
    [
      ['{ const I = Intl; }', 'Intl'],
      ['{ const { NumberFormat } = Intl; }', 'Intl'],
      ['{ const Format = Intl.DateTimeFormat; }', 'Intl'],
      ['(Intl as typeof Intl).NumberFormat();', 'Intl'],
      ['Intl[name]();', 'Intl'],
      ['{ const I = globalThis.Intl; }', 'globalThis'],
      ['{ const Format = self.Intl.NumberFormat; }', 'self'],
    ] as const
  ).map(([code, reaches]) => ({ code, reaches, verdict: { locale: 'aliased', zone: null } })),
  ...(
    [
      ['{ const { language } = navigator; }', 'navigator'],
      ['{ const nav = globalThis.navigator; }', 'globalThis'],
    ] as const
  ).map(([code, reaches]) => ({
    code,
    reaches,
    verdict: { locale: 'navigatorAliased', zone: null },
  })),
  ...(
    [
      ['{ const { Now } = Temporal; }', 'Temporal'],
      ['{ const n = Temporal.Now; }', 'Temporal'],
      ['Temporal.Now.timeZoneId.call(undefined);', 'Temporal'],
      ['Temporal.Now[method]();', 'Temporal'],
      ['{ const T = globalThis.Temporal; }', 'globalThis'],
    ] as const
  ).map(([code, reaches]) => ({
    code,
    reaches,
    verdict: { locale: null, zone: 'temporalAliased' },
  })),
);

/** Lines that only look like a format given no locale, which neither rule reports. */
const lookalike = fc.constantFrom<Line>(
  ...[
    'new other.NumberFormat();',
    'new formats.Intl.DateTimeFormat();',
    'new globalThis.other.NumberFormat();',
    'new Intl.Unknown();',
    "Intl.supportedValuesOf('currency');",
    'Intl.getCanonicalLocales();',
    "new Intl.Locale('en');",
    'x instanceof Intl.DateTimeFormat;',
    'use(options as Intl.DateTimeFormatOptions);',
    'value.toLocaleStringish();',
    'value[toLocaleString]();',
    'value.toString();',
    'toLocaleString();',
    'new DateTimeFormat();',
    'settings.language;',
    'other.Now.timeZoneId();',
    "'new Intl.NumberFormat()';",
    '// value.toLocaleString();',
  ].map((code) => ({ code, reaches: null, verdict: NONE })),
);

/**
 * A line, maybe in a block that declares a local named like a global. Inside it, that name is the
 * local, so what the line reached through the global is no longer reported.
 */
const line = fc
  .tuple(
    fc.oneof(call, now, navigatorRead, alias, lookalike),
    fc.option(
      fc.constantFrom<Global>('Intl', 'globalThis', 'window', 'self', 'Temporal', 'navigator'),
      { nil: null },
    ),
  )
  .map(([each, shadow]): Line => {
    // A comment can't sit in a block on one line, and isn't reported anyway.
    if (shadow === null || each.code.startsWith('//')) return each;
    return {
      code: `{ const ${shadow} = fake; ${each.code} }`,
      reaches: each.reaches,
      verdict: shadow === each.reaches ? NONE : each.verdict,
    };
  });

/** A file of lines, one per line, with what each rule must report. */
const file = fc.array(line, { minLength: 1, maxLength: 6 }).map((lines) => ({
  code: lines.map((each) => each.code).join('\n'),
  locale: lines.flatMap(({ verdict }, index) =>
    verdict.locale === null ? [] : [{ messageId: verdict.locale, line: index + 1 }],
  ),
  zone: lines.flatMap(({ verdict }, index) =>
    verdict.zone === null ? [] : [{ messageId: verdict.zone, line: index + 1 }],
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
