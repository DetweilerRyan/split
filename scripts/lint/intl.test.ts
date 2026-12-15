import { RuleTester } from 'oxlint/plugins-dev';
import { describe, expect, it } from 'vitest';

import plugin, { noDefaultLocale, noDefaultTimeZone } from './intl.ts';

// oxlint's RuleTester parses each case with oxlint's own parser, in this process, and runs the
// rule's visitors on it. It reports through the test runner it's given.
RuleTester.describe = describe;
RuleTester.it = it;
const tester = new RuleTester({ languageOptions: { parserOptions: { lang: 'tsx' } } });

describe('the intl plugin', () => {
  it('is named intl, so its rules are intl/no-default-locale and intl/no-default-time-zone', () => {
    expect(plugin.meta.name).toBe('intl');
    expect(plugin.rules).toEqual({
      'no-default-locale': noDefaultLocale,
      'no-default-time-zone': noDefaultTimeZone,
    });
  });
});

/** A case a rule must report once, on line 1, with `messageId`, naming `name` when it names one. */
function error(messageId: string, code: string, name?: string) {
  return {
    code,
    errors: [{ messageId, ...(name === undefined ? {} : { data: { name } }), line: 1 }],
  };
}

/** A case `noDefaultLocale` must report once, as a call given no locale, naming `name`. */
function localeError(code: string, name: string) {
  return error('noDefaultLocale', code, name);
}

/** A case `noDefaultLocale` must report once, as `Intl`, or one of its formats, handed on. */
function aliased(code: string) {
  return error('aliased', code);
}

tester.run('no-default-locale', noDefaultLocale, {
  valid: [
    // A locale passed in, as a name, a string or a list.
    "new Intl.NumberFormat(locale, { style: 'currency', currency: 'EUR' });",
    "new Intl.NumberFormat('en-US');",
    "new Intl.DateTimeFormat(['de-DE', 'en'], { timeZone: 'UTC' });",
    "Intl.NumberFormat('en').format(1);",
    "new Intl.Collator(locale).compare('a', 'b');",
    "new Intl.DisplayNames(['en'], { type: 'currency' });",
    'new Intl.PluralRules(locale).select(1);',
    "new Intl.RelativeTimeFormat(locale).format(1, 'day');",
    "new Intl.ListFormat(locale).format(['a', 'b']);",
    'new Intl.Segmenter(locale).segment(text);',
    'new Intl.DurationFormat(locale).format({ hours: 1 });',
    "new globalThis.Intl.NumberFormat('en-US');",
    'amount.toLocaleString(locale);',
    "date.toLocaleString('en-US', { timeZone: 'UTC', hour: 'numeric' });",
    "name.toLocaleUpperCase('tr');",
    "a.localeCompare(b, 'en');",
    'a.localeCompare(b, locale, { numeric: true });',
    // A spread hides the locale, so it isn't reported.
    'new Intl.NumberFormat(...args);',
    'amount.toLocaleString(...args);',
    'a.localeCompare(...pair);',
    // An expression that isn't a default, though it starts with an operator as `void` does.
    'new Intl.NumberFormat(-x);',
    // Intl's functions that read no locale, and a Locale, which needs its tag.
    "Intl.supportedValuesOf('currency');",
    "Intl.getCanonicalLocales('EN-us');",
    'Intl.getCanonicalLocales();',
    "new Intl.Locale('en-US');",
    "Intl.NumberFormat.supportedLocalesOf(['en']);",
    'x instanceof Intl.NumberFormat;',
    'new Intl.Unknown();',
    // Intl as a type reaches no value.
    'type Options = Intl.NumberFormatOptions;',
    'type I = typeof Intl;',
    // Look-alikes: another object's NumberFormat, a computed member, a method of another name.
    'new other.NumberFormat();',
    'new formats.Intl.Unknown();',
    'new globalThis.other.NumberFormat();',
    'new formats.Intl.NumberFormat();',
    'amount.toLocaleStringish();',
    'amount.toString();',
    'value[toLocaleString]();',
    'toLocaleString();',
    'new NumberFormat();',
    'compare(a, b);',
    // A local named Intl, globalThis or navigator isn't the global.
    'function format(Intl) { return new Intl.NumberFormat(); }',
    'const Intl = formats; new Intl.NumberFormat(); const I = Intl;',
    'function read(globalThis) { return new globalThis.Intl.NumberFormat(); }',
    'function read(navigator) { return navigator.language; }',
    'const window = fake; window.navigator.language;',
    // The browser's other properties, and a language read from something else.
    'navigator.clipboard;',
    'type Browser = typeof navigator;',
    'use(globalThis);',
    'navigator.onLine;',
    'settings.language;',
    'globalThis.other.language;',
  ],
  invalid: [
    localeError('new Intl.NumberFormat();', 'Intl.NumberFormat'),
    localeError('new Intl.NumberFormat(undefined, { style: "percent" });', 'Intl.NumberFormat'),
    localeError('new Intl.NumberFormat(undefined, ...rest);', 'Intl.NumberFormat'),
    localeError('new Intl.NumberFormat([]);', 'Intl.NumberFormat'),
    localeError('new Intl.NumberFormat(void 0);', 'Intl.NumberFormat'),
    localeError('Intl.NumberFormat().format(1);', 'Intl.NumberFormat'),
    localeError("new Intl['NumberFormat']();", 'Intl.NumberFormat'),
    localeError('new Intl[`NumberFormat`]();', 'Intl.NumberFormat'),
    localeError('new globalThis.Intl.NumberFormat();', 'Intl.NumberFormat'),
    localeError("new window['Intl'].Collator();", 'Intl.Collator'),
    localeError('new self.Intl.PluralRules();', 'Intl.PluralRules'),
    localeError("new Intl.DateTimeFormat(undefined, { timeZone: 'UTC' });", 'Intl.DateTimeFormat'),
    localeError('Intl.DateTimeFormat().resolvedOptions();', 'Intl.DateTimeFormat'),
    localeError('new Intl.Collator();', 'Intl.Collator'),
    localeError("new Intl.DisplayNames(undefined, { type: 'region' });", 'Intl.DisplayNames'),
    localeError('new Intl.DurationFormat();', 'Intl.DurationFormat'),
    localeError('new Intl.ListFormat();', 'Intl.ListFormat'),
    localeError('new Intl.PluralRules();', 'Intl.PluralRules'),
    localeError('new Intl.RelativeTimeFormat();', 'Intl.RelativeTimeFormat'),
    localeError('new Intl.Segmenter();', 'Intl.Segmenter'),
    localeError('amount.toLocaleString();', 'toLocaleString'),
    localeError(
      "date.toLocaleString(undefined, { timeZone: 'UTC', hour: 'numeric' });",
      'toLocaleString',
    ),
    localeError("amount['toLocaleString']();", 'toLocaleString'),
    localeError('date.toLocaleDateString();', 'toLocaleDateString'),
    localeError('date.toLocaleTimeString([]);', 'toLocaleTimeString'),
    localeError('name.toLocaleUpperCase();', 'toLocaleUpperCase'),
    localeError('name.toLocaleLowerCase(undefined);', 'toLocaleLowerCase'),
    localeError('a.localeCompare(b);', 'localeCompare'),
    localeError('a.localeCompare(b, undefined, { numeric: true });', 'localeCompare'),
    localeError('a.localeCompare(b, []);', 'localeCompare'),
    localeError('items.sort((a, b) => a.id.localeCompare(b.id));', 'localeCompare'),
    // The browser's language, however navigator is reached.
    error('language', 'navigator.language;', 'navigator.language'),
    error('language', 'const tags = navigator.languages;', 'navigator.languages'),
    error('language', "navigator['language'];", 'navigator.language'),
    error('language', 'globalThis.navigator.language;', 'navigator.language'),
    error('language', "window['navigator'].languages;", 'navigator.languages'),
    // Intl, or one of its formats, handed on, where the rules can't follow it.
    aliased('const I = Intl;'),
    aliased('const { NumberFormat } = Intl;'),
    aliased('const I = globalThis.Intl;'),
    aliased('(Intl as typeof Intl).NumberFormat();'),
    aliased('Intl[name]();'),
    aliased('use(Intl);'),
    aliased('const Format = Intl.NumberFormat;'),
    aliased('const Format = globalThis.Intl.DateTimeFormat;'),
    aliased('use(Intl.NumberFormat);'),
    aliased('formats[Intl.NumberFormat];'),
    aliased('Intl.NumberFormat + 1;'),
    // A key that names no service: a number, a template with an expression, or an expression.
    aliased('Intl[0];'),
    aliased('new Intl[`${name}`]();'),
    aliased('new Intl[names.first]();'),
    // navigator handed on, where the rule can't see whether its language is read.
    error('navigatorAliased', 'use(navigator);'),
    error('navigatorAliased', 'const { language } = navigator;'),
    error('navigatorAliased', 'const nav = navigator; nav.languages;'),
    error('navigatorAliased', 'const nav = globalThis.navigator;'),
  ],
});

/** Every option that makes `toLocaleString` write a date or a time, as Intl names them. */
const dateFields = [
  'dateStyle',
  'timeStyle',
  'weekday',
  'era',
  'year',
  'month',
  'day',
  'dayPeriod',
  'hour',
  'minute',
  'second',
  'fractionalSecondDigits',
  'timeZoneName',
  'hour12',
  'hourCycle',
];

/** A case `noDefaultTimeZone` must report once, as an Intl date format, naming `name`. */
function formatError(code: string) {
  return error('format', code, 'Intl.DateTimeFormat');
}

/** A case `noDefaultTimeZone` must report once, as a `toLocale*` method, naming `name`. */
function methodError(code: string, name: string) {
  return error('method', code, name);
}

/** A case `noDefaultTimeZone` must report once, as a `Temporal.Now` method, naming `name`. */
function nowError(code: string, name: string) {
  return error('now', code, `Temporal.Now.${name}`);
}

tester.run('no-default-time-zone', noDefaultTimeZone, {
  valid: [
    // A time zone passed in, or UTC for a plain date or time.
    "new Intl.DateTimeFormat(locale, { timeStyle: 'short', timeZone });",
    "new Intl.DateTimeFormat(locale, { timeZone: 'UTC' });",
    "new Intl.DateTimeFormat(locale, { 'timeZone': zone, dateStyle: 'long' });",
    'Intl.DateTimeFormat(locale, { timeZone: zone }).format(0);',
    "date.toLocaleString(locale, { weekday: 'short', timeZone: 'UTC' });",
    "date.toLocaleDateString(locale, { timeZone: 'UTC' });",
    "date.toLocaleTimeString(locale, { timeZone: zone, hour: 'numeric' });",
    // Options built elsewhere, or hidden by a spread or a computed key, aren't reported.
    'new Intl.DateTimeFormat(locale, options);',
    "new Intl.DateTimeFormat(locale, { ...options, timeStyle: 'short' });",
    "new Intl.DateTimeFormat(locale, { [key]: 'short' });",
    'date.toLocaleDateString(locale, options);',
    'new Intl.DateTimeFormat(...args);',
    'new Intl.DateTimeFormat(locale, ...rest);',
    // A number's toLocaleString, whose options name no date or time field.
    'amount.toLocaleString(locale);',
    "amount.toLocaleString(locale, { style: 'currency', currency: 'EUR' });",
    "amount.toLocaleString(locale, { 'minimumFractionDigits': 2, 5: 'x' });",
    // A date field that's undefined is left out, as Intl reads it.
    'amount.toLocaleString(locale, { hour: undefined });',
    // Formats that read no time zone, and look-alikes.
    "new Intl.NumberFormat(locale, { style: 'unit', unit: 'hour' });",
    "new Intl.RelativeTimeFormat(locale).format(1, 'day');",
    'new other.DateTimeFormat(locale);',
    "new Intl.Unknown(locale, { hour: 'numeric' });",
    "date.toLocaleStringish(locale, { hour: 'numeric' });",
    "toLocaleDateString(locale, { hour: 'numeric' });",
    "value[toLocaleDateString](locale, { hour: 'numeric' });",
    "new formats.Intl.DateTimeFormat(locale, { hour: 'numeric' });",
    'Intl.DateTimeFormat.supportedLocalesOf(locale);',
    // Intl handed on, which no-default-locale reports.
    'const I = Intl;',
    // A local named Intl or Temporal isn't the global.
    "function f(Intl) { return new Intl.DateTimeFormat(locale, { hour: 'numeric' }); }",
    'function f(Temporal) { return Temporal.Now.timeZoneId(); }',
    // Temporal.Now's methods given a zone, and those that read no zone.
    'Temporal.Now.zonedDateTimeISO(timeZone);',
    "Temporal.Now.plainDateISO('UTC');",
    'Temporal.Now.plainDateTimeISO(zone);',
    'Temporal.Now.plainTimeISO(zone);',
    'Temporal.Now.plainDateISO(...args);',
    'Temporal.Now.instant();',
    'Temporal.Instant.from(text);',
    'x instanceof Temporal.Instant;',
    'Temporal.Then.timeZoneId();',
    'other.Now.timeZoneId();',
    // Temporal as a type reaches no value.
    'type At = Temporal.Instant;',
    'type T = typeof Temporal;',
  ],
  invalid: [
    formatError('new Intl.DateTimeFormat(locale);'),
    formatError("new Intl.DateTimeFormat(locale, { timeStyle: 'short' });"),
    formatError('new Intl.DateTimeFormat(locale, undefined);'),
    formatError('new Intl.DateTimeFormat(locale, {});'),
    formatError("new Intl.DateTimeFormat(locale, { timeStyle: 'short', timeZone: undefined });"),
    formatError("new Intl.DateTimeFormat(locale, { 'timeZone': void 0, hour: 'numeric' });"),
    formatError('Intl.DateTimeFormat(locale).format(0);'),
    formatError("new Intl['DateTimeFormat'](locale);"),
    formatError('new globalThis.Intl.DateTimeFormat(locale);'),
    methodError("date.toLocaleString(locale, { hour: 'numeric' });", 'toLocaleString'),
    methodError("date.toLocaleString(locale, { 'dateStyle': 'long' });", 'toLocaleString'),
    // One date field among others is enough.
    methodError(
      "date.toLocaleString(locale, { minimumFractionDigits: 2, hour: 'numeric' });",
      'toLocaleString',
    ),
    methodError(
      "date.toLocaleString(locale, { hour: 'numeric', timeZone: undefined });",
      'toLocaleString',
    ),
    methodError('date.toLocaleDateString(locale);', 'toLocaleDateString'),
    methodError("date.toLocaleTimeString(locale, { hour: 'numeric' });", 'toLocaleTimeString'),
    methodError("date['toLocaleDateString'](locale, {});", 'toLocaleDateString'),
    // A ZonedDateTime carries its own zone, and throws given one, so it takes a disable comment.
    methodError("zoned.toLocaleString(locale, { hour: 'numeric' });", 'toLocaleString'),
    ...dateFields.map((field) =>
      methodError(`date.toLocaleString(locale, { ${field}: x });`, 'toLocaleString'),
    ),
    nowError('Temporal.Now.timeZoneId();', 'timeZoneId'),
    nowError('Temporal.Now.zonedDateTimeISO();', 'zonedDateTimeISO'),
    nowError('Temporal.Now.plainDateTimeISO(undefined);', 'plainDateTimeISO'),
    nowError('Temporal.Now.plainDateISO();', 'plainDateISO'),
    nowError('Temporal.Now.plainTimeISO(void 0);', 'plainTimeISO'),
    nowError("Temporal['Now']['plainDateISO']();", 'plainDateISO'),
    nowError('globalThis.Temporal.Now.timeZoneId();', 'timeZoneId'),
    // Temporal, or Temporal.Now, handed on, or a Temporal.Now method not called where it's named.
    error('temporalAliased', 'use(Temporal);'),
    error('temporalAliased', 'const { Now } = Temporal; Now.timeZoneId();'),
    error('temporalAliased', 'const n = Temporal.Now; n.plainDateISO();'),
    error('temporalAliased', 'use(Temporal.Now);'),
    error('temporalAliased', 'Temporal.Now.timeZoneId;'),
    error('temporalAliased', 'Temporal.Now.timeZoneId.call(undefined);'),
    // Once for the method not called, and once for Temporal.Now handed to it.
    {
      code: 'Temporal.Now.timeZoneId.call(Temporal.Now);',
      errors: [
        { messageId: 'temporalAliased', line: 1, column: 0 },
        { messageId: 'temporalAliased', line: 1, column: 29 },
      ],
    },
    error('temporalAliased', 'Temporal.Now[method]();'),
    error('temporalAliased', 'const T = globalThis.Temporal;'),
  ],
});

describe("the time zone rule's messages", () => {
  it('tells a ZonedDateTime, which carries its own zone, to take a disable comment', () => {
    const messages = noDefaultTimeZone.meta?.messages ?? {};
    expect(messages.method).toContain(
      'A `Temporal.ZonedDateTime` carries its own zone and throws when given one, so disable this rule on its line, saying so.',
    );
    expect(messages.format).not.toContain('ZonedDateTime');
  });
});

// Intl, navigator and Temporal as globals the linter's config declares, as an env does: variables of
// the global scope with no definition in the file, rather than unresolved names.
const configured = new RuleTester({
  languageOptions: {
    parserOptions: { lang: 'tsx' },
    globals: {
      Intl: 'readonly',
      navigator: 'readonly',
      Temporal: 'readonly',
      globalThis: 'readonly',
    },
  },
});

configured.run('no-default-locale, with configured globals', noDefaultLocale, {
  valid: ["new Intl.NumberFormat('en-US');", 'const Intl = formats; new Intl.NumberFormat();'],
  invalid: [
    localeError('new Intl.NumberFormat();', 'Intl.NumberFormat'),
    localeError('new globalThis.Intl.NumberFormat();', 'Intl.NumberFormat'),
    error('language', 'navigator.language;', 'navigator.language'),
  ],
});

configured.run('no-default-time-zone, with configured globals', noDefaultTimeZone, {
  valid: [
    'Temporal.Now.zonedDateTimeISO(zone);',
    'const Temporal = fake; Temporal.Now.timeZoneId();',
  ],
  invalid: [nowError('Temporal.Now.timeZoneId();', 'timeZoneId')],
});
