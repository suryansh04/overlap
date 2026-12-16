import { useEffect, useState, type Dispatch, type SetStateAction } from 'react'

import { fetchFromApi } from '@/lib/api'

// Kept for the tab's life, so a reload shows the last answers at once while fresh ones load.
const SAVED_ANSWERS_KEY = 'overlap-saved-answers'
const savedAnswers = new Map<string, unknown>(readStoredAnswers())
// Raised on sign out: an answer still on its way for the last user must not be saved for the next one.
let signInGeneration = 0

function readStoredAnswers(): [string, unknown][] {
  try {
    return JSON.parse(sessionStorage.getItem(SAVED_ANSWERS_KEY) ?? '[]')
  } catch {
    return []
  }
}

function storeAnswers() {
  try {
    sessionStorage.setItem(SAVED_ANSWERS_KEY, JSON.stringify([...savedAnswers]))
  } catch {}
}

function setSavedAnswer(path: string, answer: unknown) {
  savedAnswers.set(path, answer)
  storeAnswers()
}

export function clearSavedAnswers() {
  signInGeneration += 1
  savedAnswers.clear()
  storeAnswers()
}

// Out-of-date copies would flash "nothing here yet" until the fresh copy arrives, so they are dropped instead.
export function forgetSavedAnswers(...pathStarts: string[]) {
  for (const path of [...savedAnswers.keys()]) {
    if (pathStarts.some((start) => path.startsWith(start))) savedAnswers.delete(path)
  }
  storeAnswers()
}

export function saveAnswer(path: string, answer: unknown) {
  setSavedAnswer(path, answer)
}

export function preloadApiData(path: string) {
  if (savedAnswers.has(path)) return
  const generation = signInGeneration
  fetchFromApi(path)
    .then((answer) => generation === signInGeneration && setSavedAnswer(path, answer))
    .catch(() => {})
}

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
    const generation = signInGeneration
    fetchFromApi<Data>(path)
      .then((freshData) => {
        if (generation !== signInGeneration) return
        setSavedAnswer(path, freshData)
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
      setSavedAnswer(path, next)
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
