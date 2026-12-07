import { Link } from 'react-router'

export const inkPillButton =
  'group inline-flex min-h-12 items-center justify-center gap-2 rounded-full bg-ink px-7 text-sm font-medium text-white shadow-lg transition hover:bg-ink/85 active:scale-[0.96] disabled:pointer-events-none disabled:opacity-60'

export const textFieldClass =
  'h-12 w-full rounded-xl border border-ink/10 bg-white px-4 text-ink shadow-xs outline-none transition placeholder:text-ink/35 focus:border-sky focus:ring-4 focus:ring-sky/15'

export function Wordmark({ className = '' }: { className?: string }) {
  return (
    <Link to="/" className={`w-fit font-heading text-2xl leading-none tracking-tight ${className}`}>
      Overlap
    </Link>
  )
}
