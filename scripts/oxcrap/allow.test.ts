import { describe, expect, it } from 'vitest';

import { findAllows } from './allow.ts';
import { COUNT_ALL, COUNT_SEPARATELY, type Counting } from './complexity.ts';
import { parse } from './functions.ts';

/** Counting as before #74, for the tests that pin it. */
const SEPARATELY = COUNT_SEPARATELY;

/** What findAllows makes of `code`: each allowed function's name and comment, and the problems. */
function allows(code: string, counting: Counting = SEPARATELY, file = 'example.tsx') {
  const result = findAllows(file, code, parse(file, code, counting));
  return {
    allowed: [...result.allowed].map(([fn, allow]) => ({ name: fn.name, ...allow })),
    problems: result.problems.map((p) => `${p.line}: ${p.message}`),
  };
}

const allow = '// @crap-allow CRAP 156, complexity 12. One branch per row of the rate table.';

describe('findAllows', () => {
  it('matches a comment to the function below it, with its numbers and reason', () => {
    expect(allows(`${allow}\nfunction grade(n) {}\n`)).toEqual({
      allowed: [
        {
          name: 'grade',
          file: 'example.tsx',
          line: 1,
          column: 0,
          lastLine: 1,
          crap: 156,
          complexity: 12,
          reason: 'One branch per row of the rate table.',
        },
      ],
      problems: [],
    });
  });

  it('places a comment, and its problem, at the comment’s own line and column', () => {
    const code =
      'function grade(items) {\n  // @crap-allow CRAP 2, complexity 2.\n  return items.map((n) => (n ? 1 : 0));\n}\n';
    const result = findAllows('example.tsx', code, parse('example.tsx', code, SEPARATELY));
    expect([...result.allowed.values()]).toMatchObject([{ line: 2, column: 2 }]);
    expect(result.problems).toEqual([
      {
        file: 'example.tsx',
        line: 2,
        column: 2,
        message: 'The @crap-allow comment for grade > items.map callback gives no reason.',
      },
    ]);
  });

  it('reads a block comment’s reason across its lines', () => {
    const block =
      '/* @crap-allow CRAP 156, complexity 12. One branch per row of\n   the rate table. */';
    expect(allows(`${block}\nfunction grade(n) {}\n`).allowed[0]).toMatchObject({
      reason: 'One branch per row of the rate table.',
      lastLine: 2,
    });
  });

  it('reads a doc comment’s reason, without the stars that start its lines', () => {
    const block =
      '/**\n * @crap-allow CRAP 156, complexity 12. One branch per row of\n *the rate table.\n */';
    expect(allows(`${block}\nfunction grade(n) {}\n`)).toMatchObject({
      allowed: [{ name: 'grade', reason: 'One branch per row of the rate table.', lastLine: 4 }],
      problems: [],
    });
  });

  it('keeps a star inside the reason, and closes up runs of spaces in it', () => {
    const comment = '// @crap-allow CRAP 156, complexity 12. Rows  times   2 * 3 rates.';
    expect(allows(`${comment}\nfunction grade(n) {}\n`).allowed[0]).toMatchObject({
      reason: 'Rows times 2 * 3 rates.',
    });
  });

  it('applies to a function on the same line as the comment, after it', () => {
    const code = '/* @crap-allow CRAP 156, complexity 12. A reason. */ const grade = (n) => n;\n';
    expect(allows(code)).toMatchObject({ allowed: [{ name: 'grade' }], problems: [] });
  });

  it('applies across spaces after a block comment, to the function on the next line', () => {
    const code = '/* @crap-allow CRAP 156, complexity 12. A reason. */   \nfunction grade(n) {}\n';
    expect(allows(code)).toMatchObject({ allowed: [{ name: 'grade' }], problems: [] });
  });

  it('applies to the function on the next line, not to code before the comment on its own line', () => {
    const code = `const rate = 1; ${allow}\nfunction grade(n) {}\n`;
    expect(allows(code)).toMatchObject({ allowed: [{ name: 'grade' }], problems: [] });
  });

  it('applies to a function on the last line of a file with no line break at its end', () => {
    expect(allows(`${allow}\nfunction grade(n) {}`)).toMatchObject({
      allowed: [{ name: 'grade' }],
      problems: [],
    });
  });

  it('applies to the function on the next line, not to code further down', () => {
    const code = `${allow}\nfunction grade(n) {}\nexport const rates = 'a line long enough to reach past the comment';\n`;
    expect(allows(code)).toMatchObject({ allowed: [{ name: 'grade' }], problems: [] });
  });

  it('applies across a lint directive and a doc comment, keeping the directive out of the reason', () => {
    const code = `${allow}\n// oxlint-disable-next-line eslint/no-unused-vars\n/** Grades. */\nfunction grade(n) {}\n`;
    expect(allows(code).allowed[0]).toMatchObject({
      name: 'grade',
      reason: 'One branch per row of the rate table.',
    });
  });

  it('applies to an arrow function and to a callback passed on the next line of code', () => {
    const code = `${allow}\nconst grade = (n) => n;\nfunction A() {\n  ${allow}\n  useEffect(() => {});\n}\n`;
    expect(allows(code).allowed.map((a) => a.name)).toEqual(['grade', 'A > useEffect callback']);
  });

  it('fails a comment above a nested function when it counts towards the one around it', () => {
    const code = `function A() {\n  ${allow}\n  useEffect(() => {});\n}\n`;
    expect(allows(code, COUNT_ALL).problems).toEqual([
      '2: This @crap-allow comment is above A > useEffect callback, which is inside A and counts towards it. Move the comment above A, with its numbers.',
    ]);
  });

  it('fails a comment above a wrapped call whose callback counts towards the function around it', () => {
    const code = `function A() {\n  ${allow}\n  useEffect(\n    () => {},\n  );\n}\n`;
    expect(allows(code, COUNT_ALL).problems).toEqual([
      '2: This @crap-allow comment is above A > useEffect callback, which is inside A and counts towards it. Move the comment above A, with its numbers.',
    ]);
  });

  it('reads a JSX comment above a handler', () => {
    const code = `const v = (\n  <div>\n    {/* @crap-allow CRAP 156, complexity 12. A reason. */}\n    <button onClick={() => 1} />\n  </div>\n);\n`;
    expect(allows(code).allowed.map((a) => a.name)).toEqual(['onClick']);
  });

  it('reads a JSX comment above a handler across another JSX comment', () => {
    const code = `const v = (\n  <div>\n    {/* @crap-allow CRAP 156, complexity 12. A reason. */}\n    {/* Another comment. */}\n    <button onClick={() => 1} />\n  </div>\n);\n`;
    expect(allows(code)).toMatchObject({ allowed: [{ name: 'onClick' }], problems: [] });
  });

  it('ignores comments that only mention @crap-allow, and text in strings', () => {
    const code = `// See docs/engineering/crap.md for @crap-allow comments.\n/** A @crap-allow comment gives a reason. */\nconst s = \`\n// @crap-allow CRAP 1, complexity 1. Not a comment.\n\`;\nfunction grade(n) {}\n`;
    expect(allows(code)).toEqual({ allowed: [], problems: [] });
  });

  it('fails a comment in the wrong form', () => {
    expect(
      allows('// @crap-allow CRAP=156 complexity=12 because\nfunction grade(n) {}\n').problems,
    ).toEqual([
      '1: This @crap-allow comment isn’t in the form `// @crap-allow CRAP <score>, complexity <n>. <reason>`.',
    ]);
  });

  it.each([
    [
      'other text before it',
      '// @crap-allow, as in @crap-allow CRAP 156, complexity 12. A reason.',
    ],
    ['text straight after its complexity', '// @crap-allow CRAP 156, complexity 12.A reason.'],
    ['a second decimal place in its score', '// @crap-allow CRAP 30.55, complexity 5. A reason.'],
  ])('fails a comment with %s, as not in the form', (_, comment) => {
    expect(allows(`${comment}\nfunction grade(n) {}\n`).problems).toEqual([
      '1: This @crap-allow comment isn’t in the form `// @crap-allow CRAP <score>, complexity <n>. <reason>`.',
    ]);
  });

  it('reads a score with one decimal place, as oxCrap prints it', () => {
    expect(
      allows('// @crap-allow CRAP 30.5, complexity 5. A reason.\nfunction grade(n) {}\n'),
    ).toMatchObject({ allowed: [{ name: 'grade', crap: 30.5, complexity: 5 }], problems: [] });
  });

  it('fails a comment with no reason, but still matches it to its function', () => {
    const result = allows('// @crap-allow CRAP 156, complexity 12.\nfunction grade(n) {}\n');
    expect(result.problems).toEqual(['1: The @crap-allow comment for grade gives no reason.']);
    expect(result.allowed.map((a) => a.name)).toEqual(['grade']);
  });

  it('fails a comment with no function below it', () => {
    expect(allows(`${allow}\nexport const grade = 1;\n`).problems).toEqual([
      '1: This @crap-allow comment isn’t directly above a function. Move it there, or delete it.',
    ]);
  });

  it('fails a comment above a line where two functions start, rather than guessing', () => {
    expect(allows(`${allow}\nconst pair = [(n) => n, (n) => -n];\n`).problems).toEqual([
      "1: 2 functions start on line 2 ((anonymous), (anonymous)), so this @crap-allow comment could mean any of them. Put the function it's for on a line of its own.",
    ]);
  });

  it('matches a callback a formatter wrapped onto the line below its call', () => {
    const code = `${allow}\nseed.items.forEach(\n  (item) => {\n    if (item) use(item);\n  },\n);\n`;
    expect(allows(code)).toMatchObject({
      allowed: [{ name: 'seed.items.forEach callback', line: 1 }],
      problems: [],
    });
  });

  it('matches a callback a formatter wrapped below an exported declaration', () => {
    const code = `${allow}\nexport const graded = items.map(\n  (item) => {\n    if (item) use(item);\n  },\n);\n`;
    expect(allows(code)).toMatchObject({
      allowed: [{ name: 'items.map callback', line: 1 }],
      problems: [],
    });
  });

  it('matches the outer function in a wrapped statement, not the ones nested in it', () => {
    const code = `${allow}\nydoc.transact(\n  () => {\n    seed.items.forEach((item) => use(item));\n  },\n);\n`;
    expect(allows(code).allowed.map((a) => a.name)).toEqual(['ydoc.transact callback']);
  });

  it('fails a comment above a wrapped statement holding two functions, rather than guessing', () => {
    const code = `${allow}\npromise.then(\n  (value) => value,\n  (error) => error,\n);\n`;
    expect(allows(code).problems).toEqual([
      "1: 2 functions are passed to calls in the statement on line 2 (promise.then callback, promise.then callback), so this @crap-allow comment could mean any of them. Put the function it's for on a line of its own.",
    ]);
  });

  it.each([
    ['a class', 'class Grade {\n  rate() {\n    return 1;\n  }\n}'],
    ['an object', 'const grade = {\n  rate() {\n    return 1;\n  },\n};'],
    ['an if', 'if (ready) {\n  items.forEach((item) => use(item));\n}'],
    ['a JSX return', 'return (\n  <button onClick={() => go()} />\n);'],
  ])('fails a comment above %s whose one function starts lower down', (_, body) => {
    const code = `function outer() {\n${allow}\n${body}\n}\n`;
    expect(allows(code).problems).toEqual([
      '2: This @crap-allow comment isn’t directly above a function. Move it there, or delete it.',
    ]);
  });

  it('fails a comment at the end of a file, with no code below it', () => {
    expect(allows(`function grade(n) {}\n${allow}\n`).problems).toEqual([
      '2: This @crap-allow comment isn’t directly above a function. Move it there, or delete it.',
    ]);
  });

  it.each([
    ['below it', `${allow}\nconst total = 1;\nitems.forEach((item) => use(item));\n`, '1'],
    ['above it', `items.forEach((item) => use(item));\n${allow}\nconst total = 1;\n`, '2'],
  ])(
    'fails a comment above a statement with no function, whatever is passed to a call %s',
    (_, code, line) => {
      expect(allows(code).problems).toEqual([
        `${line}: This @crap-allow comment isn’t directly above a function. Move it there, or delete it.`,
      ]);
    },
  );

  it('fails a comment above a declaration whose function starts lower down, not matching a callback inside it', () => {
    // With no semicolon, the declaration ends where its function does.
    const code = `${allow}\nconst grade =\n  () => {\n    items.forEach((item) => use(item));\n  }\n`;
    expect(allows(code).problems).toEqual([
      '1: This @crap-allow comment isn’t directly above a function. Move it there, or delete it.',
    ]);
  });

  it('fails a comment above a statement with no function in it', () => {
    expect(allows(`${allow}\nconst total = items\n  .length;\n`).problems).toEqual([
      '1: This @crap-allow comment isn’t directly above a function. Move it there, or delete it.',
    ]);
  });

  it('matches a function nested on the same line to the outer one', () => {
    expect(
      allows(`${allow}\nconst grade = (n) => [n].map((m) => m);\n`).allowed.map((a) => a.name),
    ).toEqual(['grade']);
  });

  it('matches a function nested on the same line to the outer one it counts towards', () => {
    expect(allows(`${allow}\nconst grade = (n) => [n].map((m) => m);\n`, COUNT_ALL)).toMatchObject({
      allowed: [{ name: 'grade' }],
      problems: [],
    });
  });

  it('fails a second comment for the same function', () => {
    expect(allows(`${allow}\n${allow}\nfunction grade(n) {}\n`).problems).toEqual([
      '2: grade already has a @crap-allow comment.',
    ]);
  });
});
