import { Link } from 'react-router'

// One look for every main pill button, so the app and the homepage feel the same.
export const inkPillButton =
  'group inline-flex min-h-12 items-center justify-center gap-2 rounded-full bg-ink px-7 text-sm font-medium text-white shadow-lg transition hover:bg-ink/85 active:scale-[0.96] disabled:pointer-events-none disabled:opacity-60'

// One look for every text box on the light pages (sign in, onboarding).
export const textFieldClass =
  'h-12 w-full rounded-xl border border-ink/10 bg-white px-4 text-ink shadow-xs outline-none transition placeholder:text-ink/35 focus:border-sky focus:ring-4 focus:ring-sky/15'

// The app's name. Clicking it always goes back to the homepage, as on most sites.
export function Wordmark({ className = '' }: { className?: string }) {
  return (
    <Link to="/" className={`w-fit font-heading text-2xl leading-none tracking-tight ${className}`}>
      Overlap
    </Link>
  )
}
