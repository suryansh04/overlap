import { useEffect } from 'react'
import { ReactLenis, useLenis } from 'lenis/react'
import 'lenis/dist/lenis.css'
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router'

import { APP_PAGES, AppShell } from '@/components/app-shell'
import { RequireOnboarding } from '@/components/require-onboarding'
import { RequireSignIn } from '@/components/require-sign-in'
import { AuthSessionProvider } from '@/lib/auth-session'
import AppPagePlaceholder from '@/pages/AppPagePlaceholder'
import AuthPage from '@/pages/AuthPage'
import LandingPage from '@/pages/LandingPage'
import OnboardingPage from '@/pages/OnboardingPage'

export default function App() {
  return (
    // Lenis makes the mouse wheel glide instead of jumping, and smooths clicks on "#section" links too.
    <ReactLenis root options={{ anchors: true }}>
      <AuthSessionProvider>
        <BrowserRouter>
          <ScrollToTopOnPageChange />
          <Routes>
            <Route path="/" element={<LandingPage />} />
            <Route path="/sign-in" element={<AuthPage mode="sign-in" />} />
            <Route path="/sign-up" element={<AuthPage mode="sign-up" />} />
            <Route element={<RequireSignIn />}>
              <Route path="/onboarding" element={<OnboardingPage />} />
              <Route element={<RequireOnboarding />}>
                <Route element={<AppShell />}>
                  {APP_PAGES.map((page) => (
                    <Route key={page.path} path={page.path} element={<AppPagePlaceholder page={page} />} />
                  ))}
                </Route>
              </Route>
            </Route>
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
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
