import { describe, expect, it } from 'vitest';
import { readTemporalUses } from './uses.ts';

describe('readTemporalUses', () => {
  it.each([
    ['a global read', 'export const now = Temporal.Now.instant();'],
    ['a property of the global object', 'export const now = globalThis.Temporal.Now;'],
    ['a property named by its string', "export const now = globalThis['Temporal'].Now;"],
    ['a property named by a template', 'export const now = window[`Temporal`];'],
    ['a value passed on', 'export const all = { Temporal };'],
    ['a value in a cast', 'export const now = Temporal as unknown;'],
    ['a component in JSX', 'export const view = <Temporal.Clock />;'],
    ['a default value', 'export function at(now = Temporal.Now) { return now; }'],
    ['a computed key', 'export const keyed = { [Temporal.Now.instant().toString()]: 1 };'],
    ['a property destructured', 'export const { Temporal: T } = globalThis;'],
    ['a property destructured by its string', "export const { 'Temporal': T } = globalThis;"],
  ])('reports %s', (_kind, code) => {
    expect(readTemporalUses('app/page.tsx', `'use client';\n${code}\n`)).toEqual([2]);
  });

  it.each([
    ['a comment', '// Temporal.Now.instant()'],
    ['a block comment', '/* Temporal */ export const a = 1;'],
    ['a string', "export const name = 'Temporal';"],
    ['a test for the global', "export const has = 'Temporal' in globalThis;"],
    ['a typeof test', "export const has = typeof Temporal !== 'undefined';"],
    ['a type annotation', 'export const at: Temporal.Instant | null = null;'],
    ['a return type', 'export function at(): Temporal.Instant | null { return null; }'],
    ['a type alias', 'type At = Temporal.Instant;\nexport const a: At | null = null;'],
    ['an interface', 'interface At { at: Temporal.Instant }\nexport const a: At | null = null;'],
    ['a type argument', 'export const at = new Set<Temporal.Instant>();'],
    ['a type-only import', "import type { Temporal } from 'temporal-polyfill';"],
    ['a type-only export', "export type { Temporal } from 'temporal-polyfill';"],
    ['a property of a literal', 'export const named = { Temporal: 1 };'],
    ['a method of a class', 'export class At { Temporal() { return 1; } }'],
    ['an attribute in JSX', 'export const view = <time Temporal="1" />;'],
    ['a property of a string', "export const name = 'Temporal'.length;"],
  ])('ignores %s', (_kind, code) => {
    expect(readTemporalUses('app/page.tsx', `'use client';\n${code}\n`)).toEqual([]);
  });

  it('reports each line once, in order', () => {
    const source = [
      'export const a = 1;',
      'export const b = [Temporal.Now, Temporal.Now];',
      'export const c = 1;',
      'export const d = Temporal;',
    ].join('\n');

    expect(readTemporalUses('src/polyfills/a.ts', source)).toEqual([2, 4]);
  });

  it("fails a module that doesn't parse, naming it", () => {
    // The rest of the message is oxc-parser's own.
    expect(() => readTemporalUses('app/page.tsx', 'export const {')).toThrow(
      /^app\/page\.tsx doesn't parse: .+$/,
    );
  });
});
