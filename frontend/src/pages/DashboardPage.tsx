import { useState, type ReactNode } from 'react'
import {
  CalendarClock,
  FileText,
  MailCheck,
  MessageCircleReply,
  PenLine,
  Send,
  Sparkles,
  UserRound,
  Users,
  type LucideIcon,
} from 'lucide-react'
import { Link } from 'react-router'

import { appPageClass, ErrorBanner, PersonPhoto, appPrimaryButton } from '@/components/app-ui'
import { useApiData } from '@/hooks/use-api-data'
import { DRAFTS_PATH } from '@/hooks/use-draft-emails'
import { useProfile } from '@/hooks/use-profile'
import { useMediaQuery } from '@/hooks/use-media-query'
import { useAuthSession } from '@/lib/auth-session'
import { dateAndTime, shortDate } from '@/lib/format'
import type { Draft, OutreachStage, PipelineThread } from '@/lib/types'

type DashboardNumbers = {
  ready_to_send: number
  emails_sent: number
  stages: Partial<Record<OutreachStage, number>>
  activity: { day: string; count: number }[]
}

const DRAFTS_SHOWN = 4
const UPCOMING_SHOWN = 4
const DAY_MS = 86_400_000
// The heatmap draws days in this zone, so the server counts each action on the same local day.
const DASHBOARD_PATH = `/dashboard?timezone=${encodeURIComponent(Intl.DateTimeFormat().resolvedOptions().timeZone)}`

function greeting() {
  const hour = new Date().getHours()
  if (hour < 5) return 'Working late'
  return hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening'
}

export default function DashboardPage() {
  const { session } = useAuthSession()
  const numbers = useApiData<DashboardNumbers>(DASHBOARD_PATH)
  const drafts = useApiData<Draft[]>(DRAFTS_PATH)
  const threads = useApiData<PipelineThread[]>('/pipeline')
  // Read once, so every part of the page agrees on what "today" and "late" mean.
  const [now] = useState(() => Date.now())
  const { profile } = useProfile()
  // The name from setup wins over the sign-up name, so the greeting matches the emails.
  const firstName = String(profile?.full_name ?? session?.user.user_metadata.full_name ?? '').split(' ')[0]

  const stages = numbers.data?.stages ?? {}
  const replies = (stages.replied ?? 0) + (stages.meeting_set ?? 0) + (stages.completed ?? 0)
  const meetings = (stages.meeting_set ?? 0) + (stages.completed ?? 0)
  const contacted = (stages.contacted ?? 0) + replies
  const isNewUser = numbers.data && numbers.data.emails_sent === 0 && numbers.data.ready_to_send === 0

  return (
    <div className={appPageClass}>
      <div>
        <h1 className="font-heading text-4xl leading-[1.1] tracking-tight md:text-5xl">
          {greeting()}
          {firstName && `, ${firstName}`}
        </h1>
        <p className="mt-1.5 text-muted-foreground">Here is where your outreach stands today.</p>
      </div>

      {numbers.loadError && <ErrorBanner message={numbers.loadError} onRetry={numbers.reload} />}

      {isNewUser && (
        <section className="flex flex-col gap-4 rounded-2xl border bg-[linear-gradient(110deg,var(--accent),var(--card)_65%)] p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6">
          <div>
            <p className="font-medium">Write your first email</p>
            <p className="text-sm text-muted-foreground">
              Your founders are ranked. Pick a few and we will draft a personal email to each.
            </p>
          </div>
          <Link to="/people" className={appPrimaryButton}>
            <Sparkles />
            See my people
          </Link>
        </section>
      )}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-4">
        <MetricCard icon={FileText} label="Drafts ready to send" value={numbers.data?.ready_to_send} to="/messages" />
        <MetricCard icon={Send} label="Emails sent" value={numbers.data?.emails_sent} to="/messages?tab=outbox" />
        <MetricCard icon={MessageCircleReply} label="Replies" value={numbers.data && replies} to="/tracker" />
        <MetricCard icon={CalendarClock} label="Meetings" value={numbers.data && meetings} to="/tracker" />
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <ReadyToSend drafts={drafts.data} />
        <UpcomingSteps threads={threads.data} now={now} />
        <Shortcuts />
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <ReplyFunnel
          contacted={contacted}
          replies={replies}
          meetings={meetings}
          completed={stages.completed ?? 0}
          isLoading={!numbers.data}
        />
        <ActivityHeatmap activity={numbers.data?.activity ?? null} now={now} />
      </div>
    </div>
  )
}

function MetricCard({
  icon: Icon,
  label,
  value,
  to,
}: {
  icon: LucideIcon
  label: string
  value: number | undefined | null
  to: string
}) {
  return (
    <Link
      to={to}
      className="group flex flex-col gap-4 rounded-2xl border bg-card p-4 transition hover:border-primary/40 hover:shadow-md sm:p-5"
    >
      <span className="grid size-9 place-items-center rounded-xl bg-accent text-accent-foreground">
        <Icon className="size-4.5" />
      </span>
      <div>
        {value === undefined || value === null ? (
          <span className="block h-9 w-12 animate-pulse rounded-lg bg-muted" />
        ) : (
          <p className="font-heading text-4xl leading-none tabular-nums">{value}</p>
        )}
        <p className="mt-1.5 text-sm text-muted-foreground">{label}</p>
      </div>
    </Link>
  )
}

function Panel({ title, action, children }: { title: string; action?: ReactNode; children: ReactNode }) {
  return (
    <section className="flex flex-col rounded-2xl border bg-card">
      <header className="flex items-center justify-between gap-3 border-b px-5 py-4">
        <h2 className="font-medium">{title}</h2>
        {action}
      </header>
      <div className="flex-1 p-3">{children}</div>
    </section>
  )
}

function PanelMessage({ children }: { children: ReactNode }) {
  return <p className="px-2 py-6 text-center text-sm text-muted-foreground">{children}</p>
}

function ReadyToSend({ drafts }: { drafts: Draft[] | null }) {
  return (
    <Panel
      title="Ready to send"
      action={
        drafts &&
        drafts.length > 0 && (
          <Link to="/messages" className="text-sm text-primary hover:underline">
            Review all {drafts.length}
          </Link>
        )
      }
    >
      {!drafts && <div className="h-32 animate-pulse rounded-xl bg-muted" />}
      {drafts?.length === 0 && (
        <PanelMessage>
          No drafts waiting.{' '}
          <Link to="/people" className="text-primary underline">
            Pick founders
          </Link>{' '}
          to write to.
        </PanelMessage>
      )}
      <ul className="flex flex-col">
        {drafts?.slice(0, DRAFTS_SHOWN).map((draft) => (
          <li key={draft.id}>
            <Link
              to={`/messages?draft=${draft.id}`}
              className="flex items-center gap-3 rounded-xl px-2 py-2.5 transition hover:bg-muted/60"
            >
              <PersonPhoto name={draft.full_name} src={draft.avatar_url} size="small" />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium">{draft.full_name}</span>
                <span className="block truncate text-xs text-muted-foreground">{draft.subject}</span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </Panel>
  )
}

function UpcomingSteps({ threads, now }: { threads: PipelineThread[] | null; now: number }) {
  const upcoming = (threads ?? [])
    .flatMap((thread) => [
      // A meeting that already happened is not coming up; a late next step still is, shown as overdue.
      ...(thread.meeting_at && new Date(thread.meeting_at).getTime() >= now
        ? [{ thread, when: thread.meeting_at, text: 'Meeting', isMeeting: true }]
        : []),
      ...(thread.next_step && thread.due_date
        ? [{ thread, when: `${thread.due_date}T23:59:00`, text: thread.next_step, isMeeting: false }]
        : []),
    ])
    // Compared as times: meetings are saved in UTC and due dates in local time, so their text does not sort.
    .sort((first, second) => new Date(first.when).getTime() - new Date(second.when).getTime())
    .slice(0, UPCOMING_SHOWN)

  return (
    <Panel
      title="Coming up"
      action={
        <Link to="/tracker" className="text-sm text-primary hover:underline">
          Tracker
        </Link>
      }
    >
      {!threads && <div className="h-32 animate-pulse rounded-xl bg-muted" />}
      {threads && upcoming.length === 0 && (
        <PanelMessage>No next steps or meetings yet. Add them on a Tracker card.</PanelMessage>
      )}
      <ul className="flex flex-col">
        {upcoming.map(({ thread, when, text, isMeeting }) => {
          const isLate = !isMeeting && new Date(when).getTime() < now
          return (
            <li key={`${thread.id}-${isMeeting}`} className="flex items-center gap-3 rounded-xl px-2 py-2.5">
              <PersonPhoto name={thread.full_name} src={thread.avatar_url} size="small" />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium">{text}</span>
                <span className="block truncate text-xs text-muted-foreground">
                  {thread.full_name} · {thread.startup_name}
                </span>
              </span>
              <span
                className={`shrink-0 text-xs ${isLate ? 'font-medium text-red-600' : 'text-muted-foreground'}`}
              >
                {isMeeting ? dateAndTime(when) : isLate ? `Overdue · ${shortDate(when)}` : shortDate(when)}
              </span>
            </li>
          )
        })}
      </ul>
    </Panel>
  )
}

const SHORTCUTS: { to: string; icon: LucideIcon; title: string; text: string }[] = [
  {
    to: '/settings',
    icon: PenLine,
    title: 'Edit your email template',
    text: 'Change the intro, the ask and the sign-off every draft uses.',
  },
  {
    to: '/onboarding',
    icon: UserRound,
    title: 'Improve your profile',
    text: 'More schools, jobs and skills mean better matches.',
  },
  { to: '/people', icon: Users, title: 'Find more people', text: 'Search and filter every ranked founder.' },
]

function Shortcuts() {
  return (
    <Panel title="Shortcuts">
      <ul className="flex flex-col gap-1">
        {SHORTCUTS.map((shortcut) => (
          <li key={shortcut.to}>
            <Link to={shortcut.to} className="flex gap-3 rounded-xl px-2 py-2.5 transition hover:bg-muted/60">
              <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-muted">
                <shortcut.icon className="size-4" />
              </span>
              <span>
                <span className="block text-sm font-medium">{shortcut.title}</span>
                <span className="block text-xs text-muted-foreground">{shortcut.text}</span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </Panel>
  )
}

function ReplyFunnel({
  contacted,
  replies,
  meetings,
  completed,
  isLoading,
}: {
  contacted: number
  replies: number
  meetings: number
  completed: number
  isLoading: boolean
}) {
  const steps = [
    { label: 'Contacted', value: contacted },
    { label: 'Replied', value: replies },
    { label: 'Meeting set', value: meetings },
    { label: 'Completed', value: completed },
  ]
  return (
    <Panel title="From email to coffee chat">
      {isLoading ? (
        <div className="h-40 animate-pulse rounded-xl bg-muted" />
      ) : contacted === 0 ? (
        <PanelMessage>Once you send emails, you will see how many turn into replies and meetings.</PanelMessage>
      ) : (
        <ul className="flex flex-col gap-3 px-2 py-1">
          {steps.map((step) => (
            <li key={step.label}>
              <div className="flex justify-between text-sm">
                <span>{step.label}</span>
                <span className="text-muted-foreground tabular-nums">
                  {step.value}
                  {step.label !== 'Contacted' && ` · ${Math.round((step.value / contacted) * 100)}%`}
                </span>
              </div>
              <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-muted">
                <div className="h-full rounded-full bg-primary" style={{ width: `${(step.value / contacted) * 100}%` }} />
              </div>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  )
}

const HEAT_LEVELS = ['bg-muted', 'bg-primary/25', 'bg-primary/50', 'bg-primary/75', 'bg-primary']
const levelFor = (count: number) => (count === 0 ? 0 : count === 1 ? 1 : count <= 3 ? 2 : count <= 6 ? 3 : 4)
const dayKey = (date: Date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`

// Like a GitHub contribution chart: one square per day, darker for busier days (drafts, sends, stage moves).
function ActivityHeatmap({ activity, now }: { activity: { day: string; count: number }[] | null; now: number }) {
  const isWide = useMediaQuery('(min-width: 1024px)')
  const isMedium = useMediaQuery('(min-width: 640px)')
  const weekCount = isWide ? 26 : isMedium ? 20 : 12
  const countByDay = new Map((activity ?? []).map((row) => [row.day, row.count]))

  // Columns are weeks ending this week; rows run Sunday to Saturday.
  const today = new Date(now)
  const firstDay = new Date(today.getTime() - (today.getDay() + (weekCount - 1) * 7) * DAY_MS)
  const weeks = Array.from({ length: weekCount }, (_, weekIndex) =>
    Array.from({ length: 7 }, (_, dayIndex) => new Date(firstDay.getTime() + (weekIndex * 7 + dayIndex) * DAY_MS)),
  )
  // The server sends a whole year; the total counts only the weeks drawn, to match its label.
  const totalActions = weeks.flat().reduce((sum, day) => sum + (countByDay.get(dayKey(day)) ?? 0), 0)

  return (
    <section className="flex flex-col rounded-2xl border bg-card lg:col-span-2">
      <header className="flex items-center justify-between gap-3 border-b px-5 py-4">
        <h2 className="font-medium">Activity</h2>
        <span className="text-sm text-muted-foreground">{activity ? `${totalActions} actions in ${weekCount} weeks` : ''}</span>
      </header>
      <div className="flex flex-col gap-3 p-5">
        <div className="flex gap-[3px]" role="img" aria-label={`${totalActions} actions in the last ${weekCount} weeks`}>
          {weeks.map((week) => (
            <div key={dayKey(week[0])} className="flex flex-1 flex-col gap-[3px]">
              {week.map((day) => {
                const count = countByDay.get(dayKey(day)) ?? 0
                const isFuture = day > today
                return (
                  <span
                    key={dayKey(day)}
                    title={
                      isFuture ? undefined : `${shortDate(day.toISOString())}: ${count} ${count === 1 ? 'action' : 'actions'}`
                    }
                    className={`aspect-square w-full rounded-[3px] ${isFuture ? 'opacity-0' : HEAT_LEVELS[levelFor(count)]}`}
                  />
                )
              })}
            </div>
          ))}
        </div>
        <div className="flex items-center justify-between text-xs text-muted-foreground">
          <span className="flex items-center gap-1.5">
            <MailCheck className="size-3.5" /> Drafts, sends and stage moves
          </span>
          <span className="flex items-center gap-1">
            Less
            {HEAT_LEVELS.map((level) => (
              <span key={level} className={`size-2.5 rounded-[2px] ${level}`} />
            ))}
            More
          </span>
        </div>
      </div>
    </section>
  )
}
