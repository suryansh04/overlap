import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { useLenis } from 'lenis/react'
import { motion } from 'motion/react'
import { ArrowLeft, Check, ExternalLink, FileText, Inbox, Loader2, Mail, RefreshCw, Send, Trash2, Users } from 'lucide-react'
import { Link, useSearchParams } from 'react-router'

import {
  appPageClass,
  ConfirmDialog,
  EmailBadge,
  EmptyState,
  ErrorBanner,
  LoadingRows,
  PageHeader,
  PersonPhoto,
  SegmentedControl,
  appPrimaryButton,
  appSecondaryButton,
} from '@/components/app-ui'
import { forgetSavedAnswers, useApiData } from '@/hooks/use-api-data'
import { DRAFTS_PATH } from '@/hooks/use-draft-emails'
import { fetchFromApi } from '@/lib/api'
import { useAuthSession } from '@/lib/auth-session'
import { dateAndTime, timeAgo, wordCount } from '@/lib/format'
import type { Draft } from '@/lib/types'

type MessagesTab = 'drafts' | 'outbox'

// Typing pauses this long before we save, like Gmail does.
const AUTOSAVE_DELAY_MS = 1200
const SUGGESTED_MAX_WORDS = 150

const FACT_KIND_LABELS: Record<string, string> = {
  school: 'Shared school',
  employer: 'Shared employer',
  skill: 'Shared skill',
  interest: 'Your interest',
  startup: 'About their startup',
}

export default function MessagesPage() {
  const drafts = useApiData<Draft[]>(DRAFTS_PATH)
  const sentEmails = useApiData<Draft[]>('/drafts?status=sent')
  const [searchParams, setSearchParams] = useSearchParams()
  const tab: MessagesTab = searchParams.get('tab') === 'outbox' ? 'outbox' : 'drafts'
  const list = tab === 'drafts' ? drafts : sentEmails
  const openId = Number(searchParams.get('draft')) || null
  const openEmail = list.data?.find((email) => email.id === openId) ?? null
  const [notice, setNotice] = useState('')
  const lenis = useLenis()

  function openEmailById(emailId: number | null, newTab: MessagesTab = tab) {
    const params: Record<string, string> = newTab === 'outbox' ? { tab: 'outbox' } : {}
    if (emailId) params.draft = String(emailId)
    setSearchParams(params)
    if (window.innerWidth < 1024) lenis?.scrollTo(0, { immediate: true })
  }

  // On a laptop the first draft opens by itself, so the editor is never empty when there is something to edit.
  useEffect(() => {
    if (!openId && list.data?.length && window.innerWidth >= 1024) {
      setSearchParams(tab === 'outbox' ? { tab: 'outbox', draft: String(list.data[0].id) } : { draft: String(list.data[0].id) }, {
        replace: true,
      })
    }
  }, [openId, list.data, tab, setSearchParams])

  function replaceDraft(updatedDraft: Draft) {
    forgetSavedAnswers('/dashboard')
    drafts.setData((current) => current?.map((draft) => (draft.id === updatedDraft.id ? updatedDraft : draft)) ?? null)
  }

  function afterSend(sentDraft: Draft) {
    const remaining = (drafts.data ?? []).filter((draft) => draft.id !== sentDraft.id)
    const nextDraft =
      remaining[
        Math.max(
          0,
          (drafts.data ?? []).findIndex((draft) => draft.id === sentDraft.id),
        )
      ] ?? remaining[0]
    drafts.setData(remaining)
    sentEmails.setData((current) => [sentDraft, ...(current ?? [])])
    // The founder is now in the Tracker, and their row and the dashboard counts have changed.
    forgetSavedAnswers('/pipeline', '/people', '/dashboard')
    setNotice(`Sent to ${sentDraft.sent_to}. In real use it would go to ${sentDraft.full_name}.`)
    openEmailById(nextDraft?.id ?? null)
  }

  function afterDelete(remainingDrafts: Draft[]) {
    drafts.setData(remainingDrafts)
    forgetSavedAnswers('/people', '/dashboard')
    setNotice('Draft deleted.')
    openEmailById(remainingDrafts[0]?.id ?? null)
  }

  return (
    <div className={appPageClass}>
      <PageHeader
        title="Messages"
        subtitle="Every email is built from facts you can check. Sending is a demo: it goes to your own inbox."
      >
        <SegmentedControl
          label="Folder"
          value={tab}
          onChange={(newTab) => openEmailById(null, newTab)}
          options={[
            { value: 'drafts', label: 'Drafts', icon: FileText, count: drafts.data?.length },
            { value: 'outbox', label: 'Outbox', icon: Send, count: sentEmails.data?.length },
          ]}
        />
      </PageHeader>

      {notice && (
        <motion.p
          key={notice}
          initial={{ opacity: 0, y: -6 }}
          animate={{ opacity: 1, y: 0 }}
          role="status"
          className="flex items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800 dark:border-emerald-500/20 dark:bg-emerald-500/10 dark:text-emerald-200"
        >
          <span className="flex items-center gap-2">
            <Check className="size-4 shrink-0" />
            {notice}
          </span>
          <button type="button" onClick={() => setNotice('')} className="text-xs underline underline-offset-4">
            Dismiss
          </button>
        </motion.p>
      )}
      {list.loadError && <ErrorBanner message={list.loadError} onRetry={list.reload} />}
      {!list.data && !list.loadError && <LoadingRows />}

      {list.data && list.data.length === 0 && (
        <EmptyState icon={tab === 'drafts' ? Mail : Inbox} title={tab === 'drafts' ? 'No drafts yet' : 'Nothing sent yet'}>
          {tab === 'drafts' ? (
            <>
              Pick founders on{' '}
              <Link to="/people" className="text-primary underline">
                People
              </Link>{' '}
              and we will write a personal email to each.
            </>
          ) : (
            'Emails you send show up here, with the facts they were built from.'
          )}
        </EmptyState>
      )}

      {list.data && list.data.length > 0 && (
        <div className="grid items-start gap-4 lg:grid-cols-[17rem_minmax(0,1fr)] xl:grid-cols-[18rem_minmax(0,1fr)_19rem]">
          <EmailList
            emails={list.data}
            openId={openId}
            onOpen={(emailId) => openEmailById(emailId)}
            isHiddenOnPhone={Boolean(openEmail)}
          />
          {openEmail ? (
            <>
              <div className="flex min-w-0 flex-col gap-3">
                <button
                  type="button"
                  onClick={() => openEmailById(null)}
                  className="flex w-fit items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground lg:hidden"
                >
                  <ArrowLeft className="size-4" />
                  All {tab === 'drafts' ? 'drafts' : 'sent emails'}
                </button>
                {tab === 'drafts' ? (
                  <DraftEditor
                    key={openEmail.id}
                    draft={openEmail}
                    onSaved={replaceDraft}
                    onSent={afterSend}
                    onDeleted={afterDelete}
                  />
                ) : (
                  <SentEmail email={openEmail} />
                )}
              </div>
              <FactsPanel email={openEmail} />
            </>
          ) : (
            <p className="hidden rounded-2xl border border-dashed p-10 text-center text-sm text-muted-foreground lg:block">
              Pick an email on the left to read it.
            </p>
          )}
        </div>
      )}
    </div>
  )
}

function EmailList({
  emails,
  openId,
  onOpen,
  isHiddenOnPhone,
}: {
  emails: Draft[]
  openId: number | null
  onOpen: (emailId: number) => void
  isHiddenOnPhone: boolean
}) {
  return (
    <ul
      data-lenis-prevent
      className={`flex-col overflow-hidden rounded-2xl border bg-card lg:sticky lg:top-24 lg:flex lg:max-h-[calc(100svh-7.5rem)] lg:self-start lg:overflow-y-auto ${isHiddenOnPhone ? 'hidden' : 'flex'}`}
    >
      {emails.map((email) => (
        <li key={email.id}>
          <button
            type="button"
            onClick={() => onOpen(email.id)}
            aria-current={email.id === openId}
            className={`flex w-full gap-3 border-b px-4 py-3 text-left transition-colors last:border-b-0 hover:bg-muted/50 ${email.id === openId ? 'bg-accent/60' : ''}`}
          >
            <PersonPhoto name={email.full_name} src={email.avatar_url} size="small" />
            <span className="min-w-0 flex-1">
              <span className="flex items-baseline justify-between gap-2">
                <span className="truncate text-sm font-medium">{email.full_name}</span>
                <span className="shrink-0 text-xs text-muted-foreground">{timeAgo(email.sent_at ?? email.updated_at)}</span>
              </span>
              <span className="block truncate text-xs text-muted-foreground">{email.startup_name}</span>
              <span className="mt-1 block truncate text-sm">{email.subject}</span>
            </span>
          </button>
        </li>
      ))}
    </ul>
  )
}

type SaveState = 'saved' | 'unsaved' | 'saving' | 'failed'

function DraftEditor({
  draft,
  onSaved,
  onSent,
  onDeleted,
}: {
  draft: Draft
  onSaved: (draft: Draft) => void
  onSent: (draft: Draft) => void
  onDeleted: (drafts: Draft[]) => void
}) {
  const { session } = useAuthSession()
  const [subject, setSubject] = useState(draft.subject)
  const [body, setBody] = useState(draft.body)
  const [saveState, setSaveState] = useState<SaveState>('saved')
  const [pendingAction, setPendingAction] = useState<'send' | 'regenerate' | 'delete' | null>(null)
  const [isWorking, setIsWorking] = useState(false)
  const [actionError, setActionError] = useState('')
  const autosaveTimer = useRef<ReturnType<typeof setTimeout>>(undefined)
  // Edits typed but not yet saved. Opening another draft within the autosave pause would otherwise lose them.
  const unsavedEdit = useRef<{ subject: string; body: string } | null>(null)
  const words = wordCount(body)

  useEffect(
    () => () => {
      clearTimeout(autosaveTimer.current)
      const edit = unsavedEdit.current
      if (edit?.subject.trim() && edit.body.trim()) {
        fetchFromApi<Draft>(`/drafts/${draft.id}`, { method: 'PUT', body: edit })
          .then(onSaved)
          .catch(() => {})
      }
    },
    // Runs once, when the editor closes. draft.id cannot change (the editor is keyed by it), and running
    // again whenever onSaved changes would save half-typed edits on every parent render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  )

  function cancelAutosave() {
    clearTimeout(autosaveTimer.current)
    unsavedEdit.current = null
  }

  async function save(newSubject = subject, newBody = body) {
    cancelAutosave()
    if (!newSubject.trim() || !newBody.trim()) {
      setSaveState('failed')
      return false
    }
    setSaveState('saving')
    try {
      onSaved(await fetchFromApi<Draft>(`/drafts/${draft.id}`, { method: 'PUT', body: { subject: newSubject, body: newBody } }))
      setSaveState('saved')
      return true
    } catch {
      setSaveState('failed')
      return false
    }
  }

  function edit(newSubject: string, newBody: string) {
    setSubject(newSubject)
    setBody(newBody)
    setSaveState('unsaved')
    clearTimeout(autosaveTimer.current)
    unsavedEdit.current = { subject: newSubject, body: newBody }
    autosaveTimer.current = setTimeout(() => save(newSubject, newBody), AUTOSAVE_DELAY_MS)
  }

  function saveOnShortcut(event: KeyboardEvent) {
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 's') {
      event.preventDefault()
      save()
    }
  }

  async function runAction(action: () => Promise<void>) {
    setIsWorking(true)
    setActionError('')
    try {
      await action()
    } catch (error) {
      setActionError((error as Error).message)
    } finally {
      setIsWorking(false)
      setPendingAction(null)
    }
  }

  const sendDraft = () =>
    runAction(async () => {
      if (saveState !== 'saved' && !(await save()))
        throw new Error('Your latest changes could not be saved, so nothing was sent.')
      onSent(await fetchFromApi<Draft>(`/drafts/${draft.id}/send`, { method: 'POST' }))
    })

  // A rewrite or delete replaces the user's edits on purpose, so a waiting autosave must not bring them back.
  const rewriteDraft = () =>
    runAction(async () => {
      cancelAutosave()
      const rewritten = await fetchFromApi<Draft>(`/drafts/${draft.id}/regenerate`, { method: 'POST' })
      setSubject(rewritten.subject)
      setBody(rewritten.body)
      setSaveState('saved')
      onSaved(rewritten)
    })

  const deleteDraft = () =>
    runAction(async () => {
      cancelAutosave()
      onDeleted(await fetchFromApi<Draft[]>(`/drafts/${draft.id}`, { method: 'DELETE' }))
    })

  return (
    <section className="flex flex-col overflow-hidden rounded-2xl border bg-card" onKeyDown={saveOnShortcut}>
      <div className="flex items-center gap-3 border-b px-5 py-3">
        <PersonPhoto name={draft.full_name} src={draft.avatar_url} size="small" />
        <div className="min-w-0 flex-1 text-sm">
          <p className="truncate">
            To <span className="font-medium">{draft.full_name}</span>
            <span className="text-muted-foreground"> · {draft.startup_name}</span>
          </p>
          <p className="truncate text-xs text-muted-foreground">Demo: this goes to {session?.user.email ?? 'your inbox'}</p>
        </div>
        <SaveStatus state={saveState} />
      </div>

      <label className="flex flex-col gap-1 border-b px-5 py-3">
        <span className="text-xs font-medium text-muted-foreground">Subject</span>
        <input
          value={subject}
          onChange={(event) => edit(event.target.value, body)}
          maxLength={200}
          className="bg-transparent text-base font-medium outline-none"
        />
      </label>
      <textarea
        value={body}
        onChange={(event) => edit(subject, event.target.value)}
        aria-label="Email"
        maxLength={5000}
        className="min-h-80 resize-none bg-transparent px-5 py-4 text-[15px] leading-relaxed outline-none [field-sizing:content]"
      />

      {actionError && (
        <div className="px-5 pb-3">
          <ErrorBanner message={actionError} />
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2 border-t bg-muted/30 px-5 py-3">
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setPendingAction('delete')}
            aria-label="Delete draft"
            title="Delete draft"
            className="grid size-10 place-items-center rounded-xl text-muted-foreground transition hover:bg-muted hover:text-foreground"
          >
            <Trash2 className="size-4" />
          </button>
          {/* With no edits to lose, rewriting needs no question. */}
          <button
            type="button"
            onClick={() => (saveState === 'saved' ? rewriteDraft() : setPendingAction('regenerate'))}
            disabled={isWorking}
            className={appSecondaryButton}
          >
            {isWorking && pendingAction === null ? <Loader2 className="animate-spin" /> : <RefreshCw />}
            {isWorking && pendingAction === null ? 'Rewriting…' : 'Rewrite'}
          </button>
          <span
            className={`ml-2 text-xs ${words > SUGGESTED_MAX_WORDS ? 'text-amber-600 dark:text-amber-400' : 'text-muted-foreground'}`}
          >
            {words} words{words > SUGGESTED_MAX_WORDS && ' · shorter emails get more replies'}
          </span>
        </div>
        <button
          type="button"
          onClick={() => setPendingAction('send')}
          disabled={isWorking || !subject.trim() || !body.trim()}
          className={appPrimaryButton}
        >
          <Send />
          Send
        </button>
      </div>

      <ConfirmDialog
        isOpen={pendingAction !== null}
        title={
          { send: 'Send this email?', regenerate: 'Rewrite this email?', delete: 'Delete this draft?' }[pendingAction ?? 'send']
        }
        confirmLabel={{ send: 'Send to my inbox', regenerate: 'Rewrite', delete: 'Delete' }[pendingAction ?? 'send']}
        isBusy={isWorking}
        onConfirm={{ send: sendDraft, regenerate: rewriteDraft, delete: deleteDraft }[pendingAction ?? 'send']}
        onCancel={() => setPendingAction(null)}
      >
        {pendingAction === 'send' && (
          <>
            This is a demo, so it goes to <span className="font-medium text-foreground">{session?.user.email}</span>, not to{' '}
            {draft.full_name}. In real use it would go to{' '}
            <span className="font-medium text-foreground">{draft.founder_email ?? 'an address we have not found yet'}</span>.
          </>
        )}
        {pendingAction === 'regenerate' && 'Your edits will be replaced by a new version written from the same facts.'}
        {pendingAction === 'delete' && `The draft to ${draft.full_name} will be gone. You can write a new one from People.`}
      </ConfirmDialog>
    </section>
  )
}

function SaveStatus({ state }: { state: SaveState }) {
  const text = { saved: 'Saved', unsaved: 'Unsaved', saving: 'Saving…', failed: 'Not saved' }[state]
  return (
    <span
      className={`shrink-0 text-xs ${state === 'failed' ? 'text-red-600 dark:text-red-400' : 'text-muted-foreground'}`}
      aria-live="polite"
    >
      {text}
    </span>
  )
}

function SentEmail({ email }: { email: Draft }) {
  return (
    <section className="flex flex-col overflow-hidden rounded-2xl border bg-card">
      <div className="flex flex-wrap items-center gap-3 border-b px-5 py-3 text-sm">
        <PersonPhoto name={email.full_name} src={email.avatar_url} size="small" />
        <div className="min-w-0 flex-1">
          <p className="truncate">
            To <span className="font-medium">{email.full_name}</span>
            <span className="text-muted-foreground"> · {email.startup_name}</span>
          </p>
          <p className="truncate text-xs text-muted-foreground">
            Sent {email.sent_at && dateAndTime(email.sent_at)} to {email.sent_to} (demo)
          </p>
        </div>
        <Link to="/tracker" className={appSecondaryButton}>
          <Users />
          Open in Tracker
        </Link>
      </div>
      <div className="border-b px-5 py-3">
        <p className="text-xs font-medium text-muted-foreground">Subject</p>
        <p className="font-medium">{email.subject}</p>
      </div>
      <p className="px-5 py-4 text-[15px] leading-relaxed whitespace-pre-line">{email.body}</p>
    </section>
  )
}

function FactsPanel({ email }: { email: Draft }) {
  return (
    <aside className="flex flex-col gap-4 lg:col-start-2 xl:sticky xl:top-24 xl:col-start-auto">
      <section className="rounded-2xl border bg-card p-5">
        <p className="text-xs font-medium text-muted-foreground">Would go to</p>
        <p className="mt-1 truncate font-medium">{email.founder_email ?? 'No address found yet'}</p>
        <div className="mt-2">
          <EmailBadge confidence={email.email_confidence} />
        </div>
        <Link
          to={`/people?view=dossier&person=${email.person_id}`}
          className="mt-3 inline-flex items-center gap-1 text-sm text-primary hover:underline"
        >
          Open {email.full_name.split(' ')[0]}'s profile
        </Link>
      </section>
      <section className="rounded-2xl border bg-card p-5">
        <h3 className="font-medium">Facts behind this email</h3>
        <p className="mt-1 text-xs text-muted-foreground">The middle paragraph may only use these. Check them before you send.</p>
        <ul className="mt-4 flex flex-col gap-4">
          {email.facts_used.map((fact) => (
            <li key={fact.id} className="text-sm">
              <p className="text-xs font-medium text-primary">{FACT_KIND_LABELS[fact.kind] ?? 'Fact'}</p>
              <p className="mt-0.5">{fact.text}</p>
              {fact.evidence && fact.evidence !== fact.text && <p className="mt-1 text-muted-foreground">“{fact.evidence}”</p>}
              {fact.source_url && (
                <a
                  href={fact.source_url}
                  target="_blank"
                  rel="noreferrer"
                  className="mt-1 inline-flex items-center gap-1 text-xs text-primary hover:underline"
                >
                  Source <ExternalLink className="size-3" />
                </a>
              )}
            </li>
          ))}
        </ul>
      </section>
    </aside>
  )
}
