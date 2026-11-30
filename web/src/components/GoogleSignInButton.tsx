import { useEffect, useRef, useState } from 'react'

const googleClientID = import.meta.env.VITE_GOOGLE_CLIENT_ID || ''

type GoogleCredentialResponse = { credential?: string }
type GoogleButtonOptions = { theme: 'outline'; size: 'large'; text: 'continue_with'; shape: 'rectangular'; width: number }

declare global {
  interface Window {
    google?: {
      accounts: {
        id: {
          initialize: (options: { client_id: string; callback: (response: GoogleCredentialResponse) => void }) => void
          renderButton: (container: HTMLElement, options: GoogleButtonOptions) => void
        }
      }
    }
  }
}

export function GoogleSignInButton({ disabled, onCredential }: { disabled: boolean; onCredential: (credential: string) => void }) {
  const containerRef = useRef<HTMLDivElement>(null)
  const onCredentialRef = useRef(onCredential)
  const [status, setStatus] = useState('Loading Google sign-in…')

  useEffect(() => {
    onCredentialRef.current = onCredential
  }, [onCredential])

  useEffect(() => {
    if (!googleClientID) {
      setStatus('Google sign-in is not configured for this build.')
      return
    }
    let active = true
    let script = document.getElementById('google-identity-services') as HTMLScriptElement | null
    let observer: ResizeObserver | undefined
    let initialized = false

    const renderButton = () => {
      const container = containerRef.current
      if (!container || !window.google?.accounts.id) return
      container.replaceChildren()
      window.google.accounts.id.renderButton(container, {
        theme: 'outline',
        size: 'large',
        text: 'continue_with',
        shape: 'rectangular',
        width: Math.min(360, Math.max(200, Math.floor(container.parentElement?.clientWidth ?? container.clientWidth))),
      })
    }

    const initialize = () => {
      if (!active || !containerRef.current || !window.google?.accounts.id) return
      if (!initialized) {
        window.google.accounts.id.initialize({
          client_id: googleClientID,
          callback: (response) => {
            if (!response.credential) {
              setStatus('Google did not return a sign-in credential. Please try again.')
              return
            }
            onCredentialRef.current(response.credential)
          },
        })
        initialized = true
      }
      renderButton()
      observer ??= new ResizeObserver(renderButton)
      observer.observe(containerRef.current.parentElement ?? containerRef.current)
      setStatus('')
    }

    const failed = () => {
      if (active) setStatus('Google sign-in could not load. Check your connection and try again.')
    }

    if (window.google?.accounts.id) {
      initialize()
    } else {
      const appendScript = !script
      if (!script) {
        script = document.createElement('script')
        script.id = 'google-identity-services'
        script.src = 'https://accounts.google.com/gsi/client'
        script.async = true
        script.defer = true
      }
      script.addEventListener('load', initialize)
      script.addEventListener('error', failed)
      if (appendScript) document.head.appendChild(script)
    }

    return () => {
      active = false
      observer?.disconnect()
      script?.removeEventListener('load', initialize)
      script?.removeEventListener('error', failed)
    }
  }, [])

  return <div className="google-signin-control" aria-disabled={disabled}>
    <div ref={containerRef} aria-label="Continue with Google" aria-disabled={disabled} />
    {status && <p className="google-signin-status" role="status">{status}</p>}
  </div>
}
