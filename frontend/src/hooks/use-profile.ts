import { useApiData } from '@/hooks/use-api-data'

export type FactKind = 'education' | 'experience' | 'skill'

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

export function useProfile() {
  const { data, setData, loadError } = useApiData<Profile>('/profile')
  return { profile: data, setProfile: setData, loadError }
}
