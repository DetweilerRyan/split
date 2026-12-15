import { StrictMode, Suspense, useEffect } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-react';

import { createRetainedCache } from '@/utils/retainedCache';
import { controlledLoads, settled } from '@/utils/retainedCache.testing';
import { fakeScheduler } from '@/utils/scheduler.testing';

import { useBuiltFor } from './useBuiltFor';
import { type RetainedValues, useRetained } from './useRetained';

const config = { restAfterMs: 5000, evictAfterMs: 120_000 };

type Wiring = { readonly label: string };

/** A room's root in small: it retains its room, and builds its wiring for the room it shows. */
function Root({
  values,
  onWired,
}: {
  readonly values: RetainedValues<'lupa', string>;
  readonly onWired: (wiring: Wiring) => void;
}) {
  const room = useRetained(values, 'lupa');
  const wiring = useBuiltFor(room, (shown) => ({ label: `Wired for ${shown}` }));
  useEffect(() => onWired(wiring), [onWired, wiring]);
  return <p>{wiring.label}</p>;
}

/** Runs `during` once, while it renders: after its siblings before it, before React commits. */
function WhileRendering({ during }: { readonly during: () => void }) {
  during();
  return null;
}

describe('useBuiltFor', () => {
  it('keeps what it built while its source stays the same', async () => {
    const build = vi.fn((source: string) => ({ label: `Wired for ${source}` }));
    function Probe({ source, tick }: { readonly source: string; readonly tick: number }) {
      return (
        <p>
          {useBuiltFor(source, build).label}, render {tick}
        </p>
      );
    }
    const screen = await render(<Probe source="lupa#1" tick={1} />);

    await screen.rerender(<Probe source="lupa#1" tick={2} />);

    await expect.element(screen.getByText('Wired for lupa#1, render 2')).toBeVisible();
    expect(build).toHaveBeenCalledOnce();
  });

  it("builds the room's wiring again for the room the cache loaded afresh, when it dropped the one a render read before it committed", async () => {
    const loads = controlledLoads<'lupa'>();
    const scheduler = fakeScheduler();
    const values = createRetainedCache({ load: loads.load, scheduler }, config);
    const onWired = vi.fn<(wiring: Wiring) => void>();
    const first = await render(
      <StrictMode>
        <Suspense fallback={<p>Opening…</p>}>
          <Root values={values} onWired={onWired} />
        </Suspense>
      </StrictMode>,
    );
    loads.calls[0]?.resolve();
    await expect.element(first.getByText('Wired for lupa#1')).toBeVisible();
    // Unshown, so its delays run, and a later render reads it without suspending.
    await first.unmount();
    await settled();

    let evicted = false;
    const again = await render(
      <StrictMode>
        <Suspense fallback={<p>Opening…</p>}>
          <Root values={values} onWired={onWired} />
          <WhileRendering
            during={() => {
              if (evicted) return;
              evicted = true;
              scheduler.advance(config.evictAfterMs);
            }}
          />
        </Suspense>
      </StrictMode>,
    );
    await expect.element(again.getByText('Opening…')).toBeVisible();
    loads.calls[1]?.resolve();

    await expect.element(again.getByText('Wired for lupa#2')).toBeVisible();
    expect(loads.calls[0]?.events).toEqual(['rest', 'dispose']);
    // Strict Mode runs each effect twice on mount; what matters is the wiring each one saw.
    expect(new Set(onWired.mock.calls.map(([wiring]) => wiring.label))).toEqual(
      new Set(['Wired for lupa#1', 'Wired for lupa#2']),
    );
    expect(onWired.mock.calls.at(-1)?.[0].label).toBe('Wired for lupa#2');
  });
});
