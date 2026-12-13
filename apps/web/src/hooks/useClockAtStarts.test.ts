import { act, fireEvent, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useClockAtStarts } from './useClockAtStarts';

// Audit problem 21: "Started" was worked out once, when the data loaded. The
// clock this hook gives moves on when one of the given start times passes,
// so a page left open turns "Book" into "Started" at the right moment.
const START = new Date('2027-03-06T13:00:00.000Z');
const at = (ms: number) => new Date(START.getTime() + ms);
const SECOND = 1000;
const DAY = 24 * 60 * 60 * SECOND;

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

const watch = (starts: string[]) => {
  let renders = 0;
  const hook = renderHook(() => {
    renders += 1;
    return useClockAtStarts(starts);
  });
  return { hook, renders: () => renders };
};

describe('useClockAtStarts', () => {
  it('gives the time now', () => {
    vi.setSystemTime(at(-60 * SECOND));

    const { hook } = watch([START.toISOString()]);

    expect(hook.result.current).toEqual(at(-60 * SECOND));
  });

  it('moves on when a start time passes', async () => {
    vi.setSystemTime(at(-60 * SECOND));
    const { hook } = watch([START.toISOString()]);

    await act(() => vi.advanceTimersByTimeAsync(60 * SECOND));

    expect(hook.result.current.getTime()).toBeGreaterThanOrEqual(START.getTime());
  });

  it('renders nothing again while no start time passes', async () => {
    vi.setSystemTime(at(-2 * 60 * 60 * SECOND));
    const { renders } = watch([START.toISOString()]);
    const before = renders();

    await act(() => vi.advanceTimersByTimeAsync(60 * 60 * SECOND));

    expect(renders()).toBe(before);
  });

  it('waits for a start more than 25 days away, instead of firing at once', async () => {
    // setTimeout runs a delay over about 24.8 days at once.
    vi.setSystemTime(at(-30 * DAY));
    const { hook, renders } = watch([START.toISOString()]);
    const before = renders();

    await act(() => vi.advanceTimersByTimeAsync(SECOND));

    expect(renders()).toBe(before);
    expect(hook.result.current).toEqual(at(-30 * DAY));
  });

  it('moves on as soon as the tab is looked at again after the laptop slept', () => {
    vi.setSystemTime(at(-60 * 60 * SECOND));
    const { hook } = watch([START.toISOString()]);

    // Asleep: the clock jumps past the start and no timer has run.
    vi.setSystemTime(at(60 * SECOND));
    act(() => {
      fireEvent(document, new Event('visibilitychange'));
    });

    expect(hook.result.current).toEqual(at(60 * SECOND));
  });

  it('ignores start times already passed and moves on at the next one', async () => {
    vi.setSystemTime(at(-60 * SECOND));
    const { hook } = watch([at(-DAY).toISOString(), START.toISOString()]);

    await act(() => vi.advanceTimersByTimeAsync(60 * SECOND));

    expect(hook.result.current.getTime()).toBeGreaterThanOrEqual(START.getTime());
  });
});
