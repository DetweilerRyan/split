import { describe, expect, it } from 'vitest';
import { renderHook } from 'vitest-browser-react';

import type { WhoIsHereLetIn } from '@/domain/receipt/roomSnapshot';

import { theTable, useSimulatedTable } from './whoIsHere.testing';

async function simulate(start: WhoIsHereLetIn) {
  const hook = await renderHook(() => useSimulatedTable(start));
  return {
    current: () => hook.result.current,
    act: hook.act,
  };
}

function names(whoIsHere: WhoIsHereLetIn) {
  switch (whoIsHere.status) {
    case 'opening':
      return [];
    case 'online':
    case 'reconnecting':
      return whoIsHere.here.map((person) => person.name);
    case 'offline':
      return whoIsHere.wereHere.map((person) => person.name);
  }
}

describe('the simulated table', () => {
  it('brings people in by arrival, and lets the first or last leave', async () => {
    const table = await simulate({ status: 'online', here: theTable.slice(0, 2) });
    await table.act(() => table.current().join());
    expect(names(table.current().whoIsHere)).toStrictEqual(['Bea', 'Carlo', 'Dana']);
    await table.act(() => table.current().leaveFirst());
    await table.act(() => table.current().leaveLast());
    expect(names(table.current().whoIsHere)).toStrictEqual(['Carlo']);
  });

  it('freezes who was here offline, and catches up with who came and went on reconnecting', async () => {
    const table = await simulate({ status: 'online', here: theTable.slice(0, 2) });
    await table.act(() => table.current().goOffline());
    expect(table.current().whoIsHere).toStrictEqual({
      status: 'offline',
      wereHere: theTable.slice(0, 2),
    });
    expect(table.current()).toMatchObject({ offline: true, canJoin: false, canLeave: false });
    await table.act(() => table.current().reconnect());
    expect(table.current().whoIsHere).toStrictEqual({
      status: 'online',
      here: theTable.slice(1, 3),
    });
  });

  it('lets nobody in once the whole table is here, even across going offline', async () => {
    const table = await simulate({ status: 'online', here: theTable });
    expect(table.current().canJoin).toBe(false);
    await table.act(() => table.current().join());
    await table.act(() => table.current().goOffline());
    await table.act(() => table.current().reconnect());
    expect(names(table.current().whoIsHere)).toStrictEqual(
      theTable.slice(1).map((person) => person.name),
    );
  });

  it.each([
    [{ status: 'opening' }, []],
    [{ status: 'reconnecting', here: theTable.slice(0, 1) }, ['Bea']],
    [{ status: 'offline', wereHere: theTable.slice(0, 1) }, ['Bea']],
  ] as const)('starts as %j, letting nobody come or go', async (start, shown) => {
    const table = await simulate(start);
    expect(names(table.current().whoIsHere)).toStrictEqual(shown);
    expect(table.current()).toMatchObject({ canJoin: false, canLeave: false });
  });

  it.each([
    [{ status: 'opening' }],
    [{ status: 'reconnecting', here: theTable.slice(0, 1) }],
    [{ status: 'offline', wereHere: theTable.slice(0, 1) }],
  ] as const)(
    'shows a phone that starts as %j nobody coming or going, since it follows the table only while online',
    async (start) => {
      const table = await simulate(start);
      await table.act(() => table.current().join());
      await table.act(() => table.current().leaveFirst());
      expect(table.current().whoIsHere).toStrictEqual(start);
    },
  );
});
