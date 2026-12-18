// A local oxlint JS plugin for what a browser test may wait for. `motion/no-wait` reports each wait
// a motion test, `<module>.motion.browser.test.ts(x)`, builds for itself, out of a timer, a frame,
// a promise or `vi.waitUntil`, where the testing documents allow only the waits they list.
// `motion/no-real-time` reports each wait on real time or real motion in any other browser test,
// `<module>.browser.test.ts(x)`, which runs under reduced motion on simulated time (#438).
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
 * The repository's test helpers that wait on real motion or a real clock: a sheet's rise, a point
 * in a slide, a recording window, and the real scheduler.
 */
const REAL_TIME_HELPERS: ReadonlySet<string> = new Set([
  'sheetRises',
  'atScrollWhere',
  'animationsWithin',
  'createScheduler',
]);

/**
 * The modules of motion tests' own helpers, which record what the page plays and wait for it, or
 * for a scroll, to end: `animations.testing.ts` and `usePeopleInPlace.testing.ts`.
 */
const MOTION_HELPER_MODULE = /(?:^|\/)(?:animations|usePeopleInPlace)\.testing(?:\.tsx?)?$/u;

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

/** What reads or waits for the animations the page plays, and what turns motion back on. */
const MOTION_MEMBERS: ReadonlySet<string> = new Set([
  'getAnimations',
  'activeViewTransition',
  'emulateReducedMotion',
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

const REAL_TIME_WHY =
  'a browser test runs under reduced motion on simulated time, and only a motion test on real ones (docs/engineering/testing/testing-conventions.md#which-project-a-test-belongs-in)';

/** Whether `node` is `expect.poll(…)` or `vi.waitFor(…)`, Vitest's retrying assertions. */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- oxlint's AST nodes are mutable, and `allow` can't name them once a union joins them.
function isRetry(node: NodeOf<'CallExpression'>) {
  const { callee } = node;
  if (callee.type !== 'MemberExpression' || callee.object.type !== 'Identifier') return false;
  const name = memberName(callee);
  return (
    (callee.object.name === 'expect' && name === 'poll') ||
    (callee.object.name === 'vi' && name === 'waitFor')
  );
}

export const noRealTime: Rule = {
  meta: {
    type: 'problem',
    docs: { description: 'Disallow a wait on real time or real motion outside a motion test' },
    messages: {
      timer: `Move a fake scheduler on by hand, not with \`{{name}}\`: ${REAL_TIME_WHY}.`,
      helper: `\`{{name}}\` waits on real motion or a real clock, so the test belongs in its module's motion file: ${REAL_TIME_WHY}.`,
      module: `\`{{name}}\` holds motion tests' helpers, which wait on real motion, so the test belongs in its module's motion file: ${REAL_TIME_WHY}.`,
      event: `Don't wait for \`{{name}}\`: ${REAL_TIME_WHY}.`,
      motion: `\`{{name}}\` reads or turns on motion, which a motion test does: ${REAL_TIME_WHY}.`,
      interval: `Don't set a retry's \`interval\`, which waits for time to pass: ${REAL_TIME_WHY}.`,
    },
    schema: [],
  },
  create(context) {
    return {
      // A timer reached through the global object, and a member that reads or turns on motion.
      MemberExpression(node) {
        const name = memberName(node);
        if (name === undefined) return;
        if (
          CLOCK_TIMERS.has(name) &&
          node.object.type === 'Identifier' &&
          GLOBAL_OBJECTS.has(node.object.name)
        ) {
          context.report({ node, messageId: 'timer', data: { name } });
        }
        if (MOTION_MEMBERS.has(name)) context.report({ node, messageId: 'motion', data: { name } });
      },
      // A module of motion tests' helpers.
      ImportDeclaration(node) {
        const name = node.source.value;
        if (MOTION_HELPER_MODULE.test(name)) {
          context.report({ node: node.source, messageId: 'module', data: { name } });
        }
      },
      // A helper that waits on real motion or a real clock, however the file imports it.
      ImportSpecifier(node) {
        const { imported } = node;
        const name = imported.type === 'Identifier' ? imported.name : String(imported.value);
        if (REAL_TIME_HELPERS.has(name)) {
          context.report({ node, messageId: 'helper', data: { name } });
        }
      },
      CallExpression(node) {
        // A listener for an animation's or a transition's event, as `addEventListener('animationend', …)`.
        const [first, second] = node.arguments;
        if (
          node.callee.type === 'MemberExpression' &&
          memberName(node.callee) === 'addEventListener' &&
          first?.type === 'Literal' &&
          typeof first.value === 'string' &&
          ANIMATION_EVENTS.has(first.value)
        ) {
          context.report({ node: first, messageId: 'event', data: { name: first.value } });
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
      },
    };
  },
};

export default {
  meta: { name: 'motion' },
  rules: { 'no-wait': noWait, 'no-real-time': noRealTime },
} as const;
