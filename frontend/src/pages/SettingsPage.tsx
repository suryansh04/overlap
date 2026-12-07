import { useState, type ReactNode } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import {
  Briefcase,
  Check,
  GraduationCap,
  Loader2,
  LogOut,
  Mail,
  Moon,
  Palette,
  PenLine,
  ShieldCheck,
  Sun,
  UserRound,
  Wrench,
  type LucideIcon,
} from 'lucide-react'
import { Link, useNavigate } from 'react-router'

import {
  ErrorBanner,
  LoadingRows,
  PageHeader,
  SegmentedControl,
  appPrimaryButton,
  appSecondaryButton,
  appTextFieldClass,
} from '@/components/app-ui'
import { useShellTheme } from '@/components/app-shell'
import { useProfile, type Profile } from '@/hooks/use-profile'
import { fetchFromApi } from '@/lib/api'
import { useAuthSession } from '@/lib/auth-session'
import { supabase } from '@/lib/supabase'

// What the server writes when a part is left empty (see email_parts in the backend).
const DEFAULT_ASK = 'Would you be open to a 15-minute chat in the next week or two?'
const defaultIntro = (name: string, role: string | null) =>
  `I'm ${name}${role ? `, ${role},` : ','} and I'm looking for my next role at an early-stage startup.`
const MAX_TEMPLATE_CHARS = 1500
const SAVED_NOTE_MS = 2500

// The page is one list of sections; this menu jumps to each, like Linear's and Vercel's settings.
const SECTIONS: { id: string; label: string; icon: LucideIcon }[] = [
  { id: 'profile', label: 'Profile', icon: UserRound },
  { id: 'template', label: 'Email template', icon: PenLine },
  { id: 'sending', label: 'Sending', icon: Mail },
  { id: 'appearance', label: 'Appearance', icon: Palette },
  { id: 'account', label: 'Account', icon: LogOut },
]

// "a Backend Engineer at Razorpay": the latest job with a title, as the server picks it.
function latestRole(profile: Profile) {
  const job = [...profile.facts.experiences]
    .filter((experience) => experience.title)
    .sort(
      (first, second) =>
        (second.end_year ?? 9999) - (first.end_year ?? 9999) || (second.start_year ?? 0) - (first.start_year ?? 0),
    )[0]
  if (!job?.title) return null
  return `${/^[aeiou]/i.test(job.title) ? 'an' : 'a'} ${job.title} at ${job.name}`
}

export default function SettingsPage() {
  const { profile, setProfile, loadError } = useProfile()

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-8 pb-28">
      <PageHeader title="Settings" subtitle="Your profile, the email every draft is built on, and your account." />
      {loadError && <ErrorBanner message={loadError} />}
      {!profile && !loadError && <LoadingRows count={4} />}
      {profile && (
        <div className="grid gap-8 lg:grid-cols-[13rem_minmax(0,1fr)] lg:gap-12">
          <SectionMenu />
          <div className="flex min-w-0 flex-col gap-12">
            <ProfileSection profile={profile} />
            <TemplateSection profile={profile} onSaved={setProfile} />
            <SendingSection />
            <AppearanceSection />
            <AccountSection />
          </div>
        </div>
      )}
    </div>
  )
}

function SectionMenu() {
  return (
    <nav aria-label="Settings sections" className="-mx-4 overflow-x-auto px-4 md:-mx-8 md:px-8 lg:mx-0 lg:overflow-visible lg:px-0">
      <ul className="flex gap-1 lg:sticky lg:top-28 lg:flex-col">
        {SECTIONS.map((section) => (
          <li key={section.id}>
            <a
              href={`#${section.id}`}
              className="flex h-10 items-center gap-2.5 rounded-xl px-3 text-sm whitespace-nowrap text-muted-foreground transition-colors hover:bg-muted hover:text-foreground [&_svg]:size-4"
            >
              <section.icon />
              {section.label}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  )
}

function SettingsSection({
  id,
  title,
  description,
  children,
}: {
  id: string
  title: string
  description: string
  children: ReactNode
}) {
  return (
    <section id={id} className="scroll-mt-28">
      <h2 className="text-lg font-semibold tracking-tight">{title}</h2>
      <p className="mt-1 text-sm text-muted-foreground">{description}</p>
      <div className="mt-4 divide-y rounded-2xl border bg-card">{children}</div>
    </section>
  )
}

function SettingsRow({ label, hint, children }: { label: string; hint?: ReactNode; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-3 p-5 sm:flex-row sm:items-center sm:justify-between sm:gap-8 sm:px-6">
      <div className="min-w-0">
        <p className="text-sm font-medium">{label}</p>
        {hint && <p className="mt-0.5 text-sm text-muted-foreground">{hint}</p>}
      </div>
      <div className="flex shrink-0 flex-wrap items-center gap-2 sm:justify-end">{children}</div>
    </div>
  )
}

function ProfileSection({ profile }: { profile: Profile }) {
  const { session } = useAuthSession()
  const photoUrl: string | undefined = session?.user.user_metadata.avatar_url
  const name = profile.full_name ?? profile.email
  const factCounts = [
    { icon: GraduationCap, count: profile.facts.educations.length, label: 'schools' },
    { icon: Briefcase, count: profile.facts.experiences.length, label: 'jobs' },
    { icon: Wrench, count: profile.facts.skills.length, label: 'skills' },
  ]

  return (
    <SettingsSection id="profile" title="Profile" description="What we match founders on. A fuller profile means better matches.">
      <div className="flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between sm:px-6">
        <div className="flex min-w-0 items-center gap-4">
          {photoUrl ? (
            <img src={photoUrl} alt="" referrerPolicy="no-referrer" className="size-14 shrink-0 rounded-2xl object-cover" />
          ) : (
            <span className="grid size-14 shrink-0 place-items-center rounded-2xl bg-accent text-xl font-semibold text-accent-foreground">
              {name.charAt(0).toUpperCase()}
            </span>
          )}
          <div className="min-w-0">
            <p className="truncate font-medium">{name}</p>
            <p className="truncate text-sm text-muted-foreground">{profile.email}</p>
          </div>
        </div>
        <Link to="/onboarding" className={appSecondaryButton}>
          <PenLine />
          Edit profile
        </Link>
      </div>
      <SettingsRow label="Facts we match on" hint="Read from your resume and the facts you added.">
        {factCounts.map((fact) => (
          <span key={fact.label} className="inline-flex h-8 items-center gap-1.5 rounded-full bg-muted px-3 text-sm">
            <fact.icon className="size-3.5 text-muted-foreground" />
            <span className="font-medium tabular-nums">{fact.count}</span> {fact.label}
          </span>
        ))}
      </SettingsRow>
      <SettingsRow label="Looking for" hint="Founders hiring for these roles rank higher.">
        {profile.target_roles?.length ? (
          profile.target_roles.map((role) => (
            <span key={role} className="h-8 rounded-full bg-accent px-3 text-sm leading-8 text-accent-foreground capitalize">
              {role}
            </span>
          ))
        ) : (
          <span className="text-sm text-muted-foreground">Any role</span>
        )}
      </SettingsRow>
      <SettingsRow label="Based in" hint="Founders in the same city rank a little higher.">
        <span className="text-sm">{profile.city || <span className="text-muted-foreground">Not set</span>}</span>
      </SettingsRow>
    </SettingsSection>
  )
}

type TemplateParts = { intro: string; ask: string; signature: string }

function TemplateSection({ profile, onSaved }: { profile: Profile; onSaved: (profile: Profile) => void }) {
  const { session } = useAuthSession()
  const senderName = profile.full_name || 'me'
  const introByDefault = defaultIntro(senderName, latestRole(profile))
  const saved: TemplateParts = { intro: profile.email_intro ?? '', ask: profile.email_ask ?? '', signature: profile.signature ?? '' }
  const [template, setTemplate] = useState(saved)
  const [isSaving, setIsSaving] = useState(false)
  const [saveError, setSaveError] = useState('')
  const [justSaved, setJustSaved] = useState(false)
  const hasChanges = template.intro !== saved.intro || template.ask !== saved.ask || template.signature !== saved.signature

  async function saveTemplate() {
    setIsSaving(true)
    setSaveError('')
    try {
      onSaved(
        await fetchFromApi<Profile>('/profile', {
          method: 'PUT',
          body: { email_intro: template.intro, email_ask: template.ask, signature: template.signature },
        }),
      )
      setJustSaved(true)
      setTimeout(() => setJustSaved(false), SAVED_NOTE_MS)
    } catch (error) {
      setSaveError((error as Error).message)
    } finally {
      setIsSaving(false)
    }
  }

  const fields: { key: keyof TemplateParts; label: string; hint: string; placeholder: string; rows: number }[] = [
    { key: 'intro', label: 'Intro', hint: 'Who you are, in one line', placeholder: introByDefault, rows: 3 },
    { key: 'ask', label: 'Ask', hint: 'What you would like from them', placeholder: DEFAULT_ASK, rows: 2 },
    { key: 'signature', label: 'Sign-off', hint: 'Your name, and a link if you like', placeholder: senderName, rows: 2 },
  ]

  return (
    <SettingsSection
      id="template"
      title="Email template"
      description="Every draft is your intro, a paragraph written from facts you share with the founder, your ask and your sign-off. Leave a part empty to use the grey text."
    >
      <div className="grid gap-6 p-5 sm:p-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
        <div className="flex flex-col gap-5">
          {fields.map((field) => (
            <label key={field.key} className="flex flex-col gap-1.5">
              <span className="flex flex-wrap items-baseline justify-between gap-x-3 text-sm">
                <span className="font-medium">{field.label}</span>
                <span className="text-xs text-muted-foreground">{field.hint}</span>
              </span>
              <textarea
                value={template[field.key]}
                onChange={(event) => {
                  setTemplate({ ...template, [field.key]: event.target.value })
                  setJustSaved(false)
                }}
                placeholder={field.placeholder}
                maxLength={MAX_TEMPLATE_CHARS}
                rows={field.rows}
                className={`${appTextFieldClass} h-auto resize-none py-2.5 leading-relaxed`}
              />
            </label>
          ))}
          {saveError && <ErrorBanner message={saveError} />}
        </div>

        <EmailPreview
          demoAddress={session?.user.email ?? ''}
          intro={template.intro.trim() || introByDefault}
          ask={template.ask.trim() || DEFAULT_ASK}
          signature={template.signature.trim() || senderName}
        />
      </div>

      <UnsavedChangesBar
        isShown={hasChanges || justSaved}
        hasChanges={hasChanges}
        isSaving={isSaving}
        onDiscard={() => setTemplate(saved)}
        onSave={saveTemplate}
      />
    </SettingsSection>
  )
}

// Looks like an email in an inbox, so the user sees what a founder would read.
function EmailPreview({ demoAddress, intro, ask, signature }: { demoAddress: string } & TemplateParts) {
  return (
    <div className="flex flex-col overflow-hidden rounded-xl border bg-background xl:self-start">
      <div className="flex items-center gap-1.5 border-b px-4 py-2.5">
        <span className="size-2.5 rounded-full bg-[#ff5f57]" />
        <span className="size-2.5 rounded-full bg-[#febc2e]" />
        <span className="size-2.5 rounded-full bg-[#28c840]" />
        <span className="ml-2 text-xs font-medium text-muted-foreground">Live preview</span>
      </div>
      <dl className="grid grid-cols-[4.5rem_minmax(0,1fr)] gap-y-1.5 border-b px-4 py-3 text-xs">
        <dt className="text-muted-foreground">To</dt>
        <dd className="truncate">asha@example-startup.com</dd>
        <dt className="text-muted-foreground">Demo to</dt>
        <dd className="truncate">{demoAddress}</dd>
        <dt className="text-muted-foreground">Subject</dt>
        <dd className="truncate font-medium">IIT Delhi alum on your voice tutors</dd>
      </dl>
      <div className="flex flex-col gap-3 p-4 text-sm leading-relaxed whitespace-pre-line">
        <p>Hi Asha,</p>
        <p>{intro}</p>
        <p className="rounded-lg bg-accent/70 px-2.5 py-1.5 text-accent-foreground">
          We both studied at IIT Delhi, and I have been following what your team is building.
          <span className="mt-1 block text-xs opacity-75">Written for each founder from facts you share.</span>
        </p>
        <p>{ask}</p>
        <p>{signature}</p>
      </div>
    </div>
  )
}

// Slides up only when there is something to save, so the page stays calm the rest of the time.
function UnsavedChangesBar({
  isShown,
  hasChanges,
  isSaving,
  onDiscard,
  onSave,
}: {
  isShown: boolean
  hasChanges: boolean
  isSaving: boolean
  onDiscard: () => void
  onSave: () => void
}) {
  return (
    <AnimatePresence>
      {isShown && (
        <motion.div
          role="status"
          initial={{ y: 80, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          exit={{ y: 80, opacity: 0 }}
          transition={{ type: 'spring', damping: 26, stiffness: 300 }}
          className="fixed inset-x-4 bottom-4 z-30 mx-auto flex min-h-14 max-w-lg items-center justify-between gap-3 rounded-[1.375rem] border bg-card p-2 pl-4 shadow-xl"
        >
          <span className="flex items-center gap-2 text-sm">
            {hasChanges ? (
              <>
                <span className="size-2 rounded-full bg-amber-500" />
                Unsaved changes
              </>
            ) : (
              <>
                <Check className="size-4 text-emerald-600" />
                Saved. New drafts and rewrites use it.
              </>
            )}
          </span>
          {hasChanges && (
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={onDiscard}
                disabled={isSaving}
                className="h-10 rounded-xl px-3 text-sm text-muted-foreground transition hover:bg-muted hover:text-foreground"
              >
                Discard
              </button>
              <button type="button" onClick={onSave} disabled={isSaving} className={appPrimaryButton}>
                {isSaving && <Loader2 className="animate-spin" />}
                Save
              </button>
            </div>
          )}
        </motion.div>
      )}
    </AnimatePresence>
  )
}

function SendingSection() {
  const { session } = useAuthSession()
  return (
    <SettingsSection id="sending" title="Sending" description="This is a demo, so no founder ever gets an email from Overlap.">
      <SettingsRow
        label="Demo sender"
        hint={
          <>
            Send delivers to <span className="font-medium text-foreground">{session?.user.email}</span>. The subject shows who it
            would go to in real use.
          </>
        }
      >
        <span className="inline-flex h-8 items-center gap-1.5 rounded-full bg-emerald-50 px-3 text-sm font-medium text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300">
          <ShieldCheck className="size-4" />
          Safe mode on
        </span>
      </SettingsRow>
      <SettingsRow label="Who can change the recipient" hint="Only the server. It always sends to the address you signed in with.">
        <span className="text-sm text-muted-foreground">Locked</span>
      </SettingsRow>
    </SettingsSection>
  )
}

function AppearanceSection() {
  const { theme, setTheme } = useShellTheme()
  return (
    <SettingsSection id="appearance" title="Appearance" description="How Overlap looks on this device.">
      <SettingsRow label="Theme" hint="The homepage and sign-in pages always stay light.">
        <SegmentedControl
          label="Theme"
          value={theme}
          onChange={setTheme}
          options={[
            { value: 'light', label: 'Light', icon: Sun },
            { value: 'dark', label: 'Dark', icon: Moon },
          ]}
        />
      </SettingsRow>
    </SettingsSection>
  )
}

function AccountSection() {
  const navigate = useNavigate()
  const [isSigningOut, setIsSigningOut] = useState(false)

  async function signOut() {
    setIsSigningOut(true)
    await supabase.auth.signOut()
    navigate('/')
  }

  return (
    <SettingsSection id="account" title="Account" description="Sign out of Overlap on this device.">
      <SettingsRow label="Sign out" hint="Your profile, drafts and tracker stay saved for next time.">
        <button type="button" onClick={signOut} disabled={isSigningOut} className={appSecondaryButton}>
          {isSigningOut ? <Loader2 className="animate-spin" /> : <LogOut />}
          Sign out
        </button>
      </SettingsRow>
    </SettingsSection>
  )
}
