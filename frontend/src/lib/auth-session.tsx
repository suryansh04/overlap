import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import type { Session } from '@supabase/supabase-js'

import { supabase } from '@/lib/supabase'

type AuthSessionState = { session: Session | null; isCheckingSession: boolean }

const AuthSessionContext = createContext<AuthSessionState>({ session: null, isCheckingSession: true })

// Keeps one copy of "who is signed in" for the whole app, and updates it on sign in, sign out
// and when Google sends the user back.
export function AuthSessionProvider({ children }: { children: ReactNode }) {
  const [authSessionState, setAuthSessionState] = useState<AuthSessionState>({
    session: null,
    isCheckingSession: true,
  })

  useEffect(() => {
    // Supabase reports the saved session first, then every change after it.
    const { data } = supabase.auth.onAuthStateChange((_event, session) => {
      setAuthSessionState({ session, isCheckingSession: false })
    })
    return () => data.subscription.unsubscribe()
  }, [])

  return <AuthSessionContext.Provider value={authSessionState}>{children}</AuthSessionContext.Provider>
}

export function useAuthSession() {
  return useContext(AuthSessionContext)
}
