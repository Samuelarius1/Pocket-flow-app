import { ArrowUp, Bot, Clock3, MoreHorizontal, Plus, Sparkles, X } from 'lucide-react'
import { useState } from 'react'
import { apiFetch } from '../api'

const suggestions = ['Where is my money going?', 'Help me build a budget', 'How can I save more?']
const aiEndpoint = import.meta.env.VITE_AI_ENDPOINT_URL || (import.meta.env.PROD ? '/api/assistant' : '')

export function AssistantPanel({ onClose }: { onClose: () => void }) {
  const [question, setQuestion] = useState('')
  const [answer, setAnswer] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const submit = async (event: React.FormEvent) => {
    event.preventDefault()
    const prompt = question.trim()
    if (!prompt || busy) return
    if (!aiEndpoint) {
      setError('The secure AI endpoint is not configured for this environment yet.')
      return
    }

    setBusy(true)
    setAnswer('')
    setError('')
    try {
      const tokenResponse = await apiFetch('/api/ai-token', {
        method: 'POST',
        credentials: 'include',
      })
      const tokenResult = await tokenResponse.json().catch(() => ({})) as { token?: string; error?: string }
      if (!tokenResponse.ok || !tokenResult.token) {
        throw new Error(tokenResult.error || 'Sign in to use the assistant.')
      }

      const response = await fetch(aiEndpoint, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${tokenResult.token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ question: prompt }),
      })
      const result = await response.json().catch(() => ({})) as { answer?: string; error?: string }
      if (!response.ok || typeof result.answer !== 'string') {
        throw new Error(result.error || 'The assistant could not respond right now.')
      }
      setAnswer(result.answer)
      setQuestion('')
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'The assistant could not respond right now.')
    } finally {
      setBusy(false)
    }
  }

  return <div className="assistant-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}><aside className="assistant-panel" aria-label="My PF Assistant"><header className="assistant-header"><div className="assistant-title"><span className="assistant-logo"><Sparkles size={17}/></span><div><strong>My PF Assistant</strong><span><i/> {busy ? 'Thinking…' : 'Secure AI assistant'}</span></div></div><div className="assistant-tools"><button aria-label="Conversation history"><Clock3 size={17}/></button><button aria-label="New conversation" onClick={() => { setQuestion(''); setAnswer(''); setError('') }}><Plus size={18}/></button><button aria-label="Close assistant" onClick={onClose} className="assistant-close"><X size={18}/></button></div></header><div className="assistant-body"><div className="assistant-welcome"><div className="assistant-welcome-mark"><Bot size={25}/><span><Sparkles size={13}/></span></div><p className="eyebrow">A LITTLE MORE CLARITY</p><h2>Money questions<br/>are good questions.</h2><p className="assistant-description">Ask for practical guidance. Your financial records are never included in the request.</p></div><div className="suggestion-heading"><span>TRY ASKING</span><button aria-label="More suggestions"><MoreHorizontal size={16}/></button></div><div className="suggestion-list">{suggestions.map((item) => <button key={item} onClick={() => setQuestion(item)}>{item}<ArrowUp size={14}/></button>)}</div>{busy && <div className="assistant-note" role="status">Preparing a private response…</div>}{answer && <div className="assistant-note" role="status">{answer}</div>}{error && <div className="assistant-note" role="alert">{error}</div>}</div><form className="assistant-composer" onSubmit={submit}><textarea aria-label="Ask My PF Assistant" placeholder="Ask about your money…" value={question} onChange={(event) => setQuestion(event.target.value)} rows={2}/><div className="composer-footer"><span><i/> AI Gateway</span><button className="send-button" aria-label="Send question" disabled={!question.trim() || busy}><ArrowUp size={17}/></button></div></form><p className="assistant-disclaimer">Your question is sent securely to AI Gateway. No account data is attached.</p></aside></div>
}
