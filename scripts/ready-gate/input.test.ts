import { describe, expect, it } from 'vitest';

import { bashCall } from './input.ts';

describe('bashCall', () => {
  it('reads the command line and the folder it starts in', () => {
    expect(
      bashCall({
        hook_event_name: 'PreToolUse',
        tool_name: 'Bash',
        cwd: '/work',
        tool_input: { command: 'weigh 12', description: 'Weigh a parcel' },
      }),
    ).toStrictEqual({ command: 'weigh 12', cwd: '/work' });
  });

  it('reads a command line with no folder', () => {
    expect(bashCall({ tool_input: { command: 'weigh 12' }, cwd: 7 })).toStrictEqual({
      command: 'weigh 12',
      cwd: undefined,
    });
  });

  it.each([null, 'weigh 12', [], {}, { tool_input: null }, { tool_input: { command: 12 } }])(
    'reads no command line in %j',
    (json) => {
      expect(bashCall(json)).toBeUndefined();
    },
  );

  it('reads no field from the prototype', () => {
    expect(bashCall(Object.create({ tool_input: { command: 'weigh 12' } }))).toBeUndefined();
  });
});
