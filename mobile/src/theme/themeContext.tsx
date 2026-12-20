import React, { createContext, useContext, useEffect, useState } from 'react';
import { useColorScheme } from 'react-native';
import { secureStorage } from '../services/secureStorage';
import { AccentName, accentOptions, darkColors, lightColors, ThemeColors, withAccent } from './colors';
import { spacing, borderRadius, elevation } from './spacing';
import { typography } from './typography';

export type ThemeMode = 'dark' | 'light' | 'system';

interface ThemeContextType {
  mode: ThemeMode;
  colors: ThemeColors;
  isDark: boolean;
  spacing: typeof spacing;
  borderRadius: typeof borderRadius;
  elevation: typeof elevation;
  typography: typeof typography;
  setMode: (mode: ThemeMode) => Promise<void>;
  accent: AccentName;
  setAccent: (accent: AccentName) => Promise<void>;
  toggleTheme: () => Promise<void>;
}

const THEME_STORAGE_KEY = 'asta.theme_mode';
const ACCENT_STORAGE_KEY = 'asta.theme_accent';

const ThemeContext = createContext<ThemeContextType | null>(null);

export const ThemeProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const systemScheme = useColorScheme();
  const [mode, setModeState] = useState<ThemeMode>('dark');
  const [accent, setAccentState] = useState<AccentName>('Indigo');

  useEffect(() => {
    (async () => {
      try {
        const saved = await secureStorage.getItemAsync(THEME_STORAGE_KEY);
        if (saved === 'dark' || saved === 'light' || saved === 'system') {
          setModeState(saved);
        }
      } catch {
        // default to dark
      }
    })();
  }, []);

  useEffect(() => {
    void secureStorage.getItemAsync(ACCENT_STORAGE_KEY).then((saved) => {
      const option = accentOptions.find((item) => item.name === saved);
      if (option) setAccentState(option.name);
    }).catch(() => {});
  }, []);

  const isDark = mode === 'system' ? systemScheme === 'dark' : mode === 'dark';
  const colors = withAccent(isDark ? darkColors : lightColors, accent);

  const setAccent = async (next: AccentName) => {
    await secureStorage.setItemAsync(ACCENT_STORAGE_KEY, next);
    setAccentState(next);
  };

  const setMode = async (newMode: ThemeMode) => {
    await secureStorage.setItemAsync(THEME_STORAGE_KEY, newMode);
    setModeState(newMode);
  };

  const toggleTheme = async () => {
    const nextMode = isDark ? 'light' : 'dark';
    await setMode(nextMode);
  };

  return (
    <ThemeContext.Provider
      value={{
        mode,
        colors,
        isDark,
        spacing,
        borderRadius,
        elevation,
        typography,
        setMode,
        accent,
        setAccent,
        toggleTheme,
      }}
    >
      {children}
    </ThemeContext.Provider>
  );
};

export function useTheme(): ThemeContextType {
  const context = useContext(ThemeContext);
  if (!context) {
    throw new Error('useTheme must be used within a ThemeProvider');
  }
  return context;
}
