// The types every local oxlint JS plugin in this folder writes its rules with. It holds only types,
// so a plugin imports it with `import type`, and Node, which strips the types, never loads it.

import type { RuleTester } from 'oxlint/plugins-dev';

/** An oxlint rule. oxlint exports the type only as what its RuleTester runs. */
export type Rule = Parameters<RuleTester['run']>[1];

/** What a rule's `create` is given. */
export type Context = Parameters<Extract<Rule, { readonly create: unknown }>['create']>[0];

/** The visitors a rule's `create` returns, one per kind of node. */
export type Visitors = NonNullable<
  ReturnType<Extract<Rule, { readonly create: unknown }>['create']>
>;

/** A node of kind `K`, as oxlint's visitor for it is given it. */
export type NodeOf<K extends keyof Visitors> = Parameters<NonNullable<Visitors[K]>>[0];
