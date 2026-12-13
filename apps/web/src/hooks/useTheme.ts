import { createContext, useContext } from 'react';

// X4: the visitor's choice. Light unless they pick another.
export const THEMES = ['light', 'dark', 'system'] as const;
export type Theme = (typeof THEMES)[number];

// Where the choice is kept in this browser. index.html reads it too.
export const THEME_KEY = 'theme';

export const ThemeContext = createContext<{ theme: Theme; setTheme: (theme: Theme) => void }>({
  theme: 'light',
  setTheme: () => {},
});

export const useTheme = () => useContext(ThemeContext);
