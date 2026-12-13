import { describe, expect, it } from 'vitest';

import { readSoak } from './variables.ts';

describe('readSoak', () => {
  it('returns nothing when no soak variable is set, so a normal run is untouched', () => {
    expect(readSoak({})).toBeUndefined();
    expect(
      readSoak({
        PROPERTY_SOAK_SECONDS: '',
        PROPERTY_SEED: '',
        PROPERTY_RUNS: '',
        PROPERTY_PATH: '',
      }),
    ).toBeUndefined();
  });

  it('reads a time budget in seconds, and a seed to soak from', () => {
    expect(readSoak({ PROPERTY_SOAK_SECONDS: '120', PROPERTY_SEED: '-42' })).toStrictEqual({
      kind: 'budget',
      seconds: 120,
      seed: -42,
    });
  });

  it('reads a seed alone', () => {
    expect(readSoak({ PROPERTY_SEED: '-42' })).toStrictEqual({ kind: 'seed', seed: -42 });
  });

  it('reads a seed and the count of runs that reached its failure', () => {
    expect(readSoak({ PROPERTY_SEED: '-42', PROPERTY_RUNS: '359' })).toStrictEqual({
      kind: 'runs',
      seed: -42,
      runs: 359,
    });
  });

  it.each([
    ['48435:3:1', 48_435],
    ['7', 7],
    ['0:0', 0],
  ])('reads the failing run from a seed and the path "%s"', (path, run) => {
    expect(readSoak({ PROPERTY_SEED: '-42', PROPERTY_PATH: path })).toStrictEqual({
      kind: 'path',
      seed: -42,
      run,
    });
  });

  it.each(['2m', '1.5', ' 120', 'ten'])(
    'refuses a budget of "%s", which is not a whole number',
    (value) => {
      expect(() => readSoak({ PROPERTY_SOAK_SECONDS: value })).toThrow(
        `PROPERTY_SOAK_SECONDS must be a whole number, not "${value}".`,
      );
    },
  );

  it.each(['-1', '1:', ':1', '1::2', '1:-2', '1,2', ' 1'])(
    'refuses a path of "%s", which is not one from a failure report',
    (value) => {
      expect(() => readSoak({ PROPERTY_SEED: '1', PROPERTY_PATH: value })).toThrow(
        `PROPERTY_PATH must be the path from a failure report, such as "48435:3:1", not "${value}".`,
      );
    },
  );

  it.each([
    ['PROPERTY_SOAK_SECONDS', '0'],
    ['PROPERTY_SOAK_SECONDS', '-5'],
    ['PROPERTY_RUNS', '0'],
  ])('refuses %s of %s', (name, value) => {
    expect(() => readSoak({ PROPERTY_SEED: '1', [name]: value })).toThrow(
      `${name} must be more than 0, not "${value}".`,
    );
  });

  it.each(['PROPERTY_RUNS', 'PROPERTY_PATH'])('refuses %s without its seed', (name) => {
    expect(() => readSoak({ [name]: '359' })).toThrow(
      `${name} replays a failure only with the PROPERTY_SEED it came from.`,
    );
  });

  it.each(['PROPERTY_RUNS', 'PROPERTY_PATH'])('refuses %s with a time budget', (name) => {
    expect(() =>
      readSoak({ PROPERTY_SOAK_SECONDS: '120', PROPERTY_SEED: '1', [name]: '359' }),
    ).toThrow(`${name} replays a failure, so leave out PROPERTY_SOAK_SECONDS.`);
  });

  it('refuses a path with a count of runs, since each replays the failure', () => {
    expect(() =>
      readSoak({ PROPERTY_SEED: '1', PROPERTY_RUNS: '359', PROPERTY_PATH: '358:2' }),
    ).toThrow(
      'PROPERTY_PATH and PROPERTY_RUNS each replay a failure, so give one: PROPERTY_PATH is faster.',
    );
  });
});
