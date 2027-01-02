import { describe, expect, it, vi } from 'vitest';
import { userEvent } from 'vitest/browser';

import { fakePageRest } from '@/components/ui/page-rest/pageRest.testing';

import { guests, renderList } from './useDeferredUntilRest.testing';

// What a list shows of what it's given, and what waits, on a page the test puts at rest or doesn't.
// When a change shows is in internal/shownItems.test.ts, and what plays, in the motion test.

describe('useDeferredUntilRest', () => {
  it('holds a change to who’s listed until the page is at rest', async () => {
    const page = fakePageRest();
    const { listed, rowOf, show } = await renderList(guests('Alice', 'Bob'), page);
    page.touched();
    show(guests('Bob', 'Carol'));
    // What a row says has already changed by now, so who's listed would have too.
    show([{ id: 'Bob', owes: '$5' }, ...guests('Carol')]);
    await expect.element(rowOf('Bob')).toHaveTextContent('Bob owes $5');
    expect(listed()).toStrictEqual(['Alice', 'Bob']);

    page.letGo();

    await expect.poll(listed).toStrictEqual(['Bob', 'Carol']);
  });

  it('keeps a row that waits to go as it last was, and passes its taps on', async () => {
    const page = fakePageRest();
    const onTap = vi.fn();
    const { rowOf, show } = await renderList([{ id: 'Alice', owes: '$1' }, ...guests('Bob')], {
      ...page,
      onTap,
    });
    show([{ id: 'Alice', owes: '$2' }, ...guests('Bob')]);
    await expect.element(rowOf('Alice')).toHaveTextContent('Alice owes $2');
    page.touched();

    show([{ id: 'Bob', owes: '$3' }]);

    await expect.element(rowOf('Bob')).toHaveTextContent('Bob owes $3');
    await expect.element(rowOf('Alice')).toHaveTextContent('Alice owes $2');
    await userEvent.click(rowOf('Alice'));
    expect(onTap).toHaveBeenCalledExactlyOnceWith('Alice');
  });

  it('keeps what a row last said while a change waited, once its item goes too', async () => {
    const page = fakePageRest();
    const { listed, rowOf, show } = await renderList(guests('Alice', 'Bob'), page);
    page.touched();
    show(guests('Alice', 'Bob', 'Carol'));
    show([{ id: 'Alice', owes: '$5' }, ...guests('Bob', 'Carol')]);
    await expect.element(rowOf('Alice')).toHaveTextContent('Alice owes $5');

    show([{ id: 'Bob', owes: '$3' }, ...guests('Carol')]);

    await expect.element(rowOf('Bob')).toHaveTextContent('Bob owes $3');
    await expect.element(rowOf('Alice')).toHaveTextContent('Alice owes $5');
    expect(listed()).toStrictEqual(['Alice', 'Bob']);
  });

  it('keeps its heading, and says no one’s listed, by who shows, not by who’s to come', async () => {
    const page = fakePageRest();
    const { screen, listed, show } = await renderList([], page);
    const heading = screen.getByRole('heading', { name: 'Who’s here' });
    const nobody = screen.getByText('No one’s here yet.');
    await expect.element(nobody).toBeVisible();
    await expect.element(heading).not.toBeInTheDocument();
    await expect.element(screen.getByRole('list')).not.toBeInTheDocument();

    page.touched();
    show(guests('Alice'));
    show(guests('Alice'));
    expect(listed()).toStrictEqual([]);
    await expect.element(nobody).toBeVisible();
    await expect.element(heading).not.toBeInTheDocument();
    page.letGo();
    await expect.element(heading).toBeVisible();
    await expect.element(nobody).not.toBeInTheDocument();
    await expect.element(screen.getByRole('list')).toBeVisible();

    page.touched();
    show([]);
    show([]);

    expect(listed()).toStrictEqual(['Alice']);
    await expect.element(heading).toBeVisible();
    page.letGo();
    await expect.element(nobody).toBeVisible();
    await expect.element(heading).not.toBeInTheDocument();
  });

  it('first shows whoever it’s given, whatever the person is doing', async () => {
    const page = fakePageRest();
    page.touched();
    const { listed } = await renderList(guests('Alice', 'Bob'), page);
    expect(listed()).toStrictEqual(['Alice', 'Bob']);
  });
});
