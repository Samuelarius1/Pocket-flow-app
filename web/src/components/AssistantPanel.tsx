import { ArrowUp, Bot, Clock3, Plus, Sparkles, X } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { supabase } from '../supabase'
import './AssistantPanel.css'

type Message = { role: 'user' | 'assistant'; content: string }
const suggestions = ['Where is my money going?', 'Help me build a budget', 'How can I save more?']

export function AssistantPanel({ onClose, onSignIn }: { onClose: () => void; onSignIn: () => void }) {
  const [question, setQuestion] = useState('')
  const [messages, setMessages] = useState<Message[]>([])
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const prompt = question.trim()
    if (!prompt || busy) return
    setNotice('')
    setBusy(true)
    try {
      const { data: { session } } = await supabase.auth.getSession()
      if (!session) {
        onSignIn()
        setNotice('Sign in to use your PocketFlow assistant.')
        return
      }
      const response = await fetch('/api/assistant', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.access_token}` },
        body: JSON.stringify({ question: prompt }),
      })
      const result = await response.json() as { answer?: string; error?: string }
      if (response.status === 401) {
        onSignIn()
        throw new Error('Please sign in again to continue.')
      }
      if (!response.ok || !result.answer) throw new Error(result.error || 'The assistant could not respond. Please try again.')
      setMessages((current) => [...current, { role: 'user', content: prompt }, { role: 'assistant', content: result.answer! }])
      setQuestion('')
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'The assistant could not respond. Please try again.')
    } finally {
      setBusy(false)
    }
  }

  return <div className="assistant-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}>
    <aside className="assistant-panel" aria-label="My PF Assistant">
      <header className="assistant-header"><div className="assistant-title"><span className="assistant-logo"><Sparkles size={17}/></span><div><strong>My PF Assistant</strong><span><i/> OpenAI via Vercel AI Gateway</span></div></div><div className="assistant-tools"><button aria-label="New conversation" onClick={() => { setQuestion(''); setMessages([]); setNotice('') }}><Plus size={18}/></button><button aria-label="Close assistant" onClick={onClose} className="assistant-close"><X size={18}/></button></div></header>
      <div className="assistant-body" aria-live="polite">
        {messages.length === 0 ? <div className="assistant-welcome"><div className="assistant-welcome-mark"><Bot size={25}/><span><Sparkles size={13}/></span></div><p className="eyebrow">A LITTLE MORE CLARITY</p><h2>Money questions<br/>are good questions.</h2><p className="assistant-description">Ask for practical help with everyday budgeting and saving. Your question is sent securely to an OpenAI model; your PocketFlow records are not shared automatically. Google sign-in verifies PocketFlow only—it does not connect a ChatGPT account or subscription.</p></div> : <div className="assistant-conversation" role="log" aria-label="Conversation">{messages.map((message, index) => <article className={`assistant-message assistant-message-${message.role}`} key={`${index}-${message.role}`}><span>{message.role === 'user' ? 'You' : 'PocketFlow assistant'}</span><p>{message.content}</p></article>)}{busy && <p className="assistant-thinking" role="status">Thinking…</p>}</div>}
        {messages.length === 0 && <><div className="suggestion-heading"><span>TRY ASKING</span><button aria-label="Suggestions"><Clock3 size={16}/></button></div><div className="suggestion-list">{suggestions.map((item) => <button key={item} onClick={() => setQuestion(item)}>{item}<ArrowUp size={14}/></button>)}</div></>}
        {notice && <div className="assistant-note" role="alert">{notice}</div>}
      </div>
      <form className="assistant-composer" onSubmit={(event) => void submit(event)}><textarea aria-label="Ask My PF Assistant" placeholder="Ask about your money…" value={question} onChange={(event) => setQuestion(event.target.value)} maxLength={2000} rows={2}/><div className="composer-footer"><span><i/> Private, authenticated request</span><button className="send-button" aria-label="Send question" disabled={!question.trim() || busy}>{busy ? <span className="assistant-spinner" aria-label="Sending"/> : <ArrowUp size={17}/>}</button></div></form>
      <p className="assistant-disclaimer">AI can make mistakes. This is general information, not financial advice.</p>
    </aside>
  </div>
}
