import { Navigate, Outlet } from 'react-router'

import { useProfile } from '@/hooks/use-profile'

// New users set up their profile first, because ranking and drafts need to know who they are.
// The page starts loading while we check, so everyone else does not wait for this check first.
export function RequireOnboarding() {
  const { profile } = useProfile()
  if (profile && !profile.onboarded_at) return <Navigate to="/onboarding" replace />
  return <Outlet />
}
