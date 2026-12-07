import { useDeferredValue, useEffect, useEffectEvent, useState, type DragEvent, type FormEvent } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { CalendarClock, CalendarDays, KanbanSquare, Loader2, Search, X } from 'lucide-react'
import { Link } from 'react-router'

import {
  Dropdown,
  appPageClass,
  ConfirmDialog,
  EmptyState,
  ErrorBanner,
  LoadingRows,
  PageHeader,
  PersonPhoto,
  appPrimaryButton,
  appSecondaryButton,
  appTextFieldClass,
} from '@/components/app-ui'
import { forgetSavedAnswers, useApiData } from '@/hooks/use-api-data'
import { fetchFromApi } from '@/lib/api'
import { dateAndTime, shortDate, timeAgo } from '@/lib/format'
import type { PipelineThread } from '@/lib/types'

type PipelineStage = PipelineThread['stage']

const STAGES: { value: PipelineStage; label: string; hint: string }[] = [
  { value: 'contacted', label: 'Contacted', hint: 'Waiting for a reply' },
  { value: 'replied', label: 'Replied', hint: 'Your move next' },
  { value: 'meeting_set', label: 'Meeting set', hint: 'Coming up' },
  { value: 'completed', label: 'Completed', hint: 'Chats you have had' },
]
const stageOrder = (stage: PipelineStage) => STAGES.findIndex((item) => item.value === stage)
const stageLabel = (stage: PipelineStage) => STAGES[stageOrder(stage)].label

type ThreadChange = Partial<Pick<PipelineThread, 'stage' | 'next_step' | 'due_date' | 'meeting_at' | 'notes'>> & {
  reopen?: boolean
}

const isOverdue = (dueDate: string | null) => Boolean(dueDate) && new Date(`${dueDate}T23:59:59`) < new Date()

export default function TrackerPage() {
  const { data: threads, setData: setThreads, loadError, reload } = useApiData<PipelineThread[]>('/pipeline')
  const [searchText, setSearchText] = useState('')
  const deferredSearch = useDeferredValue(searchText.trim().toLowerCase())
  const [openThreadId, setOpenThreadId] = useState<number | null>(null)
  const [backwardMove, setBackwardMove] = useState<{ thread: PipelineThread; stage: PipelineStage } | null>(null)
  const [changeError, setChangeError] = useState('')
  const [draggedThreadId, setDraggedThreadId] = useState<number | null>(null)

  const visibleThreads = (threads ?? []).filter(
    (thread) => !deferredSearch || `${thread.full_name} ${thread.startup_name}`.toLowerCase().includes(deferredSearch),
  )
  const openThread = threads?.find((thread) => thread.id === openThreadId) ?? null

  // The board changes at once; if the server says no, the card goes back and we say why.
  // Returns whether it saved, so the drawer only says "Saved" when it did.
  async function changeThread(thread: PipelineThread, change: ThreadChange) {
    setChangeError('')
    const shownChange: ThreadChange = { ...change }
    delete shownChange.reopen
    setThreads((current) => current?.map((item) => (item.id === thread.id ? { ...item, ...shownChange } : item)) ?? null)
    try {
      const saved = await fetchFromApi<PipelineThread>(`/pipeline/${thread.id}`, { method: 'PATCH', body: change })
      setThreads((current) => current?.map((item) => (item.id === thread.id ? saved : item)) ?? null)
      forgetSavedAnswers('/people', '/dashboard')
      return true
    } catch (error) {
      setThreads((current) => current?.map((item) => (item.id === thread.id ? thread : item)) ?? null)
      setChangeError((error as Error).message)
      return false
    }
  }

  function moveThread(thread: PipelineThread, stage: PipelineStage) {
    if (stage === thread.stage) return
    // Moving back undoes progress, so we ask first; the database also refuses it without "reopen".
    if (stageOrder(stage) < stageOrder(thread.stage)) setBackwardMove({ thread, stage })
    else changeThread(thread, { stage })
  }

  return (
    <div className={appPageClass}>
      <PageHeader
        title="Tracker"
        subtitle="Everyone you emailed, from first email to coffee chat. Drag a card, or use its menu."
      >
        <label className="relative w-full sm:w-72">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
          <input
            value={searchText}
            onChange={(event) => setSearchText(event.target.value)}
            placeholder="Search name or startup"
            aria-label="Search tracker"
            className={`${appTextFieldClass} pl-9`}
          />
        </label>
      </PageHeader>

      {changeError && <ErrorBanner message={changeError} />}
      {loadError && <ErrorBanner message={loadError} onRetry={reload} />}
      {!threads && !loadError && <LoadingRows count={4} />}
      {threads && threads.length === 0 && (
        <EmptyState icon={KanbanSquare} title="Nothing here yet">
          Send your first email from{' '}
          <Link to="/messages" className="text-primary underline">
            Messages
          </Link>{' '}
          and the founder appears here.
        </EmptyState>
      )}

      {threads && threads.length > 0 && (
        // On smaller screens the columns scroll sideways; these chips show every stage and jump to it.
        <nav aria-label="Stages" className="-mb-2 flex gap-2 overflow-x-auto xl:hidden">
          {STAGES.map((stage) => (
            <button
              key={stage.value}
              type="button"
              onClick={() =>
                document
                  .getElementById(`stage-${stage.value}`)
                  ?.scrollIntoView({ behavior: 'smooth', inline: 'start', block: 'nearest' })
              }
              className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full border bg-card px-3 text-sm"
            >
              {stage.label}
              <span className="text-xs text-muted-foreground tabular-nums">
                {visibleThreads.filter((thread) => thread.stage === stage.value).length}
              </span>
            </button>
          ))}
        </nav>
      )}

      {threads && threads.length > 0 && (
        <div
          data-lenis-prevent
          className="-mx-4 flex snap-x snap-mandatory gap-4 overflow-x-auto px-4 pb-4 md:-mx-8 md:px-8 xl:mx-0 xl:grid xl:grid-cols-4 xl:overflow-visible xl:px-0"
        >
          {STAGES.map((stage) => (
            <StageColumn
              key={stage.value}
              stage={stage}
              threads={visibleThreads.filter((thread) => thread.stage === stage.value)}
              draggedThreadId={draggedThreadId}
              onDragStart={setDraggedThreadId}
              onDropThread={(threadId) => {
                const thread = threads.find((item) => item.id === threadId)
                if (thread) moveThread(thread, stage.value)
                setDraggedThreadId(null)
              }}
              onOpen={setOpenThreadId}
              onMove={moveThread}
            />
          ))}
        </div>
      )}

      <AnimatePresence>
        {openThread && (
          <ThreadDrawer
            key={openThread.id}
            thread={openThread}
            onClose={() => setOpenThreadId(null)}
            onSave={(change) => changeThread(openThread, change)}
            onMove={(stage) => moveThread(openThread, stage)}
          />
        )}
      </AnimatePresence>

      <ConfirmDialog
        isOpen={backwardMove !== null}
        title={`Move back to ${backwardMove ? stageLabel(backwardMove.stage) : ''}?`}
        confirmLabel="Move back"
        onCancel={() => setBackwardMove(null)}
        onConfirm={() => {
          if (backwardMove) changeThread(backwardMove.thread, { stage: backwardMove.stage, reopen: true })
          setBackwardMove(null)
        }}
      >
        {backwardMove &&
          `${backwardMove.thread.full_name} is in ${stageLabel(backwardMove.thread.stage)}. Moving back reopens the conversation; it stays in its history.`}
      </ConfirmDialog>
    </div>
  )
}

function StageColumn({
  stage,
  threads,
  draggedThreadId,
  onDragStart,
  onDropThread,
  onOpen,
  onMove,
}: {
  stage: (typeof STAGES)[number]
  threads: PipelineThread[]
  draggedThreadId: number | null
  onDragStart: (threadId: number | null) => void
  onDropThread: (threadId: number) => void
  onOpen: (threadId: number) => void
  onMove: (thread: PipelineThread, stage: PipelineStage) => void
}) {
  const [isDropTarget, setIsDropTarget] = useState(false)

  function dropThread(event: DragEvent) {
    event.preventDefault()
    setIsDropTarget(false)
    const threadId = Number(event.dataTransfer.getData('text/plain'))
    if (threadId) onDropThread(threadId)
  }

  return (
    <section
      id={`stage-${stage.value}`}
      aria-label={stage.label}
      onDragOver={(event) => {
        event.preventDefault()
        setIsDropTarget(true)
      }}
      onDragLeave={(event) => {
        // Moving over a card inside the column also fires this; only leaving the column counts.
        if (!event.currentTarget.contains(event.relatedTarget as Node)) setIsDropTarget(false)
      }}
      onDrop={dropThread}
      className={`flex w-[82vw] max-w-80 shrink-0 snap-start flex-col rounded-2xl border bg-muted/40 transition-colors sm:w-72 xl:w-auto xl:max-w-none ${
        isDropTarget && draggedThreadId ? 'border-primary bg-accent/50' : ''
      }`}
    >
      <header className="flex items-start justify-between gap-2 px-4 pt-4 pb-3">
        <div>
          <h2 className="font-medium">{stage.label}</h2>
          <p className="text-xs text-muted-foreground">{stage.hint}</p>
        </div>
        <span className="rounded-full bg-card px-2 py-0.5 text-xs font-medium tabular-nums">{threads.length}</span>
      </header>
      <ul className="flex min-h-32 flex-col gap-2 px-2 pb-2">
        {threads.length === 0 && (
          <li className="rounded-xl border border-dashed px-3 py-6 text-center text-xs text-muted-foreground">
            Drop a card here
          </li>
        )}
        {threads.map((thread) => (
          <ThreadCard
            key={thread.id}
            thread={thread}
            isDragged={draggedThreadId === thread.id}
            onDragStart={onDragStart}
            onOpen={() => onOpen(thread.id)}
            onMove={(newStage) => onMove(thread, newStage)}
          />
        ))}
      </ul>
    </section>
  )
}

function ThreadCard({
  thread,
  isDragged,
  onDragStart,
  onOpen,
  onMove,
}: {
  thread: PipelineThread
  isDragged: boolean
  onDragStart: (threadId: number | null) => void
  onOpen: () => void
  onMove: (stage: PipelineStage) => void
}) {
  const overdue = isOverdue(thread.due_date)
  return (
    <li
      draggable
      onDragStart={(event) => {
        event.dataTransfer.setData('text/plain', String(thread.id))
        event.dataTransfer.effectAllowed = 'move'
        onDragStart(thread.id)
      }}
      onDragEnd={() => onDragStart(null)}
      className={`group cursor-grab rounded-xl border bg-card p-3 shadow-xs transition-shadow hover:shadow-md active:cursor-grabbing ${isDragged ? 'opacity-50' : ''}`}
    >
      <button type="button" onClick={onOpen} className="flex w-full items-start gap-3 text-left">
        <PersonPhoto name={thread.full_name} src={thread.avatar_url} size="small" />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-medium">{thread.full_name}</span>
          <span className="block truncate text-xs text-muted-foreground">
            {thread.title ?? 'Founder'} at {thread.startup_name}
          </span>
        </span>
      </button>
      {(thread.next_step || thread.meeting_at) && (
        <div className="mt-2 flex flex-col gap-1 text-xs">
          {thread.next_step && (
            <p className="truncate text-primary">
              {thread.next_step}
              {thread.due_date && (
                <span className={overdue ? 'font-medium text-red-600' : 'text-muted-foreground'}>
                  {' '}
                  · {overdue ? 'overdue ' : ''}
                  {shortDate(thread.due_date)}
                </span>
              )}
            </p>
          )}
          {thread.meeting_at && (
            <p className="flex items-center gap-1 text-muted-foreground">
              <CalendarClock className="size-3.5" />
              {dateAndTime(thread.meeting_at)}
            </p>
          )}
        </div>
      )}
      <div className="mt-2 flex items-center justify-between gap-2">
        <span className="text-xs text-muted-foreground">
          {thread.last_sent_at ? `Emailed ${timeAgo(thread.last_sent_at)}` : ''}
        </span>
        <Dropdown
          label={`Move ${thread.full_name} to`}
          align="end"
          triggerClassName="inline-flex h-8 items-center gap-1.5 rounded-lg border bg-card pr-2 pl-2.5 text-xs font-medium text-muted-foreground transition hover:bg-muted hover:text-foreground"
          trigger={stageLabel(thread.stage)}
          options={STAGES.map((stage) => ({ value: stage.value, label: stage.label, hint: stage.hint }))}
          isPicked={(stage) => stage === thread.stage}
          onPick={(stage) => stage !== thread.stage && onMove(stage)}
        />
      </div>
    </li>
  )
}

type ThreadEvent = {
  event_type: string
  from_stage: PipelineStage | 'drafted' | null
  to_stage: PipelineStage | 'drafted' | null
  created_at: string
}

const EVENT_TEXT: Record<string, (event: ThreadEvent) => string> = {
  drafted: () => 'Draft written',
  sent: () => 'Email sent',
  stage_changed: (event) => `Moved to ${event.to_stage ? stageLabel(event.to_stage as PipelineStage) : ''}`,
  reopened: (event) => `Moved back to ${event.to_stage ? stageLabel(event.to_stage as PipelineStage) : ''}`,
  note: () => 'Note added',
}

// <input type="datetime-local"> needs "2026-12-20T10:30" in local time.
const toLocalInput = (isoDate: string | null) => {
  if (!isoDate) return ''
  const date = new Date(isoDate)
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16)
}

function ThreadDrawer({
  thread,
  onClose,
  onSave,
  onMove,
}: {
  thread: PipelineThread
  onClose: () => void
  onSave: (change: ThreadChange) => Promise<boolean>
  onMove: (stage: PipelineStage) => void
}) {
  const { data: events, reload: reloadEvents } = useApiData<ThreadEvent[]>(`/pipeline/${thread.id}/events`)
  const [nextStep, setNextStep] = useState(thread.next_step ?? '')
  const [dueDate, setDueDate] = useState(thread.due_date ?? '')
  const [meetingAt, setMeetingAt] = useState(toLocalInput(thread.meeting_at))
  const [notes, setNotes] = useState(thread.notes ?? '')
  const [isSaving, setIsSaving] = useState(false)
  const [saveResult, setSaveResult] = useState<'saved' | 'failed' | null>(null)

  // A saved change can add a history line. updated_at changes only once the server has saved, while the board
  // moves a card before that, so the history is fetched when updated_at changes.
  const [shownUpdatedAt, setShownUpdatedAt] = useState(thread.updated_at)
  if (shownUpdatedAt !== thread.updated_at) {
    setShownUpdatedAt(thread.updated_at)
    reloadEvents()
  }

  // Escape closes the drawer wherever the focus is. An effect event keeps one listener while onClose changes.
  const closeOnEscape = useEffectEvent((event: globalThis.KeyboardEvent) => event.key === 'Escape' && onClose())
  useEffect(() => {
    window.addEventListener('keydown', closeOnEscape)
    return () => window.removeEventListener('keydown', closeOnEscape)
  }, [])

  async function saveDetails(event: FormEvent) {
    event.preventDefault()
    setIsSaving(true)
    const didSave = await onSave({
      next_step: nextStep.trim() || null,
      due_date: dueDate || null,
      meeting_at: meetingAt ? new Date(meetingAt).toISOString() : null,
      notes: notes.trim() || null,
    })
    setIsSaving(false)
    setSaveResult(didSave ? 'saved' : 'failed')
  }

  return (
    <div className="fixed inset-0 z-40">
      <motion.button
        type="button"
        aria-label="Close"
        onClick={onClose}
        className="absolute inset-0 bg-black/30"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
      />
      <motion.aside
        data-lenis-prevent
        role="dialog"
        aria-label={`${thread.full_name} details`}
        initial={{ x: '100%' }}
        animate={{ x: 0 }}
        exit={{ x: '100%' }}
        transition={{ type: 'spring', damping: 30, stiffness: 300 }}
        className="absolute inset-y-0 right-0 flex w-full max-w-md flex-col overflow-y-auto border-l bg-card shadow-2xl"
      >
        <header className="flex items-start gap-3 border-b p-5">
          <PersonPhoto name={thread.full_name} src={thread.avatar_url} />
          <div className="min-w-0 flex-1">
            <h2 className="truncate text-lg font-semibold tracking-tight">{thread.full_name}</h2>
            <p className="truncate text-sm text-muted-foreground">
              {thread.title ?? 'Founder'} at {thread.startup_name}
            </p>
            <div className="mt-2 flex flex-wrap gap-3 text-sm">
              <Link to={`/people?view=dossier&person=${thread.person_id}`} className="text-primary hover:underline">
                Profile
              </Link>
              <Link to="/messages?tab=outbox" className="text-primary hover:underline">
                Sent emails
              </Link>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="grid size-9 place-items-center rounded-lg hover:bg-muted"
          >
            <X className="size-4" />
          </button>
        </header>

        <div className="flex flex-col gap-6 p-5">
          <div>
            <p className="text-xs font-medium text-muted-foreground">Stage</p>
            <div className="mt-2 grid grid-cols-2 gap-2">
              {STAGES.map((stage) => (
                <button
                  key={stage.value}
                  type="button"
                  onClick={() => onMove(stage.value)}
                  aria-pressed={thread.stage === stage.value}
                  className={`h-9 rounded-lg border text-sm transition ${
                    thread.stage === stage.value
                      ? 'border-primary bg-accent font-medium text-accent-foreground'
                      : 'hover:bg-muted'
                  }`}
                >
                  {stage.label}
                </button>
              ))}
            </div>
          </div>

          <form onSubmit={saveDetails} className="flex flex-col gap-4">
            <label className="flex flex-col gap-1.5 text-sm font-medium">
              Next step
              <input
                value={nextStep}
                onChange={(event) => setNextStep(event.target.value)}
                maxLength={300}
                placeholder="e.g. Send two times that work next week"
                className={appTextFieldClass}
              />
            </label>
            <div className="grid grid-cols-2 gap-3">
              <label className="flex flex-col gap-1.5 text-sm font-medium">
                <span className="flex items-center gap-1.5">
                  <CalendarDays className="size-4 text-muted-foreground" /> Due
                </span>
                <input
                  type="date"
                  value={dueDate}
                  onChange={(event) => setDueDate(event.target.value)}
                  className={appTextFieldClass}
                />
              </label>
              <label className="flex flex-col gap-1.5 text-sm font-medium">
                <span className="flex items-center gap-1.5">
                  <CalendarClock className="size-4 text-muted-foreground" /> Meeting
                </span>
                <input
                  type="datetime-local"
                  value={meetingAt}
                  onChange={(event) => setMeetingAt(event.target.value)}
                  className={appTextFieldClass}
                />
              </label>
            </div>
            <label className="flex flex-col gap-1.5 text-sm font-medium">
              Notes
              <textarea
                value={notes}
                onChange={(event) => setNotes(event.target.value)}
                maxLength={5000}
                rows={5}
                placeholder="What you talked about, what they asked for…"
                className={`${appTextFieldClass} h-auto py-2`}
              />
            </label>
            <div className="flex items-center justify-end gap-3">
              {saveResult === 'saved' && !isSaving && <span className="text-xs text-muted-foreground">Saved</span>}
              {saveResult === 'failed' && !isSaving && (
                <span role="alert" className="text-xs text-red-600">
                  Not saved. Try again.
                </span>
              )}
              <button type="button" onClick={onClose} className={appSecondaryButton}>
                Close
              </button>
              <button type="submit" disabled={isSaving} className={appPrimaryButton}>
                {isSaving && <Loader2 className="animate-spin" />}
                Save
              </button>
            </div>
          </form>

          <div>
            <p className="text-xs font-medium text-muted-foreground">History</p>
            {!events ? (
              <Loader2 className="mt-2 size-4 animate-spin text-muted-foreground" />
            ) : (
              <ol className="mt-2 flex flex-col gap-2">
                {events.map((event, index) => (
                  <li key={index} className="flex justify-between gap-3 text-sm">
                    <span>{EVENT_TEXT[event.event_type]?.(event) ?? event.event_type}</span>
                    <span className="shrink-0 text-muted-foreground">{dateAndTime(event.created_at)}</span>
                  </li>
                ))}
              </ol>
            )}
          </div>
        </div>
      </motion.aside>
    </div>
  )
}
