import { createContext, useContext, useLayoutEffect, useState } from 'react';
import { Outlet } from 'react-router';
import { MoonIcon, SunIcon } from './icons';

type Theme = 'light' | 'dark';
const ThemeContext = createContext<{ dark: boolean; toggle: () => void } | null>(null);

export function ThemeLayout({ scope }: { scope: 'studio' | 'album' }) {
  const key = `trap-anh:${scope}:theme`;
  const [theme, setTheme] = useState<Theme>(() => {
    try {
      return localStorage.getItem(key) === 'dark' ? 'dark' : 'light';
    } catch {
      return 'light';
    }
  });

  // Dialogs in the top layer and the global toast share the active page's palette.
  useLayoutEffect(() => {
    const root = document.documentElement;
    root.dataset.theme = theme;
    root.dataset.themeScope = scope;
    return () => {
      delete root.dataset.theme;
      delete root.dataset.themeScope;
    };
  }, [scope, theme]);

  const toggle = () => {
    const next = theme === 'dark' ? 'light' : 'dark';
    setTheme(next);
    try {
      localStorage.setItem(key, next);
    } catch {
      // The theme still works for the current visit when storage is unavailable.
    }
  };

  return <ThemeContext.Provider value={{ dark: theme === 'dark', toggle }}><Outlet /></ThemeContext.Provider>;
}

export function ThemeToggle({
  className = 'grid size-11 shrink-0 place-items-center rounded-button text-neutral-700 transition-colors hover:bg-neutral-100',
  corner = false,
  iconSize = 20,
}: { className?: string; corner?: boolean; iconSize?: number }) {
  const theme = useContext(ThemeContext);
  if (!theme) return null;
  const Icon = theme.dark ? SunIcon : MoonIcon;
  return (
    <button
      type="button"
      aria-label="Giao diện tối"
      aria-pressed={theme.dark}
      title={theme.dark ? 'Đổi sang giao diện sáng' : 'Đổi sang giao diện tối'}
      className={corner ? `${className} absolute top-4 right-4` : className}
      onClick={theme.toggle}
    >
      <Icon width={iconSize} height={iconSize} />
    </button>
  );
}
