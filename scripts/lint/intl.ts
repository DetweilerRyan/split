// A local oxlint JS plugin that keeps the runtime's default locale and time zone out of code below a
// composition root. `intl/no-default-locale` reports an Intl format or a `toLocale*` call given no
// locale, and `intl/no-default-time-zone` a date format given no time zone. Each reads the runtime's
// default when it's left out. intl.md beside this file says what each reports and how to fix it.
// Node, and so oxlint, runs this as TypeScript by stripping the types, so use only syntax that
// erases: no enums, namespaces or parameter properties.
import type { RuleTester } from 'oxlint/plugins-dev';

/** An oxlint rule. oxlint exports the type only as what its RuleTester runs. */
type Rule = Parameters<RuleTester['run']>[1];

/** The visitors a rule's `create` returns. */
type Visitors = ReturnType<Extract<Rule, { readonly create: unknown }>['create']>;

/** A call node, as oxlint's visitors are given it. */
type CallNode = Parameters<NonNullable<Visitors['CallExpression']>>[0];

/** A `new` node, as oxlint's visitors are given it. */
type NewNode = Parameters<NonNullable<Visitors['NewExpression']>>[0];

/** An argument of a call or a `new`. */
type Argument = CallNode['arguments'][number];

/** The Intl services that take a locale first, and read the default one when given none. */
const SERVICES: ReadonlySet<string> = new Set([
  'Collator',
  'DateTimeFormat',
  'DisplayNames',
  'DurationFormat',
  'ListFormat',
  'NumberFormat',
  'PluralRules',
  'RelativeTimeFormat',
  'Segmenter',
]);

/** The objects the runtime's globals hang off, through which `Intl` can be reached. */
const GLOBAL_OBJECTS: ReadonlySet<string> = new Set(['globalThis', 'window', 'self']);

/** The methods that take a locale first, and read the default one when given none. */
const LOCALE_FIRST: ReadonlySet<string> = new Set([
  'toLocaleString',
  'toLocaleDateString',
  'toLocaleTimeString',
  'toLocaleUpperCase',
  'toLocaleLowerCase',
]);

/** The methods that format only a date or a time, which reads a time zone. */
const DATE_ONLY: ReadonlySet<string> = new Set(['toLocaleDateString', 'toLocaleTimeString']);

/**
 * The options that make `toLocaleString` write a date or a time, which reads a time zone. A number's
 * `toLocaleString` takes none of them.
 */
const DATE_OPTIONS: ReadonlySet<string> = new Set([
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
]);

/** A name in source: an identifier's, or a string literal's value, as in `obj['name']`. */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- oxlint's AST nodes are mutable, and `allow` can't name them once a union joins them.
function nameOf(node: Readonly<{ type: string; name?: unknown; value?: unknown }>) {
  if (node.type === 'Identifier' && typeof node.name === 'string') return node.name;
  return node.type === 'Literal' && typeof node.value === 'string' ? node.value : undefined;
}

/** The property a member expression reads, when it's written as a name or a string. */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- oxlint's AST nodes are mutable, and `allow` can't name them once a union joins them.
function memberName(callee: CallNode['callee']): string | undefined {
  if (callee.type !== 'MemberExpression') return undefined;
  if (callee.computed && callee.property.type === 'Identifier') return undefined;
  return nameOf(callee.property);
}

/**
 * The Intl service a call or a `new` makes, such as `NumberFormat`: `Intl.NumberFormat`, or one
 * reached through a global object, such as `globalThis.Intl.NumberFormat`.
 */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- oxlint's AST nodes are mutable, and `allow` can't name them once a union joins them.
function serviceOf(callee: CallNode['callee']): string | undefined {
  const name = memberName(callee);
  if (name === undefined || !SERVICES.has(name) || callee.type !== 'MemberExpression') {
    return undefined;
  }
  const { object } = callee;
  if (object.type === 'Identifier') return object.name === 'Intl' ? name : undefined;
  const global = object.type === 'MemberExpression' ? object.object : undefined;
  return global?.type === 'Identifier' &&
    GLOBAL_OBJECTS.has(global.name) &&
    memberName(object) === 'Intl'
    ? name
    : undefined;
}

/**
 * Whether an argument leaves the runtime's default in place: it's missing, `undefined`, `void`
 * anything, or an empty list of locales. A spread before it hides it, so that isn't reported.
 */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- oxlint's AST nodes are mutable, and `allow` can't name them once a union joins them.
function takesDefault(args: readonly Argument[], index: number): boolean {
  if (args.slice(0, index + 1).some((arg) => arg.type === 'SpreadElement')) return false;
  const arg = args[index];
  if (arg === undefined) return true;
  if (arg.type === 'Identifier') return arg.name === 'undefined';
  if (arg.type === 'UnaryExpression') return arg.operator === 'void';
  return arg.type === 'ArrayExpression' && arg.elements.length === 0;
}

/** The keys an object literal names, or `undefined` when a spread or a computed key hides one. */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- oxlint's AST nodes are mutable, and `allow` can't name them once a union joins them.
function keysOf(arg: Argument): ReadonlySet<string> | undefined {
  if (arg.type !== 'ObjectExpression') return undefined;
  const keys = new Set<string>();
  for (const property of arg.properties) {
    if (property.type === 'SpreadElement' || property.computed) return undefined;
    const key = nameOf(property.key);
    if (key !== undefined) keys.add(key);
  }
  return keys;
}

/**
 * Whether a date format's options leave the runtime's time zone in place. Options that are missing
 * or `undefined` do, and so does an object literal with no `timeZone`. Options built elsewhere, or
 * hidden by a spread, aren't reported. `dateOnly` says the options format a date whatever they hold;
 * otherwise they do only when they name a date or time field.
 */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- oxlint's AST nodes are mutable, and `allow` can't name them once a union joins them.
function takesDefaultZone(args: readonly Argument[], index: number, dateOnly: boolean): boolean {
  if (takesDefault(args, index)) return dateOnly;
  const arg = args[index];
  const keys = arg === undefined ? undefined : keysOf(arg);
  if (keys === undefined || keys.has('timeZone')) return false;
  return dateOnly || [...keys].some((key) => DATE_OPTIONS.has(key));
}

export const noDefaultLocale: Rule = {
  meta: {
    type: 'problem',
    docs: { description: 'Disallow an Intl format or a toLocale* call given no locale' },
    messages: {
      noDefaultLocale:
        "`{{name}}` reads the runtime's default locale when it's given none. Take the locale as an argument from the root that builds this code, and pass it here (core and shell, docs/engineering/code-design-principles.md). A test or a story passes a fixed one.",
    },
    schema: [],
  },
  create(context) {
    /** Reports `node`, which calls `name`, when the argument at `index` leaves the default locale. */
    // oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- oxlint's AST nodes are mutable, and `allow` can't name them once a union joins them.
    function check(node: CallNode | NewNode, name: string, index: number) {
      if (takesDefault(node.arguments, index)) {
        context.report({ node, messageId: 'noDefaultLocale', data: { name } });
      }
    }
    return {
      NewExpression(node) {
        const service = serviceOf(node.callee);
        if (service !== undefined) check(node, `Intl.${service}`, 0);
      },
      CallExpression(node) {
        const service = serviceOf(node.callee);
        if (service !== undefined) {
          check(node, `Intl.${service}`, 0);
          return;
        }
        const method = memberName(node.callee);
        if (method === undefined) return;
        if (LOCALE_FIRST.has(method)) check(node, method, 0);
        else if (method === 'localeCompare') check(node, method, 1);
      },
    };
  },
};

export const noDefaultTimeZone: Rule = {
  meta: {
    type: 'problem',
    docs: { description: 'Disallow a date format given no time zone' },
    messages: {
      noDefaultTimeZone:
        "`{{name}}` reads the runtime's default time zone when its options name none. Take the time zone as an argument from the root that builds this code, and pass it as `timeZone` (core and shell, docs/engineering/code-design-principles.md). A plain date or time reads the same in any zone, so pass it 'UTC'.",
    },
    schema: [],
  },
  create(context) {
    /** Reports `node`, which calls `name`, when its options leave the default time zone. */
    // oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- oxlint's AST nodes are mutable, and `allow` can't name them once a union joins them.
    function check(node: CallNode | NewNode, name: string, dateOnly: boolean) {
      if (takesDefaultZone(node.arguments, 1, dateOnly)) {
        context.report({ node, messageId: 'noDefaultTimeZone', data: { name } });
      }
    }
    /** Checks a call or a `new` of `Intl.DateTimeFormat`. */
    // oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- oxlint's AST nodes are mutable, and `allow` can't name them once a union joins them.
    function checkService(node: CallNode | NewNode): boolean {
      if (serviceOf(node.callee) !== 'DateTimeFormat') return false;
      check(node, 'Intl.DateTimeFormat', true);
      return true;
    }
    return {
      NewExpression(node) {
        checkService(node);
      },
      CallExpression(node) {
        if (checkService(node)) return;
        const method = memberName(node.callee);
        if (method === 'toLocaleString') check(node, method, false);
        else if (method !== undefined && DATE_ONLY.has(method)) check(node, method, true);
      },
    };
  },
};

export default {
  meta: { name: 'intl' },
  rules: { 'no-default-locale': noDefaultLocale, 'no-default-time-zone': noDefaultTimeZone },
} as const;
