import { createContext, use, useEffect, useState, type ReactNode } from 'react'
import type { Session } from '@supabase/supabase-js'

import { clearSavedAnswers } from '@/hooks/use-api-data'
import { supabase } from '@/lib/supabase'

type AuthSessionState = { session: Session | null; isCheckingSession: boolean; hasJustSignedOut: boolean }

const AuthSessionContext = createContext<AuthSessionState>({
  session: null,
  isCheckingSession: true,
  hasJustSignedOut: false,
})

export function AuthSessionProvider({ children }: { children: ReactNode }) {
  const [authSessionState, setAuthSessionState] = useState<AuthSessionState>({
    session: null,
    isCheckingSession: true,
    hasJustSignedOut: false,
  })

  useEffect(() => {
    const { data } = supabase.auth.onAuthStateChange((event, session) => {
      // The next person on this computer must not see the last person's saved pages.
      if (event === 'SIGNED_OUT') clearSavedAnswers()
      setAuthSessionState({ session, isCheckingSession: false, hasJustSignedOut: event === 'SIGNED_OUT' })
    })
    return () => data.subscription.unsubscribe()
  }, [])

  return <AuthSessionContext.Provider value={authSessionState}>{children}</AuthSessionContext.Provider>
}

export function useAuthSession() {
  return use(AuthSessionContext)
}

// RequireSignIn then takes the user to the homepage.
export function useSignOut() {
  // This device only, as the screens say; other devices stay signed in.
  return () => supabase.auth.signOut({ scope: 'local' })
}
