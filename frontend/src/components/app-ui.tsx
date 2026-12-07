import { useState, type ReactNode } from 'react'
import { motion } from 'motion/react'
import {
  BadgeCheck,
  Briefcase,
  CircleHelp,
  GraduationCap,
  Heart,
  Loader2,
  MapPin,
  MailX,
  Rocket,
  UserCheck,
  Wrench,
  type LucideIcon,
} from 'lucide-react'

import type { EmailConfidence, MatchReason, ReasonKind } from '@/lib/types'

export const appPrimaryButton =
  'inline-flex h-10 shrink-0 items-center justify-center gap-2 rounded-xl bg-primary px-4 text-sm font-medium text-primary-foreground shadow-sm transition hover:bg-primary/90 active:scale-[0.97] disabled:pointer-events-none disabled:opacity-50 [&_svg]:size-4'
export const appSecondaryButton =
  'inline-flex h-10 shrink-0 items-center justify-center gap-2 rounded-xl border bg-card px-4 text-sm font-medium transition hover:bg-muted active:scale-[0.97] disabled:pointer-events-none disabled:opacity-50 [&_svg]:size-4'
export const appTextFieldClass =
  'h-10 w-full rounded-xl border bg-card px-3 text-sm outline-none transition placeholder:text-muted-foreground focus:border-primary focus:ring-4 focus:ring-primary/15'

export function PageHeader({ title, subtitle, children }: { title: string; subtitle?: ReactNode; children?: ReactNode }) {
  return (
    <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div>
        <h1 className="font-heading text-4xl tracking-tight md:text-5xl">{title}</h1>
        {subtitle && <p className="mt-1.5 text-muted-foreground">{subtitle}</p>}
      </div>
      {children && <div className="flex flex-wrap items-center gap-2">{children}</div>}
    </div>
  )
}

const PHOTO_SIZES = { small: 'size-9 text-xs', medium: 'size-11 text-sm', large: 'size-20 text-2xl' }

const initialsOf = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => word[0].toUpperCase())
    .join('')

// Falls back to initials when there is no photo or it fails to load.
export function PersonPhoto({
  name,
  src,
  size = 'medium',
}: {
  name: string
  src: string | null
  size?: keyof typeof PHOTO_SIZES
}) {
  const [hasFailed, setHasFailed] = useState(false)
  const sizeClass = PHOTO_SIZES[size]
  if (!src || hasFailed) {
    return (
      <span
        className={`grid shrink-0 place-items-center rounded-full bg-accent font-semibold text-accent-foreground ${sizeClass}`}
      >
        {initialsOf(name)}
      </span>
    )
  }
  return (
    <img
      src={src}
      alt=""
      loading="lazy"
      referrerPolicy="no-referrer"
      onError={() => setHasFailed(true)}
      className={`shrink-0 rounded-full bg-muted object-cover ${sizeClass}`}
    />
  )
}

export function StartupLogo({ name, src, className = 'size-6' }: { name: string; src: string | null; className?: string }) {
  const [hasFailed, setHasFailed] = useState(false)
  if (!src || hasFailed) {
    return (
      <span
        className={`grid shrink-0 place-items-center rounded-md bg-muted text-[10px] font-semibold text-muted-foreground ${className}`}
      >
        {name.charAt(0).toUpperCase()}
      </span>
    )
  }
  return (
    <img
      src={src}
      alt=""
      loading="lazy"
      onError={() => setHasFailed(true)}
      className={`shrink-0 rounded-md bg-white object-contain ${className}`}
    />
  )
}

export const REASON_STYLES: Record<ReasonKind, { icon: LucideIcon; describe: (label: string) => string }> = {
  school: { icon: GraduationCap, describe: (label) => `Both studied at ${label}` },
  employer: { icon: Briefcase, describe: (label) => `Both worked at ${label}` },
  skill: { icon: Wrench, describe: (label) => `Both know ${label}` },
  interest: { icon: Heart, describe: (label) => `Works on ${label}, which you care about` },
  city: { icon: MapPin, describe: (label) => `Based in ${label.split(',')[0]}` },
  hiring: { icon: Rocket, describe: () => 'Hiring now' },
  role: { icon: UserCheck, describe: (label) => `Fits the roles you want (${label})` },
}

// Shared schools and employers are the strongest reasons, so they get the accent colour.
const STRONG_REASONS: ReasonKind[] = ['school', 'employer']

export function ReasonChip({ reason }: { reason: MatchReason }) {
  const { icon: Icon } = REASON_STYLES[reason.kind]
  const isStrong = STRONG_REASONS.includes(reason.kind)
  return (
    <span
      title={REASON_STYLES[reason.kind].describe(reason.label)}
      className={`inline-flex max-w-56 items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium ${
        isStrong ? 'bg-accent text-accent-foreground' : 'bg-muted text-muted-foreground'
      }`}
    >
      <Icon className="size-3.5 shrink-0" />
      <span className="truncate">{reason.kind === 'city' ? reason.label.split(',')[0] : reason.label}</span>
    </span>
  )
}

const EMAIL_BADGES: Record<EmailConfidence, { label: string; icon: LucideIcon; className: string; explanation: string }> = {
  verified: {
    label: 'Verified email',
    icon: BadgeCheck,
    className: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300',
    explanation: 'The mail server confirmed this address, or the founder published it.',
  },
  catch_all_guess: {
    label: 'Best guess',
    icon: CircleHelp,
    className: 'bg-amber-50 text-amber-700 dark:bg-amber-500/10 dark:text-amber-300',
    explanation: 'Their company accepts every address, so we picked the most common pattern.',
  },
  none: {
    label: 'No email',
    icon: MailX,
    className: 'bg-muted text-muted-foreground',
    explanation: 'We could not find a working address for this founder.',
  },
}

export function EmailBadge({ confidence }: { confidence: EmailConfidence | null }) {
  const badge = EMAIL_BADGES[confidence ?? 'none']
  return (
    <span
      title={badge.explanation}
      className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium whitespace-nowrap ${badge.className}`}
    >
      <badge.icon className="size-3.5" />
      {badge.label}
    </span>
  )
}

export function EmptyState({ icon: Icon, title, children }: { icon: LucideIcon; title: string; children?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center gap-3 rounded-2xl border border-dashed px-6 py-14 text-center">
      <span className="grid size-12 place-items-center rounded-2xl bg-accent text-accent-foreground">
        <Icon className="size-6" />
      </span>
      <p className="font-medium">{title}</p>
      {children && <div className="max-w-md text-sm text-muted-foreground">{children}</div>}
    </div>
  )
}

export function ErrorBanner({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div
      role="alert"
      className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-500/20 dark:bg-red-500/10 dark:text-red-300"
    >
      <span>{message}</span>
      {onRetry && (
        <button type="button" onClick={onRetry} className="font-medium underline underline-offset-4">
          Try again
        </button>
      )}
    </div>
  )
}

export function LoadingRows({ count = 6 }: { count?: number }) {
  return (
    <div className="flex flex-col gap-2" aria-label="Loading">
      {Array.from({ length: count }, (_, index) => (
        <div key={index} className="h-16 animate-pulse rounded-xl bg-muted" />
      ))}
    </div>
  )
}

export function SegmentedControl<Value extends string>({
  options,
  value,
  onChange,
  label,
}: {
  options: { value: Value; label: string; icon?: LucideIcon }[]
  value: Value
  onChange: (value: Value) => void
  label: string
}) {
  return (
    <div role="radiogroup" aria-label={label} className="inline-flex rounded-xl bg-muted p-1">
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          role="radio"
          aria-checked={value === option.value}
          onClick={() => onChange(option.value)}
          className={`inline-flex h-8 items-center gap-1.5 rounded-lg px-3 text-sm font-medium transition [&_svg]:size-4 ${
            value === option.value ? 'bg-card text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'
          }`}
        >
          {option.icon && <option.icon />}
          {option.label}
        </button>
      ))}
    </div>
  )
}

// A small "are you sure?" box. Escape or a click outside cancels.
export function ConfirmDialog({
  isOpen,
  title,
  children,
  confirmLabel,
  isBusy = false,
  onConfirm,
  onCancel,
}: {
  isOpen: boolean
  title: string
  children: ReactNode
  confirmLabel: string
  isBusy?: boolean
  onConfirm: () => void
  onCancel: () => void
}) {
  // No closing animation: the page behind can change while it closes, and a half-closed overlay would block clicks.
  if (!isOpen) return null
  return (
    <div
      className="fixed inset-0 z-50 grid place-items-center p-4"
      onKeyDown={(event) => event.key === 'Escape' && !isBusy && onCancel()}
    >
      <motion.button
        type="button"
        aria-label="Cancel"
        onClick={() => !isBusy && onCancel()}
        className="absolute inset-0 bg-black/40"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
      />
      <motion.div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        initial={{ opacity: 0, scale: 0.96, y: 8 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ duration: 0.18 }}
        className="relative w-full max-w-md rounded-2xl border bg-card p-6 text-card-foreground shadow-2xl"
      >
        <h2 className="text-lg font-semibold tracking-tight">{title}</h2>
        <div className="mt-2 text-sm text-muted-foreground">{children}</div>
        <div className="mt-6 flex justify-end gap-2">
          <button type="button" onClick={onCancel} disabled={isBusy} className={appSecondaryButton}>
            Cancel
          </button>
          <button type="button" onClick={onConfirm} disabled={isBusy} autoFocus className={appPrimaryButton}>
            {isBusy && <Loader2 className="animate-spin" />}
            {confirmLabel}
          </button>
        </div>
      </motion.div>
    </div>
  )
}
