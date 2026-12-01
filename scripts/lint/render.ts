// A local oxlint JS plugin that keeps parsing out of rendering. Its one rule, `render/no-parse`,
// reports a parse call made directly in a React component's or hook's body, which runs on every
// render. render.md beside this file says what it reports and how to fix it.
// Node, and so oxlint, runs this as TypeScript by stripping the types, so use only syntax that
// erases: no enums, namespaces or parameter properties.
import type { RuleTester } from 'oxlint/plugins-dev';

/** An oxlint rule. oxlint exports the type only as what its RuleTester runs. */
type Rule = Parameters<RuleTester['run']>[1];

/** A call node, as oxlint's visitors are given it. */
type CallNode = Parameters<
  NonNullable<ReturnType<Extract<Rule, { readonly create: unknown }>['create']>['CallExpression']>
>[0];

/** A `new` node, as oxlint's visitors are given it. */
type NewNode = Parameters<
  NonNullable<ReturnType<Extract<Rule, { readonly create: unknown }>['create']>['NewExpression']>
>[0];

/** A node on the way up from a call. */
type Ancestor = CallNode['parent'];

/**
 * The methods that parse, as the owner's decision names them: zod's `parse`, `safeParse`, `decode`
 * and `safeDecode`, which also catches `JSON.parse` and `Date.parse`.
 */
const PARSE_METHODS: ReadonlySet<string> = new Set(['parse', 'safeParse', 'decode', 'safeDecode']);

/** A hook's name: `use` and a capital. */
const HOOK = /^use[A-Z]/;

/**
 * Whether a function's name is a component's or a hook's. A component's starts with a capital,
 * but isn't all capitals, which a route handler's is, such as `POST`.
 */
function isComponentOrHook(name: string): boolean {
  return HOOK.test(name) || (/^[A-Z]/.test(name) && name !== name.toUpperCase());
}

/** The method a call calls, when it parses. */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- oxlint's AST nodes are mutable, and `allow` can't name them once a union joins them.
function parseName(callee: CallNode['callee']): string | undefined {
  if (
    callee.type === 'MemberExpression' &&
    !callee.computed &&
    callee.property.type === 'Identifier' &&
    PARSE_METHODS.has(callee.property.name)
  ) {
    return callee.property.name;
  }
  return undefined;
}

/** Whether `node` is a function. */
function isFunction(node: Ancestor): boolean {
  return (
    node.type === 'FunctionDeclaration' ||
    node.type === 'FunctionExpression' ||
    node.type === 'ArrowFunctionExpression'
  );
}

/**
 * The name a function goes by: its own, or the variable it's assigned to, through a wrapper such as
 * `memo(…)` or `forwardRef(…)`. A default export with no name is a component, as a route's page is.
 */
function functionName(fn: Ancestor): string | undefined {
  if ((fn.type === 'FunctionDeclaration' || fn.type === 'FunctionExpression') && fn.id !== null) {
    return fn.id.name;
  }
  const holder = holderOf(fn.parent);
  if (holder?.type === 'VariableDeclarator' && holder.id.type === 'Identifier') {
    return holder.id.name;
  }
  return holder?.type === 'ExportDefaultDeclaration' ? 'Default' : undefined;
}

/**
 * What holds a function: its parent, or the parent of the `memo(…)` or `forwardRef(…)` call it's
 * passed to, which wraps a component and keeps its name.
 */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- oxlint's AST nodes are mutable, and `allow` can't name them once a union joins them.
function holderOf(parent: Ancestor | null): Ancestor | null {
  if (parent?.type !== 'CallExpression') return parent;
  const { callee } = parent;
  const name =
    callee.type === 'Identifier'
      ? callee.name
      : callee.type === 'MemberExpression' && callee.property.type === 'Identifier'
        ? callee.property.name
        : undefined;
  return name === 'memo' || name === 'forwardRef' ? parent.parent : parent;
}

/** The function a call is directly inside: the nearest function on its way up, if any. */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- oxlint's AST nodes are mutable, and `allow` can't name them once a union joins them.
function enclosingFunction(node: CallNode | NewNode): Ancestor | undefined {
  let parent: Ancestor | null = node.parent;
  while (parent !== null && !isFunction(parent)) parent = parent.parent;
  return parent ?? undefined;
}

export const noParse: Rule = {
  meta: {
    type: 'problem',
    docs: { description: "Disallow parsing in a React component's or hook's body" },
    messages: {
      noParse:
        "`{{name}}` parses while {{owner}} renders, so it runs again on every render. Parse the value where it enters, such as in the store or a form's handler, and pass the parsed value in (docs/engineering/components.md#code-design-principles). A handler or an effect may parse.",
    },
    schema: [],
  },
  create(context) {
    /** Reports `node`, which parses with `name`, when it's directly in a component's or hook's body. */
    // oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- oxlint's AST nodes are mutable, and `allow` can't name them once a union joins them.
    function check(node: CallNode | NewNode, name: string) {
      const fn = enclosingFunction(node);
      const owner = fn === undefined ? undefined : functionName(fn);
      if (owner === undefined || !isComponentOrHook(owner)) return;
      context.report({ node, messageId: 'noParse', data: { name, owner } });
    }
    return {
      CallExpression(node) {
        const name = parseName(node.callee);
        if (name !== undefined) check(node, name);
      },
      NewExpression(node) {
        if (node.callee.type === 'Identifier' && node.callee.name === 'URL') check(node, 'new URL');
      },
    };
  },
};

export default {
  meta: { name: 'render' },
  rules: { 'no-parse': noParse },
} as const;
