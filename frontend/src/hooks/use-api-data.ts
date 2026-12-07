import { useEffect, useState, type Dispatch, type SetStateAction } from 'react'

import { fetchFromApi } from '@/lib/api'

// The last answer for each path, so going back to a page or a person shows it at once while a fresh copy loads.
const savedAnswers = new Map<string, unknown>()

export function clearSavedAnswers() {
  savedAnswers.clear()
}

// A change on one page makes other pages' saved copies out of date (a new draft, a sent email).
// Showing them would flash "nothing here yet" until the fresh copy arrives, so they are dropped
// and those pages load fresh instead. Each path given here drops every saved path that starts with it.
export function forgetSavedAnswers(...pathStarts: string[]) {
  for (const path of [...savedAnswers.keys()]) {
    if (pathStarts.some((start) => path.startsWith(start))) savedAnswers.delete(path)
  }
}

// The server sometimes answers a change with the new list itself; saving it means the page needs no reload.
export function saveAnswer(path: string, answer: unknown) {
  savedAnswers.set(path, answer)
}

// Starts loading before the user clicks (on hover), so the click feels instant.
export function preloadApiData(path: string) {
  if (savedAnswers.has(path)) return
  fetchFromApi(path)
    .then((answer) => savedAnswers.set(path, answer))
    .catch(() => {})
}

// Loads one thing from our server for a page. Pages that change it pass the server's answer to setData,
// and call reload after changes that affect more than one thing.
export function useApiData<Data>(path: string | null) {
  const [loaded, setLoaded] = useState<{ path: string; data: Data } | null>(null)
  const [loadError, setLoadError] = useState('')
  const [reloadCount, setReloadCount] = useState(0)

  const savedAnswer = path ? (savedAnswers.get(path) as Data | undefined) : undefined
  const data = loaded?.path === path ? loaded.data : (savedAnswer ?? null)

  useEffect(() => {
    if (!path) return
    // Clicking quickly through people starts several loads; only the newest one may update the page.
    let isNewestLoad = true
    fetchFromApi<Data>(path)
      .then((freshData) => {
        savedAnswers.set(path, freshData)
        if (!isNewestLoad) return
        setLoaded({ path, data: freshData })
        setLoadError('')
      })
      .catch((error: Error) => isNewestLoad && setLoadError(error.message))
    return () => {
      isNewestLoad = false
    }
  }, [path, reloadCount])

  const setData: Dispatch<SetStateAction<Data | null>> = (update) => {
    if (!path) return
    setLoaded((previous) => {
      const current = previous?.path === path ? previous.data : ((savedAnswers.get(path) as Data | undefined) ?? null)
      const next = typeof update === 'function' ? (update as (current: Data | null) => Data | null)(current) : update
      if (next === null) return previous
      savedAnswers.set(path, next)
      return { path, data: next }
    })
  }

  return {
    data,
    setData,
    loadError,
    reload: () => setReloadCount((count) => count + 1),
    isLoading: data === null && !loadError,
  }
}
