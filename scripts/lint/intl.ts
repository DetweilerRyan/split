// A local oxlint JS plugin that keeps the runtime's default locale and time zone out of code below a
// composition root. `intl/no-default-locale` reports an Intl format or a `toLocale*` call given no
// locale, and the browser's language. `intl/no-default-time-zone` reports a date format given no
// time zone, and `Temporal.Now` reading the runtime's. intl.md beside this file says what each
// reports and how to fix it.
// Node, and so oxlint, runs this as TypeScript by stripping the types, so use only syntax that
// erases: no enums, namespaces or parameter properties.
import type { Context, Rule, Visitors } from './rule.ts';

/** A call node, as oxlint's visitors are given it. */
type CallNode = Parameters<NonNullable<Visitors['CallExpression']>>[0];

/** An identifier, as oxlint's visitors are given it. */
type IdentifierNode = Parameters<NonNullable<Visitors['Identifier']>>[0];

/** A global these rules follow, and the node that reaches it, as `Intl` or `globalThis.Intl`. */
type FollowedGlobal = { readonly name: string; readonly node: AnyNode };

/** The program's node, as oxlint's visitors are given it. */
type ProgramNode = Parameters<NonNullable<Visitors['Program']>>[0];

/** Any node of oxlint's tree but the program's, which has no parent. */
type AnyNode = NonNullable<IdentifierNode['parent']>;

/** A member expression, as `object.name` or `object[key]`. */
type MemberNode = Extract<AnyNode, { readonly type: 'MemberExpression' }>;

/** A reference to a name, from a scope's analysis. */
type Reference = ReturnType<Context['sourceCode']['getScope']>['through'][number];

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

/** The objects the runtime's globals hang off, through which a global can be reached. */
const GLOBAL_OBJECTS: ReadonlySet<string> = new Set(['globalThis', 'window', 'self']);

/** The globals these rules follow, by name or through a global object. */
const FOLLOWED: ReadonlySet<string> = new Set(['Intl', 'navigator', 'Temporal']);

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

/** The browser's languages, which `navigator` gives. */
const LANGUAGES: ReadonlySet<string> = new Set(['language', 'languages']);

/** The `Temporal.Now` methods that read the runtime's time zone when they're given none. */
const NOW_IN_ZONE: ReadonlySet<string> = new Set([
  'zonedDateTimeISO',
  'plainDateTimeISO',
  'plainDateISO',
  'plainTimeISO',
]);

/** A type's nodes, where a global reaches no value, as in `typeof Intl` or `Intl.NumberFormatOptions`. */
const TYPE_NODES: ReadonlySet<string> = new Set(['TSQualifiedName', 'TSTypeQuery']);

/** The node `node` sits in. The program has none, so it stands for itself. */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- oxlint's AST nodes are mutable, and `allow` can't name them once a union joins them.
function parentOf(node: AnyNode): AnyNode {
  return node.parent ?? node;
}

/**
 * A name in source: an identifier's, a string literal's value, or a template literal's with nothing
 * in it, as in `obj.name`, `obj['name']` or ``obj[`name`]``.
 */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- oxlint's AST nodes are mutable, and `allow` can't name them once a union joins them.
function nameOf(node: AnyNode): string | undefined {
  if (node.type === 'Identifier') return node.name;
  if (node.type === 'Literal') return typeof node.value === 'string' ? node.value : undefined;
  if (node.type !== 'TemplateLiteral' || node.expressions.length > 0) return undefined;
  // With no expressions, a template has one part. Only a tagged template lacks its text, and a tag
  // makes the key a TaggedTemplateExpression, not a TemplateLiteral.
  return node.quasis.reduce((text, part) => `${text}${String(part.value.cooked)}`, '');
}

/** The property a member expression reads, when it's written as a name or a string. */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- oxlint's AST nodes are mutable, and `allow` can't name them once a union joins them.
function propertyName(member: MemberNode): string | undefined {
  if (member.computed && member.property.type === 'Identifier') return undefined;
  return nameOf(member.property);
}

/** The property `node` reads, when it's a member expression that names it, as a call's callee. */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- oxlint's AST nodes are mutable, and `allow` can't name them once a union joins them.
function memberName(node: AnyNode): string | undefined {
  return node.type === 'MemberExpression' ? propertyName(node) : undefined;
}

/** The member expression that reads a property of `node`, when one does, as `node.name` does. */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- oxlint's AST nodes are mutable, and `allow` can't name them once a union joins them.
function readOf(node: AnyNode): MemberNode | undefined {
  const parent = parentOf(node);
  // Stryker disable next-line ConditionalExpression: it only narrows the type. Only a JSX member and a `with` statement also have an `object`: a JSX one names no property `nameOf` reads, and a module can't hold a `with`.
  return parent.type === 'MemberExpression' && parent.object === node ? parent : undefined;
}

/** The property read of `node` and its name, when the read names it, as `node.name` does. */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- oxlint's AST nodes are mutable, and `allow` can't name them once a union joins them.
function namedRead(node: AnyNode) {
  const read = readOf(node);
  if (read === undefined) return undefined;
  const name = propertyName(read);
  return name === undefined ? undefined : { read, name };
}

/**
 * The property read of the global at `node` and its name, as `namedRead` gives them. When the read
 * names none, the global is handed on, so this reports `messageId` at `node`, unless `node` is in a
 * type, where it reaches no value.
 */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- oxlint's AST nodes are mutable, and `allow` can't name them once a union joins them.
function namedReadOrReport(context: Context, node: AnyNode, messageId: string) {
  const named = namedRead(node);
  if (named === undefined && !TYPE_NODES.has(parentOf(node).type)) {
    context.report({ node, messageId });
  }
  return named;
}

/** The call or `new` that calls `node`, when one does. */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- oxlint's AST nodes are mutable, and `allow` can't name them once a union joins them.
function callOf(node: AnyNode) {
  const parent = parentOf(node);
  // Stryker disable next-line ConditionalExpression: it only narrows the type. No other node has a `callee`.
  return (parent.type === 'CallExpression' || parent.type === 'NewExpression') &&
    parent.callee === node
    ? parent
    : undefined;
}

/** Whether `node` is `undefined` or `void` anything, which a default reads as left out. */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- oxlint's AST nodes are mutable, and `allow` can't name them once a union joins them.
function isUndefined(node: AnyNode): boolean {
  if (node.type === 'Identifier') return node.name === 'undefined';
  // Stryker disable next-line ConditionalExpression: it only narrows the type. No other node has a `void` operator.
  return node.type === 'UnaryExpression' && node.operator === 'void';
}

/**
 * The argument at `index`: `'missing'` when it's left out or `undefined`, the argument, or
 * `undefined` when a spread at or before it hides it.
 */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- oxlint's AST nodes are mutable, and `allow` can't name them once a union joins them.
function argumentAt(args: readonly Argument[], index: number) {
  if (args.slice(0, index + 1).some((arg) => arg.type === 'SpreadElement')) return undefined;
  const arg = args[index];
  return arg === undefined || isUndefined(arg) ? 'missing' : arg;
}

/** Whether the locale at `index` leaves the runtime's default in place: missing, or an empty list. */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- oxlint's AST nodes are mutable, and `allow` can't name them once a union joins them.
function takesDefaultLocale(args: readonly Argument[], index: number): boolean {
  const arg = argumentAt(args, index);
  if (arg === 'missing') return true;
  return arg?.type === 'ArrayExpression' && arg.elements.length === 0;
}

/**
 * The keys an object literal gives a value, leaving out any that's `undefined`, which Intl reads as
 * left out. `undefined` when it isn't a literal, or a spread or a computed key hides one.
 */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- oxlint's AST nodes are mutable, and `allow` can't name them once a union joins them.
function keysOf(arg: Argument): ReadonlySet<string> | undefined {
  if (arg.type !== 'ObjectExpression') return undefined;
  const keys = new Set<string>();
  for (const property of arg.properties) {
    if (property.type === 'SpreadElement' || property.computed) return undefined;
    if (!isUndefined(property.value)) keys.add(String(nameOf(property.key)));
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
function takesDefaultZone(args: readonly Argument[], dateOnly: boolean): boolean {
  const arg = argumentAt(args, 1);
  if (arg === 'missing') return dateOnly;
  const keys = arg === undefined ? undefined : keysOf(arg);
  if (keys === undefined || keys.has('timeZone')) return false;
  return dateOnly || [...keys].some((key) => DATE_OPTIONS.has(key));
}

/**
 * What a reference to a global reaches: a property of a global object, as `globalThis.Intl` reaches
 * `Intl`, or else the global it names.
 */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- oxlint's AST nodes are mutable, and `allow` can't name them once a union joins them.
function reached({ identifier }: Reference): FollowedGlobal {
  const named = GLOBAL_OBJECTS.has(identifier.name) ? namedRead(identifier) : undefined;
  return named === undefined
    ? { name: identifier.name, node: identifier }
    : { name: named.name, node: named.read };
}

/**
 * What each reference to a global in the file reaches. A global is a name nothing in the file
 * declares, as `vi.ts` finds `vi`: unresolved, in `through`, or a configured global, such as an env
 * gives, with no definition here. A local of a global's name isn't the global, so it's left out.
 */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- oxlint's AST nodes are mutable, and `allow` can't name them once a union joins them.
function globalsReached(context: Context, program: ProgramNode) {
  const scope = context.sourceCode.getScope(program);
  const configured = [...FOLLOWED, ...GLOBAL_OBJECTS].flatMap((name) => {
    const variable = scope.set.get(name);
    return variable?.defs.length === 0 ? variable.references : [];
  });
  return [...scope.through, ...configured].map(reached);
}

/**
 * Passes each global the file reaches, from `program`, to the check `checks` holds under its name.
 * A global with no check there, such as `Temporal` for a rule about locales, goes to none.
 */
function checkGlobals(
  context: Context,
  // oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- oxlint's AST nodes are mutable, and `allow` can't name them once a union joins them.
  program: ProgramNode,
  // oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- oxlint's AST nodes are mutable, and `allow` can't name them once a union joins them.
  checks: ReadonlyMap<string, (node: AnyNode) => void>,
) {
  for (const global of globalsReached(context, program)) checks.get(global.name)?.(global.node);
}

/**
 * Whether an Intl service, read at `read` and not called there, is used where the rules can see it:
 * a property read on it, as `Intl.NumberFormat.supportedLocalesOf` is, or the right of `instanceof`.
 */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- oxlint's AST nodes are mutable, and `allow` can't name them once a union joins them.
function isServiceSeen(read: MemberNode): boolean {
  const parent = parentOf(read);
  if (readOf(read) !== undefined) return true;
  // Stryker disable next-line ConditionalExpression: it only narrows the type. No other node has an `instanceof` operator.
  return parent.type === 'BinaryExpression' && parent.operator === 'instanceof';
}

export const noDefaultLocale: Rule = {
  meta: {
    type: 'problem',
    docs: { description: 'Disallow an Intl format or a toLocale* call given no locale' },
    messages: {
      noDefaultLocale:
        "`{{name}}` reads the runtime's default locale when it's given none. Take the locale as an argument from the root that builds this code, and pass it here (core and shell, docs/engineering/code-design-principles.md). A test or a story passes a fixed one.",
      language:
        "`{{name}}` is the browser's language, which only a composition root reads. Take the locale as an argument from the root that builds this code (core and shell, docs/engineering/code-design-principles.md). A test or a story passes a fixed one.",
      aliased:
        "Use `Intl` only as `Intl.Name`, and an Intl format only where it's called. Under another name, the intl rules can't see whether it's given a locale or a time zone (scripts/lint/intl.md).",
      navigatorAliased:
        "Use `navigator` only as `navigator.name`. Under another name, the intl rules can't see whether it reads the browser's language (scripts/lint/intl.md).",
    },
    schema: [],
  },
  create(context) {
    /** Reports `node`, which calls `name`, when the argument at `index` leaves the default locale. */
    // oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- oxlint's AST nodes are mutable, and `allow` can't name them once a union joins them.
    function check(node: AnyNode, args: readonly Argument[], name: string, index: number) {
      if (takesDefaultLocale(args, index)) {
        context.report({ node, messageId: 'noDefaultLocale', data: { name } });
      }
    }
    /** Checks `Intl`, at `node`: each format it makes, and each time it's handed on. */
    // oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- oxlint's AST nodes are mutable, and `allow` can't name them once a union joins them.
    function checkIntl(node: AnyNode) {
      const named = namedReadOrReport(context, node, 'aliased');
      if (named === undefined) return;
      if (!SERVICES.has(named.name)) return;
      const call = callOf(named.read);
      if (call !== undefined) check(call, call.arguments, `Intl.${named.name}`, 0);
      else if (!isServiceSeen(named.read))
        context.report({ node: named.read, messageId: 'aliased' });
    }
    /** Reports reading the browser's language from `navigator`, at `node`, and handing it on. */
    // oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- oxlint's AST nodes are mutable, and `allow` can't name them once a union joins them.
    function checkNavigator(node: AnyNode) {
      const named = namedReadOrReport(context, node, 'navigatorAliased');
      if (named === undefined) return;
      if (LANGUAGES.has(named.name)) {
        const name = `navigator.${named.name}`;
        context.report({ node: named.read, messageId: 'language', data: { name } });
      }
    }
    return {
      'Program:exit'(program) {
        checkGlobals(
          context,
          program,
          new Map([
            ['Intl', checkIntl],
            ['navigator', checkNavigator],
          ]),
        );
      },
      CallExpression(node) {
        const method = memberName(node.callee);
        if (LOCALE_FIRST.has(String(method))) check(node, node.arguments, String(method), 0);
        else if (method === 'localeCompare') check(node, node.arguments, method, 1);
      },
    };
  },
};

export const noDefaultTimeZone: Rule = {
  meta: {
    type: 'problem',
    docs: { description: 'Disallow a date format given no time zone' },
    messages: {
      format:
        "`{{name}}` reads the runtime's default time zone when its options name none. Take the time zone as an argument from the root that builds this code, and pass it as `timeZone` (core and shell, docs/engineering/code-design-principles.md). A plain date or time reads the same in any zone, so pass it 'UTC'.",
      method:
        "`{{name}}` reads the runtime's default time zone when its options name none. Take the time zone as an argument from the root that builds this code, and pass it as `timeZone` (core and shell, docs/engineering/code-design-principles.md). A plain date or time reads the same in any zone, so pass it 'UTC'. A `Temporal.ZonedDateTime` carries its own zone and throws when given one, so disable this rule on its line, saying so.",
      now: "`{{name}}` reads the runtime's time zone when it's given none. Take the time zone as an argument from the root that builds this code, and pass it here (core and shell, docs/engineering/code-design-principles.md). A test passes a fixed one.",
      temporalAliased:
        "Use `Temporal` only as `Temporal.Name`, and call `Temporal.Now`'s methods where they're named, as `Temporal.Now.instant()`. Under another name, the intl rules can't see whether it reads the runtime's time zone (scripts/lint/intl.md).",
    },
    schema: [],
  },
  create(context) {
    /** Checks `Intl`, at `node`, for each date format it makes. */
    // oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- oxlint's AST nodes are mutable, and `allow` can't name them once a union joins them.
    function checkIntl(node: AnyNode) {
      const named = namedRead(node);
      const call = named?.name === 'DateTimeFormat' ? callOf(named.read) : undefined;
      if (call !== undefined && takesDefaultZone(call.arguments, true)) {
        context.report({ node: call, messageId: 'format', data: { name: 'Intl.DateTimeFormat' } });
      }
    }
    /**
     * Checks `Temporal`, at `node`, for each `Temporal.Now` call that reads the runtime's zone, and
     * each time `Temporal` or `Temporal.Now` is handed on, or a `Temporal.Now` method isn't called.
     */
    // oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- oxlint's AST nodes are mutable, and `allow` can't name them once a union joins them.
    function checkTemporal(node: AnyNode) {
      const named = namedReadOrReport(context, node, 'temporalAliased');
      if (named === undefined) return;
      if (named.name !== 'Now') return;
      const now = named.read;
      /** Reports `Temporal.Now` handed on, or one of its methods not called where it's named. */
      function handedOn() {
        context.report({ node: now, messageId: 'temporalAliased' });
      }
      const method = namedRead(now);
      if (method === undefined) {
        handedOn();
        return;
      }
      const call = callOf(method.read);
      if (call === undefined) {
        handedOn();
        return;
      }
      const reads =
        method.name === 'timeZoneId' ||
        (NOW_IN_ZONE.has(method.name) && argumentAt(call.arguments, 0) === 'missing');
      if (reads) {
        const name = `Temporal.Now.${method.name}`;
        context.report({ node: call, messageId: 'now', data: { name } });
      }
    }
    return {
      'Program:exit'(program) {
        checkGlobals(
          context,
          program,
          new Map([
            ['Intl', checkIntl],
            ['Temporal', checkTemporal],
          ]),
        );
      },
      CallExpression(node) {
        const method = memberName(node.callee);
        if (method === 'toLocaleString' || DATE_ONLY.has(String(method))) {
          if (takesDefaultZone(node.arguments, method !== 'toLocaleString')) {
            context.report({ node, messageId: 'method', data: { name: String(method) } });
          }
        }
      },
    };
  },
};

export default {
  meta: { name: 'intl' },
  rules: { 'no-default-locale': noDefaultLocale, 'no-default-time-zone': noDefaultTimeZone },
} as const;
