import { describe, expect, it } from 'vitest';

import { participantIdSchema } from '@/domain/receipt/roomSnapshot';
import { roomIdSchema } from '@/domain/room/roomId';
import { addPersonPath, peoplePath, personPath, roomPath } from '@/domain/room/roomPath';

import { pageAbove, stateWith, trailIn, wayBack } from './roomTrail';

const roomId = roomIdSchema.parse('urn:split:room:5e1a0c2d-7b3f-4a19-8c6e-000000000003');
const bob = participantIdSchema.parse('urn:split:person:3f2b1c4d-1111-4222-8333-444455556666');
const room = roomPath(roomId);
const people = peoplePath(roomId);
const bobs = personPath(roomId, bob);

describe('the trail a history entry keeps', () => {
  it('reads back the trail it was given, beside Next’s own state', () => {
    const trail = [room, people, bobs];
    expect(trailIn({ ...stateWith(trail), __NA: true })).toStrictEqual(trail);
  });

  it.each([
    ['no state', null],
    ['Next’s state alone', { __NA: true }],
    ['a trail that isn’t a list', { splitRoomTrail: room }],
    ['a trail holding something other than paths', { splitRoomTrail: [room, 3] }],
    ['text', 'state'],
  ])('reads no trail from %s', (_case, state) => {
    expect(trailIn(state)).toBeNull();
  });
});

describe('the page a page is under', () => {
  it.each([
    ['the People page', { kind: 'people' } as const, room],
    ["a person's page", { kind: 'person', id: bob } as const, people],
    ["a page naming nobody's", { kind: 'person', id: null } as const, people],
    ['the page that adds someone', { kind: 'add' } as const, people],
  ])('puts %s under its parent', (_case, page, above) => {
    expect(pageAbove(roomId, page)).toBe(above);
  });

  it('keeps the room where it is', () => {
    expect(pageAbove(roomId, { kind: 'room' })).toBe(room);
  });
});

describe('leaving a page', () => {
  it('goes back when the page it’s under is the one before it', () => {
    expect(wayBack([room, people, bobs], people)).toBe('back');
  });

  it.each([
    ['opened first, from a link', [bobs]],
    ['reached from elsewhere', [room, addPersonPath(roomId), bobs]],
    ['reached from a person’s page', [room, people, bobs, people]],
  ])('replaces a page %s with the one it’s under', (_case, trail) => {
    expect(wayBack(trail, trail.at(-1) === people ? room : people)).toBe('replace');
  });
});
