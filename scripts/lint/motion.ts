// A local oxlint JS plugin for what a browser test may wait for. `motion/no-wait` reports each wait
// a motion test, `<module>.motion.browser.test.ts(x)`, builds for itself, out of a timer, a frame,
// a promise or `vi.waitUntil`, where the testing documents allow only the waits they list.
// `motion/no-real-time` reports each wait on real time or real motion in any other browser test,
// `<module>.browser.test.ts(x)`, which runs under reduced motion on simulated time (#438), and in a
// test helper, `<module>.testing.ts(x)`, which works on simulated time and real time (#472).
// `.oxlintrc.json` turns each on for its files. motion.readme.md beside this file says what each
// reports and allows.
// Node, and so oxlint, runs this as TypeScript by stripping the types, so use only syntax that
// erases: no enums, namespaces or parameter properties.

import type { Context, NodeOf, Rule } from './rule.ts';

/** A member read, as oxlint gives it. */
type Member = NodeOf<'MemberExpression'>;

/** The globals that wait for time to pass, or for a frame, rather than for what the test needs. */
const TIMERS: ReadonlySet<string> = new Set([
  'setTimeout',
  'setInterval',
  'requestAnimationFrame',
  'requestIdleCallback',
]);

/**
 * The timers that wait for time to pass, in a browser test. A frame isn't among them: on a fake
 * clock, it's the page rendering what the test's last step changed, not time passing.
 */
const CLOCK_TIMERS: ReadonlySet<string> = new Set([
  'setTimeout',
  'setInterval',
  'requestIdleCallback',
]);

/**
 * What the repository gives that runs on a real clock: the real scheduler. The helpers that wait on
 * real motion or a real clock are in `<module>.motion.testing.ts(x)` files, which rev-dep keeps to
 * motion tests.
 */
const REAL_TIME_HELPERS: ReadonlySet<string> = new Set(['createScheduler']);

/** The events that start or end an animation or a transition, which a wait for one listens for. */
const ANIMATION_EVENTS: ReadonlySet<string> = new Set([
  'animationstart',
  'animationend',
  'animationcancel',
  'animationiteration',
  'transitionrun',
  'transitionstart',
  'transitionend',
  'transitioncancel',
]);

/**
 * What gives the animations the page plays, or plays one: a wait on real motion once awaited, or
 * once its `finished` is read. Read and checked at once, as `getAnimations()` in an assertion, it
 * waits for nothing.
 */
const ANIMATION_MEMBERS: ReadonlySet<string> = new Set([
  'getAnimations',
  'activeViewTransition',
  'animate',
]);

/** The kinds of node a loop is, whose body runs again and again. */
const LOOPS: ReadonlySet<string> = new Set([
  'ForStatement',
  'ForInStatement',
  'ForOfStatement',
  'WhileStatement',
  'DoWhileStatement',
]);

/** The kinds of node a function is, which runs when it's called, not where it's written. */
const FUNCTIONS: ReadonlySet<string> = new Set([
  'FunctionDeclaration',
  'FunctionExpression',
  'ArrowFunctionExpression',
]);

/** The names the page's global object goes by, through which a timer can be reached. */
const GLOBAL_OBJECTS: ReadonlySet<string> = new Set(['window', 'globalThis', 'self']);

const WHY =
  'docs/engineering/testing/component-and-hook-testing.md#writing-one lists the waits a test may make';

/** The name a member read reads: `name` in `a.name` or `a['name']`, when it's written out. */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- oxlint's AST nodes are mutable, and `allow` can't name them once a union joins them.
function memberName(node: Member): string | undefined {
  if (!node.computed && node.property.type === 'Identifier') return node.property.name;
  if (node.property.type === 'Literal' && typeof node.property.value === 'string') {
    return node.property.value;
  }
  return undefined;
}

/**
 * The references to the global `name` in the file: unresolved ones, as with the repository's
 * config, and those to a global the linter's config declares, which the file doesn't define.
 */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- oxlint's AST nodes are mutable, and `allow` can't name them once a union joins them.
function globalReferences(context: Context, node: NodeOf<'Program'>, name: string) {
  const scope = context.sourceCode.getScope(node);
  const configured = scope.set.get(name);
  return [
    ...scope.through.filter((reference) => reference.identifier.name === name),
    ...(configured?.defs.length === 0 ? configured.references : []),
  ];
}

export const noWait: Rule = {
  meta: {
    type: 'problem',
    docs: { description: 'Disallow a wait a motion test builds for itself' },
    messages: {
      timer: `Wait for what the test needs, not for \`{{name}}\`: a timer or a frame lands on a different frame each run. Record over a window with \`animationsWithin\`, or wait for animations or a scroll to start or end, as ${WHY}.`,
      waitUntil: `Assert with \`expect.poll\` or \`vi.waitFor\`, not \`vi.waitUntil\`, which waits without asserting anything: ${WHY}.`,
      promise: `Wait through a helper that names what it waits for, such as \`scrollEnds()\`, not a promise built here: ${WHY}.`,
    },
    schema: [],
  },
  create(context) {
    return {
      // A timer reached through the global object, as `window.setTimeout`.
      MemberExpression(node) {
        const name = memberName(node);
        if (
          name !== undefined &&
          TIMERS.has(name) &&
          node.object.type === 'Identifier' &&
          GLOBAL_OBJECTS.has(node.object.name)
        ) {
          context.report({ node, messageId: 'timer', data: { name } });
        }
        // `vi.waitUntil`, Vitest's retry that asserts nothing. vi/by-name keeps `vi` by its name.
        if (
          name === 'waitUntil' &&
          node.object.type === 'Identifier' &&
          node.object.name === 'vi'
        ) {
          context.report({ node, messageId: 'waitUntil' });
        }
      },
      'Program:exit'(node) {
        // `new Promise(…)` and `Promise.withResolvers()`, of the global `Promise`.
        for (const reference of globalReferences(context, node, 'Promise')) {
          const { identifier } = reference;
          const { parent } = identifier;
          if (
            (parent.type === 'NewExpression' && parent.callee === identifier) ||
            (parent.type === 'MemberExpression' &&
              parent.object === identifier &&
              memberName(parent) === 'withResolvers')
          ) {
            context.report({ node: parent, messageId: 'promise' });
          }
        }
        // A timer by its own name, called or handed on, as `new Promise(requestAnimationFrame)`.
        for (const name of TIMERS) {
          for (const reference of globalReferences(context, node, name)) {
            context.report({ node: reference.identifier, messageId: 'timer', data: { name } });
          }
        }
      },
    };
  },
};

/** A node and the nodes it stands in, as far as a rule walks up from it. */
type Walked = {
  readonly type: string;
  readonly parent?: Walked | null;
  readonly computed?: boolean;
  readonly property?: { readonly type: string; readonly name?: unknown };
  readonly name?: unknown;
  readonly object?: Walked;
  readonly callee?: Walked;
  readonly expression?: unknown;
  readonly left?: unknown;
  readonly id?: Walked | null;
  readonly arguments?: readonly Walked[];
  readonly value?: unknown;
  readonly expressions?: readonly unknown[];
  readonly quasis?: readonly { readonly value: { readonly cooked?: string | null } }[];
};

/** The kinds of node that wrap an expression and read nothing more of it. */
const WRAPPERS: ReadonlySet<string> = new Set([
  'ChainExpression',
  'TSNonNullExpression',
  'TSAsExpression',
  'TSSatisfiesExpression',
  'ParenthesizedExpression',
]);

/** The `Promise` methods that wait for every promise, or any, of what they're given. */
const PROMISE_COMBINATORS: ReadonlySet<string> = new Set(['all', 'allSettled', 'any', 'race']);

/**
 * The expression `node` is the start of, up through each member it's read from, each call of it,
 * and each wrapper, as `document.getAnimations().map(…)` from `document.getAnimations`, and the
 * members read on the way.
 */
function chainFrom(node: Walked): { readonly top: Walked; readonly members: readonly Walked[] } {
  let top = node;
  const members: Walked[] = [];
  for (let up = top.parent; up !== undefined && up !== null; up = up.parent) {
    const continues =
      (up.type === 'MemberExpression' && up.object === top) ||
      (up.type === 'CallExpression' && up.callee === top) ||
      (WRAPPERS.has(up.type) && up.expression === top);
    if (!continues) break;
    if (up.type === 'MemberExpression') members.push(up);
    top = up;
  }
  return { top, members };
}

/** Whether `node` is `Promise.all(…)`, or another of the combinators, of the global `Promise`. */
function isPromiseCombinator(node: Walked): boolean {
  if (node.type !== 'CallExpression') return false;
  const { callee } = node;
  const object = callee?.object;
  return (
    callee?.type === 'MemberExpression' &&
    callee.computed !== true &&
    object?.type === 'Identifier' &&
    object.name === 'Promise' &&
    typeof callee.property?.name === 'string' &&
    PROMISE_COMBINATORS.has(callee.property.name)
  );
}

/** `node` with whatever wraps it in a type or in brackets taken off, as `window` in `(window as Window)`. */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- oxlint's AST nodes are mutable, and `allow` can't name them once a union joins them.
function unwrapped(node: Member['object']): Member['object'] {
  let at: Member['object'] = node;
  while (
    at.type === 'TSAsExpression' ||
    at.type === 'TSSatisfiesExpression' ||
    at.type === 'TSNonNullExpression' ||
    at.type === 'ParenthesizedExpression' ||
    at.type === 'ChainExpression'
  ) {
    at = at.expression;
  }
  return at;
}

/**
 * Whether `node` runs again and again: in a loop's body, or in a function a `new` expression in
 * one is given, as the executor of `new Promise((resolve) => requestAnimationFrame(resolve))`.
 */
function inLoop(node: Walked): boolean {
  for (let at = node.parent; at !== undefined && at !== null; at = at.parent) {
    if (LOOPS.has(at.type)) return true;
    if (FUNCTIONS.has(at.type) && at.parent?.type !== 'NewExpression') return false;
  }
  return false;
}

/**
 * Whether what `node` reads is waited on: its `finished` read, as `el.animate(…).finished`, the
 * read itself awaited, as `await document.activeViewTransition?.finished`, or a `Promise.all` over
 * it awaited, as `await Promise.all(document.getAnimations().map(…))`. Not an `await` of something
 * else it's handed to, as `await expect(document.getAnimations()).toStrictEqual([])`.
 */
function waitedOn(node: Walked): boolean {
  const { top, members } = chainFrom(node);
  if (members.some((member) => member.computed !== true && member.property?.name === 'finished')) {
    return true;
  }
  const { parent } = top;
  if (parent?.type === 'AwaitExpression') return true;
  if (parent === undefined || parent === null || !isPromiseCombinator(parent)) return false;
  return chainFrom(parent).top.parent?.type === 'AwaitExpression';
}

/** Whether `node` is assigned to, as `row.onanimationend` in `row.onanimationend = done`. */
function assigned(node: Walked): boolean {
  return node.parent?.type === 'AssignmentExpression' && node.parent.left === node;
}

/** The name a function goes by: its own, or the variable's it's assigned to, as `look` in `const look = () => …`. */
function nameOf(fn: Walked): unknown {
  if (fn.id !== undefined && fn.id !== null) return fn.id.name;
  const holder = fn.parent;
  return holder?.type === 'VariableDeclarator' ? holder.id?.name : undefined;
}

/**
 * The function `node` is written in that goes by `name`, the nearest first, as `look` for `look` in
 * `function look() { requestAnimationFrame(look); }`.
 */
function enclosingNamed(node: Walked, name: unknown): Walked | undefined {
  if (typeof name !== 'string') return undefined;
  for (let at = node.parent; at !== undefined && at !== null; at = at.parent) {
    if (FUNCTIONS.has(at.type) && nameOf(at) === name) return at;
  }
  return undefined;
}

/**
 * Whether `node`, the first argument of a `requestAnimationFrame` call, names the function the call
 * stands in, as `look` in `function look() { requestAnimationFrame(look); }`: a frame after a frame,
 * until the function stops asking, with no loop written out.
 */
function asksAgain(node: Walked): boolean {
  return node.type === 'Identifier' && enclosingNamed(node, node.name) !== undefined;
}

/**
 * Whether `node` is written in a function among `selfCalling`, which calls itself, as `again` in
 * `async function again() { await new Promise(requestAnimationFrame); if (…) return again(); }`.
 */
function inSelfCalling(node: Walked, selfCalling: ReadonlySet<Walked>): boolean {
  for (let at = node.parent; at !== undefined && at !== null; at = at.parent) {
    if (selfCalling.has(at)) return true;
  }
  return false;
}

/** The text `node` writes out, when it's a string or a template literal with nothing in it. */
function stringOf(node: Walked | undefined): string | undefined {
  if (node?.type === 'Literal' && typeof node.value === 'string') return node.value;
  if (node?.type === 'TemplateLiteral' && node.expressions?.length === 0) {
    return node.quasis?.[0]?.value.cooked ?? undefined;
  }
  return undefined;
}

/**
 * Whether `callee`, a `requestAnimationFrame` named or read from the window, is called with the
 * function it stands in, as `requestAnimationFrame(look)` inside `look`.
 */
function framesAgain(callee: Walked): boolean {
  let at = callee;
  while (at.parent?.type === 'ChainExpression') at = at.parent;
  const call = at.parent;
  if (call?.type !== 'CallExpression' || call.callee !== at) return false;
  const [first] = call.arguments ?? [];
  return first !== undefined && asksAgain(first);
}

/** Whether the rule's options, as `.oxlintrc.json` gives them, say the file is a test helper. */
function forHelpers(options: readonly unknown[]): boolean {
  return Reflect.get(Object(options[0]), 'helpers') === true;
}

const REAL_TIME_WHY =
  'a browser test runs under reduced motion on simulated time, a test helper works on simulated and real time, and only a motion test and its motion helpers wait on real ones (docs/engineering/testing/testing-conventions.md#which-project-a-test-belongs-in)';

/**
 * Whether `node` is `expect.poll(…)`, `expect.element(…)`, `vi.waitFor(…)` or `vi.waitUntil(…)`:
 * Vitest's retries, which take an `interval`.
 */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- oxlint's AST nodes are mutable, and `allow` can't name them once a union joins them.
function isRetry(node: NodeOf<'CallExpression'>) {
  const { callee } = node;
  if (callee.type !== 'MemberExpression' || callee.object.type !== 'Identifier') return false;
  const name = memberName(callee);
  return (
    (callee.object.name === 'expect' && (name === 'poll' || name === 'element')) ||
    (callee.object.name === 'vi' && (name === 'waitFor' || name === 'waitUntil'))
  );
}

export const noRealTime: Rule = {
  meta: {
    type: 'problem',
    docs: { description: 'Disallow a wait on real time or real motion outside a motion test' },
    messages: {
      timer: `Move a fake scheduler on by hand, not with \`{{name}}\`: ${REAL_TIME_WHY}.`,
      frames: `Don't wait frame after frame with \`requestAnimationFrame\` in a loop, or in the function it asks for again, which waits for time to pass: ${REAL_TIME_WHY}.`,
      helper: `\`{{name}}\` runs on a real clock, so the test belongs in its module's motion file, and a helper takes its scheduler from the test: ${REAL_TIME_WHY}.`,
      event: `Don't wait for \`{{name}}\`: ${REAL_TIME_WHY}.`,
      motion: `\`{{name}}\` turns motion back on, which a motion test does: ${REAL_TIME_WHY}.`,
      animation: `Don't wait for \`{{name}}\`'s animations to finish, which is a motion test's wait: ${REAL_TIME_WHY}.`,
      interval: `Don't set a retry's \`interval\`, which waits for time to pass: ${REAL_TIME_WHY}.`,
      scroll: `\`{{name}}\` waits on the browser's own scrolling, which runs on real time, so it belongs in the module's \`.motion.testing\` file: ${REAL_TIME_WHY}.`,
    },
    schema: [
      {
        type: 'object',
        properties: { helpers: { type: 'boolean' } },
        additionalProperties: false,
      },
    ],
  },
  create(context) {
    // A test helper's own checks: the browser's own scrolling, which a browser test may still
    // wait for, as the readme says, but a helper both kinds of test import may not.
    const helpers = forHelpers(context.options);
    // The names the file imports a module under, as `clock` in `import * as clock from '…'`.
    const namespaces = new Set<string>();
    // Each `requestAnimationFrame`, decided on once the file's walked, and the functions that call
    // themselves, as `look` in `function look() { requestAnimationFrame(() => look()); }`.
    const frames: (Member | NodeOf<'Identifier'>)[] = [];
    const selfCalling = new Set<Walked>();
    return {
      ImportNamespaceSpecifier(node) {
        namespaces.add(node.local.name);
      },
      // A timer or a frame reached through the global object, an animation waited on, motion
      // turned back on, and a handler for an animation's event, as `row.onanimationend = done`.
      MemberExpression(node) {
        const name = memberName(node);
        if (name === undefined) return;
        const object = unwrapped(node.object);
        const ofWindow = object.type === 'Identifier' && GLOBAL_OBJECTS.has(object.name);
        if (ofWindow && CLOCK_TIMERS.has(name)) {
          context.report({ node, messageId: 'timer', data: { name } });
        }
        if (ofWindow && name === 'requestAnimationFrame') frames.push(node);
        if (ANIMATION_MEMBERS.has(name) && waitedOn(node)) {
          context.report({ node, messageId: 'animation', data: { name } });
        }
        if (name === 'emulateReducedMotion') {
          context.report({ node, messageId: 'motion', data: { name } });
        }
        if (name.startsWith('on') && ANIMATION_EVENTS.has(name.slice(2)) && assigned(node)) {
          context.report({ node, messageId: 'event', data: { name: name.slice(2) } });
        }
        // The real scheduler, read from a namespace the file imports, as `clock.createScheduler`.
        if (
          REAL_TIME_HELPERS.has(name) &&
          object.type === 'Identifier' &&
          namespaces.has(object.name)
        ) {
          context.report({ node, messageId: 'helper', data: { name } });
        }
        if (helpers && name === 'onscrollend' && assigned(node)) {
          context.report({ node, messageId: 'scroll', data: { name: 'scrollend' } });
        }
        // The wheel, which the browser scrolls for smoothly, on real time.
        if (
          helpers &&
          name === 'wheel' &&
          object.type === 'Identifier' &&
          object.name === 'userEvent'
        ) {
          context.report({ node, messageId: 'scroll', data: { name: 'userEvent.wheel' } });
        }
      },
      // The real scheduler, however the file imports it.
      ImportSpecifier(node) {
        const { imported } = node;
        const name = imported.type === 'Identifier' ? imported.name : String(imported.value);
        if (REAL_TIME_HELPERS.has(name)) {
          context.report({ node, messageId: 'helper', data: { name } });
        }
      },
      CallExpression(node) {
        // A call of the function it's written in, which then calls itself.
        if (node.callee.type === 'Identifier') {
          const fn = enclosingNamed(node, node.callee.name);
          if (fn !== undefined) selfCalling.add(fn);
        }
        // A listener for an animation's or a transition's event, as `addEventListener('animationend', …)`.
        const [first, second] = node.arguments;
        const listened =
          node.callee.type === 'MemberExpression' && memberName(node.callee) === 'addEventListener'
            ? stringOf(first)
            : undefined;
        if (first !== undefined && listened !== undefined && ANIMATION_EVENTS.has(listened)) {
          context.report({ node: first, messageId: 'event', data: { name: listened } });
        }
        // In a helper, a listener for the end of a scroll, which the browser may animate.
        if (helpers && first !== undefined && listened === 'scrollend') {
          context.report({ node: first, messageId: 'scroll', data: { name: 'scrollend' } });
        }
        // A retry at a pace of its own, as a wait for something to stay still for a while.
        if (isRetry(node) && second?.type === 'ObjectExpression') {
          for (const property of second.properties) {
            if (
              property.type === 'Property' &&
              !property.computed &&
              property.key.type === 'Identifier' &&
              property.key.name === 'interval'
            ) {
              context.report({ node: property, messageId: 'interval' });
            }
          }
        }
      },
      'Program:exit'(node) {
        // A timer by its own name, called or handed on.
        for (const name of CLOCK_TIMERS) {
          for (const reference of globalReferences(context, node, name)) {
            context.report({ node: reference.identifier, messageId: 'timer', data: { name } });
          }
        }
        // A frame in a loop, or in a function that asks for itself again or calls itself: one
        // frame after another, until time has passed.
        for (const reference of globalReferences(context, node, 'requestAnimationFrame')) {
          frames.push(reference.identifier);
        }
        for (const frame of frames) {
          if (inLoop(frame) || framesAgain(frame) || inSelfCalling(frame, selfCalling)) {
            context.report({ node: frame, messageId: 'frames' });
          }
        }
      },
    };
  },
};

export default {
  meta: { name: 'motion' },
  rules: { 'no-wait': noWait, 'no-real-time': noRealTime },
} as const;
