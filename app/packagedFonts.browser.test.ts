import { describe, expect, it } from 'vitest';

import { packagedFaces, packagedFamilies, unquoted } from './packagedFonts';

/** The theme's font stacks, which app/index.css's @theme names, as Tailwind's utilities use them. */
const themeStacks = ['--font-sans', '--font-mono', '--font-display'] as const;

/** Every style rule in the page's stylesheets, inside layers and at-rules too. */
function styleRules(rules: Iterable<CSSRule>): readonly CSSStyleRule[] {
  return Array.from(rules).flatMap((rule) => {
    if (rule instanceof CSSStyleRule) {
      return [rule, ...styleRules(rule.cssRules)];
    }
    return rule instanceof CSSGroupingRule ? styleRules(rule.cssRules) : [];
  });
}

/**
 * Each numeric weight the page's stylesheets set, through `font-weight` or a theme's
 * `--font-weight-*`, with `var()` read from the theme. Tailwind writes only the theme variables a
 * utility uses, so a weight class anywhere in the repository adds its weight here, even in a comment.
 */
function weightsSet(): ReadonlySet<number> {
  const rules = Array.from(document.styleSheets).flatMap((sheet) => styleRules(sheet.cssRules));
  const declared = rules.flatMap((rule) =>
    Array.from(
      rule.style,
      (property) => [property, rule.style.getPropertyValue(property)] as const,
    ),
  );
  const theme = new Map(declared.filter(([property]) => property.startsWith('--font-weight-')));
  const resolved = declared
    .filter(([property]) => property === 'font-weight' || theme.has(property))
    .map(([, value]) =>
      value.trim().replace(/^var\((--[\w-]+)\)$/u, (_, name: string) => theme.get(name) ?? ''),
    )
    .map(Number)
    .filter(Number.isFinite);
  return new Set(resolved);
}

describe('packagedFonts', () => {
  // The setup file has loaded them, so the page's font set holds every face they declare.
  it('loads a face for each family the theme names first, and no other family', () => {
    const root = getComputedStyle(document.documentElement);
    const named = themeStacks.map((stack) =>
      unquoted(root.getPropertyValue(stack).split(',')[0] ?? ''),
    );
    const loaded = new Set(Array.from(document.fonts, ({ family }) => unquoted(family)));
    expect(new Set(named)).toStrictEqual(new Set(packagedFamilies));
    expect(loaded).toStrictEqual(new Set(packagedFamilies));
  });

  // Each subset is a face of its own in the page's font set, so the set holds each style once.
  it('loads each face the module lists, and no other', () => {
    const loaded = new Set(
      Array.from(document.fonts, (face) => `${unquoted(face.family)} ${face.weight} ${face.style}`),
    );
    expect(loaded).toStrictEqual(new Set(packagedFaces));
  });

  // With `font-synthesis: none`, a weight without a face draws in the nearest face it has, unseen.
  it('loads a Plus Jakarta Sans face for the default weight and each weight the stylesheet sets', () => {
    const faces = new Set(
      Array.from(document.fonts)
        .filter(
          ({ family, style }) => unquoted(family) === 'Plus Jakarta Sans' && style === 'normal',
        )
        .map(({ weight }) => Number(weight)),
    );
    const used = new Set([400, ...weightsSet()]);
    expect(used.difference(faces)).toStrictEqual(new Set());
  });
});
