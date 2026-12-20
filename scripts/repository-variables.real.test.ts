import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';

import { describe, expect, it } from 'vitest';

import { withoutRepository } from './repository-variables.ts';

describe('withoutRepository', () => {
  it('drops each variable git says is a repository’s own, and keeps settings and the rest', () => {
    const local = execFileSync('git', ['rev-parse', '--local-env-vars'], {
      cwd: tmpdir(),
      encoding: 'utf8',
    });
    const kept = {
      GIT_CONFIG_COUNT: '1',
      GIT_CONFIG_KEY_0: 'include.path',
      GIT_CONFIG_PARAMETERS: "'user.name=A'",
      GIT_CONFIG_VALUE_0: '/sandbox/gitconfig',
      GIT_EDITOR: 'true',
      NODE_ENV: 'test',
      PATH: '/bin',
    } as const;
    const named = Object.fromEntries(
      local
        .trim()
        .split('\n')
        .map((name) => [name, 'set']),
    );

    expect(named).toMatchObject({ GIT_DIR: 'set', GIT_INDEX_FILE: 'set', GIT_PREFIX: 'set' });
    expect(withoutRepository({ ...named, ...kept })).toStrictEqual(kept);
  });
});
