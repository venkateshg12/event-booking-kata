import { afterEach, describe, expect, it, vi } from 'vitest';

import { unplanned } from './server';

describe('test setup', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  // A request with no handler must be stopped by MSW, not reach the network.
  it('fails any API request that has no handler, and notes it for the test to fail', async () => {
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {});

    await expect(fetch('http://localhost/api/anything')).rejects.toThrow();
    expect(logged).toHaveBeenCalledWith(
      expect.stringContaining('without a matching request handler'),
    );
    // Taken off the list: this one was on purpose.
    expect(unplanned.splice(0)).toEqual(['GET http://localhost/api/anything']);
  });
});
