import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useLenis } from 'lenis/react'
import {
  AnimatePresence,
  animate,
  motion,
  useInView,
  useMotionValue,
  useMotionValueEvent,
  useReducedMotion,
  useScroll,
  type MotionValue,
  type Variants,
} from 'motion/react'
import {
  ArrowRight,
  BriefcaseBusiness,
  Check,
  Code,
  FileText,
  Globe,
  GraduationCap,
  Mail,
  MapPin,
  Menu,
  MessagesSquare,
  Rocket,
  Search,
  Send,
  ShieldCheck,
  Users,
  X,
  type LucideIcon,
} from 'lucide-react'
import { Link } from 'react-router'

import { inkPillButton, Wordmark } from '@/components/brand'
import { useDatabaseStats, type DatabaseStats } from '@/hooks/use-database-stats'
import { useMediaQuery } from '@/hooks/use-media-query'
import { useAuthSession } from '@/lib/auth-session'

// Background from Watermelon UI's Hero 9 block.
const BACKGROUND_IMAGE = '/images/hero-meadow.webp'
// The colour at the very top of that picture, so the picture can fade into it without a visible edge.
const SKY_TOP_COLOR = 'bg-[#62a7fd]'
// A softer, dreamier meadow made for the "How it works" picture, so the floating cards stay easy to read.
const HOW_IT_WORKS_IMAGE = '/images/how-it-works-meadow.webp'
// Painted pictures for the two panels in "The data", in the same style as the rest of the page.
const SOURCES_PANEL_IMAGE = '/images/sources-card-meadow.webp'
const EMAIL_PANEL_IMAGE = '/images/email-card-mailbox.webp'
// A paper plane folded from a letter, landed on a hill: the email has arrived.
const FOOTER_IMAGE = '/images/footer-paper-plane.webp'

const whitePillButton =
  'group inline-flex min-h-10 items-center justify-center gap-2 rounded-full bg-white/90 px-5 text-sm font-medium text-ink shadow-[0_1px_2px_rgba(15,23,42,0.08),0_12px_30px_rgba(255,255,255,0.18)] backdrop-blur-md transition hover:bg-white active:scale-[0.96]'
// A thin line that grows from the left under the link on hover, and shrinks back when the mouse leaves.
// It is a background that changes width, not a scaled element, so it stays exactly 1px thick the whole time.
const navLinkWithUnderline =
  'py-1 text-sm font-medium bg-[linear-gradient(currentColor,currentColor)] bg-no-repeat bg-left-bottom bg-[length:0%_1px] transition-[background-size] duration-300 ease-out hover:bg-[length:100%_1px]'

// Each child fades up, one after another.
// Only frosted elements may fade themselves: if a parent fades, the browser stops blurring
// what is behind them, and they flash solid white until the fade ends.
const staggerChildren: Variants = {
  hidden: {},
  visible: { transition: { staggerChildren: 0.15, delayChildren: 0.2 } },
}
const riseIntoPlace: Variants = {
  hidden: { opacity: 0, y: 24 },
  visible: { opacity: 1, y: 0, transition: { type: 'spring', damping: 26, stiffness: 100 } },
}

// On phones and tablets the "How it works" steps play by themselves, this long each.
// On laptops they follow the scroll instead.
const STEP_PLAY_SECONDS = 7
// One soft, slow-ending curve for every "How it works" change, so nothing snaps.
const SMOOTH_EASE = [0.22, 1, 0.36, 1] as const
// A step's card drifts in as the old one drifts out, so the two overlap like a crossfade.
// Inside the card the rows appear one by one, as if the app were filling it in.
// (Nothing in these cards is frosted glass, so fading the whole card is safe.)
const sceneVariants: Variants = {
  hidden: { opacity: 0, y: 16, transition: { duration: 0.35, ease: SMOOTH_EASE } },
  visible: { opacity: 1, y: 0, transition: { duration: 0.7, ease: SMOOTH_EASE, delay: 0.15, delayChildren: 0.35, staggerChildren: 0.08 } },
}
const cardRowVariants: Variants = {
  hidden: { opacity: 0, y: 6 },
  visible: { opacity: 1, y: 0, transition: { duration: 0.5, ease: SMOOTH_EASE } },
}

// A made-up example user and founders, so the pictures look like the real app without showing real people.
const HOW_IT_WORKS_STEPS = [
  {
    title: 'Your resume',
    text: 'Upload your resume. We read your schools, jobs and skills, and you fix anything we got wrong.',
    status: 'Reading your resume',
    backgroundPosition: '15% 50%',
    scene: (
      <MiniAppCard>
        <MiniAppCardHeader
          icon={<FileText className="size-4 text-sky" />}
          title="aarav_resume.pdf"
          meta={<span className="flex items-center gap-1 text-sky-deep"><Check className="size-3.5" />4 facts found</span>}
        />
        <FactRow icon={GraduationCap} label="IIT Delhi" detail="B.Tech, 2021" kind="School" />
        <FactRow icon={BriefcaseBusiness} label="Razorpay" detail="Engineer, 2 yrs" kind="Work" />
        <FactRow icon={Code} label="Python, React" detail="+4 more" kind="Skills" />
        <FactRow icon={MapPin} label="Bengaluru" kind="City" />
      </MiniAppCard>
    ),
  },
  {
    title: 'Your overlap',
    text: 'Founders ranked by what you have in common: the same college, a past employer, skills, your city. Each match says why.',
    status: 'Finding your overlap',
    backgroundPosition: '50% 50%',
    scene: (
      <MiniAppCard>
        <MiniAppCardHeader icon={<Users className="size-4 text-sky" />} title="Your best matches" meta="Most shared first" />
        <FounderRow initials="AM" name="Aditi M." role="Founder" sharedFacts={['IIT Delhi', 'Razorpay']} />
        <FounderRow initials="RK" name="Rohan K." role="Co-founder" sharedFacts={['Python', 'Bengaluru']} />
        <FounderRow initials="NS" name="Neha S." role="Founder" sharedFacts={['Bengaluru']} />
      </MiniAppCard>
    ),
  },
  {
    title: 'Your email',
    text: 'We draft a short email from those facts only, and link every claim to where we found it. You edit, send, and track the reply.',
    status: 'Writing your email',
    backgroundPosition: '85% 50%',
    scene: (
      <MiniAppCard>
        <MiniAppCardHeader icon={<Mail className="size-4 text-sky" />} title="To: Aditi M." meta="Draft" />
        <motion.p variants={cardRowVariants} className="px-4 pt-3 leading-relaxed">
          Hi Aditi, we were both at <SourcedFact sourceNumber={1}>IIT Delhi</SourcedFact>, and I spent two years at{' '}
          <SourcedFact sourceNumber={2}>Razorpay</SourcedFact>, where you started out.
        </motion.p>
        <motion.div variants={cardRowVariants} className="flex items-center justify-between gap-3 px-4 pt-3 pb-4">
          <span className="text-xs text-ink/50">1 YC page · 2 Startup site</span>
          <span className="flex shrink-0 items-center gap-1.5 rounded-full bg-ink px-3 py-1.5 text-xs font-medium text-white">
            <Send className="size-3" />
            Send to me
          </span>
        </motion.div>
      </MiniAppCard>
    ),
  },
]

const DATA_SOURCES = [
  { icon: Rocket, name: 'Y Combinator', takes: 'Company pages, launches' },
  { icon: Globe, name: 'Startup websites', takes: 'Team and about pages' },
  { icon: MessagesSquare, name: 'Hacker News', takes: 'Launch threads' },
  { icon: Search, name: 'Web search', takes: 'Interviews and profiles' },
]
// The wall of logos and numbers shows this many logos on laptops, and fewer on smaller screens,
// so every screen size gets full rows with no gaps.
const WALL_LOGO_COUNT = 13
const WALL_LOGO_COUNT_SMALL_SCREENS = 5
// The hero badge shows this many logos.
const BADGE_LOGO_COUNT = 4
// Links starting with # scroll within this page; the others open another page.
const FOOTER_LINK_GROUPS = [
  { title: 'Product', links: [{ label: 'How it works', to: '#how-it-works' }, { label: 'The data', to: '#the-data' }] },
  { title: 'Account', links: [{ label: 'Sign in', to: '/sign-in' }, { label: 'Create account', to: '/sign-up' }] },
]

export default function LandingPage() {
  const { stats, isServerWaking } = useDatabaseStats()

  return (
    <div className="text-ink">
      <HeroSection stats={stats} />
      {/* One sky behind the middle of the page: near white under the hero, deepening to the footer's sky,
          so there are no colour edges between sections. */}
      <div className="bg-linear-to-b from-white via-mist to-sky-pale">
        <HowItWorksSection />
        <DataSection stats={stats} isServerWaking={isServerWaking} />
      </div>
      <SiteFooter />
    </div>
  )
}


// The picture fills the section, pinned to the top so the text sits on calm sky, not on the busy meadow.
// On tall phone screens the picture would zoom in and put the meadow behind the text, so there it starts
// lower and fades into a plain sky colour at its top edge.
// A soft white glow behind the text (no visible edge) lifts contrast without hiding the picture.
function SkyBackground() {
  return (
    <>
      <img
        src={BACKGROUND_IMAGE}
        alt=""
        className="absolute inset-x-0 bottom-0 -z-10 h-[62%] w-full object-cover object-top mask-[linear-gradient(to_bottom,transparent,black_25%)] sm:inset-0 sm:h-full sm:mask-none"
      />
      <div className="absolute inset-0 -z-10 bg-[radial-gradient(ellipse_55%_45%_at_50%_32%,rgba(255,255,255,0.55),transparent_75%)]" />
    </>
  )
}

function ArrowIcon() {
  return <ArrowRight className="size-4 transition-transform group-hover:translate-x-0.5" />
}

// On laptops every link sits in the bar. On phones and tablets they move into a menu
// behind a hamburger button, so the bar never gets crowded.
function SiteHeader() {
  const { session } = useAuthSession()
  const [isMenuOpen, setIsMenuOpen] = useState(false)
  const closeMenu = () => setIsMenuOpen(false)

  useEffect(() => {
    const closeOnEscape = (event: KeyboardEvent) => event.key === 'Escape' && closeMenu()
    window.addEventListener('keydown', closeOnEscape)
    return () => window.removeEventListener('keydown', closeOnEscape)
  }, [])

  return (
    <motion.header
      initial={{ opacity: 0, y: -16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ type: 'spring', damping: 24, stiffness: 120 }}
      className="relative mx-auto flex h-16 w-full max-w-360 items-center justify-between px-5 sm:px-9 md:grid md:grid-cols-[1fr_auto_1fr] lg:px-14"
    >
      <Wordmark />
      <nav className="hidden items-center gap-10 md:flex">
        <a href="#how-it-works" className={navLinkWithUnderline}>How it works</a>
        <a href="#the-data" className={navLinkWithUnderline}>The data</a>
      </nav>
      <div className="col-start-3 hidden items-center justify-end gap-6 md:flex">
        {session ? (
          <Link to="/dashboard" className={whitePillButton}>
            Open app
            <ArrowIcon />
          </Link>
        ) : (
          <>
            <Link to="/sign-in" className={navLinkWithUnderline}>
              Sign in
            </Link>
            <Link to="/sign-up" className={whitePillButton}>
              Get started
              <ArrowIcon />
            </Link>
          </>
        )}
      </div>

      <button
        type="button"
        onClick={() => setIsMenuOpen(!isMenuOpen)}
        aria-label={isMenuOpen ? 'Close menu' : 'Open menu'}
        aria-expanded={isMenuOpen}
        className="grid size-10 place-items-center rounded-full bg-white/40 ring-1 ring-white/70 backdrop-blur-md transition hover:bg-white/60 md:hidden"
      >
        {isMenuOpen ? <X className="size-5" /> : <Menu className="size-5" />}
      </button>

      <AnimatePresence>
        {isMenuOpen && (
          <motion.nav
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.2, ease: 'easeOut' }}
            className="absolute inset-x-4 top-16 z-20 flex flex-col rounded-3xl bg-white/75 p-3 shadow-xl ring-1 ring-white/80 backdrop-blur-xl sm:inset-x-9 md:hidden"
          >
            <a href="#how-it-works" onClick={closeMenu} className="rounded-2xl px-4 py-3 font-medium hover:bg-white/70">
              How it works
            </a>
            <a href="#the-data" onClick={closeMenu} className="rounded-2xl px-4 py-3 font-medium hover:bg-white/70">
              The data
            </a>
            {session ? (
              <Link to="/dashboard" onClick={closeMenu} className={`${inkPillButton} mt-2`}>
                Open app
                <ArrowIcon />
              </Link>
            ) : (
              <>
                <Link to="/sign-in" onClick={closeMenu} className="rounded-2xl px-4 py-3 font-medium hover:bg-white/70">
                  Sign in
                </Link>
                <Link to="/sign-up" onClick={closeMenu} className={`${inkPillButton} mt-2`}>
                  Get started
                  <ArrowIcon />
                </Link>
              </>
            )}
          </motion.nav>
        )}
      </AnimatePresence>
    </motion.header>
  )
}

function HeroSection({ stats }: { stats: DatabaseStats | null }) {
  return (
    <section className={`relative isolate flex min-h-svh flex-col overflow-hidden ${SKY_TOP_COLOR}`}>
      <SkyBackground />

      <SiteHeader />

      <motion.div
        variants={staggerChildren}
        initial="hidden"
        animate="visible"
        className="mx-auto flex max-w-4xl flex-1 flex-col items-center px-6 pt-10 text-center sm:pt-16"
      >
        <motion.div variants={riseIntoPlace}>
          <StartupsBadge stats={stats} />
        </motion.div>
        <motion.h1
          variants={riseIntoPlace}
          className="mt-5 font-heading text-5xl leading-[1.02] tracking-tight text-balance md:text-7xl lg:text-[5.5rem]"
        >
          Cold emails built on <br className="hidden sm:block" />
          <em className="text-sky-deep">real</em> common ground
        </motion.h1>
        <motion.p variants={riseIntoPlace} className="mt-5 max-w-xl text-base leading-relaxed text-pretty text-ink/80 md:text-lg">
          Find the founders who share your college, past company or skills, and write to them with facts you can
          check.
        </motion.p>
        {/* One clear action. "How it works" is already in the menu, so a second button here would only compete. */}
        <motion.div variants={riseIntoPlace} className="mt-8">
          <Link to="/sign-up" className={inkPillButton}>
            Get started
            <ArrowIcon />
          </Link>
        </motion.div>
        <motion.p variants={riseIntoPlace} className="mt-4 text-sm text-balance text-ink/85">
          Free to try · Demo emails go only to your own inbox
        </motion.p>
      </motion.div>

    </section>
  )
}

// Real logos from our database, stacked like avatars, then a count of the startups not pictured.
// Sized like the badge in Watermelon's Hero 9 (28px tall, 12px text, 20px logos), so it stays quiet next to the headline.
// It is information only, so it is not a link.
function StartupsBadge({ stats }: { stats: DatabaseStats | null }) {
  const badgeLogos = stats?.featured_startups.slice(0, BADGE_LOGO_COUNT) ?? []
  const startupsNotPictured = stats ? stats.startups - badgeLogos.length : 0

  return (
    <div className="inline-flex min-h-7 items-center gap-2 rounded-full bg-white/30 px-1 pr-4 text-xs leading-none font-semibold text-ink/75 shadow-[0_1px_1px_rgba(15,23,42,0.06),inset_0_1px_0_rgba(255,255,255,0.55)] backdrop-blur-md">
      <span className="flex -space-x-2">
        {badgeLogos.map((startup) => (
          <img
            key={startup.name}
            src={startup.logo_url}
            alt={startup.name}
            title={startup.name}
            className="size-5 rounded-full bg-white object-contain p-0.5 shadow-xs ring-1 ring-white/80"
          />
        ))}
        {startupsNotPictured > 0 && (
          <span className="grid h-5 min-w-5 place-items-center rounded-full bg-white/40 px-1.5 text-[10px] font-semibold text-ink/75 ring-1 ring-white/70 backdrop-blur-sm">
            +{startupsNotPictured}
          </span>
        )}
      </span>
      {stats ? `Founders from ${stats.startups} Indian YC startups` : 'Founders from Indian YC startups'}
    </div>
  )
}

function SectionHeading({ eyebrow, children }: { eyebrow: string; children: ReactNode }) {
  return (
    <div className="max-w-2xl">
      <p className="text-xs font-medium tracking-[0.2em] text-sky uppercase">{eyebrow}</p>
      <h2 className="mt-3 font-heading text-4xl leading-[1.1] tracking-tight text-balance md:text-5xl">{children}</h2>
    </div>
  )
}

// The picture on the left shows one step at a time; the list on the right says which.
// Laptops: the section pins in place and each bit of scrolling moves to the next step.
// Phones and tablets: there is no room to pin it, so the steps play by themselves and a tap jumps to one.
function HowItWorksSection() {
  const sectionRef = useRef<HTMLElement>(null)
  const scrollTrackRef = useRef<HTMLDivElement>(null)
  const hasScrolledIntoView = useInView(sectionRef, { once: true, amount: 0.3 })
  const prefersReducedMotion = useReducedMotion()
  const followsScroll = useMediaQuery('(min-width: 1024px)')
  const lenis = useLenis()
  const [activeStepIndex, setActiveStepIndex] = useState(0)
  // How far the current step has played, from 0 to 1. Fills the blue bars.
  const activeStepProgress = useMotionValue(0)
  const stepCount = HOW_IT_WORKS_STEPS.length

  const { scrollYProgress } = useScroll({ target: scrollTrackRef, offset: ['start start', 'end end'] })
  useMotionValueEvent(scrollYProgress, 'change', (sectionProgress) => {
    if (!followsScroll) return
    const stepPosition = Math.min(sectionProgress * stepCount, stepCount - 0.001)
    setActiveStepIndex(Math.floor(stepPosition))
    activeStepProgress.set(stepPosition - Math.floor(stepPosition))
  })

  useEffect(() => {
    if (followsScroll || !hasScrolledIntoView || prefersReducedMotion) return
    activeStepProgress.set(0)
    const playback = animate(activeStepProgress, 1, {
      duration: STEP_PLAY_SECONDS,
      ease: 'linear',
      onComplete: () => setActiveStepIndex((index) => (index + 1) % stepCount),
    })
    return () => playback.stop()
  }, [followsScroll, hasScrolledIntoView, prefersReducedMotion, activeStepIndex, activeStepProgress, stepCount])

  function showStep(index: number) {
    const scrollTrack = scrollTrackRef.current
    if (!followsScroll || !scrollTrack) return setActiveStepIndex(index)
    // Scroll to the spot where that step begins (a little past it), and the scroll does the rest.
    const trackTop = scrollTrack.getBoundingClientRect().top + window.scrollY
    const scrollableDistance = scrollTrack.offsetHeight - window.innerHeight
    lenis?.scrollTo(trackTop + (scrollableDistance * (index + 0.1)) / stepCount)
  }

  return (
    <section ref={sectionRef} id="how-it-works" className="mx-auto max-w-6xl scroll-mt-8 px-6 pt-24 pb-24 md:pt-32 lg:pb-8">
      <SectionHeading eyebrow="How it works">
        <span className="text-ink/40">From your resume</span> to a reply <em>worth</em> getting
      </SectionHeading>

      <div ref={scrollTrackRef} className="lg:h-[260vh]">
        <div className="lg:sticky lg:top-0 lg:flex lg:h-svh lg:items-center">
          <div className="mt-12 grid w-full gap-10 md:mt-14 lg:mt-0 lg:grid-cols-[1.5fr_1fr] lg:gap-14">
            <div className="relative isolate h-[28rem] overflow-hidden rounded-3xl sm:h-[30rem] lg:h-[34rem]">
              <img
                src={HOW_IT_WORKS_IMAGE}
                alt=""
                style={{ objectPosition: HOW_IT_WORKS_STEPS[activeStepIndex].backgroundPosition }}
                className="absolute inset-0 -z-10 size-full object-cover transition-[object-position] duration-[1400ms] ease-[cubic-bezier(0.22,1,0.36,1)]"
              />
              {HOW_IT_WORKS_STEPS.map((step, index) => (
                <StepScene
                  key={step.title}
                  step={step}
                  isShown={hasScrolledIntoView && index === activeStepIndex}
                  progress={activeStepProgress}
                />
              ))}

            </div>

            <div className="flex flex-col justify-center">
              {/* Each step has its own short line on the left; the current step's line fills up in blue. */}
              <ol className="space-y-4">
                {HOW_IT_WORKS_STEPS.map((step, index) => {
                  const isActive = index === activeStepIndex
                  return (
                    <li key={step.title} className="relative py-3 pl-6 sm:pl-8">
                      <span className="absolute inset-y-0 left-0 w-0.5 overflow-hidden rounded-full bg-ink/10">
                        {isActive && (
                          <motion.span style={{ scaleY: activeStepProgress }} className="block size-full origin-top bg-sky" />
                        )}
                      </span>
                      <button
                        type="button"
                        onClick={() => showStep(index)}
                        aria-expanded={isActive}
                        className={`flex items-baseline gap-4 text-left text-2xl font-medium tracking-tight transition-colors duration-500 sm:text-3xl ${isActive ? 'text-ink' : 'text-ink/35 hover:text-ink/60'}`}
                      >
                        <span className={`transition-colors duration-500 ${isActive ? 'text-sky' : ''}`}>0{index + 1}</span>
                        {step.title}
                      </button>
                      {/* Opens by growing a grid row from 0 to full height, which the browser animates smoothly. */}
                      <div
                        className={`grid transition-[grid-template-rows,opacity] duration-700 ease-[cubic-bezier(0.22,1,0.36,1)] ${isActive ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0'}`}
                      >
                        <p className="overflow-hidden text-base leading-relaxed text-ink/65 sm:text-lg">
                          <span className="block pt-4">{step.text}</span>
                        </p>
                      </div>
                    </li>
                  )
                })}
              </ol>
              <Link to="/sign-up" className={`${inkPillButton} mt-10 self-start`}>
                Get started for free
                <ArrowIcon />
              </Link>
            </div>
          </div>
        </div>
      </div>
    </section>
  )
}

// One step's picture: a small label saying what the app is doing, and a card showing the result.
// Every step is always on the page; switching only fades them in and out, so the old and new steps blend.
function StepScene({
  step,
  isShown,
  progress,
}: {
  step: (typeof HOW_IT_WORKS_STEPS)[number]
  isShown: boolean
  progress: MotionValue<number>
}) {
  return (
    <motion.div
      variants={sceneVariants}
      initial="hidden"
      animate={isShown ? 'visible' : 'hidden'}
      aria-hidden={!isShown}
      className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-3 px-4"
    >
      <div className="flex items-center gap-3 rounded-full bg-white/85 py-1.5 pr-4 pl-4 shadow-[0_8px_24px_-8px_rgba(12,34,54,0.3)] ring-1 ring-white">
        <span className="font-heading text-lg">{step.status}</span>
        <span className="h-0.5 w-10 overflow-hidden rounded-full bg-ink/10">
          <motion.span style={{ scaleX: progress }} className="block size-full origin-left bg-sky" />
        </span>
      </div>
      {step.scene}
    </motion.div>
  )
}

// A small, simplified screen of the app: a header row, then rows of content.
function MiniAppCard({ children }: { children: ReactNode }) {
  return (
    <div className="w-full max-w-sm overflow-hidden rounded-2xl bg-white text-sm text-ink shadow-[0_24px_60px_-20px_rgba(12,34,54,0.5)] ring-1 ring-ink/5">
      {children}
    </div>
  )
}

function MiniAppCardHeader({ icon, title, meta }: { icon: ReactNode; title: string; meta: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3 border-b border-ink/8 bg-mist/70 px-4 py-3">
      <span className="flex min-w-0 items-center gap-2 font-medium">
        {icon}
        <span className="truncate">{title}</span>
      </span>
      <span className="shrink-0 text-xs text-ink/50">{meta}</span>
    </div>
  )
}

function MiniAppCardRow({ children }: { children: ReactNode }) {
  return (
    <motion.div variants={cardRowVariants} className="flex items-center gap-3 border-b border-ink/5 px-4 py-2.5 last:border-b-0">
      {children}
    </motion.div>
  )
}

// One fact read from the resume, with what kind of fact it is on the right.
function FactRow({ icon: Icon, label, detail, kind }: { icon: LucideIcon; label: string; detail?: string; kind: string }) {
  return (
    <MiniAppCardRow>
      <span className="grid size-7 shrink-0 place-items-center rounded-lg bg-sky/10 text-sky">
        <Icon className="size-3.5" />
      </span>
      <span className="min-w-0 flex-1 truncate">
        {label}
        {detail && <span className="text-ink/50"> · {detail}</span>}
      </span>
      <span className="shrink-0 text-xs text-ink/45">{kind}</span>
    </MiniAppCardRow>
  )
}

// One founder match, with the facts you share with them on the right.
function FounderRow({ initials, name, role, sharedFacts }: { initials: string; name: string; role: string; sharedFacts: string[] }) {
  return (
    <MiniAppCardRow>
      <span className="grid size-8 shrink-0 place-items-center rounded-full bg-sky/15 text-xs font-semibold text-sky-deep">
        {initials}
      </span>
      <span className="min-w-0 flex-1 leading-tight">
        <span className="block truncate">{name}</span>
        <span className="text-xs text-ink/50">{role}</span>
      </span>
      <span className="flex shrink-0 gap-1">
        {sharedFacts.map((fact) => (
          <span key={fact} className="rounded-full bg-sky/10 px-2 py-0.5 text-[11px] font-medium text-sky-deep">
            {fact}
          </span>
        ))}
      </span>
    </MiniAppCardRow>
  )
}

// A fact in the email, highlighted, with the number of the source it came from.
function SourcedFact({ sourceNumber, children }: { sourceNumber: number; children: ReactNode }) {
  return (
    <mark className="rounded bg-sky/10 px-1 text-sky-deep">
      {children}
      <sup className="ml-0.5 font-semibold">{sourceNumber}</sup>
    </mark>
  )
}

function DataSection({ stats, isServerWaking }: { stats: DatabaseStats | null; isServerWaking: boolean }) {
  return (
    <section id="the-data" className="scroll-mt-8 py-24 md:py-32">
      <div className="mx-auto max-w-6xl space-y-6 px-6">
        <SectionHeading eyebrow="The data">
          Our own database, <em>researched</em> founder by founder
        </SectionHeading>
        {isServerWaking && (
          <p className="flex items-center gap-2 text-sm text-ink/70">
            <span className="size-2 shrink-0 animate-pulse rounded-full bg-sky" />
            Waking up the server. Free hosting sleeps when idle, so this can take up to a minute.
          </p>
        )}

        <div className="pt-6">
          <DatabaseWall stats={stats} />
        </div>

        <DataPanel
          tag="Sources"
          title="Where the facts come from"
          text="We read only public pages. Every fact keeps the exact quote and the page it came from, so you can check it yourself."
          image={SOURCES_PANEL_IMAGE}
        >
          <ul className="grid grid-cols-1 gap-x-6 gap-y-4 sm:grid-cols-2">
            {DATA_SOURCES.map((source) => (
              <li key={source.name} className="flex items-center gap-3">
                <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-sky/10 text-sky">
                  <source.icon className="size-4" />
                </span>
                <span className="leading-tight">
                  <span className="block font-medium">{source.name}</span>
                  <span className="text-sm text-ink/55">{source.takes}</span>
                </span>
              </li>
            ))}
          </ul>
        </DataPanel>

        <DataPanel
          tag="Emails"
          title="How we find emails"
          text="We use addresses founders published, check that the company domain receives mail, then test common patterns with a verifier. A guess is always labelled as a guess."
          image={EMAIL_PANEL_IMAGE}
          imageFirst
        >
          <EmailConfidenceBar stats={stats} />
        </DataPanel>

        <p className="flex items-start gap-2 pt-4 text-sm text-ink/60 sm:items-center sm:justify-center">
          <ShieldCheck className="mt-0.5 size-4 shrink-0 text-sky sm:mt-0" />
          This is a demo: when you press send, the email goes to your own inbox, never to the founder.
        </p>
      </div>
    </section>
  )
}

// One grid of startup logos and our numbers together, so the proof and the size of the database read as one.
// "Founders" is the biggest tile on purpose: it is the number that matters most to someone writing emails.
// Tiles of different sizes pack into full rows (grid-flow-dense); while the numbers load, grey tiles hold their place.
function DatabaseWall({ stats }: { stats: DatabaseStats | null }) {
  const wallLogos = stats?.featured_startups.slice(0, WALL_LOGO_COUNT) ?? []
  const logosNotShownOnLaptops = stats ? stats.startups - WALL_LOGO_COUNT : 0
  const logosNotShownOnSmallScreens = stats ? stats.startups - WALL_LOGO_COUNT_SMALL_SCREENS : 0
  const tile = 'h-28 rounded-2xl bg-white ring-1 ring-ink/5 sm:h-32'

  return (
    <div className="grid grid-flow-dense grid-cols-2 gap-2 rounded-[2rem] bg-white/50 p-2 ring-1 ring-white md:grid-cols-4 lg:grid-cols-6">
      <div className="col-span-2 row-span-2 flex flex-col justify-between rounded-2xl bg-sky p-6 text-white sm:p-8">
        <span className="text-sm font-medium text-white/80">Researched one by one</span>
        <span>
          <span className="block font-heading text-8xl leading-none sm:text-9xl">{stats?.founders ?? '–'}</span>
          <span className="mt-2 block text-lg">founders of Indian YC startups</span>
        </span>
      </div>

      <WallNumber value={stats?.startups} label="Indian YC startups" className={tile} />
      <WallNumber value={stats?.founders_with_facts} label="founders with researched facts" className={tile} />
      <WallNumber value={stats?.verified_emails} label="verified email addresses" className={tile} />

      {stats
        ? wallLogos.map((startup, index) => (
            <div
              key={startup.name}
              className={`${tile} flex-col items-center justify-center gap-2 px-3 ${index < WALL_LOGO_COUNT_SMALL_SCREENS ? 'flex' : 'hidden lg:flex'}`}
            >
              <img src={startup.logo_url} alt="" className="size-9 rounded-lg object-contain" />
              <span className="max-w-full truncate text-sm font-semibold text-ink/75">{startup.name}</span>
            </div>
          ))
        : Array.from({ length: WALL_LOGO_COUNT }, (_, index) => (
            <div
              key={index}
              className={`${tile} animate-pulse bg-white/60 ${index < WALL_LOGO_COUNT_SMALL_SCREENS ? 'block' : 'hidden lg:block'}`}
            />
          ))}

      <div className={`${tile} flex flex-col items-center justify-center bg-sky/10 ring-sky/10`}>
        <span className="font-heading text-4xl leading-none text-sky-deep">
          <span className="lg:hidden">+{logosNotShownOnSmallScreens}</span>
          <span className="hidden lg:inline">+{logosNotShownOnLaptops}</span>
        </span>
        <span className="mt-1 text-sm text-ink/60">more startups</span>
      </div>
    </div>
  )
}

// A number tile two cells wide: the number in the heading font, the label under it.
function WallNumber({ value, label, className }: { value: number | undefined; label: string; className: string }) {
  return (
    <div className={`${className} col-span-2 flex flex-col justify-center px-6`}>
      <span className="font-heading text-5xl leading-none text-sky">{value ?? '–'}</span>
      <span className="mt-2 text-sm text-ink/60">{label}</span>
    </div>
  )
}

// A wide panel: a small tag, a title and a sentence, then one piece of evidence; and a painted picture beside it.
// The second panel puts its picture first, so the two panels zig-zag down the page.
function DataPanel({
  tag,
  title,
  text,
  image,
  imageFirst = false,
  children,
}: {
  tag: string
  title: string
  text: string
  image: string
  imageFirst?: boolean
  children: ReactNode
}) {
  return (
    <div className="grid overflow-hidden rounded-[2rem] bg-white p-2 ring-1 ring-ink/5 lg:grid-cols-2">
      <div className="flex flex-col p-6 sm:p-8 lg:p-10">
        <span className="w-fit rounded-full bg-sky/10 px-3 py-1 text-xs font-semibold tracking-[0.15em] text-sky-deep uppercase">
          {tag}
        </span>
        <h3 className="mt-5 font-heading text-4xl tracking-tight md:text-5xl">{title}</h3>
        <p className="mt-3 leading-relaxed text-ink/65">{text}</p>
        <div className="mt-8 border-t border-ink/8 pt-6 lg:mt-auto">{children}</div>
      </div>
      <img
        src={image}
        alt=""
        className={`h-64 w-full rounded-3xl object-cover sm:h-80 lg:h-full lg:min-h-[26rem] ${imageFirst ? 'lg:order-first' : ''}`}
      />
    </div>
  )
}

// How sure we are of each founder's email: one bar split into three parts, with a key under it.
function EmailConfidenceBar({ stats }: { stats: DatabaseStats | null }) {
  if (!stats) return <div className="h-2.5 animate-pulse rounded-full bg-ink/10" />

  const notFound = stats.founders - stats.verified_emails - stats.best_guess_emails
  const parts = [
    { label: 'verified', count: stats.verified_emails, color: 'bg-sky' },
    { label: 'best guess', count: stats.best_guess_emails, color: 'bg-sky/30' },
    { label: 'not found', count: notFound, color: 'bg-ink/15' },
  ]
  return (
    <div>
      <div className="flex h-2.5 gap-1 overflow-hidden rounded-full">
        {parts.map((part) => (
          <span key={part.label} style={{ flexGrow: part.count }} className={`rounded-full ${part.color}`} />
        ))}
      </div>
      <ul className="mt-4 flex flex-wrap gap-x-6 gap-y-2 text-sm text-ink/60">
        {parts.map((part) => (
          <li key={part.label} className="flex items-center gap-2">
            <span className={`size-2.5 rounded-full ${part.color}`} />
            <span className="font-heading text-2xl leading-none text-ink">{part.count}</span>
            {part.label}
          </li>
        ))}
      </ul>
    </div>
  )
}

function SiteFooter() {
  return (
    <footer className="relative isolate overflow-hidden bg-sky-pale">
      {/* Pinned to the bottom so the paper plane always shows; its top fades into the plain sky colour above. */}
      <img
        src={FOOTER_IMAGE}
        alt=""
        className="absolute inset-x-0 bottom-0 -z-10 h-104 w-full object-cover object-[65%_100%] mask-[linear-gradient(to_bottom,transparent,black_30%)] sm:h-144 lg:h-192"
      />
      <div className="mx-auto max-w-[1440px] px-5 pt-20 pb-76 sm:px-9 sm:pb-100 md:pt-28 lg:px-14 lg:pb-116">
        <div className="grid gap-12 lg:grid-cols-[1fr_auto] lg:items-end">
          <div>
            <h2 className="max-w-2xl font-heading text-4xl leading-[1.05] tracking-tight text-balance md:text-6xl">
              Write your first <em className="text-sky-deep">good</em> cold email today
            </h2>
            <Link to="/sign-up" className={`${inkPillButton} mt-8`}>
              Get started
              <ArrowIcon />
            </Link>
          </div>
          <nav className="grid grid-cols-2 gap-x-16 sm:w-fit">
            {FOOTER_LINK_GROUPS.map((group) => (
              <div key={group.title}>
                <p className="font-heading text-xl">{group.title}</p>
                <ul className="mt-4 space-y-3 text-ink/70">
                  {group.links.map((link) => (
                    <li key={link.label}>
                      {link.to.startsWith('#') ? (
                        <a href={link.to} className={navLinkWithUnderline}>{link.label}</a>
                      ) : (
                        <Link to={link.to} className={navLinkWithUnderline}>{link.label}</Link>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </nav>
        </div>
        <div className="mt-14 flex flex-col gap-3 border-t border-ink/10 pt-6 text-sm text-ink/60 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-4">
            <Wordmark className="text-ink" />
            <span>© 2026</span>
          </div>
          <p>Made for job seekers writing to Indian YC founders. Demo emails go only to you.</p>
        </div>
      </div>
    </footer>
  )
}
