import { supabase } from '@/lib/supabase'

const API_URL = import.meta.env.VITE_API_URL

type ApiRequest = { method?: 'GET' | 'POST' | 'PUT' | 'DELETE'; body?: object | FormData }

// Every call to our server goes through here. When someone is signed in, we send their sign-in token
// so the server knows whose data to return.
export async function fetchFromApi<ResponseBody>(path: string, { method = 'GET', body }: ApiRequest = {}) {
  const { data } = await supabase.auth.getSession()
  const headers: Record<string, string> = {}
  if (data.session) headers.Authorization = `Bearer ${data.session.access_token}`
  // A file upload sets its own content type; everything else is JSON.
  if (body && !(body instanceof FormData)) headers['Content-Type'] = 'application/json'

  const response = await fetch(`${API_URL}${path}`, {
    method,
    headers,
    body: body instanceof FormData ? body : body && JSON.stringify(body),
  })
  if (!response.ok) {
    // Our server explains what went wrong in "detail"; show that to the user when it is there.
    const errorBody = await response.json().catch(() => null)
    throw new Error(typeof errorBody?.detail === 'string' ? errorBody.detail : `The server answered ${response.status}.`)
  }
  return (await response.json()) as ResponseBody
}
