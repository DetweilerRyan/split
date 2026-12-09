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

/** A case `noDefaultLocale` must report once, on line 1, naming `name`. */
function localeError(code: string, name: string) {
  return { code, errors: [{ messageId: 'noDefaultLocale', data: { name }, line: 1 }] };
}

/** A case `noDefaultTimeZone` must report once, on line 1, naming `name`. */
function zoneError(code: string, name: string) {
  return { code, errors: [{ messageId: 'noDefaultTimeZone', data: { name }, line: 1 }] };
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
    // Intl's functions that read no locale, and a Locale, which needs its tag.
    "Intl.supportedValuesOf('currency');",
    "Intl.getCanonicalLocales('EN-us');",
    "new Intl.Locale('en-US');",
    "Intl.NumberFormat.supportedLocalesOf(['en']);",
    // Look-alikes: another object's NumberFormat, a computed member, a method of another name.
    'new other.NumberFormat();',
    'new formats.Intl.Unknown();',
    'new Intl.Unknown();',
    'Intl.getCanonicalLocales();',
    'Intl[service]();',
    'amount.toLocaleStringish();',
    'amount.toString();',
    'toLocaleString();',
    'new NumberFormat();',
    'compare(a, b);',
  ],
  invalid: [
    localeError('new Intl.NumberFormat();', 'Intl.NumberFormat'),
    localeError('new Intl.NumberFormat(undefined, { style: "percent" });', 'Intl.NumberFormat'),
    localeError('new Intl.NumberFormat([]);', 'Intl.NumberFormat'),
    localeError('new Intl.NumberFormat(void 0);', 'Intl.NumberFormat'),
    localeError('Intl.NumberFormat().format(1);', 'Intl.NumberFormat'),
    localeError("new Intl['NumberFormat']();", 'Intl.NumberFormat'),
    localeError('new globalThis.Intl.NumberFormat();', 'Intl.NumberFormat'),
    localeError("new window['Intl'].Collator();", 'Intl.Collator'),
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
    // A number's toLocaleString, whose options name no date or time field.
    'amount.toLocaleString(locale);',
    "amount.toLocaleString(locale, { style: 'currency', currency: 'EUR' });",
    "amount.toLocaleString(locale, { 'minimumFractionDigits': 2, 5: 'x' });",
    // Formats that read no time zone, and look-alikes.
    "new Intl.NumberFormat(locale, { style: 'unit', unit: 'hour' });",
    "new Intl.RelativeTimeFormat(locale).format(1, 'day');",
    'new other.DateTimeFormat(locale);',
    "new Intl.Unknown(locale, { hour: 'numeric' });",
    "date.toLocaleStringish(locale, { hour: 'numeric' });",
    "toLocaleDateString(locale, { hour: 'numeric' });",
    "new formats.Intl.DateTimeFormat(locale, { hour: 'numeric' });",
  ],
  invalid: [
    zoneError('new Intl.DateTimeFormat(locale);', 'Intl.DateTimeFormat'),
    zoneError("new Intl.DateTimeFormat(locale, { timeStyle: 'short' });", 'Intl.DateTimeFormat'),
    zoneError('new Intl.DateTimeFormat(locale, undefined);', 'Intl.DateTimeFormat'),
    zoneError('new Intl.DateTimeFormat(locale, {});', 'Intl.DateTimeFormat'),
    zoneError('Intl.DateTimeFormat(locale).format(0);', 'Intl.DateTimeFormat'),
    zoneError("new Intl['DateTimeFormat'](locale);", 'Intl.DateTimeFormat'),
    zoneError('new globalThis.Intl.DateTimeFormat(locale);', 'Intl.DateTimeFormat'),
    zoneError("date.toLocaleString(locale, { hour: 'numeric' });", 'toLocaleString'),
    zoneError("date.toLocaleString(locale, { 'dateStyle': 'long' });", 'toLocaleString'),
    // One date field among others is enough.
    zoneError(
      "date.toLocaleString(locale, { minimumFractionDigits: 2, hour: 'numeric' });",
      'toLocaleString',
    ),
    zoneError('date.toLocaleDateString(locale);', 'toLocaleDateString'),
    zoneError("date.toLocaleTimeString(locale, { hour: 'numeric' });", 'toLocaleTimeString'),
    zoneError("date['toLocaleDateString'](locale, {});", 'toLocaleDateString'),
    ...dateFields.map((field) =>
      zoneError(`date.toLocaleString(locale, { ${field}: x });`, 'toLocaleString'),
    ),
  ],
});
