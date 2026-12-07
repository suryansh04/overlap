import { Navigate, Outlet, useLocation } from 'react-router'

import { useAuthSession } from '@/lib/auth-session'

export function RequireSignIn() {
  const { session, isCheckingSession, hasJustSignedOut } = useAuthSession()
  const location = useLocation()

  // Wait for Supabase to read the saved session, so a signed-in user is not bounced to sign in for a moment.
  if (isCheckingSession) return null
  if (!session && hasJustSignedOut) return <Navigate to="/" replace />
  if (!session) return <Navigate to="/sign-in" replace state={{ returnTo: location.pathname }} />
  return <Outlet />
}
