import { useEffect, useState } from 'react'

import { fetchFromApi } from '@/lib/api'

export type DatabaseStats = {
  startups: number
  founders: number
  founders_with_facts: number
  verified_emails: number
  best_guess_emails: number
  featured_startups: { name: string; logo_url: string }[]
}

const SLOW_ANSWER_MS = 1200
const RETRY_WAIT_MS = 3000
const MAX_ATTEMPTS = 10
// Versioned, so a copy saved in an older shape is never read as the new one.
const SAVED_STATS_KEY = 'overlap-database-stats-v1'

function readSavedStats(): DatabaseStats | null {
  try {
    return JSON.parse(localStorage.getItem(SAVED_STATS_KEY) ?? 'null')
  } catch {
    return null
  }
}

// Some browsers block storage; saving is optional, so a failure is ignored.
function saveStats(stats: DatabaseStats) {
  try {
    localStorage.setItem(SAVED_STATS_KEY, JSON.stringify(stats))
  } catch {
    // Ignored on purpose, as above.
  }
}

export function useDatabaseStats() {
  const [stats, setStats] = useState<DatabaseStats | null>(readSavedStats)
  const [isServerWaking, setIsServerWaking] = useState(false)

  useEffect(() => {
    let isStillOnPage = true
    let retryTimer: ReturnType<typeof setTimeout>
    const slowAnswerTimer = setTimeout(() => setIsServerWaking(true), SLOW_ANSWER_MS)

    function askForStats(attempt: number) {
      fetchFromApi<DatabaseStats>('/stats')
        .then((freshStats) => {
          if (!isStillOnPage) return
          setStats(freshStats)
          saveStats(freshStats)
          clearTimeout(slowAnswerTimer)
          setIsServerWaking(false)
        })
        .catch(() => {
          if (!isStillOnPage) return
          if (attempt < MAX_ATTEMPTS) retryTimer = setTimeout(() => askForStats(attempt + 1), RETRY_WAIT_MS)
          else setIsServerWaking(false)
        })
    }
    askForStats(1)

    return () => {
      isStillOnPage = false
      clearTimeout(slowAnswerTimer)
      clearTimeout(retryTimer)
    }
  }, [])

  return { stats, isServerWaking }
}
