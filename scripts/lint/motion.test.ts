import { RuleTester } from 'oxlint/plugins-dev';
import { describe, expect, it } from 'vitest';

import plugin, { noWait } from './motion.ts';

// oxlint's RuleTester parses each case with oxlint's own parser, in this process, and runs the
// rule's visitors on it. It reports through the test runner it's given.
RuleTester.describe = describe;
RuleTester.it = it;
const tester = new RuleTester({ languageOptions: { parserOptions: { lang: 'tsx' } } });

describe('the motion plugin', () => {
  it('is named motion, so its rule is motion/no-wait', () => {
    expect(plugin.meta.name).toBe('motion');
    expect(plugin.rules).toEqual({ 'no-wait': noWait });
  });
});

tester.run('no-wait', noWait, {
  valid: [
    // Vitest's retrying assertions, and waiting for animations or a view transition to end.
    'await expect.element(row).toBeVisible();',
    'await expect.poll(() => document.activeViewTransition).toBeNull();',
    "await expect.poll(() => document.getAnimations().filter(({ playState }) => playState === 'running')).toStrictEqual([]);",
    "await vi.waitFor(() => expect(circles()).toStrictEqual(['C', 'D']), { timeout: 100 });",
    'await Promise.all(document.getAnimations().map(({ finished }) => finished));',
    'await document.activeViewTransition?.finished;',
    // The waits the helpers name: a recording window, and a scroll starting or ending.
    'const played = animationsWithin(SETTLES_MS);\nawait show(next);\nexpect(fades(await played)).toStrictEqual([]);',
    'const ended = scrollEnds();\nawait scrollDown(60);\nawait ended;',
    'window.scrollBy(0, 1);\nawait scrollStarts();',
    // A fake scheduler's time, which a test moves by hand.
    'wait(149);\nscheduler.advance(1);',
    // Another object's method, or a key, of a timer's name.
    'scheduler.setTimeout(f, 100);\nconst timers = { setTimeout: 1 };\nfake.requestAnimationFrame(f);',
    'window.scrollTo(0, 0);\nwindow[name](f);',
    // A local of a timer's name, or of Promise, which isn't the global.
    'function setTimeout(f: () => void) { f(); }\nsetTimeout(() => {});',
    'class Promise { constructor(f: () => void) { f(); } }\nnew Promise(() => {});',
    'const requestAnimationFrame = (f: () => void) => f();\nrequestAnimationFrame(() => {});',
    // Promise as a type, or its other methods.
    'function played(): Promise<number> { return Promise.resolve(1); }',
    'await Promise.all([a, b]);',
  ],
  invalid: [
    // Vitest's retry that asserts nothing.
    {
      code: 'await vi.waitUntil(() => ready());\nawait vi["waitUntil"](() => ready());',
      errors: [
        { messageId: 'waitUntil', line: 1 },
        { messageId: 'waitUntil', line: 2 },
      ],
    },
    // A sleep, however it's built.
    {
      code: 'await new Promise((resolve) => setTimeout(resolve, 600));',
      errors: [
        { messageId: 'promise', line: 1 },
        { messageId: 'timer', line: 1 },
      ],
    },
    {
      code: 'await new Promise((resolve) => window.setTimeout(resolve, 600));',
      errors: [
        { messageId: 'promise', line: 1 },
        { messageId: 'timer', line: 1 },
      ],
    },
    {
      code: "globalThis.setInterval(look, 16);\nself['setTimeout'](look, 16);",
      errors: [
        { messageId: 'timer', line: 1 },
        { messageId: 'timer', line: 2 },
      ],
    },
    // A frame, or an idle moment.
    {
      code: 'await new Promise(requestAnimationFrame);',
      errors: [
        { messageId: 'promise', line: 1 },
        { messageId: 'timer', line: 1 },
      ],
    },
    {
      code: 'requestAnimationFrame(() => requestAnimationFrame(next));\nrequestIdleCallback(next);',
      errors: [
        { messageId: 'timer', line: 1 },
        { messageId: 'timer', line: 1 },
        { messageId: 'timer', line: 2 },
      ],
    },
    // A timer handed on, or held under another name.
    {
      code: 'const sleep = setTimeout;\nsleep(f, 100);',
      errors: [{ messageId: 'timer', line: 1 }],
    },
    // A promise built for an event, which a helper that names it holds instead.
    {
      code: "await new Promise((resolve) => {\n  document.addEventListener('scroll', resolve, { once: true });\n});",
      errors: [{ messageId: 'promise', line: 1 }],
    },
    {
      code: "const { promise, resolve } = Promise.withResolvers();\ndocument.addEventListener('scrollend', resolve);\nawait promise;",
      errors: [{ messageId: 'promise', line: 1 }],
    },
  ],
});
