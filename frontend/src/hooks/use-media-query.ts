import { useSyncExternalStore } from 'react'

// True while the screen matches the CSS media query, e.g. '(min-width: 1024px)'. Updates when the window is resized.
export function useMediaQuery(query: string) {
  return useSyncExternalStore(
    (onChange) => {
      const mediaQueryList = window.matchMedia(query)
      mediaQueryList.addEventListener('change', onChange)
      return () => mediaQueryList.removeEventListener('change', onChange)
    },
    () => window.matchMedia(query).matches,
  )
}
