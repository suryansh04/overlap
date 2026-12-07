import { lazy, Suspense, useEffect, type ComponentType } from 'react'
import { ReactLenis, useLenis } from 'lenis/react'
import 'lenis/dist/lenis.css'
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router'

import { APP_PAGES, AppShell } from '@/components/app-shell'
import { RequireOnboarding } from '@/components/require-onboarding'
import { RequireSignIn } from '@/components/require-sign-in'
import { AuthSessionProvider } from '@/lib/auth-session'

// Each page is downloaded only when it is opened, so the homepage loads without the app's code.
const AppPagePlaceholder = lazy(() => import('@/pages/AppPagePlaceholder'))
const AuthPage = lazy(() => import('@/pages/AuthPage'))
const LandingPage = lazy(() => import('@/pages/LandingPage'))
const OnboardingPage = lazy(() => import('@/pages/OnboardingPage'))
const PeoplePage = lazy(() => import('@/pages/PeoplePage'))
const MessagesPage = lazy(() => import('@/pages/MessagesPage'))
const PipelinePage = lazy(() => import('@/pages/PipelinePage'))
const DashboardPage = lazy(() => import('@/pages/DashboardPage'))

// App pages that are built; the rest show a placeholder until their step.
const BUILT_APP_PAGES: Record<string, ComponentType> = { '/dashboard': DashboardPage, '/people': PeoplePage, '/messages': MessagesPage, '/pipeline': PipelinePage }

export default function App() {
  return (
    <ReactLenis root options={{ anchors: true }}>
      <AuthSessionProvider>
        <BrowserRouter>
          <ScrollToTopOnPageChange />
          <Suspense>
            <Routes>
              <Route path="/" element={<LandingPage />} />
              <Route path="/sign-in" element={<AuthPage mode="sign-in" />} />
              <Route path="/sign-up" element={<AuthPage mode="sign-up" />} />
              <Route element={<RequireSignIn />}>
                <Route path="/onboarding" element={<OnboardingPage />} />
                <Route element={<RequireOnboarding />}>
                  <Route element={<AppShell />}>
                    {APP_PAGES.map((page) => {
                      const BuiltPage = BUILT_APP_PAGES[page.path]
                      return <Route key={page.path} path={page.path} element={BuiltPage ? <BuiltPage /> : <AppPagePlaceholder page={page} />} />
                    })}
                  </Route>
                </Route>
              </Route>
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </Suspense>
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
