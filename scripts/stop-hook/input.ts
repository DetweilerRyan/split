// The hook's JSON input, as Claude Code sends it to a Stop or a SessionStart hook on stdin.
// Node runs this as TypeScript by stripping the types, so use only syntax that erases: no enums,
// namespaces or parameter properties.

/** The fields of the hook's JSON input that the hook reads. */
export type HookInput = {
  readonly event: 'SessionStart' | 'Stop';
  readonly cwd?: string;
  readonly stop_hook_active?: boolean;
  readonly session_id?: string;
};

/** The value of `json`'s field `name`, or nothing when `json` isn't an object or hasn't it. */
function field(json: unknown, name: string): unknown {
  return typeof json === 'object' && json !== null
    ? Object.getOwnPropertyDescriptor(json, name)?.value
    : undefined;
}

/**
 * The hook's JSON input, keeping each field the hook reads only when it has the type it should.
 * Any event but SessionStart is a stop, as input written by hand with no event is.
 */
export function parseInput(json: unknown): HookInput {
  const cwd = field(json, 'cwd');
  const active = field(json, 'stop_hook_active');
  const session = field(json, 'session_id');
  return {
    event: field(json, 'hook_event_name') === 'SessionStart' ? 'SessionStart' : 'Stop',
    ...(typeof cwd === 'string' ? { cwd } : {}),
    ...(typeof active === 'boolean' ? { stop_hook_active: active } : {}),
    ...(typeof session === 'string' ? { session_id: session } : {}),
  };
}
