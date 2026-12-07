import { useEffect, useRef, useState, type Dispatch, type DragEvent, type FormEvent, type KeyboardEvent, type ReactNode, type SetStateAction } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { useLenis } from 'lenis/react'
import { ArrowLeft, ArrowRight, Check, FileText, LoaderCircle, Plus, UploadCloud, X } from 'lucide-react'
import { Link, useNavigate } from 'react-router'

import { inkPillButton, textFieldClass, Wordmark } from '@/components/brand'
import { forgetSavedAnswers } from '@/hooks/use-api-data'
import { useProfile, type FactKind, type Profile, type ProfileFact } from '@/hooks/use-profile'
import { fetchFromApi } from '@/lib/api'
import { useAuthSession, useSignOut } from '@/lib/auth-session'

const ONBOARDING_STEPS = ['Your resume', 'What we read', 'A few questions'] as const
const PAGE_AFTER_ONBOARDING = '/people'
const MAX_RESUME_MEGABYTES = 5

type FactListKey = keyof Profile['facts']
const FACT_GROUPS: { kind: FactKind; title: string; listKey: FactListKey; addPlaceholder: string }[] = [
  { kind: 'education', title: 'Schools', listKey: 'educations', addPlaceholder: 'Add a school, e.g. IIT Delhi' },
  { kind: 'experience', title: 'Jobs', listKey: 'experiences', addPlaceholder: 'Add a company, e.g. Flipkart' },
  { kind: 'skill', title: 'Skills', listKey: 'skills', addPlaceholder: 'Add a skill, e.g. Python' },
]

// The ranking knows these role names only, so roles are picked, not typed.
const ROLE_OPTIONS = [
  { value: 'engineering', label: 'Engineering' },
  { value: 'data', label: 'Data' },
  { value: 'product', label: 'Product' },
  { value: 'design', label: 'Design' },
  { value: 'business', label: 'Business' },
  { value: 'growth', label: 'Growth' },
]
// The most common startup tags in our data. Picking one of these gives the best chance of a match.
const POPULAR_INTERESTS = ['Fintech', 'AI', 'SaaS', 'B2B', 'Education', 'Healthcare', 'Consumer', 'Marketplace', 'Payments', 'E-commerce', 'Insurance', 'Crypto / Web3', 'Recruiting', 'Productivity']
// Startup hubs first: they show before anything is typed.
const KNOWN_CITIES = [
  'Bengaluru', 'Delhi', 'New Delhi', 'Gurugram', 'Mumbai', 'Hyderabad', 'Pune', 'Noida', 'Chennai', 'Kolkata',
  'Ahmedabad', 'Jaipur', 'Chandigarh', 'Kochi', 'Indore', 'Lucknow', 'Bhopal', 'Coimbatore', 'Thiruvananthapuram',
  'Nagpur', 'Surat', 'Vadodara', 'Patna', 'Bhubaneswar', 'Guwahati', 'Dehradun', 'Mysuru', 'Visakhapatnam',
  'Kanpur', 'Ranchi', 'Goa', 'Vijayawada', 'Mangaluru', 'Nashik', 'Raipur', 'Ludhiana', 'Agra', 'Varanasi',
  'Prayagraj', 'Jodhpur', 'Udaipur', 'Srinagar', 'Jammu', 'Amritsar', 'Madurai', 'Tiruchirappalli', 'Hubballi',
  'Belagavi', 'Ghaziabad', 'Faridabad', 'Navi Mumbai', 'Thane', 'Gandhinagar', 'Rajkot', 'Mohali', 'Panchkula',
  'Shimla', 'Jalandhar', 'Kozhikode', 'Thrissur', 'Vellore', 'Salem', 'Tirupati', 'Warangal', 'Guntur', 'Nellore',
  'Aurangabad', 'Kolhapur', 'Solapur', 'Jabalpur', 'Gwalior', 'Ujjain', 'Meerut', 'Aligarh', 'Bareilly',
  'Gorakhpur', 'Dhanbad', 'Jamshedpur', 'Cuttack', 'Siliguri', 'Shillong', 'Imphal', 'Puducherry', 'Manipal',
  'Kharagpur', 'Roorkee', 'Ajmer', 'Bikaner', 'Kota', 'Jhansi', 'Bhilai', 'Durgapur', 'Asansol', 'Hisar',
  'San Francisco', 'New York', 'Seattle', 'Austin', 'Toronto', 'London', 'Berlin', 'Singapore', 'Dubai',
  'Abu Dhabi', 'Sydney',
]
// Older or other names people type, so "Bangalore" finds Bengaluru and "Delhi" also finds New Delhi.
const OTHER_CITY_NAMES: Record<string, string[]> = {
  Bengaluru: ['bangalore'],
  Mumbai: ['bombay'],
  Gurugram: ['gurgaon'],
  Chennai: ['madras'],
  Kolkata: ['calcutta'],
  Kochi: ['cochin'],
  Mysuru: ['mysore'],
  Thiruvananthapuram: ['trivandrum'],
  Vadodara: ['baroda'],
  Prayagraj: ['allahabad'],
  Puducherry: ['pondicherry'],
  Mangaluru: ['mangalore'],
  Delhi: ['ncr'],
}
const cityNames = (city: string) => [city.toLowerCase(), ...(OTHER_CITY_NAMES[city] ?? [])]
const CITIES_SHOWN = 6

const secondaryButtonClass =
  'inline-flex min-h-12 items-center justify-center gap-2 rounded-full border border-ink/10 bg-white px-6 text-sm font-medium shadow-xs transition hover:bg-mist active:scale-[0.96]'

export default function OnboardingPage() {
  const { profile, setProfile, loadError } = useProfile()
  const [stepIndex, setStepIndex] = useState(0)
  const lenis = useLenis()
  const signOut = useSignOut()

  // A new step starts at the top, even if the button was at the bottom of a long page.
  function goToStep(newStepIndex: number) {
    setStepIndex(newStepIndex)
    lenis?.scrollTo(0, { immediate: true })
  }

  return (
    <div className="min-h-svh bg-linear-to-b from-white to-mist text-ink">
      <header className="mx-auto flex w-full max-w-3xl items-center justify-between px-5 pt-6 sm:px-8 sm:pt-8">
        <Wordmark className="text-3xl" />
        <div className="flex items-center gap-4 text-sm text-ink/60">
          <p>
            Step <span className="font-medium text-ink">{stepIndex + 1}</span> of {ONBOARDING_STEPS.length}
          </p>
          <span className="h-4 w-px bg-ink/15" />
          {/* People who came from Settings to edit their profile can leave without going through every step. */}
          {profile?.onboarded_at ? (
            <Link to={PAGE_AFTER_ONBOARDING} className="transition hover:text-ink">
              Back to app
            </Link>
          ) : (
            <button type="button" onClick={signOut} className="transition hover:text-ink">
              Sign out
            </button>
          )}
        </div>
      </header>

      <main className="mx-auto w-full max-w-3xl px-5 pt-8 pb-16 sm:px-8 sm:pt-12">
        <StepProgress currentStepIndex={stepIndex} />

        {loadError && (
          <div className="mt-10">
            <ErrorNote message={`We could not load your profile. ${loadError}`} />
            <button type="button" onClick={() => location.reload()} className={`${secondaryButtonClass} mt-4`}>
              Try again
            </button>
          </div>
        )}
        {!profile && !loadError && <LoaderCircle className="mx-auto mt-24 size-6 animate-spin text-ink/40" />}

        {profile && (
          <AnimatePresence mode="wait">
            <motion.section
              key={stepIndex}
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -12 }}
              transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
              className="mt-10 sm:mt-14"
            >
              {stepIndex === 0 && (
                <ResumeStep profile={profile} onProfileChange={setProfile} onContinue={() => goToStep(1)} />
              )}
              {stepIndex === 1 && (
                <FactsStep
                  profile={profile}
                  onProfileChange={setProfile}
                  onBack={() => goToStep(0)}
                  onContinue={() => goToStep(2)}
                />
              )}
              {stepIndex === 2 && <QuestionsStep profile={profile} onProfileChange={setProfile} onBack={() => goToStep(1)} />}
            </motion.section>
          </AnimatePresence>
        )}
      </main>
    </div>
  )
}

function StepProgress({ currentStepIndex }: { currentStepIndex: number }) {
  return (
    <ol className="grid grid-cols-3 gap-2 sm:gap-4">
      {ONBOARDING_STEPS.map((stepName, index) => (
        <li key={stepName} className="flex flex-col gap-2">
          <span className={`h-1 rounded-full transition-colors duration-500 ${index <= currentStepIndex ? 'bg-sky' : 'bg-ink/10'}`} />
          <span className={`text-xs sm:text-sm ${index === currentStepIndex ? 'font-medium text-ink' : 'text-ink/50'}`}>
            {stepName}
          </span>
        </li>
      ))}
    </ol>
  )
}

function StepHeading({ title, subtitle }: { title: string; subtitle: string }) {
  return (
    <div>
      <h1 className="font-heading text-4xl tracking-tight text-balance sm:text-5xl">{title}</h1>
      <p className="mt-3 max-w-xl text-ink/65">{subtitle}</p>
    </div>
  )
}

function ErrorNote({ message }: { message: string }) {
  return (
    <p role="alert" className="mt-6 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700 ring-1 ring-red-100">
      {message}
    </p>
  )
}

function StepButtons({ onBack, children }: { onBack: () => void; children: ReactNode }) {
  return (
    <div className="mt-8 flex items-center justify-between gap-3">
      <button type="button" onClick={onBack} className={secondaryButtonClass}>
        <ArrowLeft className="size-4" />
        Back
      </button>
      {children}
    </div>
  )
}

// Shown one after another while the resume is read, so the wait feels like progress.
const READING_MESSAGES = ['Reading your resume…', 'Finding your schools…', 'Finding where you have worked…', 'Finding your skills…']
const READING_MESSAGE_MS = 3000

function ResumeStep({
  profile,
  onProfileChange,
  onContinue,
}: {
  profile: Profile
  onProfileChange: (profile: Profile) => void
  onContinue: () => void
}) {
  const [resumeBeingRead, setResumeBeingRead] = useState<File | null>(null)
  const [readingMessageIndex, setReadingMessageIndex] = useState(0)
  const [isDraggingFile, setIsDraggingFile] = useState(false)
  const [uploadError, setUploadError] = useState('')

  useEffect(() => {
    if (!resumeBeingRead) return
    const messageTimer = setInterval(
      () => setReadingMessageIndex((index) => Math.min(index + 1, READING_MESSAGES.length - 1)),
      READING_MESSAGE_MS,
    )
    return () => clearInterval(messageTimer)
  }, [resumeBeingRead])

  async function uploadResume(resumeFile: File | undefined) {
    if (!resumeFile) return
    const isPdf = resumeFile.type === 'application/pdf' || resumeFile.name.toLowerCase().endsWith('.pdf')
    if (!isPdf) return setUploadError('Please choose a PDF. You can save your resume as a PDF from Word or Google Docs.')
    if (resumeFile.size > MAX_RESUME_MEGABYTES * 1024 * 1024)
      return setUploadError(`This file is bigger than ${MAX_RESUME_MEGABYTES} MB. Please choose a smaller PDF.`)

    setUploadError('')
    setReadingMessageIndex(0)
    setResumeBeingRead(resumeFile)
    const formData = new FormData()
    formData.append('resume', resumeFile)
    try {
      onProfileChange(await fetchFromApi<Profile>('/profile/resume', { method: 'POST', body: formData }))
      forgetSavedAnswers('/people', '/dashboard')
      onContinue()
    } catch (error) {
      setUploadError((error as Error).message)
      setResumeBeingRead(null)
    }
  }

  function dropResume(event: DragEvent) {
    event.preventDefault()
    setIsDraggingFile(false)
    uploadResume(event.dataTransfer.files[0])
  }

  return (
    <>
      <StepHeading
        title="Start with your resume"
        subtitle="We read your schools, jobs and skills, and look for founders who share them. Your resume stays private."
      />

      <label
        onDragOver={(event) => {
          event.preventDefault()
          setIsDraggingFile(true)
        }}
        onDragLeave={(event) => {
          // Moving over the text inside the box also fires this; only leaving the box counts.
          if (!event.currentTarget.contains(event.relatedTarget as Node)) setIsDraggingFile(false)
        }}
        onDrop={dropResume}
        className={`mt-8 flex min-h-64 cursor-pointer flex-col items-center justify-center gap-4 rounded-3xl border-2 border-dashed bg-white/70 px-6 py-10 text-center transition focus-within:border-sky focus-within:ring-4 focus-within:ring-sky/15 ${
          isDraggingFile ? 'border-sky bg-sky/5' : 'border-ink/15 hover:border-sky/60'
        } ${resumeBeingRead ? 'pointer-events-none' : ''}`}
      >
        <input
          type="file"
          accept="application/pdf,.pdf"
          className="sr-only"
          disabled={Boolean(resumeBeingRead)}
          onChange={(event) => {
            uploadResume(event.target.files?.[0])
            // Lets the same file be chosen again after an error.
            event.target.value = ''
          }}
        />
        <span className="grid size-14 place-items-center rounded-2xl bg-sky/10 text-sky">
          {resumeBeingRead ? <LoaderCircle className="size-7 animate-spin" /> : <UploadCloud className="size-7" />}
        </span>
        {resumeBeingRead ? (
          <div aria-live="polite">
            <p className="font-medium">{READING_MESSAGES[readingMessageIndex]}</p>
            <p className="mt-1 text-sm text-ink/60">
              {resumeBeingRead.name} · this takes about 15 seconds
            </p>
          </div>
        ) : (
          <div>
            <p className="font-medium">Drop your resume here, or click to choose it</p>
            <p className="mt-1 text-sm text-ink/60">PDF, up to {MAX_RESUME_MEGABYTES} MB</p>
          </div>
        )}
      </label>

      {uploadError && <ErrorNote message={uploadError} />}

      <div className="mt-8 flex flex-col-reverse items-stretch gap-4 sm:flex-row sm:items-center sm:justify-between">
        <button
          type="button"
          onClick={onContinue}
          disabled={Boolean(resumeBeingRead)}
          className="text-sm font-medium text-sky-deep underline-offset-4 hover:underline disabled:opacity-40"
        >
          No resume to hand? Add your details yourself
        </button>
        {profile.has_resume && (
          <button type="button" onClick={onContinue} disabled={Boolean(resumeBeingRead)} className={inkPillButton}>
            Keep the resume I gave before
            <ArrowRight className="size-4" />
          </button>
        )}
      </div>
    </>
  )
}

// A fact we have shown but the server has not saved yet. It has a temporary id until then.
type ShownFact = ProfileFact & { isSaving?: boolean }

function FactsStep({
  profile,
  onProfileChange,
  onBack,
  onContinue,
}: {
  profile: Profile
  onProfileChange: Dispatch<SetStateAction<Profile | null>>
  onBack: () => void
  onContinue: () => void
}) {
  const [changeError, setChangeError] = useState('')
  // Each change re-ranks every founder on the server, which takes a moment. So the screen changes straight
  // away, and the changes go to the server one after another: then the answer to the last one holds them all.
  const changeQueue = useRef(Promise.resolve())
  const changesWaiting = useRef(0)
  const hasNoFacts = FACT_GROUPS.every((group) => profile.facts[group.listKey].length === 0)

  function sendChange(listKey: FactListKey, changeList: (facts: ShownFact[]) => ShownFact[], request: () => Promise<Profile>) {
    // Starts from the newest list, so two quick clicks both count.
    onProfileChange((current) => current && { ...current, facts: { ...current.facts, [listKey]: changeList(current.facts[listKey]) } })
    setChangeError('')
    changesWaiting.current += 1
    changeQueue.current = changeQueue.current.then(async () => {
      const serverProfile = await request().catch((error: Error) => {
        setChangeError(`${error.message} We put your list back as it was saved.`)
        return fetchFromApi<Profile>('/profile').catch(() => null)
      })
      changesWaiting.current -= 1
      if (changesWaiting.current === 0 && serverProfile) {
        onProfileChange(serverProfile)
        forgetSavedAnswers('/people', '/dashboard')
      }
    })
  }

  function removeFact(group: (typeof FACT_GROUPS)[number], removedFact: ShownFact) {
    sendChange(group.listKey, (facts) => facts.filter((fact) => fact.id !== removedFact.id), () =>
      fetchFromApi<Profile>(`/profile/facts/${group.kind}/${removedFact.id}`, { method: 'DELETE' }),
    )
  }

  function addFact(group: (typeof FACT_GROUPS)[number], name: string) {
    const isAlreadyListed = profile.facts[group.listKey].some((fact) => fact.name.toLowerCase() === name.toLowerCase())
    if (isAlreadyListed) return
    const newFact: ShownFact = { id: -Date.now(), name, origin: 'answer', evidence: 'Added by you', isSaving: true }
    sendChange(group.listKey, (facts) => [...facts, newFact], () =>
      fetchFromApi<Profile>('/profile/facts', { method: 'POST', body: { kind: group.kind, name } }),
    )
  }

  return (
    <>
      <StepHeading
        title="Here's what we read"
        subtitle="We only match you on what is listed here. Remove anything that is wrong and add what we missed."
      />
      {hasNoFacts && (
        <p className="mt-6 rounded-xl bg-sky/8 px-4 py-3 text-sm text-ink/75 ring-1 ring-sky/15">
          {profile.has_resume
            ? 'We could not find schools, jobs or skills in your resume. Add a few below so we can match you.'
            : 'Add the schools you went to, the places you worked and your main skills. A few of each is enough.'}
        </p>
      )}
      {changeError && <ErrorNote message={changeError} />}

      <div className="mt-8 flex flex-col gap-5">
        {FACT_GROUPS.map((group) => (
          <section key={group.kind} className="rounded-3xl border border-ink/8 bg-white p-5 shadow-xs sm:p-6">
            <h2 className="text-lg font-semibold tracking-tight">{group.title}</h2>
            <FactList facts={profile.facts[group.listKey]} kind={group.kind} onRemove={(fact) => removeFact(group, fact)} />
            <FactAdder
              kind={group.kind}
              placeholder={group.addPlaceholder}
              listedNames={profile.facts[group.listKey].map((fact) => fact.name)}
              onAdd={(name) => addFact(group, name)}
            />
          </section>
        ))}
      </div>

      <StepButtons onBack={onBack}>
        <button type="button" onClick={onContinue} className={inkPillButton}>
          Looks right
          <ArrowRight className="size-4" />
        </button>
      </StepButtons>
    </>
  )
}

function describeFact(fact: ProfileFact) {
  const detail = [fact.title, fact.degree, fact.field].filter(Boolean).join(', ')
  const years = fact.start_year ? `${fact.start_year} – ${fact.end_year ?? 'now'}` : ''
  return [detail, years].filter(Boolean).join(' · ')
}

// Keyed by what the fact says, not its id, so a just-added fact does not flicker when the server's saved copy replaces it.
const factKey = (fact: ProfileFact) => [fact.name, fact.title, fact.degree, fact.start_year].join('|')

function FactList({ facts, kind, onRemove }: { facts: ShownFact[]; kind: FactKind; onRemove: (fact: ShownFact) => void }) {
  if (facts.length === 0) return <p className="mt-3 text-sm text-ink/50">Nothing yet.</p>

  if (kind === 'skill') {
    return (
      <ul className="mt-4 flex flex-wrap gap-2">
        <AnimatePresence initial={false}>
          {facts.map((fact) => (
            <motion.li
              key={factKey(fact)}
              layout
              initial={{ opacity: 0, scale: 0.9 }}
              animate={{ opacity: fact.isSaving ? 0.6 : 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.9 }}
              transition={{ duration: 0.18 }}
              title={fact.evidence}
              className="flex items-center gap-1 rounded-full bg-mist py-1 pr-1 pl-3 text-sm"
            >
              {fact.name}
              <RemoveFactButton fact={fact} onClick={() => onRemove(fact)} />
            </motion.li>
          ))}
        </AnimatePresence>
      </ul>
    )
  }

  return (
    <ul className="mt-3">
      <AnimatePresence initial={false}>
        {facts.map((fact) => (
          <motion.li
            key={factKey(fact)}
            layout
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: fact.isSaving ? 0.6 : 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            transition={{ duration: 0.2 }}
            className="overflow-hidden border-b border-ink/8 last:border-b-0"
          >
            <div className="flex items-start justify-between gap-3 py-3">
              <div className="min-w-0">
                <p className="font-medium">{fact.name}</p>
                {describeFact(fact) && <p className="text-sm text-ink/65">{describeFact(fact)}</p>}
                <p className="mt-1 flex items-start gap-1.5 text-xs text-ink/50">
                  <FileText className="mt-px size-3.5 shrink-0" />
                  <span className="line-clamp-2">{fact.origin === 'resume' ? `“${fact.evidence}”` : fact.evidence}</span>
                </p>
              </div>
              <RemoveFactButton fact={fact} onClick={() => onRemove(fact)} />
            </div>
          </motion.li>
        ))}
      </AnimatePresence>
    </ul>
  )
}

function RemoveFactButton({ fact, onClick }: { fact: ShownFact; onClick: () => void }) {
  // A fact still being saved has no real id yet, so it cannot be removed for that moment.
  if (fact.isSaving) return <LoaderCircle aria-label="Saving" className="m-2 size-4 shrink-0 animate-spin text-ink/40" />
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={`Remove ${fact.name}`}
      className="grid size-8 shrink-0 place-items-center rounded-full text-ink/45 transition hover:bg-ink/5 hover:text-ink"
    >
      <X className="size-4" />
    </button>
  )
}

const SUGGESTION_DELAY_MS = 200
const MIN_SEARCH_LENGTH = 2

type FoundName = { name: string; contains_search: boolean }

// A text box with a list of names we already know under it, so "IIT Delhi" becomes the same school as in
// the founder data. Pick one with a click, or with the arrow keys and Enter. Enter alone picks the top name only
// when it holds everything typed ("flip" -> Flipkart); otherwise it adds exactly what was typed.
function FactAdder({
  kind,
  placeholder,
  listedNames,
  onAdd,
}: {
  kind: FactKind
  placeholder: string
  listedNames: string[]
  onAdd: (name: string) => void
}) {
  const [typedName, setTypedName] = useState('')
  // The names the server found, and the text they were found for, so we know when an answer is still coming.
  const [foundNames, setFoundNames] = useState<{ searchText: string; names: FoundName[] }>({ searchText: '', names: [] })
  const [isListOpen, setIsListOpen] = useState(false)
  const [movedToIndex, setMovedToIndex] = useState<number | null>(null)
  const listId = `${kind}-suggestions`
  const searchText = typedName.trim()

  useEffect(() => {
    if (searchText.length < MIN_SEARCH_LENGTH) return
    // A slow answer for older text must not replace the answer for what is typed now.
    let isNewestSearch = true
    const suggestionTimer = setTimeout(() => {
      fetchFromApi<FoundName[]>(`/profile/suggestions?kind=${kind}&search=${encodeURIComponent(searchText)}`)
        .then((names) => isNewestSearch && setFoundNames({ searchText, names }))
        .catch(() => isNewestSearch && setFoundNames({ searchText, names: [] }))
    }, SUGGESTION_DELAY_MS)
    return () => {
      isNewestSearch = false
      clearTimeout(suggestionTimer)
    }
  }, [kind, searchText])

  const isListed = (name: string) => listedNames.some((listedName) => listedName.toLowerCase() === name.toLowerCase())
  const isSearching = searchText.length >= MIN_SEARCH_LENGTH && foundNames.searchText !== searchText
  const suggestions =
    searchText.length < MIN_SEARCH_LENGTH || isSearching ? [] : foundNames.names.filter((found) => !isListed(found.name))
  const suggestedNames = suggestions.map((found) => found.name)
  const typedNameIsSuggested = suggestedNames.some((name) => name.toLowerCase() === searchText.toLowerCase())
  const choices =
    searchText && !isSearching && !typedNameIsSuggested && !isListed(searchText) ? [...suggestedNames, searchText] : suggestedNames
  const showList = isListOpen && (choices.length > 0 || isSearching)
  const bestIndex = suggestions[0]?.contains_search ? 0 : choices.length - 1
  const highlightedIndex = movedToIndex ?? bestIndex

  function pickName(name: string) {
    onAdd(name)
    setTypedName('')
    setFoundNames({ searchText: '', names: [] })
    setMovedToIndex(null)
    setIsListOpen(false)
  }

  function moveThroughChoices(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      setIsListOpen(true)
      const step = event.key === 'ArrowDown' ? 1 : -1
      setMovedToIndex((highlightedIndex + step + choices.length) % Math.max(choices.length, 1))
    } else if (event.key === 'Escape') {
      setIsListOpen(false)
    }
  }

  function addHighlightedChoice(event: FormEvent) {
    event.preventDefault()
    // Still looking for matches: the user pressed Enter on purpose, so add what they typed.
    const pickedName = !isSearching && choices.length > 0 ? choices[Math.min(highlightedIndex, choices.length - 1)] : searchText
    if (pickedName && !isListed(pickedName)) pickName(pickedName)
    else setTypedName('')
  }

  return (
    <form onSubmit={addHighlightedChoice} className="relative mt-4 flex gap-2">
      <input
        value={typedName}
        onChange={(event) => {
          setTypedName(event.target.value)
          setIsListOpen(true)
          setMovedToIndex(null)
        }}
        onKeyDown={moveThroughChoices}
        onFocus={() => setIsListOpen(true)}
        onBlur={() => setIsListOpen(false)}
        placeholder={placeholder}
        aria-label={placeholder}
        role="combobox"
        aria-expanded={showList}
        aria-controls={listId}
        aria-autocomplete="list"
        autoComplete="off"
        className={`${textFieldClass} h-11`}
      />
      <button
        type="submit"
        disabled={!searchText}
        aria-label="Add"
        className="grid size-11 shrink-0 place-items-center rounded-xl bg-ink text-white transition hover:bg-ink/85 disabled:opacity-30"
      >
        <Plus className="size-4" />
      </button>

      {showList && (
        <ul
          id={listId}
          role="listbox"
          data-lenis-prevent
          className="absolute inset-x-0 top-full z-20 mt-2 max-h-72 overflow-y-auto rounded-2xl border border-ink/10 bg-white p-1 shadow-xl"
        >
          {isSearching && (
            <li className="flex items-center gap-2 px-3 py-2.5 text-sm text-ink/50">
              <LoaderCircle className="size-4 animate-spin" />
              Looking for matches…
            </li>
          )}
          {choices.map((name, index) => {
            const isTypedText = index === suggestedNames.length
            return (
              <li
                key={`${name}-${index}`}
                role="option"
                aria-selected={index === highlightedIndex}
                // mousedown, not click, so the list does not close (on blur) before the pick happens.
                onMouseDown={(event) => {
                  event.preventDefault()
                  pickName(name)
                }}
                onMouseEnter={() => setMovedToIndex(index)}
                className={`flex cursor-pointer items-center gap-2 rounded-xl px-3 py-2.5 text-sm ${
                  index === highlightedIndex ? 'bg-mist' : ''
                }`}
              >
                {isTypedText ? (
                  <>
                    <Plus className="size-4 shrink-0 text-ink/45" />
                    <span>
                      Add <span className="font-medium">“{name}”</span>
                    </span>
                  </>
                ) : (
                  name
                )}
              </li>
            )
          })}
        </ul>
      )}
    </form>
  )
}

function QuestionsStep({
  profile,
  onProfileChange,
  onBack,
}: {
  profile: Profile
  onProfileChange: Dispatch<SetStateAction<Profile | null>>
  onBack: () => void
}) {
  const { session } = useAuthSession()
  const navigate = useNavigate()
  const [fullName, setFullName] = useState<string>(profile.full_name ?? session?.user.user_metadata.full_name ?? '')
  const [grewUp, setGrewUp] = useState(profile.grew_up ?? '')
  const [livesIn, setLivesIn] = useState(profile.city ?? '')
  const knownRoles = ROLE_OPTIONS.map((role) => role.value)
  const [pickedRoles, setPickedRoles] = useState((profile.target_roles ?? []).filter((role) => knownRoles.includes(role)))
  const [pickedInterests, setPickedInterests] = useState(profile.interests ?? [])
  const [isSaving, setIsSaving] = useState(false)
  const [saveError, setSaveError] = useState('')
  const interestChoices = [...new Set([...POPULAR_INTERESTS, ...pickedInterests])]

  // "ai" picks the AI chip instead of adding a second one.
  function addOwnInterest(typedInterest: string) {
    const interest = interestChoices.find((choice) => choice.toLowerCase() === typedInterest.toLowerCase()) ?? typedInterest
    if (!pickedInterests.includes(interest)) setPickedInterests([...pickedInterests, interest])
  }

  async function finishOnboarding(event: FormEvent) {
    event.preventDefault()
    setSaveError('')
    setIsSaving(true)
    try {
      // The saved profile must say "onboarded" before we leave, or the app would send the user back here.
      const savedProfile = await fetchFromApi<Profile>('/profile', {
        method: 'PUT',
        body: { full_name: fullName.trim(), grew_up: grewUp, city: livesIn, target_roles: pickedRoles, interests: pickedInterests },
      })
      onProfileChange(savedProfile)
      // A new profile re-ranks every founder, so the old People and dashboard copies are out of date.
      forgetSavedAnswers('/people', '/dashboard')
      navigate(PAGE_AFTER_ONBOARDING)
    } catch (error) {
      setSaveError((error as Error).message)
      setIsSaving(false)
    }
  }

  return (
    <form onSubmit={finishOnboarding}>
      <StepHeading
        title="A few questions"
        subtitle="Founders from your city, in roles you want, or building what you care about rank higher. All optional except your name."
      />

      <div className="mt-8 flex flex-col gap-7 rounded-3xl border border-ink/8 bg-white p-5 shadow-xs sm:p-6">
        <label className="flex flex-col gap-1.5 text-sm font-medium">
          Your name
          <input value={fullName} onChange={(event) => setFullName(event.target.value)} required placeholder="Asha Verma" className={textFieldClass} />
        </label>

        <div className="grid gap-7 sm:grid-cols-2 sm:gap-5">
          <CityField id="grew-up" label="Where did you grow up?" value={grewUp} onChange={setGrewUp} placeholder="Jaipur" />
          <CityField id="lives-in" label="Which city do you live in now?" value={livesIn} onChange={setLivesIn} placeholder="Bengaluru" />
        </div>

        <ChipQuestion question="Which roles are you looking for?" hint="Pick any.">
          {ROLE_OPTIONS.map((role) => (
            <ChoiceChip
              key={role.value}
              label={role.label}
              isPicked={pickedRoles.includes(role.value)}
              onToggle={() => setPickedRoles(toggleInList(pickedRoles, role.value))}
            />
          ))}
        </ChipQuestion>

        <ChipQuestion question="What are you interested in?" hint="Pick a few, or add your own.">
          {interestChoices.map((interest) => (
            <ChoiceChip
              key={interest}
              label={interest}
              isPicked={pickedInterests.includes(interest)}
              onToggle={() => setPickedInterests(toggleInList(pickedInterests, interest))}
            />
          ))}
          <OwnInterestInput onAdd={addOwnInterest} />
        </ChipQuestion>
      </div>

      {saveError && <ErrorNote message={saveError} />}

      <StepButtons onBack={onBack}>
        <button type="submit" disabled={isSaving} className={inkPillButton}>
          {isSaving && <LoaderCircle className="size-4 animate-spin" />}
          {isSaving ? 'Ranking founders…' : 'See my people'}
          {!isSaving && <ArrowRight className="size-4" />}
        </button>
      </StepButtons>
    </form>
  )
}

// Suggests cities while typing, but any city can still be typed in full.
function CityField({
  id,
  label,
  value,
  onChange,
  placeholder,
}: {
  id: string
  label: string
  value: string
  onChange: (city: string) => void
  placeholder: string
}) {
  const [isListOpen, setIsListOpen] = useState(false)
  const [highlightedIndex, setHighlightedIndex] = useState(0)
  const searchText = value.trim().toLowerCase()
  const startsWithSearch = (city: string) => cityNames(city).some((name) => name.startsWith(searchText))
  const matchingCities = KNOWN_CITIES.filter((city) => cityNames(city).some((name) => name.includes(searchText)))
    .sort((first, second) => Number(!startsWithSearch(first)) - Number(!startsWithSearch(second)))
    .slice(0, CITIES_SHOWN)
  // Typing "delhi" still offers New Delhi; the list only steps aside once the one city left is picked.
  const isOnlyCityPicked = matchingCities.length === 1 && matchingCities[0].toLowerCase() === searchText
  const showList = isListOpen && matchingCities.length > 0 && !isOnlyCityPicked
  const listId = `${id}-cities`

  function pickCity(city: string) {
    onChange(city)
    setIsListOpen(false)
  }

  function moveThroughCities(event: KeyboardEvent<HTMLInputElement>) {
    if (!showList) return
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      const step = event.key === 'ArrowDown' ? 1 : -1
      setHighlightedIndex((highlightedIndex + step + matchingCities.length) % matchingCities.length)
    } else if (event.key === 'Enter') {
      // Enter picks the city; it must not send the whole form.
      event.preventDefault()
      pickCity(matchingCities[Math.min(highlightedIndex, matchingCities.length - 1)])
    } else if (event.key === 'Escape') {
      setIsListOpen(false)
    }
  }

  return (
    <div className="relative flex flex-col gap-1.5 text-sm font-medium">
      <label htmlFor={id}>{label}</label>
      <input
        id={id}
        value={value}
        onChange={(event) => {
          onChange(event.target.value)
          setIsListOpen(true)
          setHighlightedIndex(0)
        }}
        onFocus={() => setIsListOpen(true)}
        onBlur={() => setIsListOpen(false)}
        onKeyDown={moveThroughCities}
        placeholder={placeholder}
        role="combobox"
        aria-expanded={showList}
        aria-controls={listId}
        aria-autocomplete="list"
        autoComplete="off"
        className={textFieldClass}
      />
      {showList && (
        <ul
          id={listId}
          role="listbox"
          data-lenis-prevent
          className="absolute inset-x-0 top-full z-20 mt-2 max-h-72 overflow-y-auto rounded-2xl border border-ink/10 bg-white p-1 font-normal shadow-xl"
        >
          {matchingCities.map((city, index) => (
            <li
              key={city}
              role="option"
              aria-selected={index === highlightedIndex}
              // mousedown, not click, so the list does not close (on blur) before the pick happens.
              onMouseDown={(event) => {
                event.preventDefault()
                pickCity(city)
              }}
              onMouseEnter={() => setHighlightedIndex(index)}
              className={`cursor-pointer rounded-xl px-3 py-2.5 ${index === highlightedIndex ? 'bg-mist' : ''}`}
            >
              {city}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

const toggleInList = (list: string[], value: string) =>
  list.includes(value) ? list.filter((item) => item !== value) : [...list, value]

function ChipQuestion({ question, hint, children }: { question: string; hint: string; children: ReactNode }) {
  return (
    <fieldset>
      <legend className="text-sm font-medium">
        {question} <span className="font-normal text-ink/50">{hint}</span>
      </legend>
      <div className="mt-3 flex flex-wrap gap-2">{children}</div>
    </fieldset>
  )
}

function ChoiceChip({ label, isPicked, onToggle }: { label: string; isPicked: boolean; onToggle: () => void }) {
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-pressed={isPicked}
      className={`inline-flex h-10 items-center gap-1.5 rounded-full border px-4 text-sm font-normal transition active:scale-[0.96] ${
        isPicked ? 'border-sky bg-sky/10 text-sky-deep' : 'border-ink/10 bg-white text-ink/75 hover:border-ink/25'
      }`}
    >
      {isPicked && <Check className="size-3.5" />}
      {label}
    </button>
  )
}

function OwnInterestInput({ onAdd }: { onAdd: (interest: string) => void }) {
  const [typedInterest, setTypedInterest] = useState('')

  function addOnEnter(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key !== 'Enter') return
    // Enter here adds a chip; it must not send the whole form.
    event.preventDefault()
    if (typedInterest.trim()) onAdd(typedInterest.trim())
    setTypedInterest('')
  }

  return (
    <input
      value={typedInterest}
      onChange={(event) => setTypedInterest(event.target.value)}
      onKeyDown={addOnEnter}
      placeholder="+ Your own, then Enter"
      aria-label="Add your own interest"
      className="h-10 w-48 rounded-full border border-dashed border-ink/20 bg-transparent px-4 text-sm outline-none placeholder:text-ink/45 focus:border-sky"
    />
  )
}
