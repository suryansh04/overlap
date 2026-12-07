import { useState } from 'react'
import { useNavigate } from 'react-router'

import { fetchFromApi } from '@/lib/api'
import type { Draft } from '@/lib/types'

// Each email takes a few seconds to write, so we ask for one at a time and show how far along we are.
// When all are written, the user lands on the first new draft in Messages.
export function useDraftEmails() {
  const navigate = useNavigate()
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null)
  const [draftError, setDraftError] = useState('')

  async function draftEmailsFor(personIds: number[]) {
    setDraftError('')
    setProgress({ done: 0, total: personIds.length })
    let firstDraftId: number | null = null
    try {
      for (const [index, personId] of personIds.entries()) {
        const drafts = await fetchFromApi<Draft[]>('/drafts', { method: 'POST', body: { person_ids: [personId] } })
        firstDraftId ??= drafts.find((draft) => draft.person_id === personId)?.id ?? null
        setProgress({ done: index + 1, total: personIds.length })
      }
      navigate(firstDraftId ? `/messages?draft=${firstDraftId}` : '/messages')
    } catch (error) {
      setDraftError((error as Error).message)
    } finally {
      setProgress(null)
    }
  }

  return { draftEmailsFor, progress, draftError }
}
