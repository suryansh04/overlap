import { useState, type FormEvent } from 'react'
import { motion, type Variants } from 'motion/react'
import { ArrowLeft, ArrowRight, MailCheck } from 'lucide-react'
import { Link, Navigate, useLocation } from 'react-router'

import { inkPillButton, textFieldClass, Wordmark } from '@/components/brand'
import { useAuthSession } from '@/lib/auth-session'
import { supabase } from '@/lib/supabase'

// A paper plane taking off: the homepage footer shows the same plane after it has landed.
const AUTH_IMAGE = '/images/auth-paper-plane.webp'
const MIN_PASSWORD_LENGTH = 8
const FIRST_APP_PAGE = '/dashboard'
// Signing in with Google also lets Overlap send email from the user's Gmail. The server only ever sends to
// the user's own address, so no founder gets a real email.
const GMAIL_SEND_SCOPE = 'https://www.googleapis.com/auth/gmail.send'

// Everything that differs between the two pages. The layout and the form are shared.
const AUTH_PAGE_TEXT = {
  'sign-up': {
    title: 'Create your account',
    subtitle: 'Free to try. Demo emails only ever go to your own inbox.',
    submitLabel: 'Create account',
    busyLabel: 'Creating account…',
    switchQuestion: 'Already have an account?',
    switchLinkLabel: 'Sign in',
    switchLinkTo: '/sign-in',
  },
  'sign-in': {
    title: 'Welcome back',
    subtitle: 'Sign in to pick up where you left off.',
    submitLabel: 'Sign in',
    busyLabel: 'Signing in…',
    switchQuestion: 'New to Overlap?',
    switchLinkLabel: 'Create an account',
    switchLinkTo: '/sign-up',
  },
} as const

type AuthMode = keyof typeof AUTH_PAGE_TEXT

// The form's parts fade up one after another, like the rest of the site.
const formVariants: Variants = {
  hidden: {},
  visible: { transition: { staggerChildren: 0.07, delayChildren: 0.1 } },
}
const formItemVariants: Variants = {
  hidden: { opacity: 0, y: 14 },
  visible: { opacity: 1, y: 0, transition: { duration: 0.6, ease: [0.22, 1, 0.36, 1] } },
}

export default function AuthPage({ mode }: { mode: AuthMode }) {
  const { session } = useAuthSession()
  const location = useLocation()
  // Once signed in (here, or already), go into the app, or back to the app page that sent the user here.
  if (session) return <Navigate to={location.state?.returnTo ?? FIRST_APP_PAGE} replace />

  return (
    <div className="flex min-h-svh flex-col bg-linear-to-b from-white to-mist text-ink lg:flex-row">
      <AuthPicturePanel />
      <main className="flex flex-1 items-center justify-center px-5 py-12 sm:px-9 lg:py-16">
        {/* The key resets the form when switching between sign in and sign up. */}
        <AuthForm key={mode} mode={mode} />
      </main>
    </div>
  )
}

// On laptops the picture fills the left half and stays put while the form scrolls.
// On phones and tablets it becomes a short band at the top.
function AuthPicturePanel() {
  return (
    <aside className="relative isolate flex h-64 flex-col justify-between overflow-hidden p-5 sm:h-80 sm:p-9 lg:sticky lg:top-0 lg:h-svh lg:w-1/2 lg:p-12">
      <img
        src={AUTH_IMAGE}
        alt=""
        className="absolute inset-0 -z-10 h-full w-full object-cover object-[50%_15%] lg:object-center"
      />
      <div className="flex items-center justify-between">
        <Wordmark />
        <Link to="/" className="flex items-center gap-1.5 text-sm font-medium text-ink/80 transition hover:text-ink">
          <ArrowLeft className="size-4" />
          Back to home
        </Link>
      </div>
      {/* Sits over the calm sky, above the meadow at the bottom of the picture. */}
      <div className="hidden lg:block lg:pb-[24svh]">
        <h1 className="max-w-md font-heading text-6xl leading-[1.02] tracking-tight text-balance">
          Your first <em className="text-sky-deep">good</em> cold email starts here
        </h1>
        <p className="mt-4 max-w-sm text-ink/75">
          Founders who share your school, company or skills, and an email built on facts you can check.
        </p>
      </div>
    </aside>
  )
}

function AuthForm({ mode }: { mode: AuthMode }) {
  const pageText = AUTH_PAGE_TEXT[mode]
  const [fullName, setFullName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [errorMessage, setErrorMessage] = useState('')
  const [emailAwaitingConfirmation, setEmailAwaitingConfirmation] = useState('')

  async function submitAuthForm(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setIsSubmitting(true)
    setErrorMessage('')

    const { data, error } =
      mode === 'sign-up'
        ? await supabase.auth.signUp({ email, password, options: { data: { full_name: fullName } } })
        : await supabase.auth.signInWithPassword({ email, password })

    setIsSubmitting(false)
    if (error) {
      setErrorMessage(error.message)
      return
    }
    // If Supabase is set to confirm emails, sign up gives no session until the link is clicked.
    // With a session, the page itself moves the user into the app.
    if (!data.session) {
      setEmailAwaitingConfirmation(email)
    }
  }

  // Leaves the site for Google's sign-in screen; Google then sends the user straight into the app.
  async function continueWithGoogle() {
    setErrorMessage('')
    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: {
        scopes: GMAIL_SEND_SCOPE,
        // "offline" and "consent" make Google hand over a long-lasting key, so we can send later too.
        queryParams: { access_type: 'offline', prompt: 'consent' },
        redirectTo: `${window.location.origin}${FIRST_APP_PAGE}`,
      },
    })
    if (error) setErrorMessage(error.message)
  }

  if (emailAwaitingConfirmation) {
    return (
      <div className="w-full max-w-md text-center">
        <span className="mx-auto grid size-14 place-items-center rounded-2xl bg-sky/10 text-sky">
          <MailCheck className="size-7" />
        </span>
        <h2 className="mt-6 font-heading text-4xl tracking-tight">Check your inbox</h2>
        <p className="mt-3 text-ink/65">
          We sent a confirmation link to <span className="font-medium text-ink">{emailAwaitingConfirmation}</span>.
          Open it, then sign in.
        </p>
        <Link to="/sign-in" className={`${inkPillButton} mt-8`}>
          Go to sign in
          <ArrowRight className="size-4" />
        </Link>
      </div>
    )
  }

  return (
    <motion.div variants={formVariants} initial="hidden" animate="visible" className="w-full max-w-md">
      <motion.div variants={formItemVariants}>
        <h2 className="font-heading text-4xl tracking-tight md:text-5xl">{pageText.title}</h2>
        <p className="mt-2 text-ink/60">{pageText.subtitle}</p>
      </motion.div>

      <motion.div variants={formItemVariants} className="mt-8">
        <button
          type="button"
          onClick={continueWithGoogle}
          className="flex h-12 w-full items-center justify-center gap-3 rounded-full border border-ink/10 bg-white text-sm font-medium shadow-xs transition hover:bg-mist active:scale-[0.98]"
        >
          <GoogleLogo />
          Continue with Google
        </button>
        <p className="mt-2 text-center text-xs text-ink/50">Also lets you send emails from your own Gmail, to yourself.</p>
      </motion.div>

      <motion.div variants={formItemVariants} className="my-6 flex items-center gap-4 text-xs text-ink/40">
        <span className="h-px grow bg-ink/10" />
        or with email
        <span className="h-px grow bg-ink/10" />
      </motion.div>

      <form onSubmit={submitAuthForm} className="flex flex-col gap-4">
        {mode === 'sign-up' && (
          <motion.label variants={formItemVariants} className="flex flex-col gap-1.5 text-sm font-medium">
            Full name
            <input
              required
              autoComplete="name"
              value={fullName}
              onChange={(event) => setFullName(event.target.value)}
              placeholder="Aarav Sharma"
              className={textFieldClass}
            />
          </motion.label>
        )}
        <motion.label variants={formItemVariants} className="flex flex-col gap-1.5 text-sm font-medium">
          Email
          <input
            required
            type="email"
            autoComplete="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            placeholder="you@example.com"
            className={textFieldClass}
          />
        </motion.label>
        <motion.label variants={formItemVariants} className="flex flex-col gap-1.5 text-sm font-medium">
          Password
          <input
            required
            type="password"
            minLength={MIN_PASSWORD_LENGTH}
            autoComplete={mode === 'sign-up' ? 'new-password' : 'current-password'}
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            placeholder={mode === 'sign-up' ? `At least ${MIN_PASSWORD_LENGTH} characters` : 'Your password'}
            className={textFieldClass}
          />
        </motion.label>

        {errorMessage && (
          <p role="alert" className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700 ring-1 ring-red-100">
            {errorMessage}
          </p>
        )}

        <motion.div variants={formItemVariants} className="mt-2">
          <button type="submit" disabled={isSubmitting} className={`${inkPillButton} w-full`}>
            {isSubmitting ? pageText.busyLabel : pageText.submitLabel}
            {!isSubmitting && <ArrowRight className="size-4 transition-transform group-hover:translate-x-0.5" />}
          </button>
        </motion.div>
      </form>

      <motion.p variants={formItemVariants} className="mt-6 text-center text-sm text-ink/60">
        {pageText.switchQuestion}{' '}
        <Link to={pageText.switchLinkTo} className="font-medium text-sky-deep underline-offset-4 hover:underline">
          {pageText.switchLinkLabel}
        </Link>
      </motion.p>
    </motion.div>
  )
}

// Google's four-colour "G", as Google asks sign-in buttons to show it.
function GoogleLogo() {
  return (
    <svg viewBox="0 0 24 24" className="size-5" aria-hidden="true">
      <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
      <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.16v2.84C3.99 20.53 7.7 23 12 23z" />
      <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.16C1.43 8.55 1 10.22 1 12s.43 3.45 1.16 4.93l3.68-2.84z" />
      <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.16 7.07l3.68 2.84c.87-2.6 3.3-4.53 6.16-4.53z" />
    </svg>
  )
}
