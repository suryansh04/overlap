import { Navigate, Outlet } from 'react-router'

import { useProfile } from '@/hooks/use-profile'

// New users set up their profile first, because ranking and drafts need to know who they are.
export function RequireOnboarding() {
  const { profile, loadError } = useProfile()

  // If the server cannot be reached, still open the app, so the user is not stuck on a blank page.
  if (loadError) return <Outlet />
  if (!profile) return null
  if (!profile.onboarded_at) return <Navigate to="/onboarding" replace />
  return <Outlet />
}
