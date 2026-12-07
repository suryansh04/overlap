import { useEffect, useState } from 'react'

import { fetchFromApi } from '@/lib/api'

export type FactKind = 'education' | 'experience' | 'skill'

// One school, job or skill. "evidence" is the line from the resume it came from, or "Added by you".
export type ProfileFact = {
  id: number
  name: string
  degree?: string | null
  field?: string | null
  title?: string | null
  start_year?: number | null
  end_year?: number | null
  origin: 'resume' | 'answer'
  evidence: string
}

export type Profile = {
  full_name: string | null
  email: string
  city: string | null
  grew_up: string | null
  target_roles: string[] | null
  interests: string[] | null
  email_intro: string | null
  email_ask: string | null
  signature: string | null
  has_resume: boolean
  onboarded_at: string | null
  facts: { educations: ProfileFact[]; experiences: ProfileFact[]; skills: ProfileFact[] }
}

// Loads the signed-in user's profile once. Every profile change on the server returns the full profile,
// so pages pass that answer to setProfile instead of loading again.
export function useProfile() {
  const [profile, setProfile] = useState<Profile | null>(null)
  const [loadError, setLoadError] = useState('')

  useEffect(() => {
    fetchFromApi<Profile>('/profile')
      .then(setProfile)
      .catch((error: Error) => setLoadError(error.message))
  }, [])

  return { profile, setProfile, loadError }
}
