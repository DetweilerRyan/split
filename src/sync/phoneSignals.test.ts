import { describe, expect, it, vi } from 'vitest';

import { followPhone } from './phoneSignals';
import { fakePage } from './phoneSignals.testing';

function following() {
  const fake = fakePage();
  const heard: string[] = [];
  const stop = followPhone(fake.page, {
    onOnline: () => heard.push('online'),
    onNetworkChange: () => heard.push('network'),
    onWake: () => heard.push('wake'),
    onHide: () => heard.push('hide'),
    onStir: () => heard.push('stir'),
    onLeave: () => heard.push('leave'),
  });
  return { ...fake, heard, stop };
}

describe('followPhone', () => {
  it('hears the phone come online, but not the event droppableSocket.ts sends', () => {
    const { send, heard } = following();
    send('online', { trusted: false });
    expect(heard).toEqual([]);
    send('online');
    expect(heard).toEqual(['online']);
  });

  it('hears a move to another kind of network, and less of a change within one', () => {
    const { send, connection, heard } = following();
    send('change');
    connection.type = 'cellular';
    send('change');
    send('change');
    expect(heard).toEqual(['stir', 'network', 'stir']);
  });

  it('hears the page hide, and show again, however the browser says so', () => {
    const { send, document, heard } = following();
    document.hidden = true;
    send('visibilitychange');
    send('pageshow');
    expect(heard).toEqual(['hide']);
    document.hidden = false;
    send('visibilitychange');
    send('pageshow', { persisted: true });
    // A page the browser froze and thawed.
    send('resume');
    expect(heard).toEqual(['hide', 'wake', 'wake', 'wake']);
  });

  it('hears a touch, and the page closing', () => {
    const { send, heard } = following();
    send('pointerdown');
    send('pagehide');
    expect(heard).toEqual(['stir', 'leave']);
  });

  it('hears nothing once stopped', () => {
    const { stop, listening } = following();
    expect(listening()).toBe(7);
    stop();
    expect(listening()).toBe(0);
  });

  it('follows a browser that says nothing of its network, such as Safari', () => {
    const { page, send } = fakePage();
    const onStir = vi.fn<() => void>();
    const ignore = vi.fn<() => void>();
    const navigator = { onLine: true };
    const stop = followPhone(
      { ...page, navigator },
      {
        onOnline: ignore,
        onNetworkChange: ignore,
        onWake: ignore,
        onHide: ignore,
        onStir,
        onLeave: ignore,
      },
    );
    send('pointerdown');
    stop();
    expect(onStir).toHaveBeenCalledTimes(1);
  });
});
