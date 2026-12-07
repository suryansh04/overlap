import { useStoredState } from '@/hooks/use-stored-state'

export type AppTheme = 'light' | 'dark'

const isAppTheme = (savedValue: string): savedValue is AppTheme => savedValue === 'light' || savedValue === 'dark'

// The first visit follows the computer's setting; after that we remember what the user picked.
export function useAppTheme() {
  const [theme, setTheme] = useStoredState('overlap-theme', isAppTheme, () =>
    matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light',
  )
  const toggleTheme = () => setTheme(theme === 'dark' ? 'light' : 'dark')
  return { theme, setTheme, toggleTheme }
}
