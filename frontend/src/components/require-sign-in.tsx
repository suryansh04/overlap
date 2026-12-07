import { Navigate, Outlet, useLocation } from 'react-router'

import { useAuthSession } from '@/lib/auth-session'

// App pages need an account. Signed-out visitors go to sign in, and come back to this page afterwards.
export function RequireSignIn() {
  const { session, isCheckingSession } = useAuthSession()
  const location = useLocation()

  // Wait for Supabase to read the saved session, so a signed-in user is not bounced to sign in for a moment.
  if (isCheckingSession) return null
  if (!session) return <Navigate to="/sign-in" replace state={{ returnTo: location.pathname }} />
  return <Outlet />
}
