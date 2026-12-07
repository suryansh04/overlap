import { Suspense, useEffect, type ComponentType } from 'react'
import { ReactLenis, useLenis } from 'lenis/react'
import 'lenis/dist/lenis.css'
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router'

import { APP_PAGES, AppShell } from '@/components/app-shell'
import { CrashScreen, lazyPage, PageLoading } from '@/components/page-loading'
import { RequireOnboarding } from '@/components/require-onboarding'
import { RequireSignIn } from '@/components/require-sign-in'
import { AuthSessionProvider } from '@/lib/auth-session'

// Each page is downloaded only when it is opened, so the homepage loads without the app's code.
const AuthPage = lazyPage(() => import('@/pages/AuthPage'))
const LandingPage = lazyPage(() => import('@/pages/LandingPage'))
const OnboardingPage = lazyPage(() => import('@/pages/OnboardingPage'))
const PeoplePage = lazyPage(() => import('@/pages/PeoplePage'))
const MessagesPage = lazyPage(() => import('@/pages/MessagesPage'))
const TrackerPage = lazyPage(() => import('@/pages/TrackerPage'))
const DashboardPage = lazyPage(() => import('@/pages/DashboardPage'))
const SettingsPage = lazyPage(() => import('@/pages/SettingsPage'))

const APP_PAGE_COMPONENTS: Record<string, ComponentType> = {
  '/dashboard': DashboardPage,
  '/people': PeoplePage,
  '/messages': MessagesPage,
  '/tracker': TrackerPage,
  '/settings': SettingsPage,
}

export default function App() {
  return (
    <ReactLenis root options={{ anchors: true }}>
      <AuthSessionProvider>
        <BrowserRouter>
          <ScrollToTopOnPageChange />
          <CrashScreen>
            <Suspense fallback={<PageLoading />}>
              <Routes>
                <Route path="/" element={<LandingPage />} />
                <Route path="/sign-in" element={<AuthPage mode="sign-in" />} />
                <Route path="/sign-up" element={<AuthPage mode="sign-up" />} />
                <Route element={<RequireSignIn />}>
                  <Route path="/onboarding" element={<OnboardingPage />} />
                  <Route element={<RequireOnboarding />}>
                    <Route element={<AppShell />}>
                      {APP_PAGES.map((page) => {
                        const PageComponent = APP_PAGE_COMPONENTS[page.path]
                        return <Route key={page.path} path={page.path} element={<PageComponent />} />
                      })}
                    </Route>
                  </Route>
                </Route>
                {/* The Tracker used to be called Pipeline; old links still work. */}
                <Route path="/pipeline" element={<Navigate to="/tracker" replace />} />
                <Route path="*" element={<Navigate to="/" replace />} />
              </Routes>
            </Suspense>
          </CrashScreen>
        </BrowserRouter>
      </AuthSessionProvider>
    </ReactLenis>
  )
}

// Opening another page (say, Sign up from the footer) should start at its top, not where the last page was scrolled.
function ScrollToTopOnPageChange() {
  const { pathname } = useLocation()
  const lenis = useLenis()
  useEffect(() => {
    lenis?.scrollTo(0, { immediate: true })
  }, [pathname, lenis])
  return null
}
