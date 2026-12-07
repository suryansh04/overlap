import { createContext, use, useEffect, useState, type ReactNode } from 'react'
import { useNavigate } from 'react-router'
import type { Session } from '@supabase/supabase-js'

import { clearSavedAnswers } from '@/hooks/use-api-data'
import { supabase } from '@/lib/supabase'

type AuthSessionState = { session: Session | null; isCheckingSession: boolean }

const AuthSessionContext = createContext<AuthSessionState>({ session: null, isCheckingSession: true })

export function AuthSessionProvider({ children }: { children: ReactNode }) {
  const [authSessionState, setAuthSessionState] = useState<AuthSessionState>({
    session: null,
    isCheckingSession: true,
  })

  useEffect(() => {
    // Supabase reports the saved session first, then every change after it.
    const { data } = supabase.auth.onAuthStateChange((event, session) => {
      // The next person on this computer must not see the last person's saved pages.
      if (event === 'SIGNED_OUT') clearSavedAnswers()
      setAuthSessionState({ session, isCheckingSession: false })
    })
    return () => data.subscription.unsubscribe()
  }, [])

  return <AuthSessionContext.Provider value={authSessionState}>{children}</AuthSessionContext.Provider>
}

export function useAuthSession() {
  return use(AuthSessionContext)
}

export function useSignOut() {
  const navigate = useNavigate()
  return async () => {
    // This device only, as the screens say; other devices stay signed in.
    await supabase.auth.signOut({ scope: 'local' })
    navigate('/')
  }
}
