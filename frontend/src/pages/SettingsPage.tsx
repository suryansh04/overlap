import { useState, type FormEvent, type ReactNode } from 'react'
import { Check, Loader2, LogOut, Mail, PenLine, ShieldCheck, UserRound } from 'lucide-react'
import { Link, useNavigate } from 'react-router'

import {
  ErrorBanner,
  LoadingRows,
  PageHeader,
  appPrimaryButton,
  appSecondaryButton,
  appTextFieldClass,
} from '@/components/app-ui'
import { useProfile, type Profile } from '@/hooks/use-profile'
import { fetchFromApi } from '@/lib/api'
import { useAuthSession } from '@/lib/auth-session'
import { supabase } from '@/lib/supabase'

// What the server writes when a part is left empty (see email_parts in the backend).
const DEFAULT_ASK = 'Would you be open to a 15-minute chat in the next week or two?'
const defaultIntro = (name: string, role: string | null) =>
  `I'm ${name}${role ? `, ${role},` : ','} and I'm looking for my next role at an early-stage startup.`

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

const MAX_TEMPLATE_CHARS = 1500

export default function SettingsPage() {
  const { profile, setProfile, loadError } = useProfile()

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-6">
      <PageHeader title="Settings" subtitle="Your email template, how emails are sent, and your account." />
      {loadError && <ErrorBanner message={loadError} />}
      {!profile && !loadError && <LoadingRows count={3} />}
      {profile && (
        <>
          <TemplateSettings profile={profile} onSaved={setProfile} />
          <SenderSettings />
          <AccountSettings profile={profile} />
        </>
      )}
    </div>
  )
}

function SettingsSection({
  icon: Icon,
  title,
  text,
  children,
}: {
  icon: typeof Mail
  title: string
  text: string
  children: ReactNode
}) {
  return (
    <section className="grid gap-5 rounded-2xl border bg-card p-5 sm:p-6 lg:grid-cols-[16rem_minmax(0,1fr)] lg:gap-8">
      <div>
        <span className="grid size-9 place-items-center rounded-xl bg-accent text-accent-foreground">
          <Icon className="size-4" />
        </span>
        <h2 className="mt-3 font-medium">{title}</h2>
        <p className="mt-1 text-sm text-muted-foreground">{text}</p>
      </div>
      <div className="min-w-0">{children}</div>
    </section>
  )
}

function TemplateSettings({ profile, onSaved }: { profile: Profile; onSaved: (profile: Profile) => void }) {
  const senderName = profile.full_name || 'me'
  const introByDefault = defaultIntro(senderName, latestRole(profile))
  const [intro, setIntro] = useState(profile.email_intro ?? '')
  const [ask, setAsk] = useState(profile.email_ask ?? '')
  const [signature, setSignature] = useState(profile.signature ?? '')
  const [isSaving, setIsSaving] = useState(false)
  const [saveError, setSaveError] = useState('')
  const [hasSaved, setHasSaved] = useState(false)
  const hasChanges =
    intro !== (profile.email_intro ?? '') || ask !== (profile.email_ask ?? '') || signature !== (profile.signature ?? '')

  async function saveTemplate(event: FormEvent) {
    event.preventDefault()
    setIsSaving(true)
    setSaveError('')
    try {
      onSaved(await fetchFromApi<Profile>('/profile', { method: 'PUT', body: { email_intro: intro, email_ask: ask, signature } }))
      setHasSaved(true)
    } catch (error) {
      setSaveError((error as Error).message)
    } finally {
      setIsSaving(false)
    }
  }

  const fields = [
    {
      label: 'Intro',
      hint: 'Who you are, in one line.',
      value: intro,
      setValue: setIntro,
      placeholder: introByDefault,
      rows: 3,
    },
    { label: 'Ask', hint: 'What you would like from them.', value: ask, setValue: setAsk, placeholder: DEFAULT_ASK, rows: 2 },
    {
      label: 'Sign-off',
      hint: 'Your name, and a link if you like.',
      value: signature,
      setValue: setSignature,
      placeholder: senderName,
      rows: 2,
    },
  ]

  return (
    <SettingsSection
      icon={PenLine}
      title="Email template"
      text="Every draft is your intro, one paragraph written from facts you share with the founder, your ask and your sign-off. Leave a part empty to use the grey text."
    >
      <form onSubmit={saveTemplate} className="grid gap-6 xl:grid-cols-2">
        <div className="flex flex-col gap-4">
          {fields.map((field) => (
            <label key={field.label} className="flex flex-col gap-1.5 text-sm font-medium">
              <span>
                {field.label} <span className="font-normal text-muted-foreground">{field.hint}</span>
              </span>
              <textarea
                value={field.value}
                onChange={(event) => {
                  field.setValue(event.target.value)
                  setHasSaved(false)
                }}
                placeholder={field.placeholder}
                maxLength={MAX_TEMPLATE_CHARS}
                rows={field.rows}
                className={`${appTextFieldClass} h-auto py-2 leading-relaxed`}
              />
            </label>
          ))}
          {saveError && <ErrorBanner message={saveError} />}
          <div className="flex items-center gap-3">
            <button type="submit" disabled={isSaving || !hasChanges} className={appPrimaryButton}>
              {isSaving && <Loader2 className="animate-spin" />}
              Save template
            </button>
            {hasSaved && !hasChanges && (
              <span className="flex items-center gap-1 text-sm text-muted-foreground">
                <Check className="size-4" /> Saved. New drafts and rewrites use it.
              </span>
            )}
          </div>
        </div>

        <div>
          <p className="text-xs font-medium text-muted-foreground">Preview</p>
          <div className="mt-2 rounded-xl border bg-background p-4 text-sm leading-relaxed whitespace-pre-line">
            <p>Hi Asha,</p>
            <p className="mt-3">{intro.trim() || introByDefault}</p>
            <p className="mt-3 rounded-lg bg-accent/60 px-2 py-1 text-accent-foreground">
              We both studied at IIT Delhi, and I have been following what your team is building. (Written for each founder from
              facts you share.)
            </p>
            <p className="mt-3">{ask.trim() || DEFAULT_ASK}</p>
            <p className="mt-3">{signature.trim() || senderName}</p>
          </div>
        </div>
      </form>
    </SettingsSection>
  )
}

function SenderSettings() {
  const { session } = useAuthSession()
  return (
    <SettingsSection
      icon={Mail}
      title="How emails are sent"
      text="This is a demo, so no founder ever gets an email from Overlap."
    >
      <div className="flex flex-col gap-3">
        <div className="flex items-start gap-3 rounded-xl border bg-background p-4">
          <ShieldCheck className="mt-0.5 size-5 shrink-0 text-primary" />
          <div className="text-sm">
            <p className="font-medium">Demo sender, to your own inbox</p>
            <p className="mt-1 text-muted-foreground">
              When you press Send, the email goes to <span className="font-medium text-foreground">{session?.user.email}</span>.
              Its subject shows who it would go to in real use, so you can check exactly what a founder would read.
            </p>
          </div>
        </div>
        <p className="text-xs text-muted-foreground">
          The server always sends to the address you signed in with; nothing in the browser can change the recipient.
        </p>
      </div>
    </SettingsSection>
  )
}

function AccountSettings({ profile }: { profile: Profile }) {
  const navigate = useNavigate()
  const [isSigningOut, setIsSigningOut] = useState(false)

  async function signOut() {
    setIsSigningOut(true)
    await supabase.auth.signOut()
    navigate('/')
  }

  return (
    <SettingsSection icon={UserRound} title="Account" text="Your profile decides who ranks first on People.">
      <div className="flex flex-col gap-4">
        <dl className="grid gap-3 text-sm sm:grid-cols-2">
          <div>
            <dt className="text-muted-foreground">Name</dt>
            <dd className="font-medium">{profile.full_name ?? '–'}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Email</dt>
            <dd className="truncate font-medium">{profile.email}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Facts we match on</dt>
            <dd className="font-medium">
              {profile.facts.educations.length} schools · {profile.facts.experiences.length} jobs · {profile.facts.skills.length}{' '}
              skills
            </dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Looking for</dt>
            <dd className="font-medium">{profile.target_roles?.length ? profile.target_roles.join(', ') : '–'}</dd>
          </div>
        </dl>
        <div className="flex flex-wrap gap-2">
          <Link to="/onboarding" className={appSecondaryButton}>
            <UserRound />
            Edit profile and resume
          </Link>
          <button type="button" onClick={signOut} disabled={isSigningOut} className={appSecondaryButton}>
            {isSigningOut ? <Loader2 className="animate-spin" /> : <LogOut />}
            Sign out
          </button>
        </div>
      </div>
    </SettingsSection>
  )
}
