import { createClient } from '@supabase/supabase-js'

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL
const supabaseKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY

if (!supabaseUrl || !supabaseKey) {
  throw new Error('Supabase is not configured for this build. Add the public project URL and publishable key.')
}

export const supabase = createClient(supabaseUrl, supabaseKey, {
  auth: {
    autoRefreshToken: true,
    detectSessionInUrl: true,
    persistSession: true,
  },
})

export function currentRedirectUrl(): string {
  return import.meta.env.VITE_SUPABASE_REDIRECT_URL || `${window.location.origin}/auth/callback`
}

export async function completeSupabaseAuthCallback(): Promise<void> {
  const callback = new URL(window.location.href)
  const code = callback.searchParams.get('code')
  if (!code || !callback.pathname.startsWith('/auth/callback')) return
  const { error } = await supabase.auth.exchangeCodeForSession(code)
  callback.searchParams.delete('code')
  window.history.replaceState({}, document.title, `${callback.pathname === '/auth/callback' ? '/' : callback.pathname}${callback.search}${callback.hash}`)
  if (error) throw error
}
