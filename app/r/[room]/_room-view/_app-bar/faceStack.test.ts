import { describe, expect, it } from 'vitest';

import { restack, settledStack, shareFaces, stackSpots, withoutLeft } from './faceStack';

const ana = { id: '1', name: 'Ana' };
const ben = { id: '2', name: 'ben' };
const cy = { id: '3', name: 'Cy' };
const dee = { id: '4', name: 'Dee' };
const eve = { id: '5', name: 'Eve' };

describe('shareFaces', () => {
  it('shows the first three people in the order they arrived, and counts the rest', () => {
    expect(shareFaces([ana, ben, cy, dee, eve])).toStrictEqual({ faces: [ana, ben, cy], more: 2 });
  });

  it('shows everyone, with none more, up to three people', () => {
    expect(shareFaces([ana, ben])).toStrictEqual({ faces: [ana, ben], more: 0 });
    expect(shareFaces([])).toStrictEqual({ faces: [], more: 0 });
  });
});

describe('stackSpots', () => {
  it('draws each face by its initial, then a +N bubble for the rest', () => {
    expect(stackSpots([ana, ben, cy, dee, eve])).toStrictEqual([
      { key: 'face:1', label: 'A', kind: 'face', slot: 0 },
      { key: 'face:2', label: 'B', kind: 'face', slot: 1 },
      { key: 'face:3', label: 'C', kind: 'face', slot: 2 },
      { key: 'more', label: '+2', kind: 'more', slot: 3 },
    ]);
  });

  it('draws a blank name as a question mark, and a person called "more" apart from the bubble', () => {
    expect(stackSpots([{ id: 'more', name: '  ' }])).toStrictEqual([
      { key: 'face:more', label: '?', kind: 'face', slot: 0 },
    ]);
  });
});

describe('restack', () => {
  it('lets a new person join at the end, and keeps the others as they were', () => {
    const drawn = settledStack(stackSpots([ana, ben]));
    expect(restack(drawn, stackSpots([ana, ben, cy])).map((entry) => entry.phase)).toStrictEqual([
      'shown',
      'shown',
      'joining',
    ]);
  });

  it('keeps someone who left drawn at their slot, leaving, while the rest close the gap', () => {
    const drawn = settledStack(stackSpots([ana, ben, cy]));
    expect(restack(drawn, stackSpots([ben, cy]))).toStrictEqual([
      { key: 'face:1', label: 'A', kind: 'face', slot: 0, phase: 'leaving' },
      { key: 'face:2', label: 'B', kind: 'face', slot: 0, phase: 'shown' },
      { key: 'face:3', label: 'C', kind: 'face', slot: 1, phase: 'shown' },
    ]);
  });

  it('brings the bubble in once a fourth person joins, and changes its number in place', () => {
    const three = settledStack(stackSpots([ana, ben, cy]));
    const four = restack(three, stackSpots([ana, ben, cy, dee]));
    expect(four.at(-1)).toStrictEqual({
      key: 'more',
      label: '+1',
      kind: 'more',
      slot: 3,
      phase: 'joining',
    });
    expect(restack(four, stackSpots([ana, ben, cy, dee, eve])).at(-1)).toMatchObject({
      label: '+2',
      phase: 'joining',
    });
  });

  it('draws the circles in slot order, with the last to come leaving after those who stay', () => {
    const drawn = settledStack(stackSpots([ana, ben, cy]));
    expect(restack(drawn, stackSpots([ana, ben])).map((entry) => entry.key)).toStrictEqual([
      'face:1',
      'face:2',
      'face:3',
    ]);
  });

  it('lets someone who comes back while leaving join again', () => {
    const leaving = restack(settledStack(stackSpots([ana])), stackSpots([]));
    expect(restack(leaving, stackSpots([ana]))).toStrictEqual([
      { key: 'face:1', label: 'A', kind: 'face', slot: 0, phase: 'joining' },
    ]);
  });
});

describe('withoutLeft', () => {
  it('drops a circle once it has left, and only one that is leaving', () => {
    const drawn = restack(settledStack(stackSpots([ana, ben])), stackSpots([ben]));
    expect(withoutLeft(drawn, 'face:1')).toStrictEqual([
      { key: 'face:2', label: 'B', kind: 'face', slot: 0, phase: 'shown' },
    ]);
    expect(withoutLeft(drawn, 'face:2')).toStrictEqual(drawn);
  });
});
