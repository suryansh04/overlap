import { useEffect, useId, useRef, useState, type KeyboardEvent, type MouseEvent, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { AnimatePresence, motion } from 'motion/react'
import {
  MailCheck,
  Check,
  ChevronDown,
  Briefcase,
  MailWarning,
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

import { shortSchoolName } from '@/lib/format'
import type { EmailConfidence, MatchReason, ReasonKind } from '@/lib/types'

export const appPrimaryButton =
  'inline-flex h-10 shrink-0 items-center justify-center gap-2 rounded-xl bg-primary px-4 text-sm font-medium text-primary-foreground shadow-sm outline-none transition hover:bg-primary/90 focus-visible:ring-4 focus-visible:ring-primary/30 active:scale-[0.97] disabled:pointer-events-none disabled:opacity-50 [&_svg]:size-4'
export const appSecondaryButton =
  'inline-flex h-10 shrink-0 items-center justify-center gap-2 rounded-xl border bg-card px-4 text-sm font-medium outline-none transition hover:bg-muted focus-visible:ring-4 focus-visible:ring-primary/20 active:scale-[0.97] disabled:pointer-events-none disabled:opacity-50 [&_svg]:size-4'
export const appTextFieldClass =
  'h-10 w-full rounded-xl border bg-card px-3 text-sm outline-none transition placeholder:text-muted-foreground focus:border-primary focus:ring-4 focus:ring-primary/15'

// A bar that floats at the bottom of the page, centred over it and not over the sidebar.
export const floatingBarClass =
  'fixed inset-x-4 bottom-4 z-30 mx-auto flex max-w-lg items-center justify-between gap-3 rounded-[1.375rem] border bg-card p-2 pl-4 shadow-xl lg:left-[calc(var(--sidebar-width)+1rem)]'

// Pages grow with the window (and when the sidebar is folded away) up to a width that still reads well.
export const appPageClass = 'mx-auto flex w-full max-w-[100rem] flex-col gap-6'

export function PageHeader({ title, subtitle, children }: { title: string; subtitle?: ReactNode; children?: ReactNode }) {
  return (
    <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div>
        <h1 className="font-heading text-4xl leading-[1.1] tracking-tight md:text-5xl">{title}</h1>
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

export function PersonPhoto({
  name,
  src,
  size = 'medium',
}: {
  name: string
  src: string | null
  size?: keyof typeof PHOTO_SIZES
}) {
  // The address that failed, not just "failed": one element shows different people as the user moves through them.
  const [failedSrc, setFailedSrc] = useState<string | null>(null)
  const sizeClass = PHOTO_SIZES[size]
  if (!src || src === failedSrc) {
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
      onError={() => setFailedSrc(src)}
      className={`shrink-0 rounded-full bg-muted object-cover ${sizeClass}`}
    />
  )
}

export function StartupLogo({ name, src, className = 'size-6' }: { name: string; src: string | null; className?: string }) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null)
  if (!src || src === failedSrc) {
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
      onError={() => setFailedSrc(src)}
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

// The short form people know: "IIT Bombay", or "Bengaluru" without the state.
export const shortReasonLabel = (reason: MatchReason) =>
  reason.kind === 'city' ? reason.label.split(',')[0] : reason.kind === 'school' ? shortSchoolName(reason.label) : reason.label

export function ReasonChip({ reason }: { reason: MatchReason }) {
  const { icon: Icon } = REASON_STYLES[reason.kind]
  const isStrong = STRONG_REASONS.includes(reason.kind)
  return (
    <span
      title={REASON_STYLES[reason.kind].describe(reason.label)}
      className={`inline-flex max-w-44 items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium ${
        isStrong ? 'bg-accent text-accent-foreground' : 'bg-muted text-muted-foreground'
      }`}
    >
      <Icon className="size-3.5 shrink-0" />
      <span className="truncate">{shortReasonLabel(reason)}</span>
    </span>
  )
}

const EMAIL_BADGES: Record<EmailConfidence, { label: string; shortLabel: string; icon: LucideIcon; className: string; explanation: string }> = {
  verified: {
    label: 'Verified email',
    shortLabel: 'Verified',
    icon: MailCheck,
    className: 'bg-emerald-50 text-emerald-700',
    explanation:
      'Proven: the founder published it, used it in public GitHub code, or an email checker confirmed the mail server accepts it.',
  },
  catch_all_guess: {
    label: 'Unconfirmed email',
    shortLabel: 'Unconfirmed',
    icon: MailWarning,
    className: 'bg-muted text-muted-foreground',
    explanation:
      "Most likely right, but not proven. It follows the company's usual email pattern or came from a people-search tool, and no check could confirm it, usually because their mail server accepts every address.",
  },
  none: {
    label: 'No email',
    shortLabel: 'None',
    icon: MailX,
    className: 'bg-muted text-muted-foreground',
    explanation: 'We could not find a working address for this founder.',
  },
}

// The window's size without its scrollbar. Pop-ups are placed against this, or they can open under the scrollbar.
function visibleWindowSize() {
  return { width: document.documentElement.clientWidth, height: document.documentElement.clientHeight }
}

const EMAIL_TIP_HALF_WIDTH = 132
// Room the explanation needs below the badge; with less, it opens above.
const EMAIL_TIP_HEIGHT = 116

// The explanation opens on hover, focus or a tap, so it also works on phones. It is drawn in document.body,
// so a table that scrolls sideways cannot cut it off.
export function EmailBadge({
  confidence,
  labelLength = 'full',
}: {
  confidence: EmailConfidence | null
  labelLength?: 'short' | 'full'
}) {
  const badge = EMAIL_BADGES[confidence ?? 'none']
  const badgeRef = useRef<HTMLButtonElement>(null)
  const tipId = useId()
  const [tipPosition, setTipPosition] = useState<{ top?: number; bottom?: number; left: number } | null>(null)

  const showTip = () => {
    const box = badgeRef.current?.getBoundingClientRect()
    if (!box) return
    const visible = visibleWindowSize()
    const opensAbove = box.bottom + EMAIL_TIP_HEIGHT > visible.height
    const center = box.left + box.width / 2
    setTipPosition({
      ...(opensAbove ? { bottom: visible.height - box.top + 6 } : { top: box.bottom + 6 }),
      left: Math.min(Math.max(center, EMAIL_TIP_HALF_WIDTH + 8), visible.width - EMAIL_TIP_HALF_WIDTH - 8),
    })
  }
  const hideTip = () => setTipPosition(null)

  useEffect(() => {
    if (!tipPosition) return
    window.addEventListener('scroll', hideTip, { capture: true, passive: true })
    return () => window.removeEventListener('scroll', hideTip, true)
  }, [tipPosition])

  return (
    <>
      <button
        ref={badgeRef}
        type="button"
        aria-describedby={tipPosition ? tipId : undefined}
        onMouseEnter={showTip}
        onMouseLeave={hideTip}
        onFocus={showTip}
        onBlur={hideTip}
        onKeyDown={(event) => event.key === 'Escape' && hideTip()}
        // A tap shows the explanation instead of opening the founder's row.
        onClick={(event) => {
          event.stopPropagation()
          showTip()
        }}
        className={`inline-flex cursor-help items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium whitespace-nowrap ${badge.className}`}
      >
        <badge.icon className="size-3.5 shrink-0" />
        {labelLength === 'short' ? badge.shortLabel : badge.label}
      </button>
      {tipPosition &&
        createPortal(
          <span
            id={tipId}
            role="tooltip"
            style={{ ...tipPosition, width: EMAIL_TIP_HALF_WIDTH * 2 }}
            className="pointer-events-none fixed z-50 -translate-x-1/2 rounded-xl bg-foreground px-3 py-2 text-xs leading-relaxed text-background shadow-lg"
          >
            {badge.explanation}
          </span>,
          document.body,
        )}
    </>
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
      className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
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
  options: { value: Value; label: string; icon?: LucideIcon; count?: number }[]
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
          {option.count !== undefined && (
            <span
              className={`grid h-5 min-w-5 place-items-center rounded-full px-1.5 text-[11px] font-semibold tabular-nums ${
                value === option.value ? 'bg-primary text-primary-foreground' : 'bg-background text-muted-foreground'
              }`}
            >
              {option.count}
            </span>
          )}
        </button>
      ))}
    </div>
  )
}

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
      onKeyDown={(event) => {
        if (event.key !== 'Escape') return
        // Escape closes only this dialog, not a drawer it was opened from.
        event.stopPropagation()
        if (!isBusy) onCancel()
      }}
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

const MENU_ROOM_PX = 240

type DropdownOption<Value extends string> = { value: Value; label: string; icon?: LucideIcon; hint?: string }

// Replaces the browser's own select, which cannot be styled.
export function Dropdown<Value extends string>({
  label,
  trigger,
  triggerClassName,
  options,
  isPicked,
  onPick,
  picks = 'one',
  align = 'start',
}: {
  label: string
  trigger: ReactNode
  triggerClassName: string
  options: DropdownOption<Value>[]
  isPicked: (value: Value) => boolean
  onPick: (value: Value) => void
  // 'many' is a checklist that stays open while the user ticks items; 'one' closes on the first pick.
  picks?: 'one' | 'many'
  align?: 'start' | 'end'
}) {
  // Where the menu opens, measured from the button. The menu is fixed to the window, so a scrolling
  // parent (like a Tracker column) cannot cut it off.
  const [menuPosition, setMenuPosition] = useState<{ top?: number; bottom?: number; left?: number; right?: number } | null>(null)
  const isOpen = menuPosition !== null
  const menuRef = useRef<HTMLDivElement>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    if (!isOpen) return
    const closeOnOutsideClick = (event: PointerEvent) => {
      if (!menuRef.current?.contains(event.target as Node)) setMenuPosition(null)
    }
    const close = () => setMenuPosition(null)
    document.addEventListener('pointerdown', closeOnOutsideClick)
    window.addEventListener('scroll', close, { capture: true, passive: true })
    window.addEventListener('resize', close)
    return () => {
      document.removeEventListener('pointerdown', closeOnOutsideClick)
      window.removeEventListener('scroll', close, true)
      window.removeEventListener('resize', close)
    }
  }, [isOpen])

  function toggleMenu(event: MouseEvent<HTMLButtonElement>) {
    if (isOpen) return setMenuPosition(null)
    const buttonBox = event.currentTarget.getBoundingClientRect()
    // Near the bottom of the window the menu opens upwards instead, so it stays on screen.
    const visible = visibleWindowSize()
    const opensUp = buttonBox.bottom + MENU_ROOM_PX > visible.height
    setMenuPosition({
      ...(opensUp ? { bottom: visible.height - buttonBox.top + 8 } : { top: buttonBox.bottom + 8 }),
      ...(align === 'end' ? { right: visible.width - buttonBox.right } : { left: buttonBox.left }),
    })
  }

  function moveFocus(event: KeyboardEvent) {
    if (event.key === 'Escape') {
      setMenuPosition(null)
      return triggerRef.current?.focus()
    }
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return
    event.preventDefault()
    const items = [...(menuRef.current?.querySelectorAll<HTMLButtonElement>('[role^="menuitem"]') ?? [])]
    const currentIndex = items.indexOf(document.activeElement as HTMLButtonElement)
    const step = event.key === 'ArrowDown' ? 1 : -1
    items[(currentIndex + step + items.length) % items.length]?.focus()
  }

  return (
    <div ref={menuRef} className="relative" onKeyDown={moveFocus} onClick={(event) => event.stopPropagation()}>
      <button
        ref={triggerRef}
        type="button"
        aria-haspopup="menu"
        aria-expanded={isOpen}
        aria-label={label}
        onClick={toggleMenu}
        className={triggerClassName}
      >
        {trigger}
        <ChevronDown className={`size-4 shrink-0 opacity-60 transition-transform duration-200 ${isOpen ? 'rotate-180' : ''}`} />
      </button>
      <AnimatePresence>
        {isOpen && (
          <motion.div
            role="menu"
            aria-label={label}
            initial={{ opacity: 0, scale: 0.95, y: -6 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.97, y: -4, transition: { duration: 0.12 } }}
            transition={{ type: 'spring', damping: 26, stiffness: 420 }}
            style={menuPosition}
            className={`fixed z-50 flex min-w-52 flex-col gap-0.5 rounded-2xl border bg-popover p-1 text-popover-foreground shadow-[0_12px_32px_-8px_rgba(12,34,54,0.18)] ${
              align === 'end' ? 'origin-top-right' : 'origin-top-left'
            }`}
          >
            {options.map((option, index) => {
              const picked = isPicked(option.value)
              return (
                <motion.button
                  key={option.value}
                  type="button"
                  role={picks === 'many' ? 'menuitemcheckbox' : 'menuitemradio'}
                  aria-checked={picked}
                  autoFocus={index === 0}
                  initial={{ opacity: 0, x: -4 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ delay: index * 0.025 }}
                  onClick={() => {
                    onPick(option.value)
                    if (picks === 'one') setMenuPosition(null)
                  }}
                  className={`flex min-h-10 items-center gap-2.5 rounded-xl px-3 py-2 text-left text-sm whitespace-nowrap outline-none transition-colors hover:bg-muted focus-visible:bg-muted ${
                    picked ? 'font-medium text-foreground' : 'text-muted-foreground'
                  }`}
                >
                  {option.icon && <option.icon className="size-4 shrink-0" />}
                  <span className="flex-1">
                    {option.label}
                    {option.hint && <span className="block text-xs font-normal text-muted-foreground">{option.hint}</span>}
                  </span>
                  <Check className={`size-4 shrink-0 text-primary transition-opacity ${picked ? 'opacity-100' : 'opacity-0'}`} />
                </motion.button>
              )
            })}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}
