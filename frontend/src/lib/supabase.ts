import { createClient } from '@supabase/supabase-js'

// The publishable key is safe in the browser: the database rules decide what each signed-in user can see.
export const supabase = createClient(
  import.meta.env.VITE_SUPABASE_URL,
  import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY,
)
