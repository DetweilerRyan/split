import { describe, expect, it } from 'vitest';

import { participantIdSchema } from '@/domain/receipt/roomSnapshot';
import { roomIdSchema } from '@/domain/room/roomId';
import { addPersonPath, peoplePath, personPath, roomPath } from '@/domain/room/roomPath';

import { followed, pageAbove, replaced, trailFrom, wayBack } from './roomTrail';

const roomId = roomIdSchema.parse('urn:split:room:5e1a0c2d-7b3f-4a19-8c6e-000000000003');
const bob = participantIdSchema.parse('urn:split:person:3f2b1c4d-1111-4222-8333-444455556666');
const room = roomPath(roomId);
const people = peoplePath(roomId);
const bobs = personPath(roomId, bob);

describe('the way through the room’s pages', () => {
  it('goes on to each page followed, and back to the one before', () => {
    const there = followed(followed(trailFrom(room), people), bobs);
    expect(there).toStrictEqual([room, people, bobs]);
    expect(followed(there, people)).toStrictEqual([room, people]);
  });

  it('keeps the same trail while the page shows its last path', () => {
    const trail = followed(trailFrom(room), people);
    expect(followed(trail, people)).toBe(trail);
  });

  it('replaces the page shown, keeping the ones before', () => {
    expect(replaced(trailFrom(bobs), people)).toStrictEqual([people]);
    expect(replaced([room, people, bobs], room)).toStrictEqual([room, people, room]);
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
    ['opened first, from a link', trailFrom(bobs)],
    ['reached from elsewhere', [room, addPersonPath(roomId), bobs] as const],
  ])('replaces a page %s with the one it’s under', (_case, trail) => {
    expect(wayBack(trail, people)).toBe('replace');
  });
});
