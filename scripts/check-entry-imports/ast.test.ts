import { describe, expect, it } from 'vitest';

import { children, isNode, lineAt, within } from './ast.ts';

const name = { type: 'Identifier', start: 4, end: 5, name: 'a' };

describe('isNode', () => {
  it('takes an object with a type and a span, and nothing else', () => {
    expect([name, { type: 'Identifier' }, null, 'Identifier', [name]].map(isNode)).toEqual([
      true,
      false,
      false,
      false,
      false,
    ]);
  });
});

describe('children', () => {
  it("gives a known node's children under the fields its visitor keys name, in order", () => {
    const declarator = { type: 'VariableDeclarator', start: 4, end: 9, id: name, init: null };
    const declaration = {
      type: 'VariableDeclaration',
      start: 0,
      end: 10,
      kind: 'let',
      declarations: [declarator],
    };

    expect(children(declaration)).toEqual([['declarations', declarator]]);
  });

  it("searches every field of a kind of node the keys don't know, so it hides nothing", () => {
    const unknown = { type: 'FutureNode', start: 0, end: 9, inner: name, list: [name, 1] };

    expect(children(unknown)).toEqual([
      ['inner', name],
      ['list', name],
    ]);
  });
});

describe('lineAt', () => {
  it('counts lines from 1, by the newlines before the offset', () => {
    expect([0, 3, 4, 5].map((offset) => lineAt('ab\ncd\nef', offset))).toEqual([1, 2, 2, 2]);
  });
});

describe('within', () => {
  it('takes an offset from the start of a span up to, not including, its end', () => {
    const spans = [{ start: 2, end: 4 }];

    expect([1, 2, 3, 4].map((offset) => within(offset, spans))).toEqual([false, true, true, false]);
  });
});
