// A local oxlint JS plugin for what a browser test may wait for. `motion/no-wait` reports each wait
// a motion test, `<module>.motion.browser.test.ts(x)`, builds for itself, out of a timer, a frame,
// a promise or `vi.waitUntil`, where the testing documents allow only the waits they list.
// `motion/no-real-time` reports each wait on real time or real motion in any other browser test,
// `<module>.browser.test.ts(x)`, which runs under reduced motion on simulated time (#438), and in a
// test helper, `<module>.testing.ts(x)`, which works on simulated time and real time (#472).
// Three more keep a motion test from passing or failing by how busy the machine is (#483):
// `motion/no-raw-touch` reports a touch sent straight to the browser, `motion/no-tight-window` a
// recording window an action's round trip can use up, and `motion/named-timing` a timing check
// whose failure wouldn't say why.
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
  readonly start?: number;
  readonly end?: number;
  readonly parent?: Walked | null;
  readonly computed?: boolean;
  readonly property?: { readonly type: string; readonly name?: unknown; readonly value?: unknown };
  readonly name?: unknown;
  readonly object?: Walked;
  readonly callee?: Walked;
  readonly expression?: Walked | boolean;
  readonly left?: Walked;
  readonly right?: Walked;
  readonly consequent?: unknown;
  readonly alternate?: unknown;
  readonly argument?: Walked | null;
  readonly key?: Walked;
  readonly operator?: unknown;
  readonly id?: Walked | null;
  readonly arguments?: readonly Walked[];
  readonly value?: unknown;
  readonly raw?: unknown;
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

/** The DevTools commands that send a touch, which answer before the page has handled it. */
const TOUCH_COMMANDS: ReadonlySet<string> = new Set([
  'Input.dispatchTouchEvent',
  'Input.synthesizeTapGesture',
]);

const MOTION_WHY = 'docs/engineering/testing/motion-testing.md#writing-one';

export const noRawTouch: Rule = {
  meta: {
    type: 'problem',
    docs: { description: 'Disallow a touch a motion test sends straight to the browser' },
    messages: {
      touch: `Send a touch through a helper in a \`.testing\` or \`.motion.testing\` file that waits for the page to handle it, not with \`{{command}}\`, which answers before the page's listeners have run: ${MOTION_WHY}.`,
    },
    schema: [],
  },
  create(context) {
    return {
      // Whatever it's sent through, as `cdp().send(…)`, or a session the test keeps.
      CallExpression(node) {
        const { callee } = node;
        if (callee.type !== 'MemberExpression' || memberName(callee) !== 'send') return;
        const command = stringOf(node.arguments[0]);
        if (command !== undefined && TOUCH_COMMANDS.has(command)) {
          context.report({ node, messageId: 'touch', data: { command } });
        }
      },
    };
  },
};

/** What `vitest/browser` gives that acts on the page through a round trip to the browser. */
const ROUND_TRIPS: ReadonlySet<string> = new Set(['userEvent', 'cdp', 'page']);

/**
 * The members of a locator that look on the page from inside it, with no round trip. What they give
 * is the page's, so a wait for it isn't one either.
 */
const IN_PAGE: ReadonlySet<unknown> = new Set(['element', 'elements', 'query', 'findElement']);

/** A variable, as oxlint's scope analysis gives it. */
type Variable = ReturnType<Context['sourceCode']['getDeclaredVariables']>[number];

/** The nearest node `node` stands in that `is` holds for. */
function enclosing(node: Walked, is: (at: Walked) => boolean): Walked | undefined {
  for (let at = node.parent; at !== undefined && at !== null; at = at.parent) {
    if (is(at)) return at;
  }
  return undefined;
}

/** The function `node` is written in, or `undefined` at the top of the file. */
function functionOf(node: Walked): Walked | undefined {
  return enclosing(node, ({ type }) => FUNCTIONS.has(type));
}

/** The `await` `node` stands under, in its own function. */
function awaitOf(node: Walked): Walked | undefined {
  const at = enclosing(node, ({ type }) => type === 'AwaitExpression' || FUNCTIONS.has(type));
  return at?.type === 'AwaitExpression' ? at : undefined;
}

/** Where the first `await` of what `variables` hold starts, or `undefined` if nothing awaits them. */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- oxlint's scope analysis is mutable.
function firstAwaited(variables: readonly Variable[]): number | undefined {
  const starts = variables
    .flatMap(({ references }) => references.map(({ identifier }) => awaitOf(identifier)?.start))
    .filter((start) => start !== undefined);
  return starts.length === 0 ? undefined : Math.min(...starts);
}

export const noTightWindow: Rule = {
  meta: {
    type: 'problem',
    docs: { description: "Disallow a fixed recording window around an action's round trip" },
    messages: {
      window: `Record with \`recordAnimations\` until the change has played, or, if nothing should play, on over a window that starts after the action, not over this one: the test awaits \`{{action}}\` inside it, and on a busy machine its round trip can use the window up: ${MOTION_WHY}.`,
    },
    schema: [],
  },
  create(context) {
    const windows: NodeOf<'CallExpression'>[] = [];
    // What each expression is declared as, as `played` for `animationsWithin(600)`.
    const declared = new Map<Walked, readonly Variable[]>();
    // The expressions a `const` holds, whose value no later write changes.
    const constants = new Set<Walked>();
    // Each use of what acts on the page, however the file names it, and which of them it is.
    const uses = new Map<Walked, string>();
    return {
      ImportDeclaration(node) {
        if (node.source.value !== 'vitest/browser') return;
        for (const specifier of node.specifiers) {
          if (specifier.type !== 'ImportSpecifier') continue;
          const { imported } = specifier;
          const action = imported.type === 'Identifier' ? imported.name : String(imported.value);
          if (!ROUND_TRIPS.has(action)) continue;
          const [variable] = context.sourceCode.getDeclaredVariables(specifier);
          for (const { identifier } of variable?.references ?? []) uses.set(identifier, action);
        }
      },
      VariableDeclarator(node) {
        if (node.init === null) return;
        declared.set(node.init, context.sourceCode.getDeclaredVariables(node));
        if (node.parent.type === 'VariableDeclaration' && node.parent.kind === 'const') {
          constants.add(node.init);
        }
      },
      CallExpression(node) {
        if (node.callee.type === 'Identifier' && node.callee.name === 'animationsWithin') {
          windows.push(node);
        }
      },
      'Program:exit'() {
        const actions: { action: string; start: number; within: Walked | undefined }[] = [];
        // A map's own loop goes on to the uses added to it on the way.
        for (const [identifier, action] of uses) {
          const { top, members } = chainFrom(identifier);
          if (members.some((member) => IN_PAGE.has(readName(member)))) continue;
          // Awaited itself, not handed to an assertion, as a locator of `page`'s is.
          if (top.parent?.type === 'AwaitExpression') {
            const { start } = top.parent;
            actions.push({ action, start: Number(start), within: functionOf(top) });
          }
          // Kept in a `const`, as `button` in `const button = page.getByRole('button')`.
          const kept = constants.has(top) ? (declared.get(top) ?? []) : [];
          for (const { references } of kept) {
            for (const reference of references) uses.set(reference.identifier, action);
          }
        }
        for (const node of windows) {
          const until = firstAwaited(declared.get(chainFrom(node).top) ?? []);
          if (until === undefined) continue;
          const inside = actions.find(
            ({ start, within }) => start > node.end && start < until && within === functionOf(node),
          );
          if (inside !== undefined) {
            context.report({ node, messageId: 'window', data: { action: inside.action } });
          }
        }
      },
    };
  },
};

/** What an assertion's chain holds before its matcher. */
const MODIFIERS: ReadonlySet<unknown> = new Set(['not', 'resolves', 'rejects']);

/** The matchers that check a value is past a threshold. */
const THRESHOLDS: ReadonlySet<unknown> = new Set([
  'toBeLessThan',
  'toBeLessThanOrEqual',
  'toBeGreaterThan',
  'toBeGreaterThanOrEqual',
]);

/** The matchers that ask a yes or no of a value. */
const YES_OR_NO: ReadonlySet<unknown> = new Set([
  'toBeTruthy',
  'toBeFalsy',
  'toBeDefined',
  'toBeUndefined',
  'toBeNull',
  'toBeNaN',
]);

/** The matchers that ask a yes or no when given `true`, `false`, `null` or `undefined`. */
const EQUALITIES: ReadonlySet<unknown> = new Set(['toBe', 'toEqual', 'toStrictEqual']);

/** The comparisons that give `true` or `false` for two times. */
const COMPARISONS: ReadonlySet<unknown> = new Set(['<', '<=', '>', '>=']);

/** The name a node reads: `now` for `now`, `performance.now` and `performance['now']`. */
function readName(node: Walked | undefined): unknown {
  if (node?.type === 'Identifier') return node.name;
  if (node?.type !== 'MemberExpression') return undefined;
  return node.computed === true ? node.property?.value : node.property?.name;
}

/** The matcher an assertion ends in: its name, whether `.not` comes before it, and what it's given. */
type Matcher = {
  readonly name: unknown;
  readonly negated: boolean;
  readonly given: Walked | undefined;
};

/** The matcher an `expect(…)`, or `expect.poll(…)`, ends in. */
function matcherOf(expectation: Walked): Matcher {
  const { members } = chainFrom(expectation);
  const at = members.findIndex((member) => !MODIFIERS.has(readName(member)));
  const matcher = members[at];
  return {
    name: readName(matcher),
    negated: members.slice(0, at).some((member) => readName(member) === 'not'),
    given: matcher?.parent?.arguments?.[0],
  };
}

/** Whether `node` is `true`, `false`, `null` or `undefined`, written out. */
function isYesOrNo(node: Walked | undefined): boolean {
  if (node?.type === 'Identifier') return node.name === 'undefined';
  return node?.type === 'Literal' && (typeof node.value === 'boolean' || node.raw === 'null');
}

/** Whether a matcher's failure says only that a value wasn't so, not what the test waited to see. */
function saysLittle({ name, negated, given }: Matcher): boolean {
  return (
    negated ||
    THRESHOLDS.has(name) ||
    YES_OR_NO.has(name) ||
    (EQUALITIES.has(name) && isYesOrNo(given))
  );
}

/** Whether `node` is a message that says something: not left out, nor an empty string. */
function isMessage(node: Walked | undefined): boolean {
  return node !== undefined && stringOf(node)?.trim() !== '';
}

/** What a call may be given. */
type Expression = NodeOf<'CallExpression'>['arguments'][number];

/** Whether `options`, as `expect.poll` takes them, hold a message, or might, as `waiting` does. */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- oxlint's AST nodes are mutable, and `allow` can't name them once a union joins them.
function pollNamed(options: Expression | undefined): boolean {
  if (options === undefined) return false;
  if (options.type !== 'ObjectExpression') return true;
  return options.properties.some(
    (property) =>
      property.type === 'SpreadElement' ||
      (readName(property.key) === 'message' && isMessage(property.value)),
  );
}

/** The members that hold a time on the page's clock: an event's, and an animation's start. */
const CLOCK_MEMBERS: ReadonlySet<unknown> = new Set(['timeStamp', 'startTime']);

/**
 * Whether `node` reads a moment the page gives, an event's time or an animation's start, or takes
 * one out of an object, as `{ startTime }` does.
 */
function readsMoment(node: Walked): boolean {
  if (node.type === 'Property') return CLOCK_MEMBERS.has(readName(node.key));
  return node.type === 'MemberExpression' && CLOCK_MEMBERS.has(readName(node));
}

/** Whether `node` reads the time it is now on the page's clock. */
function readsNow(node: Walked): boolean {
  if (node.type === 'CallExpression') {
    const { callee } = node;
    return readName(callee) === 'now' && readName(callee?.object) === 'performance';
  }
  return (
    node.type === 'MemberExpression' &&
    readName(node) === 'currentTime' &&
    readName(node.object) === 'timeline'
  );
}

/** Whether a call gives back the number it's given, as `Number(at)` and `Math.round(at)` do. */
function keepsNumber({ callee }: Walked): boolean {
  return (
    (callee?.type === 'Identifier' && callee.name === 'Number') ||
    (callee?.type === 'MemberExpression' && readName(callee.object) === 'Math')
  );
}

/** The kinds of node whose value is worked out from the expressions they hold. */
const CARRIERS: ReadonlySet<string> = new Set([
  ...WRAPPERS,
  'BinaryExpression',
  'LogicalExpression',
  'ConditionalExpression',
  'UnaryExpression',
  'AwaitExpression',
  'AssignmentExpression',
]);

/** The expressions `node`'s value is worked out from, as both sides of `at - since`. */
function partsOf(node: Walked): readonly Walked[] {
  if (node.type === 'CallExpression') return keepsNumber(node) ? (node.arguments ?? []) : [];
  if (!CARRIERS.has(node.type)) return [];
  const { left, right, consequent, alternate, argument, expression } = node;
  return [left, right, consequent, alternate, argument, expression].filter(
    (part): part is Walked => typeof part === 'object' && part !== null,
  );
}

/** Whether the assignment to the name `write` certainly runs before `read`, whenever that's reached. */
function runsBefore(write: Walked, read: Walked): boolean {
  // The assignment or the declaration, then its statement, then the block that holds it.
  const statement = write.parent?.parent;
  const block = statement?.parent;
  return (
    (statement?.type === 'ExpressionStatement' || statement?.type === 'VariableDeclaration') &&
    (block?.type === 'BlockStatement' || block?.type === 'Program') &&
    Number(statement.end) <= Number(read.start) &&
    (block.type === 'Program' || enclosing(read, (at) => at === block) !== undefined)
  );
}

/**
 * The values `variable` may hold where `read` reads it: all that are written to it, but those
 * before an assignment that certainly runs first, and replaces them. One in a branch or a loop may
 * not have run, so it replaces nothing. One in another function may run at any time, so it neither
 * replaces one nor is replaced.
 */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- oxlint's scope analysis is mutable.
function heldAt(variable: Variable, read: Walked): readonly Walked[] {
  const writes = variable.references.flatMap((reference) => {
    const { identifier, writeExpr } = reference;
    if (!reference.isWrite() || writeExpr === null) return [];
    // Taken out of an object, or worked on what was there, as in `held -= since`, or given as it is.
    const value: Walked =
      identifier.parent.type === 'Property' || reference.isRead() ? identifier.parent : writeExpr;
    const replaces = runsBefore(identifier, read);
    const elsewhere = functionOf(identifier) !== functionOf(read);
    return [{ value, start: identifier.start, replaces, elsewhere }];
  });
  const last = Math.max(...writes.filter(({ replaces }) => replaces).map(({ start }) => start));
  return writes
    .filter(({ start, elsewhere }) => elsewhere || start >= last)
    .map(({ value }) => value);
}

/** What gives the values a name may hold where it's read. */
type Given = (identifier: Walked) => readonly Walked[];

/**
 * What says what a name in the file was given, by where it's read: each value its variable may hold
 * there, or for a parameter, what it's declared in, as the `{ startTime }` that takes it out of an
 * object.
 */
function givenTo(context: Context): Given {
  const variables = new Map<Walked, Variable | null>(
    context.sourceCode.scopeManager.scopes.flatMap(({ references }) =>
      references.map(({ identifier, resolved }) => [identifier, resolved] as const),
    ),
  );
  return (identifier) => {
    const variable = variables.get(identifier);
    if (variable === undefined || variable === null) return [];
    const parameters = variable.defs.filter(({ type }) => type === 'Parameter');
    return [...heldAt(variable, identifier), ...parameters.map(({ name }) => name.parent)];
  };
}

/** Whether `node` is worked out from a time on the page's clock, through the names in between. */
function fromClock(node: Walked, given: Given): boolean {
  const reached = new Set([node]);
  // A set's own loop goes on to what's added to it on the way.
  for (const at of reached) {
    if (readsMoment(at) || readsNow(at)) return true;
    for (const part of [...partsOf(at), ...given(at)]) reached.add(part);
  }
  return false;
}

/**
 * The values `node` gives on as they came: what it wraps, or what its name may hold, or `[]` for
 * anything else, such as a sum or a choice. In `at ?? 0`, the 0 only stands in for no value.
 */
function givenOn(node: Walked, given: Given): readonly Walked[] {
  if (node.type === 'Identifier') return given(node);
  if (node.type === 'LogicalExpression' && node.operator === '??') return partsOf(node).slice(0, 1);
  return WRAPPERS.has(node.type) || node.type === 'CallExpression' ? partsOf(node) : [];
}

/**
 * Which moment the page gives `node` certainly is, as it came: `timeStamp` for an event's time,
 * `startTime` for an animation's start, or `undefined` for anything else, such as a sum of one.
 */
function momentOf(node: Walked, given: Given, through: readonly Walked[] = []): unknown {
  if (readsMoment(node)) return readName(node.type === 'Property' ? node.key : node);
  if (through.includes(node)) return undefined;
  const [first, ...rest] = givenOn(node, given).map((value) =>
    momentOf(value, given, [...through, node]),
  );
  return rest.every((moment) => moment === first) ? first : undefined;
}

/**
 * Whether comparing `one` with `other` times something on the page's clock. Not which of two events
 * came first, or of two animations, nor whether either has a time at all, as checked against 0.
 */
function timesSomething(one: Walked, other: Walked, given: Given): boolean {
  if (!fromClock(one, given) && !fromClock(other, given)) return false;
  const [first, second] = [one, other].map((side) =>
    side.type === 'Literal' && side.value === 0 ? 0 : momentOf(side, given),
  );
  if (first === undefined || second === undefined) return true;
  return first !== second && first !== 0 && second !== 0;
}

/** Whether `expect(value)`, ending in `matcher`, checks a time on the page's clock against a limit. */
function comparesTimes(value: Walked, matcher: Matcher, given: Given): boolean {
  const { left, right } = value;
  if (COMPARISONS.has(value.operator) && left !== undefined && right !== undefined) {
    return timesSomething(left, right, given);
  }
  return (
    THRESHOLDS.has(matcher.name) &&
    matcher.given !== undefined &&
    timesSomething(value, matcher.given, given)
  );
}

export const namedTiming: Rule = {
  meta: {
    type: 'problem',
    docs: { description: 'Require a message on a timing check whose failure would not say why' },
    messages: {
      poll: `Give \`expect.poll\` a \`message\` that names what never happened, and why it may not have, as \`{ message: 'The fade had ended before the first look: the machine was too slow.' }\`: this assertion's failure doesn't show what the test was waiting to see: ${MOTION_WHY}.`,
      clock: `Give \`expect\` a message that names why the time could be wrong, as \`expect(held, 'The tap came too late: the machine was too slow.')\`: a failure shows only two numbers: ${MOTION_WHY}.`,
    },
    schema: [],
  },
  create(context) {
    const checks: NodeOf<'CallExpression'>[] = [];
    return {
      CallExpression(node) {
        const { callee } = node;
        if (callee.type === 'Identifier' && callee.name === 'expect') checks.push(node);
        if (readName(callee) !== 'poll' || !isRetry(node)) return;
        if (!pollNamed(node.arguments[1]) && saysLittle(matcherOf(node))) {
          context.report({ node, messageId: 'poll' });
        }
      },
      'Program:exit'() {
        const given = givenTo(context);
        for (const node of checks) {
          const [value, message] = node.arguments;
          if (value === undefined || isMessage(message)) continue;
          if (comparesTimes(value, matcherOf(node), given)) {
            context.report({ node, messageId: 'clock' });
          }
        }
      },
    };
  },
};

export default {
  meta: { name: 'motion' },
  rules: {
    'no-wait': noWait,
    'no-real-time': noRealTime,
    'no-raw-touch': noRawTouch,
    'no-tight-window': noTightWindow,
    'named-timing': namedTiming,
  },
} as const;
