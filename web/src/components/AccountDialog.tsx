import { useEffect, useState, type FormEvent } from 'react'
import { ArrowRight, KeyRound, ShieldCheck, X } from 'lucide-react'
import { GoogleSignInButton } from './GoogleSignInButton'
import { currentRedirectUrl, supabase } from '../supabase'
import './account-dialog.css'

export type AccountUser = { id: string; email: string; displayName: string }

export function AccountDialog({ onClose, onAuthenticated }: { onClose: () => void; onAuthenticated: (user: AccountUser) => void | Promise<void> }) {
  const [mode, setMode] = useState<'login' | 'register'>('login')
  const [displayName, setDisplayName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [success, setSuccess] = useState(false)
  const [confirmationPending, setConfirmationPending] = useState(false)

  useEffect(() => {
    const handlePageShow = (event: PageTransitionEvent) => {
      if (event.persisted) setBusy(false)
    }
    window.addEventListener('pageshow', handlePageShow)
    return () => window.removeEventListener('pageshow', handlePageShow)
  }, [])

  const finishSignIn = async () => {
    const { data: { user }, error } = await supabase.auth.getUser()
    if (error || !user) throw new Error('Your account could not be verified. Please sign in again.')
    await onAuthenticated({ id: user.id, email: user.email ?? email, displayName: user.user_metadata?.display_name ?? displayName })
  }

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setBusy(true)
    setError('')
    try {
      if (mode === 'register') {
        const { data, error } = await supabase.auth.signUp({
          email: email.trim(),
          password,
          options: { emailRedirectTo: currentRedirectUrl(), data: { display_name: displayName.trim().slice(0, 100) } },
        })
        if (error) {
          const code = 'code' in error ? String(error.code) : ''
          if (code === 'weak_password') throw new Error('Choose a stronger password that meets the listed requirements.')
          if (error.status === 429) throw new Error('Too many attempts. Please wait before trying again.')
          throw new Error('Unable to create the account right now. Check your details and try again.')
        }
        if (!data.session) {
          setConfirmationPending(true)
          setSuccess(true)
          return
        }
      } else {
        const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password })
        if (error) {
          if (error.status === 429) throw new Error('Too many attempts. Please wait before trying again.')
          throw new Error('Invalid email or password.')
        }
      }
      await finishSignIn()
      setSuccess(true)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unable to connect right now. Check your connection and try again.')
    } finally {
      setBusy(false)
    }
  }

  const signInWithGoogle = async () => {
    setBusy(true)
    setError('')
    try {
      const { error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: { redirectTo: currentRedirectUrl() },
      })
      if (error) {
        setError('Google sign-in is not available yet. The provider must be configured for this Supabase project.')
        setBusy(false)
      }
    } catch {
      setError('Unable to start Google sign-in. Check your connection and try again.')
      setBusy(false)
    }
  }

  return <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}><section className="account-modal" role="dialog" aria-modal="true" aria-labelledby="account-title"><button className="modal-close" aria-label="Close" onClick={onClose}><X size={18}/></button><div className="modal-icon"><ShieldCheck size={21}/></div><p className="eyebrow">SECURE BY DESIGN</p><h2 id="account-title">{success ? 'Your settings can travel with you.' : mode === 'register' ? 'Create your PocketFlow account' : 'Welcome back'}</h2>{success ? <><p>{confirmationPending ? 'Check your email for the confirmation link. Once confirmed, return here to sign in and sync your PocketFlow data.' : 'Your account is ready. Preferences and saved records sync securely across your devices whenever you are online.'}</p><button className="button button-primary" onClick={onClose}>{confirmationPending ? 'Close' : 'Continue to PocketFlow'} {!confirmationPending && <ArrowRight size={15}/>}</button></> : <><p>{mode === 'register' ? 'Create an account to keep your preferences in sync across devices.' : 'Sign in to sync your PocketFlow preferences.'}</p><GoogleSignInButton disabled={busy} onClick={() => void signInWithGoogle()} /><div className="account-divider"><span>or continue with email</span></div><form className="account-form" onSubmit={(event) => void submit(event)}>{mode === 'register' && <label className="form-field"><span>Display name</span><input required maxLength={100} autoComplete="name" value={displayName} onChange={(event) => setDisplayName(event.target.value)} placeholder="Your name"/></label>}<label className="form-field"><span>Email address</span><input required type="email" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} placeholder="you@example.com"/></label><label className="form-field"><span>Password {mode === 'register' && <small>(12 characters minimum)</small>}</span><input required minLength={mode === 'register' ? 12 : 1} maxLength={72} type="password" autoComplete={mode === 'register' ? 'new-password' : 'current-password'} value={password} onChange={(event) => setPassword(event.target.value)} placeholder="••••••••••••"/></label>{error && <p className="form-error" role="alert">{error}</p>}<button className="button button-primary account-submit" disabled={busy}>{busy ? 'Please wait…' : mode === 'register' ? 'Create account' : 'Sign in'} <ArrowRight size={15}/></button></form><button className="account-mode-toggle" onClick={() => { setMode(mode === 'register' ? 'login' : 'register'); setError('') }}>{mode === 'register' ? 'Already have an account? Sign in' : 'New to PocketFlow? Create an account'}</button><p className="account-security"><KeyRound size={12}/> Supabase Auth protects sign-in; row-level security keeps saved data scoped to your account.</p></>}</section></div>
}
