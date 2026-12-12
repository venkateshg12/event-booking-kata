import { afterEach, describe, expect, it, vi } from 'vitest';

describe('test setup', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  // A request with no handler must be stopped by MSW, not reach the network.
  it('fails any API request that has no handler', async () => {
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {});

    await expect(fetch('http://localhost/api/anything')).rejects.toThrow();
    expect(logged).toHaveBeenCalledWith(
      expect.stringContaining('without a matching request handler'),
    );
  });
});
