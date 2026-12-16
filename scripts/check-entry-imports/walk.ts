// Walks the modules the browser loads before the Temporal polyfill, from each route's first
// modules, and finds each one the rules refuse.
// Node runs this as TypeScript by stripping the types, so use only syntax that erases: no enums,
// namespaces or parameter properties.

import type { Graph, GraphModule } from './graph.ts';
import { type Source, isAllowed, lazyRule } from './rules.ts';

/**
 * A module the rules refuse, and how the browser reaches it: a route renders it first (`root`), or
 * another module imports it statically (`static`) or with `import()` (`lazy`).
 */
export type Refusal =
  | { readonly kind: 'root'; readonly route: string; readonly module: string }
  | { readonly kind: 'static' | 'lazy'; readonly from: string; readonly module: string };

/** What the walk found. */
export type Walk = {
  /** How many modules the browser loads before the polyfill, all of which the rules allow. */
  readonly modules: number;
  /**
   * The app modules the browser loads before the polyfill, other than stylesheets, by path: the
   * listed modules whose own code the check reads.
   */
  readonly sources: readonly string[];
  /** How many of RoomApp's `next/dynamic` entries the graph holds. */
  readonly loaderEntries: number;
  readonly refusals: readonly Refusal[];
};

/** How an error names a module: an app module by its path, and a package by its name. */
export function nameOf(source: Source): string {
  return source.kind === 'app' ? source.path : source.name;
}

/**
 * Walks `graph` from its roots, through each import the browser makes before the polyfill. It
 * stops at a module the rules refuse, and at an `import()` whose module runs after the polyfill:
 * a RoomApp loader's chunk, or a polyfill loader's package.
 */
export function walk(graph: Graph): Walk {
  const seen = new Set<string>();
  const loaderEntries = new Set<string>();
  // oxlint-disable-next-line readonly/types -- the list the walk adds each refusal to.
  const refusals: Refusal[] = [];
  function at(ident: string): GraphModule {
    const found = graph.modules.get(ident);
    // readGraph checks that every module the graph names has a line, so this can't happen.
    if (found === undefined) throw new Error(`No module line for "${ident}".`);
    return found;
  }
  // oxlint-disable-next-line readonly/types -- the modules the walk has yet to visit.
  const queue: string[] = [];
  function visit(ident: string) {
    if (seen.has(ident)) return;
    seen.add(ident);
    queue.push(ident);
  }
  /** Whether the browser may load `module` before the polyfill: a stylesheet, or a module the rules allow. */
  function allowed(module: GraphModule): boolean {
    return module.stylesheet || isAllowed(module.source);
  }
  for (const { route, ident } of graph.roots) {
    const root = at(ident);
    if (allowed(root)) visit(ident);
    else refusals.push({ kind: 'root', route, module: nameOf(root.source) });
  }
  for (let ident = queue.shift(); ident !== undefined; ident = queue.shift()) {
    const from = at(ident);
    // A stylesheet's imports are stylesheets and the files its url()s load, none of which runs.
    if (from.stylesheet) continue;
    const imports = [
      ...from.sync.map((to) => ({ to, kind: 'static' as const })),
      ...from.async.map((to) => ({ to, kind: 'lazy' as const })),
    ];
    for (const { to, kind } of imports) {
      const target = at(to);
      const rule =
        kind === 'lazy' ? lazyRule(from.source, target.source, target.dynamicEntry) : 'walked';
      if (rule === 'loader') loaderEntries.add(to);
      else if (rule === 'walked' && allowed(target)) visit(to);
      else if (rule !== 'polyfill')
        refusals.push({ kind, from: nameOf(from.source), module: nameOf(target.source) });
    }
  }
  const sources = [...seen].flatMap((ident) => {
    const { source, stylesheet } = at(ident);
    return source.kind === 'app' && !stylesheet ? [source.path] : [];
  });
  return {
    modules: seen.size,
    sources: [...new Set(sources)],
    loaderEntries: loaderEntries.size,
    refusals: unique(refusals),
  };
}

/** `refusals` with each one once, in the order first found. */
function unique(refusals: readonly Refusal[]): readonly Refusal[] {
  const keys = refusals.map((refusal) =>
    refusal.kind === 'root'
      ? `root ${refusal.module}`
      : `${refusal.kind} ${refusal.from} ${refusal.module}`,
  );
  return refusals.filter((_, index) => keys.indexOf(keys[index] ?? '') === index);
}
