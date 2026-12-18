import { describe, expect, it } from 'vitest';

import { parseInput } from './input.ts';

describe('parseInput', () => {
  it('keeps each field the hook reads', () => {
    expect(
      parseInput({
        hook_event_name: 'SessionStart',
        cwd: '/work',
        stop_hook_active: false,
        session_id: 'session-1',
        transcript_path: '/transcript',
      }),
    ).toStrictEqual({
      event: 'SessionStart',
      cwd: '/work',
      stop_hook_active: false,
      session_id: 'session-1',
    });
  });

  it('counts any event but SessionStart as a stop, as input with none is', () => {
    expect(parseInput({ hook_event_name: 'Stop' })).toStrictEqual({ event: 'Stop' });
    expect(parseInput({ hook_event_name: 'PostToolUse' })).toStrictEqual({ event: 'Stop' });
    expect(parseInput({})).toStrictEqual({ event: 'Stop' });
  });

  it('drops a field of the wrong type', () => {
    expect(
      parseInput({ hook_event_name: 1, cwd: 2, stop_hook_active: 'true', session_id: null }),
    ).toStrictEqual({ event: 'Stop' });
  });

  it.each([null, 'text', 3, []])('reads %j as a stop with no fields', (json) => {
    expect(parseInput(json)).toStrictEqual({ event: 'Stop' });
  });

  it('reads no field from the prototype', () => {
    expect(parseInput(Object.create({ cwd: '/inherited' }))).toStrictEqual({ event: 'Stop' });
  });
});
