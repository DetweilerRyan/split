import { describe, expect, it } from 'vitest';
import { shortRoomLink } from './shortRoomLink';

describe('shortRoomLink', () => {
  it.each([
    [
      'a long room id, cut after 8 characters',
      'https://split.detweiler.me/r/3f9c2a1e7b6d4c0a',
      'split.detweiler.me/r/3f9c2a1e…',
    ],
    [
      'an id of exactly 8 characters, whole',
      'https://split.example/r/3f9c2a1e',
      'split.example/r/3f9c2a1e',
    ],
    ['a short id, whole', 'https://split.example/r/split-r1', 'split.example/r/split-r1'],
    [
      'a short id with more after it, marked as cut',
      'https://split.example/r/split-r1?from=qr',
      'split.example/r/split-r1…',
    ],
    ['a link without a scheme', 'split.example/r/3f9c2a1e7b6d', 'split.example/r/3f9c2a1e…'],
    ['a host with a port', 'http://localhost:3000/r/3f9c2a1e7b6d', 'localhost:3000/r/3f9c2a1e…'],
    [
      'an unexpected path, whole without its scheme',
      'https://split.example/rooms/3f9c2a1e7b6d',
      'split.example/rooms/3f9c2a1e7b6d',
    ],
    [
      'a room path under another folder, whole',
      'https://split.example/x/r/3f9c2a1e7b6d',
      'split.example/x/r/3f9c2a1e7b6d',
    ],
  ])('shows %s', (_case, url, shown) => {
    expect(shortRoomLink(url, 8)).toBe(shown);
  });

  it('keeps as many of the room id’s characters as it’s told', () => {
    expect(shortRoomLink('https://split.example/r/3f9c2a1e7b6d', 4)).toBe('split.example/r/3f9c…');
  });
});
