import { act, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { makeUser } from '@/test/factories/user';
import { renderApp } from '@/test/renderApp';

// X4 dark mode: Light (the default), Dark or System, chosen from the top bar
// by anyone, remembered in this browser under "theme".
const originalMatchMedia = window.matchMedia;
let deviceDark = false;
const watchers = new Set<(event: { matches: boolean }) => void>();

// The device's own setting, which a test can change while the app is open.
const changeDevice = (dark: boolean) => {
  deviceDark = dark;
  act(() => watchers.forEach((watcher) => watcher({ matches: dark })));
};

beforeEach(() => {
  deviceDark = false;
  window.matchMedia = (query: string) =>
    ({
      get matches() {
        return query.includes('prefers-color-scheme: dark') && deviceDark;
      },
      media: query,
      onchange: null,
      addEventListener: (_type: string, watcher: (event: { matches: boolean }) => void) =>
        watchers.add(watcher),
      removeEventListener: (_type: string, watcher: (event: { matches: boolean }) => void) =>
        watchers.delete(watcher),
      addListener: (watcher: (event: { matches: boolean }) => void) => watchers.add(watcher),
      removeListener: (watcher: (event: { matches: boolean }) => void) => watchers.delete(watcher),
      dispatchEvent: () => false,
    }) as unknown as MediaQueryList;
});

afterEach(() => {
  vi.restoreAllMocks();
  window.matchMedia = originalMatchMedia;
  watchers.clear();
  localStorage.clear();
  document.documentElement.classList.remove('dark');
});

const isDark = () => document.documentElement.classList.contains('dark');
const topBar = () => within(screen.getByRole('banner'));

const open = async (options: Parameters<typeof renderApp>[0] = {}) => {
  const result = renderApp({ route: '/events', ...options });
  await screen.findByRole('heading', { name: 'Upcoming events' });
  return result;
};

const choose = async (user: Awaited<ReturnType<typeof open>>['user'], theme: string) => {
  await user.click(topBar().getByRole('button', { name: 'Change theme' }));
  await user.click(await screen.findByRole('menuitemradio', { name: theme }));
};

describe('the theme', () => {
  it('is light by default, even on a dark device', async () => {
    deviceDark = true;

    await open();

    expect(isDark()).toBe(false);
  });

  it('turns dark, and is remembered, when Dark is chosen; Light turns it back', async () => {
    const { user } = await open();

    await choose(user, 'Dark');
    expect(isDark()).toBe(true);
    expect(localStorage.getItem('theme')).toBe('dark');

    await choose(user, 'Light');
    expect(isDark()).toBe(false);
    expect(localStorage.getItem('theme')).toBe('light');
  });

  it('marks the chosen one in the menu', async () => {
    localStorage.setItem('theme', 'system');
    const { user } = await open();

    await user.click(topBar().getByRole('button', { name: 'Change theme' }));

    const chosen = (name: string) =>
      screen.getByRole('menuitemradio', { name }).getAttribute('aria-checked');
    await screen.findByRole('menuitemradio', { name: 'System' });
    expect([chosen('Light'), chosen('Dark'), chosen('System')]).toEqual(['false', 'false', 'true']);
  });

  it('opens with the remembered choice', async () => {
    localStorage.setItem('theme', 'dark');

    await open();

    expect(isDark()).toBe(true);
  });

  it('follows the device under System, also while the app is open', async () => {
    deviceDark = true;
    const { user } = await open();

    await choose(user, 'System');
    expect(isDark()).toBe(true);

    changeDevice(false);
    expect(isDark()).toBe(false);
    changeDevice(true);
    expect(isDark()).toBe(true);
  });

  it('ignores the device under Light and Dark', async () => {
    const { user } = await open();
    await choose(user, 'Dark');

    changeDevice(true);
    changeDevice(false);

    expect(isDark()).toBe(true);
  });

  it('takes a stored value it does not know as light', async () => {
    localStorage.setItem('theme', 'purple');
    deviceDark = true;

    await open();

    expect(isDark()).toBe(false);
  });

  it('still works when the browser blocks storage', async () => {
    const blocked = () => {
      throw new DOMException('blocked', 'SecurityError');
    };
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(blocked);
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(blocked);

    const { user } = await open();
    await choose(user, 'Dark');

    expect(isDark()).toBe(true);
  });

  it('can be chosen by a logged-in user too', async () => {
    const { user } = await open({ signedIn: makeUser() });

    await choose(user, 'Dark');

    expect(isDark()).toBe(true);
  });

  it('is followed by the auth pages, which have no button of their own', async () => {
    localStorage.setItem('theme', 'dark');

    renderApp({ route: '/login' });

    await screen.findByRole('heading', { name: 'Log in' });
    expect(isDark()).toBe(true);
    expect(screen.queryByRole('button', { name: 'Change theme' })).not.toBeInTheDocument();
  });
});
