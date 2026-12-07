import { ArrowRight } from 'lucide-react'

export function GoogleSignInButton({ disabled, onClick }: { disabled: boolean; onClick: () => void }) {
  return <button className="button button-secondary google-signin-button" type="button" disabled={disabled} onClick={onClick}>
    <span aria-hidden="true" className="google-mark">G</span>
    Continue with Google
    <ArrowRight size={15}/>
  </button>
}
