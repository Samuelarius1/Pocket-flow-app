import { useState, type FormEvent } from 'react'
import { ArrowRight, Clock3, Pencil, Plus, Trash2, X } from 'lucide-react'
import type { WorkEntry } from '../offline-store'
import { formatLocalDate, localTodayKey } from '../date-utils'
import './WorkLogWorkspace.css'

type Props = { entries: WorkEntry[]; onChange: (entries: WorkEntry[]) => void; onSignIn: () => void; syncState: string }
type WorkDraft = Omit<WorkEntry, 'id'>

const today = localTodayKey()
const emptyDraft = (): WorkDraft => ({ date: today, task: '', project: '', minutes: 60, notes: '' })

function duration(minutes: number) {
  const hours = Math.floor(minutes / 60)
  const remainder = minutes % 60
  return [hours ? `${hours}h` : '', remainder ? `${remainder}m` : ''].filter(Boolean).join(' ') || '0m'
}

export function WorkLogWorkspace({ entries, onChange, onSignIn, syncState }: Props) {
  const [draft, setDraft] = useState<WorkDraft | null>(null)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [message, setMessage] = useState('')
  const month = today.slice(0, 7)
  const monthEntries = entries.filter((entry) => entry.date.startsWith(month))
  const totalMinutes = monthEntries.reduce((total, entry) => total + entry.minutes, 0)
  const sortedEntries = [...entries].sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id))

  function beginCreate() {
    setDraft(emptyDraft())
    setEditingId(null)
    setMessage('')
  }

  function beginEdit(entry: WorkEntry) {
    setDraft({ date: entry.date, task: entry.task, project: entry.project, minutes: entry.minutes, notes: entry.notes })
    setEditingId(entry.id)
    setMessage('')
  }

  function saveEntry(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!draft) return
    const nextEntry = { ...draft, task: draft.task.trim(), project: draft.project.trim(), notes: draft.notes.trim() }
    const next = editingId
      ? entries.map((entry) => entry.id === editingId ? { ...entry, ...nextEntry } : entry)
      : [{ ...nextEntry, id: crypto.randomUUID() }, ...entries]
    onChange(next)
    setDraft(null)
    setEditingId(null)
    setMessage('Work time saved on this device. Sign in to sync it across devices.')
  }

  function deleteEntry(entry: WorkEntry) {
    if (!window.confirm(`Delete the work log for ${entry.task}?`)) return
    onChange(entries.filter((item) => item.id !== entry.id))
    setMessage('Work log deleted.')
  }

  return <div className="page-stack finance-page worklog-page">
    <section className="finance-page-head"><div><p className="eyebrow">MAKE TIME VISIBLE</p><h1>Work & time</h1><p>Log what you worked on and see where your hours go.</p></div><div className="worklog-head-actions"><button className="text-link" onClick={onSignIn}>Sign in to sync <ArrowRight size={14}/></button><button className="button button-primary" onClick={beginCreate}><Plus size={16}/>Log time</button></div></section>
    <section className="stat-grid" aria-label="Work time summary"><article className="stat-card balance-card"><div className="stat-top"><span>Time this month</span><Clock3 size={16}/></div><div className="stat-value">{duration(totalMinutes)}</div><div className="stat-foot"><span>{monthEntries.length} work log{monthEntries.length === 1 ? '' : 's'} · saved locally and synced when signed in</span></div></article><article className="stat-card"><div className="stat-top"><span>Work logs</span><Clock3 size={16}/></div><div className="stat-value">{entries.length}</div><div className="stat-foot"><span>Across all dates</span></div></article></section>
    {message && <p className="finance-message" role="status">{message}</p>}
    {syncState === 'service-unavailable' && <p className="finance-message" role="status">Sync is unavailable right now. Your work logs remain saved on this device.</p>}
    {sortedEntries.length ? <section className="worklog-list" aria-label="Work logs">{sortedEntries.map((entry) => <article className="worklog-entry panel" key={entry.id}><span className="worklog-entry-icon"><Clock3 size={17}/></span><div className="worklog-entry-copy"><strong>{entry.task}</strong><span>{entry.project || 'Personal work'} · {formatLocalDate(entry.date)}</span>{entry.notes && <small>{entry.notes}</small>}</div><span className="worklog-duration">{duration(entry.minutes)}</span><button className="icon-button" aria-label={`Edit ${entry.task}`} onClick={() => beginEdit(entry)}><Pencil size={15}/></button><button className="icon-button danger-button" aria-label={`Delete ${entry.task}`} onClick={() => deleteEntry(entry)}><Trash2 size={15}/></button></article>)}</section> : <section className="finance-empty panel"><div className="empty-illustration"><Clock3 size={24}/></div><h2>No work logs yet</h2><p>Log a task and how long it took. Your entries are saved offline and sync with your account when you sign in.</p><button className="button button-primary" onClick={beginCreate}><Plus size={16}/>Log your first task</button></section>}
    {draft && <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setDraft(null) }}><section className="worklog-modal" role="dialog" aria-modal="true" aria-labelledby="worklog-title"><div className="finance-modal-head"><span className="modal-icon"><Clock3 size={19}/></span><button className="modal-close" aria-label="Close work log form" onClick={() => setDraft(null)}><X size={17}/></button></div><p className="eyebrow">{editingId ? 'UPDATE YOUR LOG' : 'ADD A WORK LOG'}</p><h2 id="worklog-title">{editingId ? 'Edit work time' : 'Log work time'}</h2><form className="account-form" onSubmit={saveEntry}><label className="form-field"><span>What did you work on?</span><input required maxLength={160} value={draft.task} onChange={(event) => setDraft({ ...draft, task: event.target.value })} placeholder="Prepare weekly report"/></label><label className="form-field"><span>Project or client (optional)</span><input maxLength={120} value={draft.project} onChange={(event) => setDraft({ ...draft, project: event.target.value })} placeholder="Project name"/></label><div className="worklog-form-grid"><label className="form-field"><span>Date</span><input required type="date" max={today} value={draft.date} onChange={(event) => setDraft({ ...draft, date: event.target.value })}/></label><label className="form-field"><span>Time spent (minutes)</span><input required type="number" min="1" max="1440" step="1" value={draft.minutes} onChange={(event) => setDraft({ ...draft, minutes: Number(event.target.value) })}/></label></div><label className="form-field"><span>Notes (optional)</span><textarea maxLength={2000} rows={3} value={draft.notes} onChange={(event) => setDraft({ ...draft, notes: event.target.value })} placeholder="Add a note about this task"/></label><div className="finance-form-actions"><button type="button" className="button button-secondary" onClick={() => setDraft(null)}>Cancel</button><button type="submit" className="button button-primary">{editingId ? 'Save changes' : 'Save work log'}</button></div></form></section></div>}
  </div>
}
