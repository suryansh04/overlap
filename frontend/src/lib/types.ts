export type ReasonKind = 'school' | 'employer' | 'skill' | 'interest' | 'city' | 'hiring' | 'role'
export type MatchReason = { kind: ReasonKind; label: string; points: number }
export type EmailConfidence = 'verified' | 'catch_all_guess' | 'none'
// YC startups come from YC's directory; funded ones from funding news, picked by hand.
export type StartupBacking = {
  origin: 'yc' | 'funded'
  batch: string | null
  funding_round: string | null
  funding_amount: string | null
}

export type OutreachStage = 'drafted' | 'contacted' | 'replied' | 'meeting_set' | 'completed'

export type RankedPerson = {
  id: number
  rank: number
  score: number
  reasons: MatchReason[]
  full_name: string
  title: string | null
  avatar_url: string | null
  linkedin_url: string | null
  startup_id: number
  startup_name: string
  location: string | null
  is_hiring: boolean
  logo_url: string | null
  university: string | null
  email_confidence: EmailConfidence | null
  stage: OutreachStage | null
} & StartupBacking

export type FounderFact = {
  name: string
  degree?: string | null
  field?: string | null
  title?: string | null
  start_year?: number | null
  end_year?: number | null
  evidence: string
  source_url: string | null
}

export type PersonDossier = {
  id: number
  full_name: string
  title: string | null
  bio: string | null
  avatar_url: string | null
  linkedin_url: string | null
  twitter_url: string | null
  email: string | null
  email_confidence: EmailConfidence | null
  score: number | null
  rank: number | null
  reasons: MatchReason[] | null
  thread_id: number | null
  stage: OutreachStage | null
  startup: {
    id: number
    name: string
    one_liner: string | null
    description: string | null
    website: string | null
    yc_url: string | null
    team_size: number | null
    industry: string | null
    tags: string[] | null
    is_hiring: boolean
    location: string | null
    logo_url: string | null
    funding_date: string | null
    funding_source_url: string | null
    careers_url: string | null
  } & StartupBacking
  educations: FounderFact[]
  experiences: FounderFact[]
  skills: FounderFact[]
}

type FactUsed = {
  id: string
  kind: string
  label: string
  text: string
  evidence: string | null
  source_url: string | null
}

export type Draft = {
  id: number
  thread_id: number
  subject: string
  body: string
  facts_used: FactUsed[]
  status: 'draft' | 'sent'
  sent_to: string | null
  sent_at: string | null
  updated_at: string
  person_id: number
  full_name: string
  title: string | null
  avatar_url: string | null
  startup_name: string
  founder_email: string | null
  email_confidence: EmailConfidence | null
  stage: OutreachStage | null
}

export type PipelineThread = {
  id: number
  stage: Exclude<OutreachStage, 'drafted'>
  next_step: string | null
  due_date: string | null
  meeting_at: string | null
  notes: string | null
  updated_at: string
  person_id: number
  full_name: string
  title: string | null
  avatar_url: string | null
  startup_name: string
  logo_url: string | null
  last_sent_at: string | null
}
