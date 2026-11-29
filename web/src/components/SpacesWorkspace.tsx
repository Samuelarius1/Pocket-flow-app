import { useState, type FormEvent } from 'react'
import { ArrowRight, BriefcaseBusiness, ChartNoAxesCombined, Clock3, CreditCard, LayoutDashboard, Pencil, Plus, ReceiptText, ShoppingBasket, Target, Trash2, X } from 'lucide-react'
import type { PocketSpace, SpaceModule } from '../offline-store'
import './SpacesWorkspace.css'

type Props = { spaces: PocketSpace[]; activeSpaceId: string; onChange: (spaces: PocketSpace[]) => void; onSelectSpace: (id: string) => void }
type SpaceDraft = { id: string; name: string; modules: SpaceModule[] }

const modules: { id: SpaceModule; label: string; description: string; icon: typeof LayoutDashboard }[] = [
  { id: 'overview', label: 'Overview', description: 'A quick summary of your space.', icon: LayoutDashboard },
  { id: 'transactions', label: 'Transactions', description: 'Record income, transfers, and activity.', icon: ReceiptText },
  { id: 'expenses', label: 'Expenses', description: 'Keep the space focused on spending.', icon: CreditCard },
  { id: 'work', label: 'Work & time', description: 'Log projects, tasks, and time spent.', icon: Clock3 },
  { id: 'insights', label: 'Reports', description: 'Preview and export financial reports.', icon: ChartNoAxesCombined },
  { id: 'budgets', label: 'Budgets', description: 'Track limits against spending.', icon: CreditCard },
  { id: 'goals', label: 'Savings goals', description: 'Keep progress toward your goals.', icon: Target },
  { id: 'shopping', label: 'Shopping list', description: 'Plan and check off shopping items.', icon: ShoppingBasket },
]

const starterModules: SpaceModule[] = ['overview', 'transactions', 'expenses', 'work', 'insights']

export function SpacesWorkspace({ spaces, activeSpaceId, onChange, onSelectSpace }: Props) {
  const [draft, setDraft] = useState<SpaceDraft | null>(null)
  const [message, setMessage] = useState('')

  function beginCreate() {
    setDraft({ id: crypto.randomUUID(), name: '', modules: [...starterModules] })
    setMessage('')
  }

  function beginEdit(space: PocketSpace) {
    setDraft({ ...space, modules: [...space.modules] })
    setMessage('')
  }

  function toggleModule(module: SpaceModule) {
    setDraft((current) => current && ({ ...current, modules: current.modules.includes(module) ? current.modules.filter((item) => item !== module) : [...current.modules, module] }))
  }

  function saveSpace(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!draft || !draft.modules.length) {
      setMessage('Choose at least one feature for your space.')
      return
    }
    const next = spaces.some((space) => space.id === draft.id)
      ? spaces.map((space) => space.id === draft.id ? { ...draft, name: draft.name.trim() } : space)
      : [...spaces, { ...draft, name: draft.name.trim() }]
    onChange(next)
    setDraft(null)
    setMessage('Your spaces are saved on this device and will sync with your account.')
  }

  function deleteSpace(space: PocketSpace) {
    if (spaces.length === 1 || !window.confirm(`Delete the ${space.name} space? Its linked records will remain in your account.`)) return
    const next = spaces.filter((item) => item.id !== space.id)
    onChange(next)
    setMessage(`${space.name} was removed. Its saved records were kept.`)
  }

  return <div className="page-stack finance-page spaces-page">
    <section className="finance-page-head"><div><p className="eyebrow">MAKE POCKETFLOW YOURS</p><h1>Your spaces</h1><p>Create spaces such as Home or Work, then choose only the tools you need in each one.</p></div><button className="button button-primary" onClick={beginCreate} disabled={spaces.length >= 20}><Plus size={16}/>New space</button></section>
    <section className="spaces-note panel"><span className="spaces-note-icon"><BriefcaseBusiness size={18}/></span><div><strong>One account, separate ways to work</strong><p>Spaces organize your navigation. Your existing records stay safe when you rename, edit, or remove a space.</p></div></section>
    {message && <p className="finance-message" role="status">{message}</p>}
    <section className="space-card-list" aria-label="Your spaces">
      {spaces.map((space) => <article className={`space-card panel ${space.id === activeSpaceId ? 'is-current' : ''}`} key={space.id}>
        <div className="space-card-top"><span className="space-card-icon"><BriefcaseBusiness size={19}/></span><div className="space-card-title"><h2>{space.name}</h2><span>{space.id === activeSpaceId ? 'Current space' : `${space.modules.length} tools selected`}</span></div><button className="icon-button" aria-label={`Edit ${space.name} space`} onClick={() => beginEdit(space)}><Pencil size={15}/></button>{spaces.length > 1 && <button className="icon-button danger-button" aria-label={`Delete ${space.name} space`} onClick={() => deleteSpace(space)}><Trash2 size={15}/></button>}</div>
        <div className="space-module-list">{space.modules.map((id) => { const item = modules.find((module) => module.id === id); if (!item) return null; const Icon = item.icon; return <span className="space-module-chip" key={id}><Icon size={13}/>{item.label}</span> })}</div>
        {space.id !== activeSpaceId && <button className="text-link space-open-link" onClick={() => onSelectSpace(space.id)}>Open this space <ArrowRight size={14}/></button>}
      </article>)}
    </section>
    {draft && <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setDraft(null) }}><section className="space-editor-modal" role="dialog" aria-modal="true" aria-labelledby="space-editor-title"><div className="space-editor-head"><div><p className="eyebrow">PERSONAL WORKSPACE</p><h2 id="space-editor-title">{spaces.some((space) => space.id === draft.id) ? 'Edit space' : 'Create a space'}</h2></div><button className="modal-close" aria-label="Close space editor" onClick={() => setDraft(null)}><X size={17}/></button></div><form onSubmit={saveSpace}><label className="form-field"><span>Space name</span><input required autoFocus maxLength={60} value={draft.name} onChange={(event) => setDraft({ ...draft, name: event.target.value })} placeholder="Home, Work, Travel…"/></label><fieldset className="space-module-options"><legend>Choose what appears in this space</legend><div>{modules.map(({ id, label, description, icon: Icon }) => <label className="space-module-option" key={id}><input type="checkbox" checked={draft.modules.includes(id)} onChange={() => toggleModule(id)}/><span className="space-module-option-icon"><Icon size={16}/></span><span><strong>{label}</strong><small>{description}</small></span></label>)}</div></fieldset>{!draft.modules.length && <p className="form-error" role="alert">Select at least one feature.</p>}<div className="space-editor-actions"><button type="button" className="button button-secondary" onClick={() => setDraft(null)}>Cancel</button><button type="submit" className="button button-primary" disabled={!draft.name.trim() || !draft.modules.length}>Save space</button></div></form></section></div>}
  </div>
}
