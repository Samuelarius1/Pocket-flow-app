import { ArrowDownLeft, ArrowRight, ArrowUpRight, Bot, ChartNoAxesCombined, CircleHelp, Clock3, CreditCard, LayoutDashboard, Settings2, ShoppingBasket, Sparkles, Target } from 'lucide-react'
import type { PocketSpace, SpaceModule } from '../offline-store'
import './Sidebar.css'

export type Section = SpaceModule | 'accounts' | 'settings' | 'spaces'

const moduleLinks: Record<SpaceModule, { label: string; icon: typeof LayoutDashboard }> = {
  overview: { label: 'Overview', icon: LayoutDashboard },
  transactions: { label: 'Transactions', icon: ArrowDownLeft },
  expenses: { label: 'Expenses', icon: CreditCard },
  work: { label: 'Work & time', icon: Clock3 },
  insights: { label: 'Reports', icon: ChartNoAxesCombined },
  budgets: { label: 'Budgets', icon: CreditCard },
  goals: { label: 'Savings goals', icon: Target },
  shopping: { label: 'Shopping list', icon: ShoppingBasket },
}

type Props = {
  current: Section
  onNavigate: (section: Section) => void
  onAssistant: () => void
  profileName?: string
  avatar?: string | null
  spaces: PocketSpace[]
  currentSpaceId: string
  onSelectSpace: (id: string) => void
}

export function Sidebar({ current, onNavigate, onAssistant, profileName = 'Your profile', avatar = null, spaces, currentSpaceId, onSelectSpace }: Props) {
  const initials = profileName.split(/\s+/).map((part) => part[0]).slice(0, 2).join('').toUpperCase() || 'PF'
  const currentSpace = spaces.find((space) => space.id === currentSpaceId) ?? spaces[0]
  return (
    <aside className="sidebar">
      <a className="brand" href="#overview" onClick={(event) => { event.preventDefault(); onNavigate('overview') }} aria-label="PocketFlow home">
        <span className="brand-mark"><img src="https://hebbkx1anhila5yf.public.blob.vercel-storage.com/icon.ico-EKi0m8IUpfGjf7PpZ6tuFhp5uqSOZR.x-icon" alt="" /></span>
        <span className="brand-name">Pocket<span>Flow</span></span>
      </a>
      <div className="workspace-label">YOUR SPACE</div>
      <div className="space-switcher"><label className="sr-only" htmlFor="space-switcher">Choose a space</label><select id="space-switcher" value={currentSpace?.id ?? ''} onChange={(event) => onSelectSpace(event.target.value)}>{spaces.map((space) => <option key={space.id} value={space.id}>{space.name}</option>)}</select><button className="space-manage-link" onClick={() => onNavigate('spaces')}>Manage</button></div>
      <div className="workspace-label space-tools-label">TOOLS IN THIS SPACE</div>
      <nav className="side-nav" aria-label="Main navigation">
        {currentSpace?.modules.map((id) => {
          const { label, icon: Icon } = moduleLinks[id]
          return <button key={id} className={`nav-link ${current === id ? 'active' : ''}`} onClick={() => onNavigate(id)} aria-current={current === id ? 'page' : undefined}><Icon size={18} strokeWidth={1.8}/><span>{label}</span></button>
        })}
      </nav>
      <div className="sidebar-bottom">
        <div className="assistant-card"><span className="assistant-orb"><Sparkles size={16}/></span><div><strong>Your money, understood</strong><p>Meet My PF Assistant</p></div><button aria-label="Open My PF Assistant" onClick={onAssistant}><Bot size={18}/></button></div>
        <button className={`nav-link ${current === 'spaces' ? 'active' : ''}`} onClick={() => onNavigate('spaces')} aria-current={current === 'spaces' ? 'page' : undefined}><Settings2 size={18}/><span>Manage spaces</span><ArrowRight size={14}/></button>
        <button className={`nav-link ${current === 'settings' ? 'active' : ''}`} onClick={() => onNavigate('settings')} aria-current={current === 'settings' ? 'page' : undefined}><Settings2 size={18}/><span>Settings</span></button>
        <button className="nav-link help-link" onClick={() => onNavigate('settings')}><CircleHelp size={18}/><span>Help & support</span></button>
        <div className="sidebar-profile"><div className="avatar avatar-small">{avatar ? <img src={avatar} alt=""/> : initials}</div><div className="profile-meta"><strong>{profileName}</strong><span>Personal account</span></div><ArrowUpRight size={15} className="profile-arrow"/></div>
      </div>
    </aside>
  )
}
