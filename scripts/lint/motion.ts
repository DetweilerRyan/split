// A local oxlint JS plugin for motion tests, `<module>.motion.browser.test.ts(x)`. Its one rule,
// `motion/no-wait`, reports each wait a test builds for itself, out of a timer, a frame, a promise
// or `vi.waitUntil`, where the testing documents allow only the waits they list. `.oxlintrc.json`
// turns it on for motion files only. motion.readme.md beside this file says what it reports and allows.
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

export default {
  meta: { name: 'motion' },
  rules: { 'no-wait': noWait },
} as const;
