import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import {
  ArrowLeft,
  BadgeCheck,
  Banknote,
  Building2,
  ExternalLink,
  GraduationCap,
  LayoutList,
  ListFilter,
  Loader2,
  Mail,
  PanelsTopLeft,
  Rocket,
  Search,
  Sparkles,
  Users,
  X,
  type LucideIcon,
} from 'lucide-react'
import { useLenis } from 'lenis/react'
import { Link, useSearchParams } from 'react-router'

import {
  appPageClass,
  Dropdown,
  EmailBadge,
  EmptyState,
  ErrorBanner,
  LoadingRows,
  PageHeader,
  PersonPhoto,
  REASON_STYLES,
  ReasonChip,
  SegmentedControl,
  StartupLogo,
  appPrimaryButton,
  appSecondaryButton,
  appTextFieldClass,
} from '@/components/app-ui'
import { preloadApiData, useApiData } from '@/hooks/use-api-data'
import { useDraftEmails } from '@/hooks/use-draft-emails'
import { useMediaQuery } from '@/hooks/use-media-query'
import { SHORT_SCHOOL_NAMES, shortSchoolName, startupBacking } from '@/lib/format'
import type { FounderFact, PersonDossier, RankedPerson } from '@/lib/types'

const MAX_DRAFTS_AT_ONCE = 10
const REASONS_SHOWN_IN_TABLE = 2

type PeopleView = 'table' | 'dossier'
type PeopleFilter = 'hiring' | 'verified' | 'shared' | 'funded'

const FILTERS: {
  value: PeopleFilter
  label: string
  icon: LucideIcon
  matches: (person: RankedPerson) => boolean
}[] = [
  {
    value: 'shared',
    label: 'Same school or job',
    icon: GraduationCap,
    matches: (person) => person.reasons.some((reason) => reason.kind === 'school' || reason.kind === 'employer'),
  },
  {
    value: 'hiring',
    label: 'Hiring now',
    icon: Rocket,
    matches: (person) => person.is_hiring,
  },
  {
    value: 'verified',
    label: 'Verified email',
    icon: BadgeCheck,
    matches: (person) => person.email_confidence === 'verified',
  },
  {
    value: 'funded',
    label: 'Recently funded',
    icon: Banknote,
    matches: (person) => person.origin === 'funded',
  },
]

function searchableText(person: RankedPerson) {
  const text = [person.full_name, person.startup_name, person.university, ...person.reasons.map((reason) => reason.label)]
    .join(' ')
    .toLowerCase()
  // People search for "IIT", but the data says "Indian Institute of Technology".
  return SHORT_SCHOOL_NAMES.reduce(
    (withShortNames, [fullName, shortName]) =>
      withShortNames.replaceAll(fullName.toLowerCase(), `${fullName} ${shortName}`.toLowerCase()),
    text,
  )
}

const STAGE_LABELS = {
  drafted: 'Draft ready',
  contacted: 'Contacted',
  replied: 'Replied',
  meeting_set: 'Meeting set',
  completed: 'Completed',
}

export default function PeoplePage() {
  const { data: people, loadError, reload } = useApiData<RankedPerson[]>('/people')
  const { data: suggestedPeople } = useApiData<RankedPerson[]>(`/people/suggested?limit=${MAX_DRAFTS_AT_ONCE}`)
  const [searchParams, setSearchParams] = useSearchParams()
  const view: PeopleView = searchParams.get('view') === 'dossier' ? 'dossier' : 'table'
  const openPersonId = Number(searchParams.get('person')) || null

  const [searchText, setSearchText] = useState('')
  const searchBoxRef = useRef<HTMLInputElement>(null)
  // "/" jumps to search, as on GitHub and Linear, unless the user is already typing somewhere.
  useEffect(() => {
    function focusSearchOnSlash(event: KeyboardEvent) {
      const isTyping = (event.target as HTMLElement).closest('input, textarea, select, [contenteditable="true"]')
      if (event.key !== '/' || isTyping) return
      event.preventDefault()
      searchBoxRef.current?.focus()
    }
    window.addEventListener('keydown', focusSearchOnSlash)
    return () => window.removeEventListener('keydown', focusSearchOnSlash)
  }, [])
  const deferredSearchText = useDeferredValue(searchText)
  const [activeFilters, setActiveFilters] = useState<PeopleFilter[]>([])
  const [selectedIds, setSelectedIds] = useState<number[]>([])
  const { draftEmailsFor, progress, draftError } = useDraftEmails()

  const visiblePeople = useMemo(() => {
    const search = deferredSearchText.trim().toLowerCase()
    return (people ?? []).filter(
      (person) =>
        (!search || searchableText(person).includes(search)) &&
        FILTERS.every((filter) => !activeFilters.includes(filter.value) || filter.matches(person)),
    )
  }, [people, deferredSearchText, activeFilters])

  const lenis = useLenis()
  // On a phone the profile replaces the list, so it should open at the top.
  function openDossier(personId: number) {
    setSearchParams({ view: 'dossier', person: String(personId) })
    if (window.innerWidth < 1024) lenis?.scrollTo(0, { immediate: true })
  }

  function changeView(newView: PeopleView) {
    const firstPersonId = openPersonId ?? visiblePeople[0]?.id
    setSearchParams(newView === 'dossier' && firstPersonId ? { view: newView, person: String(firstPersonId) } : { view: newView })
  }

  function toggleSelected(personId: number) {
    setSelectedIds((ids) =>
      ids.includes(personId) ? ids.filter((id) => id !== personId) : ids.length < MAX_DRAFTS_AT_ONCE ? [...ids, personId] : ids,
    )
  }

  return (
    <div className={`${appPageClass} pb-24`}>
      <PageHeader
        title="People"
        subtitle={people ? `${people.length} founders, ranked by what you have in common` : 'Ranking founders for you…'}
      >
        <SegmentedControl
          label="View"
          value={view}
          onChange={changeView}
          options={[
            { value: 'table', label: 'Table', icon: LayoutList },
            { value: 'dossier', label: 'Dossier', icon: PanelsTopLeft },
          ]}
        />
      </PageHeader>

      {/* On small screens the open profile is the whole page, so the banner and filters step aside. */}
      <div className={`flex flex-col gap-6 ${view === 'dossier' ? 'max-lg:hidden' : ''}`}>
        {progress ? (
          <DraftingProgress done={progress.done} total={progress.total} />
        ) : (
          suggestedPeople &&
          suggestedPeople.length > 0 && (
            <SuggestionBanner
              suggestedPeople={suggestedPeople}
              onDraft={() => draftEmailsFor(suggestedPeople.map((person) => person.id))}
            />
          )
        )}
        {draftError && <ErrorBanner message={draftError} />}
        {loadError && <ErrorBanner message={`We could not load your people. ${loadError}`} onRetry={reload} />}

        <div className="flex flex-wrap items-center gap-2">
          <label className="relative min-w-0 flex-1 sm:max-w-sm">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
            <input
              ref={searchBoxRef}
              value={searchText}
              onChange={(event) => setSearchText(event.target.value)}
              onKeyDown={(event) => event.key === 'Escape' && setSearchText('')}
              placeholder="Search name, startup, school or skill"
              aria-label="Search people"
              className={`${appTextFieldClass} pr-9 pl-9`}
            />
            <kbd className="pointer-events-none absolute top-1/2 right-2.5 hidden h-5 -translate-y-1/2 place-items-center rounded-md border bg-muted px-1.5 font-sans text-[11px] text-muted-foreground lg:grid">
              /
            </kbd>
          </label>
          <Dropdown
            label="Filter people"
            triggerClassName={`${appSecondaryButton} ${activeFilters.length > 0 ? 'border-primary/40 text-primary' : ''}`}
            trigger={
              <>
                <ListFilter />
                Filters
                {activeFilters.length > 0 && (
                  <span className="grid size-5 place-items-center rounded-full bg-primary text-[11px] text-primary-foreground tabular-nums">
                    {activeFilters.length}
                  </span>
                )}
              </>
            }
            options={FILTERS}
            picks="many"
            isPicked={(value) => activeFilters.includes(value)}
            onPick={(value) =>
              setActiveFilters(
                activeFilters.includes(value) ? activeFilters.filter((active) => active !== value) : [...activeFilters, value],
              )
            }
          />
          {activeFilters.length > 0 && (
            <button
              type="button"
              onClick={() => setActiveFilters([])}
              className="h-10 rounded-xl px-3 text-sm text-muted-foreground transition hover:bg-muted hover:text-foreground"
            >
              Clear
            </button>
          )}
          {people && <p className="ml-auto text-sm text-muted-foreground tabular-nums">{visiblePeople.length} shown</p>}
        </div>
      </div>

      {!people && !loadError && view === 'table' && <LoadingRows />}
      {people && visiblePeople.length === 0 && (
        <EmptyState icon={Users} title={people.length === 0 ? 'No founders ranked yet' : 'Nobody matches these filters'}>
          {people.length === 0 ? (
            <>
              Add your schools, jobs and skills in{' '}
              <Link to="/onboarding" className="text-primary underline">
                your profile
              </Link>{' '}
              and we will rank founders for you.
            </>
          ) : (
            'Try a shorter search or turn off a filter.'
          )}
        </EmptyState>
      )}

      {view === 'table' && people && visiblePeople.length > 0 && (
        <PeopleTable people={visiblePeople} selectedIds={selectedIds} onToggleSelected={toggleSelected} onOpen={openDossier} />
      )}
      {/* The open person loads at the same time as the list, not after it. */}
      {view === 'dossier' && (openPersonId ?? visiblePeople[0]?.id) && (
        <DossierView
          people={people ? visiblePeople : null}
          openPersonId={openPersonId ?? visiblePeople[0].id}
          onOpen={openDossier}
          onDraft={(personId) => draftEmailsFor([personId])}
          isDrafting={Boolean(progress)}
        />
      )}

      <SelectionBar
        selectedCount={selectedIds.length}
        isDrafting={Boolean(progress)}
        onClear={() => setSelectedIds([])}
        onDraft={() => draftEmailsFor(selectedIds).then(() => setSelectedIds([]))}
      />
    </div>
  )
}

function SuggestionBanner({
  suggestedPeople,
  onDraft,
}: {
  suggestedPeople: RankedPerson[]
  onDraft: () => void
}) {
  const names = suggestedPeople.map((person) => person.full_name)
  return (
    <div className="flex flex-col gap-4 rounded-2xl border bg-[linear-gradient(110deg,var(--accent),var(--card)_60%)] p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
      <div className="flex items-center gap-4">
        <div className="hidden -space-x-2 sm:flex">
          {suggestedPeople.slice(0, 4).map((person) => (
            <span key={person.id} title={person.full_name} className="rounded-full ring-2 ring-card">
              <PersonPhoto name={person.full_name} src={person.avatar_url} size="small" />
            </span>
          ))}
        </div>
        <div>
          <p className="font-medium">
            {suggestedPeople.length} new {suggestedPeople.length === 1 ? 'founder' : 'founders'} for today
          </p>
          <p className="text-sm text-muted-foreground" title={names.join(', ')}>
            Best matches you haven't written to yet.
          </p>
        </div>
      </div>
      <button type="button" onClick={onDraft} className={appPrimaryButton}>
        <Sparkles />
        Draft {suggestedPeople.length} {suggestedPeople.length === 1 ? 'email' : 'emails'}
      </button>
    </div>
  )
}

function DraftingProgress({ done, total }: { done: number; total: number }) {
  return (
    <div role="status" className="rounded-2xl border bg-card p-4 sm:p-5">
      <div className="flex items-center justify-between gap-3 text-sm">
        <span className="flex items-center gap-2 font-medium">
          <Loader2 className="size-4 animate-spin text-primary" />
          Writing email {Math.min(done + 1, total)} of {total}…
        </span>
        <span className="text-muted-foreground">Each one uses only facts we can show you</span>
      </div>
      <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-muted">
        <motion.div
          className="h-full rounded-full bg-primary"
          animate={{ width: `${((done + 0.5) / total) * 100}%` }}
          transition={{ duration: 0.4 }}
        />
      </div>
    </div>
  )
}

function PeopleTable({
  people,
  selectedIds,
  onToggleSelected,
  onOpen,
}: {
  people: RankedPerson[]
  selectedIds: number[]
  onToggleSelected: (personId: number) => void
  onOpen: (personId: number) => void
}) {
  // Only one layout is rendered, so a phone does not also load every photo of the hidden table.
  const hasRoomForTable = useMediaQuery('(min-width: 768px)')
  if (hasRoomForTable) {
    return (
      <div className="overflow-x-auto rounded-2xl border bg-card">
        <table className="w-full min-w-[46rem] text-left text-sm">
          <thead className="border-b bg-muted/50 text-xs text-muted-foreground">
            <tr>
              <th className="w-12 px-4 py-3">
                <span className="sr-only">Select</span>
              </th>
              <th className="w-14 px-2 py-3 font-medium">Rank</th>
              <th className="px-3 py-3 font-medium">Person</th>
              <th className="px-3 py-3 font-medium">Startup</th>
              <th className="hidden px-3 py-3 font-medium 2xl:table-cell">University</th>
              <th className="px-3 py-3 font-medium">Why you match</th>
              <th className="px-3 py-3 pr-5 font-medium">Email</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {people.map((person) => {
              const isSelected = selectedIds.includes(person.id)
              return (
                <tr
                  key={person.id}
                  onClick={() => onOpen(person.id)}
                  onMouseEnter={() => preloadApiData(`/people/${person.id}`)}
                  className={`cursor-pointer transition-colors hover:bg-muted/50 ${isSelected ? 'bg-accent/50' : ''}`}
                >
                  <td className="px-4 py-3" onClick={(event) => event.stopPropagation()}>
                    <input
                      type="checkbox"
                      checked={isSelected}
                      onChange={() => onToggleSelected(person.id)}
                      aria-label={`Select ${person.full_name}`}
                      className="size-4 cursor-pointer accent-primary"
                    />
                  </td>
                  <td className="px-2 py-3 text-muted-foreground tabular-nums">{person.rank}</td>
                  <td className="max-w-56 px-3 py-3">
                    <div className="flex items-center gap-3">
                      <PersonPhoto name={person.full_name} src={person.avatar_url} size="small" />
                      <div className="min-w-0">
                        <p className="truncate font-medium text-primary">{person.full_name}</p>
                        <p className="truncate text-xs text-muted-foreground">
                          {person.title ?? 'Founder'}
                          {person.stage && (
                            <span className="ml-1.5 rounded bg-muted px-1.5 py-0.5 text-foreground">
                              {STAGE_LABELS[person.stage]}
                            </span>
                          )}
                        </p>
                      </div>
                    </div>
                  </td>
                  <td className="max-w-48 px-3 py-3">
                    <div className="flex items-center gap-2">
                      <StartupLogo name={person.startup_name} src={person.logo_url} />
                      <div className="min-w-0">
                        <p className="truncate">{person.startup_name}</p>
                        <p className="truncate text-xs text-muted-foreground">{startupBacking(person)}</p>
                      </div>
                    </div>
                  </td>
                  <td className="hidden max-w-48 truncate px-3 py-3 text-muted-foreground 2xl:table-cell">
                    {person.university ? shortSchoolName(person.university) : '–'}
                  </td>
                  <td className="px-3 py-3">
                    <ReasonChips person={person} />
                  </td>
                  <td className="px-3 py-3 pr-5">
                    <EmailBadge confidence={person.email_confidence} labelLength="short" />
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    )
  }

  return (
    <ul className="flex flex-col gap-2">
      {people.map((person) => (
        <li key={person.id} className="flex gap-3 rounded-2xl border bg-card p-3">
          <input
            type="checkbox"
            checked={selectedIds.includes(person.id)}
            onChange={() => onToggleSelected(person.id)}
            aria-label={`Select ${person.full_name}`}
            className="mt-3 size-4 shrink-0 accent-primary"
          />
          <button type="button" onClick={() => onOpen(person.id)} className="flex min-w-0 flex-1 flex-col gap-2 text-left">
            <div className="flex items-center gap-3">
              <PersonPhoto name={person.full_name} src={person.avatar_url} size="small" />
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium">
                  <span className="mr-1.5 text-muted-foreground tabular-nums">{person.rank}.</span>
                  {person.full_name}
                </p>
                <p className="truncate text-xs text-muted-foreground">
                  {person.title ?? 'Founder'} at {person.startup_name}
                </p>
              </div>
            </div>
            <ReasonChips person={person} />
          </button>
        </li>
      ))}
    </ul>
  )
}

function ReasonChips({ person }: { person: RankedPerson }) {
  const shown = person.reasons.slice(0, REASONS_SHOWN_IN_TABLE)
  const hiddenCount = person.reasons.length - shown.length
  if (person.reasons.length === 0) return <span className="text-xs text-muted-foreground">Same startup world</span>
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {shown.map((reason) => (
        <ReasonChip key={`${reason.kind}-${reason.label}`} reason={reason} />
      ))}
      {hiddenCount > 0 && <span className="text-xs text-muted-foreground">+{hiddenCount}</span>}
    </div>
  )
}

function SelectionBar({
  selectedCount,
  isDrafting,
  onClear,
  onDraft,
}: {
  selectedCount: number
  isDrafting: boolean
  onClear: () => void
  onDraft: () => void
}) {
  return (
    <AnimatePresence>
      {selectedCount > 0 && (
        <motion.div
          initial={{ y: 80, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          exit={{ y: 80, opacity: 0 }}
          transition={{ type: 'spring', damping: 26, stiffness: 300 }}
          className="fixed inset-x-4 bottom-4 z-30 mx-auto flex max-w-lg items-center justify-between gap-3 rounded-[1.375rem] border bg-card p-2 pl-4 shadow-xl lg:left-72"
        >
          <span className="text-sm">
            <span className="font-medium">{selectedCount}</span> selected
            {selectedCount === MAX_DRAFTS_AT_ONCE && <span className="text-muted-foreground"> (the most at once)</span>}
          </span>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={onClear}
              aria-label="Clear selection"
              className="grid size-10 place-items-center rounded-xl text-muted-foreground hover:bg-muted"
            >
              <X className="size-4" />
            </button>
            <button type="button" onClick={onDraft} disabled={isDrafting} className={appPrimaryButton}>
              <Sparkles />
              Draft {selectedCount} {selectedCount === 1 ? 'email' : 'emails'}
            </button>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}

function DossierView({
  people,
  openPersonId,
  onOpen,
  onDraft,
  isDrafting,
}: {
  people: RankedPerson[] | null
  openPersonId: number
  onOpen: (personId: number) => void
  onDraft: (personId: number) => void
  isDrafting: boolean
}) {
  const [, setSearchParams] = useSearchParams()
  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,22rem)_minmax(0,1fr)]">
      <ul
        data-lenis-prevent
        className="hidden max-h-[calc(100svh-7.5rem)] flex-col self-start overflow-y-auto rounded-2xl border bg-card lg:sticky lg:top-24 lg:flex"
      >
        {!people && (
          <li className="p-3">
            <LoadingRows count={8} />
          </li>
        )}
        {people?.map((person) => (
          <li key={person.id}>
            <button
              type="button"
              onClick={() => onOpen(person.id)}
              onMouseEnter={() => preloadApiData(`/people/${person.id}`)}
              aria-current={person.id === openPersonId}
              className={`flex w-full items-center gap-3 border-b px-4 py-3 text-left transition-colors last:border-b-0 hover:bg-muted/50 ${
                person.id === openPersonId ? 'bg-accent/60' : ''
              }`}
            >
              <span className="w-6 text-xs text-muted-foreground tabular-nums">{person.rank}</span>
              <PersonPhoto name={person.full_name} src={person.avatar_url} size="small" />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium">{person.full_name}</span>
                <span className="block truncate text-xs text-muted-foreground">
                  {person.reasons[0]
                    ? REASON_STYLES[person.reasons[0].kind].describe(
                        person.reasons[0].kind === 'school' ? shortSchoolName(person.reasons[0].label) : person.reasons[0].label,
                      )
                    : person.startup_name}
                </span>
              </span>
            </button>
          </li>
        ))}
      </ul>
      <div className="flex min-w-0 flex-col gap-3">
        <button
          type="button"
          onClick={() => setSearchParams({ view: 'table' })}
          className="flex w-fit items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground lg:hidden"
        >
          <ArrowLeft className="size-4" />
          All people
        </button>
        <DossierPanel personId={openPersonId} onDraft={onDraft} isDrafting={isDrafting} />
      </div>
    </div>
  )
}

const yearsOf = (fact: FounderFact) =>
  fact.start_year ? `${fact.start_year} – ${fact.end_year ?? 'now'}` : fact.end_year ? `${fact.end_year}` : ''

function DossierPanel({
  personId,
  onDraft,
  isDrafting,
}: {
  personId: number
  onDraft: (personId: number) => void
  isDrafting: boolean
}) {
  const { data: dossier, loadError, reload } = useApiData<PersonDossier>(`/people/${personId}`)
  if (loadError) return <ErrorBanner message={loadError} onRetry={reload} />
  if (!dossier) return <LoadingRows count={4} />

  const evidenceFor = (kind: string, label: string) =>
    ({
      school: dossier.educations,
      employer: dossier.experiences,
      skill: dossier.skills,
    })[kind]?.find((fact) => fact.name === label)

  return (
    <motion.article
      key={dossier.id}
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.25 }}
      className="flex flex-col gap-4"
    >
      <section className="rounded-2xl border bg-card p-5 sm:p-6">
        <div className="flex flex-col gap-5 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex items-center gap-4">
            <PersonPhoto name={dossier.full_name} src={dossier.avatar_url} size="large" />
            <div className="min-w-0">
              <h2 className="font-heading text-3xl tracking-tight">{dossier.full_name}</h2>
              <p className="text-muted-foreground">
                {dossier.title ?? 'Founder'} at {dossier.startup.name}
              </p>
              <div className="mt-2 flex flex-wrap items-center gap-2 text-sm">
                {dossier.rank && (
                  <span className="rounded-full bg-muted px-2 py-0.5 text-xs font-medium">Rank {dossier.rank}</span>
                )}
                <EmailBadge confidence={dossier.email_confidence} />
                {dossier.linkedin_url && (
                  <a
                    href={dossier.linkedin_url}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-xs text-primary hover:underline"
                  >
                    LinkedIn <ExternalLink className="size-3" />
                  </a>
                )}
              </div>
            </div>
          </div>
          <DossierAction dossier={dossier} onDraft={() => onDraft(dossier.id)} isDrafting={isDrafting} />
        </div>
      </section>

      {dossier.reasons && dossier.reasons.length > 0 && (
        <section className="rounded-2xl border border-primary/25 bg-accent/40 p-5 sm:p-6">
          <h3 className="font-medium">What you have in common</h3>
          <ul className="mt-3 flex flex-col gap-3">
            {dossier.reasons.map((reason) => {
              const { icon: Icon, describe } = REASON_STYLES[reason.kind]
              const evidence = evidenceFor(reason.kind, reason.label)
              return (
                <li key={`${reason.kind}-${reason.label}`} className="flex gap-3">
                  <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-card text-primary">
                    <Icon className="size-4" />
                  </span>
                  {/* Padding puts the first line of text level with the middle of the 32px icon box. */}
                  <div className="min-w-0 pt-1.5 text-sm">
                    <p className="font-medium">{describe(reason.label)}</p>
                    {evidence && (
                      <p className="mt-0.5 text-muted-foreground">
                        “{evidence.evidence}”
                        {evidence.source_url && (
                          <a
                            href={evidence.source_url}
                            target="_blank"
                            rel="noreferrer"
                            className="ml-1 text-primary hover:underline"
                          >
                            source
                          </a>
                        )}
                      </p>
                    )}
                  </div>
                </li>
              )
            })}
          </ul>
        </section>
      )}

      <StartupCard startup={dossier.startup} />

      <div className="grid gap-4 xl:grid-cols-2">
        <FactTimeline title="Experience" facts={dossier.experiences} detailOf={(fact) => fact.title} />
        <FactTimeline
          title="Education"
          facts={dossier.educations}
          detailOf={(fact) => [fact.degree, fact.field].filter(Boolean).join(', ')}
        />
      </div>

      {dossier.skills.length > 0 && (
        <section className="rounded-2xl border bg-card p-5 sm:p-6">
          <h3 className="font-medium">Skills</h3>
          <div className="mt-3 flex flex-wrap gap-2">
            {dossier.skills.map((skill) => (
              <span key={skill.name} title={skill.evidence} className="rounded-full bg-muted px-3 py-1 text-sm">
                {skill.name}
              </span>
            ))}
          </div>
        </section>
      )}

      {dossier.bio && (
        <section className="rounded-2xl border bg-card p-5 sm:p-6">
          <h3 className="font-medium">From their profile</h3>
          <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{dossier.bio}</p>
        </section>
      )}
    </motion.article>
  )
}

function DossierAction({ dossier, onDraft, isDrafting }: { dossier: PersonDossier; onDraft: () => void; isDrafting: boolean }) {
  if (dossier.stage === 'drafted') {
    return (
      <Link to="/messages" className={appPrimaryButton}>
        <Mail />
        Open draft
      </Link>
    )
  }
  if (dossier.stage) {
    return (
      <Link to="/tracker" className={appSecondaryButton}>
        {STAGE_LABELS[dossier.stage]} · see Tracker
      </Link>
    )
  }
  return (
    <button type="button" onClick={onDraft} disabled={isDrafting} className={appPrimaryButton}>
      {isDrafting ? <Loader2 className="animate-spin" /> : <Sparkles />}
      {isDrafting ? 'Writing…' : 'Draft email'}
    </button>
  )
}

function StartupCard({ startup }: { startup: PersonDossier['startup'] }) {
  return (
    <section className="rounded-2xl border bg-card p-5 sm:p-6">
      <div className="flex items-start gap-4">
        <StartupLogo name={startup.name} src={startup.logo_url} className="size-12" />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="font-medium">{startup.name}</h3>
            {startupBacking(startup) && (
              <span
                title={startup.origin === 'funded' && startup.funding_date ? `Announced ${startup.funding_date}` : undefined}
                className={`rounded-full px-2 py-0.5 text-xs font-medium ${
                  startup.origin === 'funded' ? 'bg-accent text-accent-foreground' : 'bg-[#fb651e]/10 text-[#c2410c]'
                }`}
              >
                {startupBacking(startup)}
              </span>
            )}
            {startup.is_hiring && (
              <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-700">
                Hiring
              </span>
            )}
          </div>
          {startup.one_liner && <p className="mt-1 text-sm">{startup.one_liner}</p>}
          <p className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
            {startup.location && <span>{startup.location}</span>}
            {startup.team_size ? <span>{startup.team_size} people</span> : null}
            {startup.industry && <span>{startup.industry}</span>}
          </p>
          <div className="mt-3 flex flex-wrap gap-3 text-sm">
            {startup.website && (
              <a
                href={startup.website}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 text-primary hover:underline"
              >
                <Building2 className="size-3.5" /> Website
              </a>
            )}
            {startup.yc_url && (
              <a
                href={startup.yc_url}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 text-primary hover:underline"
              >
                <ExternalLink className="size-3.5" /> YC page
              </a>
            )}
            {startup.funding_source_url && (
              <a
                href={startup.funding_source_url}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 text-primary hover:underline"
              >
                <ExternalLink className="size-3.5" /> Funding news
              </a>
            )}
            {startup.careers_url && (
              <a
                href={startup.careers_url}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 text-primary hover:underline"
              >
                <ExternalLink className="size-3.5" /> Careers
              </a>
            )}
          </div>
        </div>
      </div>
    </section>
  )
}

function FactTimeline({
  title,
  facts,
  detailOf,
}: {
  title: string
  facts: FounderFact[]
  detailOf: (fact: FounderFact) => string | null | undefined
}) {
  return (
    <section className="rounded-2xl border bg-card p-5 sm:p-6">
      <h3 className="font-medium">{title}</h3>
      {facts.length === 0 ? (
        <p className="mt-2 text-sm text-muted-foreground">Nothing found in their public profile.</p>
      ) : (
        <ol className="mt-3 flex flex-col">
          {facts.map((fact, index) => (
            <li key={`${fact.name}-${index}`} className="relative flex gap-3 pb-4 last:pb-0">
              {index < facts.length - 1 && <span className="absolute top-3 left-[5px] h-full w-px bg-border" />}
              <span className="relative mt-1.5 size-[11px] shrink-0 rounded-full border-2 border-primary bg-card" />
              <div className="min-w-0 text-sm">
                <p className="font-medium">{fact.name}</p>
                {(detailOf(fact) || yearsOf(fact)) && (
                  <p className="text-muted-foreground">{[detailOf(fact), yearsOf(fact)].filter(Boolean).join(' · ')}</p>
                )}
              </div>
            </li>
          ))}
        </ol>
      )}
    </section>
  )
}
