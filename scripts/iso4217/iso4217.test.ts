import { describe, expect, it } from 'vitest';

import { download } from './iso4217.ts';

const LIST_ONE =
  'https://www.six-group.com/dam/download/financial-information/data-center/iso-currrency/lists/list-one.xml';
const BY_HAND = 'Download it in a browser, then pass both files as arguments.';

describe('download', () => {
  it("gives the list's text, fetched from SIX", async () => {
    const asked: string[] = [];

    const text = await download((url) => {
      asked.push(url);
      return Promise.resolve(new Response('<ISO_4217/>'));
    }, 'list-one.xml');

    expect(text).toBe('<ISO_4217/>');
    expect(asked).toEqual([LIST_ONE]);
  });

  it("says to download it by hand when SIX can't be reached, keeping why as its cause", async () => {
    const unreachable = new TypeError('fetch failed');

    await expect(download(() => Promise.reject(unreachable), 'list-one.xml')).rejects.toThrow(
      new Error(`"${LIST_ONE}" couldn't be reached: fetch failed. ${BY_HAND}`, {
        cause: unreachable,
      }),
    );
    await expect(
      download(() => Promise.reject(unreachable), 'list-one.xml'),
    ).rejects.toHaveProperty('cause', unreachable);
  });

  it('says to download it by hand when SIX answers with an error', async () => {
    await expect(
      download(() => Promise.resolve(new Response('Forbidden', { status: 403 })), 'list-one.xml'),
    ).rejects.toThrow(new Error(`"${LIST_ONE}" answered "403". ${BY_HAND}`));
  });
});
