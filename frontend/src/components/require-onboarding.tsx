import { Loader2 } from 'lucide-react'
import { Navigate, Outlet } from 'react-router'

import { useProfile } from '@/hooks/use-profile'
import { useAuthSession } from '@/lib/auth-session'

// Remembers who finished setup on this device, so returning users see their page at once
// while a new user waits for the profile check instead of seeing the dashboard flash first.
const ONBOARDED_USER_KEY = 'overlap-onboarded-user'

export function RequireOnboarding() {
  const { session } = useAuthSession()
  const { profile, loadError } = useProfile()
  const userId = session?.user.id ?? ''
  const finishedSetupBefore = localStorage.getItem(ONBOARDED_USER_KEY) === userId

  if (profile && !profile.onboarded_at) return <Navigate to="/onboarding" replace />
  if (profile?.onboarded_at && !finishedSetupBefore) localStorage.setItem(ONBOARDED_USER_KEY, userId)
  if (!profile && !finishedSetupBefore && !loadError) {
    return (
      <div className="grid min-h-svh place-items-center text-muted-foreground" aria-label="Loading">
        <Loader2 className="size-6 animate-spin" />
      </div>
    )
  }
  return <Outlet />
}
