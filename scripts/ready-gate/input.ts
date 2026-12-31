// The hook's JSON input, as Claude Code sends it to a PreToolUse hook on stdin before a Bash call.
// It uses no package, so the hook reads a command even where `node_modules` is missing.
// Node runs this as TypeScript by stripping the types, so use only syntax that erases: no enums,
// namespaces or parameter properties.

/** A Bash call about to run: its command line, and the folder it starts in when the input names one. */
export type BashCall = {
  readonly command: string;
  readonly cwd: string | undefined;
};

/** The value of `json`'s own field `name`, or nothing when `json` isn't an object or hasn't it. */
function field(json: unknown, name: string): unknown {
  return Object.getOwnPropertyDescriptor(json ?? {}, name)?.value;
}

/** The Bash call that the hook's input `json` describes, or nothing when it holds no command line. */
export function bashCall(json: unknown): BashCall | undefined {
  const command = field(field(json, 'tool_input'), 'command');
  const cwd = field(json, 'cwd');
  if (typeof command !== 'string') return undefined;
  return { command, cwd: typeof cwd === 'string' ? cwd : undefined };
}
