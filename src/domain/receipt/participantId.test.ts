import { describe, expect, it } from 'vitest';

import { createParticipantId, parseParticipantId } from './participantId';

describe('parseParticipantId', () => {
  it('accepts a person id: urn:split:person: and a version 4 UUID, in either case', () => {
    const id = 'urn:split:person:3f2b1c4d-1111-4222-8333-444455556666';
    expect(parseParticipantId(id)).toBe(id);
    expect(
      parseParticipantId(id.toUpperCase().replace('URN:SPLIT:PERSON:', 'urn:split:person:')),
    ).not.toBeNull();
  });

  it('refuses an id from the older rule, made from the name', () => {
    expect(parseParticipantId('p-sam')).toBeNull();
    expect(parseParticipantId('p-')).toBeNull();
  });

  it('refuses another kind of id, or a UUID that is not version 4', () => {
    expect(
      parseParticipantId('urn:split:user:session:3f2b1c4d-1111-4222-8333-444455556666'),
    ).toBeNull();
    expect(parseParticipantId('urn:split:person:3f2b1c4d-1111-1222-8333-444455556666')).toBeNull();
    expect(parseParticipantId('urn:split:person:3f2b1c4d-1111-4222-8333-44445555666')).toBeNull();
    expect(parseParticipantId('3f2b1c4d-1111-4222-8333-444455556666')).toBeNull();
    expect(parseParticipantId('')).toBeNull();
  });

  it('refuses a value that is not a string', () => {
    expect(parseParticipantId(42)).toBeNull();
    expect(parseParticipantId(null)).toBeNull();
    expect(parseParticipantId(undefined)).toBeNull();
  });
});

describe('createParticipantId', () => {
  it('makes a person id from the UUID it is given', () => {
    expect(createParticipantId(() => '3f2b1c4d-1111-4222-8333-444455556666')).toBe(
      'urn:split:person:3f2b1c4d-1111-4222-8333-444455556666',
    );
  });

  it('throws when it is given anything but a version 4 UUID', () => {
    expect(() => createParticipantId(() => 'not-a-uuid')).toThrow();
  });
});
