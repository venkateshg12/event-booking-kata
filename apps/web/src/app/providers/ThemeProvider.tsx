import { useLayoutEffect, useState, type ReactNode } from 'react';

import { THEME_KEY, THEMES, ThemeContext, type Theme } from '@/hooks/useTheme';

// A browser can block storage (privacy settings): the theme then lasts as long
// as the page.
const stored = (): Theme => {
  try {
    const value = localStorage.getItem(THEME_KEY);
    return THEMES.find((theme) => theme === value) ?? 'light';
  } catch {
    return 'light';
  }
};

const remember = (theme: Theme) => {
  try {
    localStorage.setItem(THEME_KEY, theme);
  } catch {
    // Blocked: nothing to do.
  }
};

// Keeps the .dark class on <html> in step with the choice and, under System,
// with the device. Not in Zustand, which holds only the user (decisions §1).
export function ThemeProvider({ children }: { children: ReactNode }) {
  const [theme, setTheme] = useState(stored);

  useLayoutEffect(() => {
    const device = window.matchMedia('(prefers-color-scheme: dark)');
    const apply = () =>
      document.documentElement.classList.toggle(
        'dark',
        theme === 'dark' || (theme === 'system' && device.matches),
      );
    apply();
    if (theme !== 'system') return;
    device.addEventListener('change', apply);
    return () => device.removeEventListener('change', apply);
  }, [theme]);

  const choose = (next: Theme) => {
    setTheme(next);
    remember(next);
  };

  return <ThemeContext value={{ theme, setTheme: choose }}>{children}</ThemeContext>;
}
