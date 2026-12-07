import type { StartupBacking } from '@/lib/types'

const MINUTE_MS = 60_000
const HOUR_MS = 60 * MINUTE_MS
const DAY_MS = 24 * HOUR_MS

// "just now", "5m ago", "3h ago", "2d ago", then a date like "7 Dec".
export function timeAgo(isoDate: string) {
  const elapsedMs = Date.now() - new Date(isoDate).getTime()
  if (elapsedMs < MINUTE_MS) return 'just now'
  if (elapsedMs < HOUR_MS) return `${Math.floor(elapsedMs / MINUTE_MS)}m ago`
  if (elapsedMs < DAY_MS) return `${Math.floor(elapsedMs / HOUR_MS)}h ago`
  if (elapsedMs < 7 * DAY_MS) return `${Math.floor(elapsedMs / DAY_MS)}d ago`
  return shortDate(isoDate)
}

export function shortDate(isoDate: string) {
  return new Date(isoDate).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })
}

export function dateAndTime(isoDate: string) {
  return new Date(isoDate).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })
}

export const wordCount = (text: string) => text.split(/\s+/).filter(Boolean).length

// "YC Winter 2020" or "Series A · $13.3 million": what backs the startup, shown where a YC batch used to be.
export function startupBacking(startup: StartupBacking) {
  if (startup.origin === 'funded') return [startup.funding_round ?? 'Funded', startup.funding_amount].filter(Boolean).join(' · ')
  return startup.batch ? `YC ${startup.batch}` : null
}

// The data says "Indian Institute of Technology Delhi"; people say and search for "IIT Delhi".
export const SHORT_SCHOOL_NAMES: [string, string][] = [
  ['Indian Institute of Information Technology', 'IIIT'],
  ['Indian Institute of Technology', 'IIT'],
  ['Indian Institute of Management', 'IIM'],
  ['National Institute of Technology', 'NIT'],
]

const SHORT_SCHOOL_PATTERNS = SHORT_SCHOOL_NAMES.map(([fullName, shortName]) => [new RegExp(`^${fullName},?`, 'i'), shortName] as const)

export const shortSchoolName = (schoolName: string) =>
  SHORT_SCHOOL_PATTERNS.reduce((shortened, [pattern, shortName]) => shortened.replace(pattern, shortName), schoolName)
