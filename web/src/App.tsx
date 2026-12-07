import { apiFetch } from './api'
import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import useSWR, { mutate as mutateSWR } from 'swr'
import { ArrowDownLeft, ArrowRight, Bell, BriefcaseBusiness, ChartNoAxesCombined, ChevronDown, Clock3, CreditCard, Download, LayoutDashboard, Menu, Moon, ShoppingBasket, Sun, Target, X, type LucideIcon } from 'lucide-react'
import { AccountDialog } from './components/AccountDialog'
import { AssistantPanel } from './components/AssistantPanel'
import { Dashboard } from './components/Dashboard'
import { Sidebar, type Section } from './components/Sidebar'
import { Settings } from './components/Settings'
import { defaultPreferences, loadPreferences, normalizePreferences, pendingChanges, pendingPreferences, savePreferences, syncPreferences, type PocketSpace, type Preferences, type SpaceModule } from './offline-store'
import { replayFinanceOutbox, setFinanceOwner } from './finance-store'
import { supabase } from './supabase'
import { replayShoppingOutbox } from './shopping-store'
import { FinanceWorkspace } from './components/FinanceWorkspace'
import { ShoppingWorkspace } from './components/ShoppingWorkspace'
import { SpacesWorkspace } from './components/SpacesWorkspace'
import { WorkLogWorkspace } from './components/WorkLogWorkspace'
const InsightsWorkspace = lazy(() => import('./components/InsightsWorkspace').then((module) => ({ default: module.InsightsWorkspace })))
const installedVersion = import.meta.env.VITE_APP_VERSION ?? '0.1.0'

const sectionTitles: Record<Section, string> = { overview: 'Overview', accounts: 'Accounts', transactions: 'Transactions', expenses: 'Expenses', work: 'Work & time', budgets: 'Budgets', goals: 'Savings goals', shopping: 'Shopping list', insights: 'Reports', spaces: 'Your spaces', settings: 'Settings' }
const moduleIcons: Record<SpaceModule, LucideIcon> = { overview: LayoutDashboard, transactions: ArrowDownLeft, expenses: CreditCard, work: Clock3, insights: ChartNoAxesCombined, budgets: CreditCard, goals: Target, shopping: ShoppingBasket }

export default function App() {
  const [section, setSection] = useState<Section>('overview')
  const [assistantOpen, setAssistantOpen] = useState(false)
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)
  const [online, setOnline] = useState(navigator.onLine)
  const [hasPendingChanges, setHasPendingChanges] = useState(false)
  const [syncState, setSyncState] = useState('saved')
  const [preferences, setPreferences] = useState<Preferences>(defaultPreferences)
  const [accountDialog, setAccountDialog] = useState(false)
  const [releaseInfo, setReleaseInfo] = useState<{ version?: string; mandatory?: boolean; notes?: string } | null>(null)
  const [updateSyncBlocked, setUpdateSyncBlocked] = useState(false)
  const currentSpace = preferences.spaces.find((space) => space.id === preferences.activeSpaceId) ?? preferences.spaces[0] ?? defaultPreferences.spaces[0]
  const { data: backendOnline = false } = useSWR<boolean>('/api/health', async () => {
    const response = await apiFetch('/api/health', { cache: 'no-store' })
    return response.ok
  }, { refreshInterval: 30_000, revalidateOnFocus: true, revalidateOnReconnect: true })
  const { data: accountSession = null } = useSWR<{ id: string; email: string; displayName: string } | null>('/api/auth/me', async () => {
    const response = await apiFetch('/api/auth/me', { credentials: 'include', cache: 'no-store' })
    if (response.status === 401) return null
    if (!response.ok) throw new Error('Unable to check the account session.')
    return response.json()
  }, { revalidateOnFocus: true, revalidateOnReconnect: true })
  const connected = online && backendOnline
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => {
    let active = true
    loadPreferences().then((value) => { if (active) setPreferences(value) }).catch(() => undefined)
    pendingChanges().then((value) => { if (active) setHasPendingChanges(value) }).catch(() => undefined)
    const onOnline = () => setOnline(true)
    const onOffline = () => { setOnline(false); setSyncState('offline') }
    const onRelease = (event: Event) => setReleaseInfo((event as CustomEvent<{ version?: string; mandatory?: boolean; notes?: string }>).detail ?? { notes: 'A new application version is available.' })
    const onSync = (event: Event) => { const result = (event as CustomEvent<string>).detail; setSyncState(result); void pendingChanges().then(setHasPendingChanges) }
    const onTransactionsSynced = () => { void mutateSWR('/api/finance/accounts') }
    const onAccountPreferences = (event: Event) => { const remote = normalizePreferences((event as CustomEvent<Preferences>).detail); setPreferences(remote); void savePreferences(remote, false); setSyncState('synced'); void pendingChanges().then(setHasPendingChanges) }
    const onAccountAuthenticated = () => { for (const key of ['/api/finance/accounts', '/api/finance/transactions', '/api/finance/budgets', '/api/finance/goals', '/api/categories', '/api/shopping']) void mutateSWR(key) }
    window.addEventListener('online', onOnline)
    window.addEventListener('offline', onOffline)
    window.addEventListener('pocketflow:update-available', onRelease)
    window.addEventListener('pocketflow:sync-complete', onSync)
    window.addEventListener('pocketflow:transaction-synced', onTransactionsSynced)
    window.addEventListener('pocketflow:account-preferences', onAccountPreferences)
    window.addEventListener('pocketflow:account-authenticated', onAccountAuthenticated)
    return () => {
      active = false
      window.removeEventListener('online', onOnline)
      window.removeEventListener('offline', onOffline)
      window.removeEventListener('pocketflow:update-available', onRelease)
      window.removeEventListener('pocketflow:sync-complete', onSync)
      window.removeEventListener('pocketflow:transaction-synced', onTransactionsSynced)
      window.removeEventListener('pocketflow:account-preferences', onAccountPreferences)
      window.removeEventListener('pocketflow:account-authenticated', onAccountAuthenticated)
    }
  }, [])

  useEffect(() => {
    document.documentElement.dataset.theme = preferences.theme
  }, [preferences.theme])

  useEffect(() => {
    if (section !== 'spaces' && section !== 'settings' && section !== 'accounts' && !currentSpace.modules.includes(section as SpaceModule)) {
      setSection(currentSpace.modules[0] ?? 'overview')
    }
  }, [currentSpace, section])

  const changePreferences = (patch: Partial<Preferences>) => {
    const next = { ...preferences, ...patch }
    setPreferences(next)
    setSyncState('saving')
    void savePreferences(next).then(() => {
      setHasPendingChanges(true)
      if (saveTimer.current) clearTimeout(saveTimer.current)
      saveTimer.current = setTimeout(() => {
        void syncPreferences(next).then((result) => {
          setSyncState(result)
          if (result === 'synced') setHasPendingChanges(false)
        })
      }, 500)
    }).catch(() => setSyncState('offline'))
  }

  const navigate = (next: Section) => { setSection(next); setMobileMenuOpen(false) }
  const selectSpace = (id: string) => {
    const nextSpace = preferences.spaces.find((space) => space.id === id)
    if (!nextSpace) return
    changePreferences({ activeSpaceId: id })
    setSection(nextSpace.modules[0] ?? 'overview')
    setMobileMenuOpen(false)
  }
  const changeSpaces = (spaces: PocketSpace[]) => {
    const nextSpace = spaces.find((space) => space.id === preferences.activeSpaceId) ?? spaces[0]
    if (!nextSpace) return
    changePreferences({ spaces, activeSpaceId: nextSpace.id })
    if (nextSpace.id !== currentSpace.id) setSection(nextSpace.modules[0] ?? 'overview')
  }

  const installUpdate = async (continueWithSavedChanges = false) => {
    if (!continueWithSavedChanges && await pendingChanges()) {
      if (!navigator.onLine) { setUpdateSyncBlocked(true); return }
      const preferencesPending = await pendingPreferences()
      const [financeResult, shoppingResult, preferencesResult] = await Promise.all([
        replayFinanceOutbox(true),
        replayShoppingOutbox(true),
        preferencesPending ? loadPreferences().then(syncPreferences) : Promise.resolve('synced' as const),
      ])
      if (await pendingChanges()) {
        setSyncState(financeResult !== 'synced' ? financeResult : shoppingResult !== 'synced' ? shoppingResult : preferencesResult)
        setUpdateSyncBlocked(true)
        return
      }
    }
    setUpdateSyncBlocked(false)
    const registration = await navigator.serviceWorker?.getRegistration()
    if (!registration?.waiting) { window.location.reload(); return }
    const activated = new Promise<void>((resolve) => navigator.serviceWorker.addEventListener('controllerchange', () => resolve(), { once: true }))
    registration.waiting.postMessage({ type: 'SKIP_WAITING' })
    await activated
    window.location.reload()
  }

  const signOutAccount = async () => {
    const { error } = await supabase.auth.signOut({ scope: 'local' })
    if (error) {
      setSyncState('service-unavailable')
      return
    }
    await setFinanceOwner(null)
    void mutateSWR('/api/auth/me', null, { revalidate: false })
    window.dispatchEvent(new Event('pocketflow:account-authenticated'))
    setSyncState('sign-in-required')
  }

  const quickNavigationOrder: SpaceModule[] = ['transactions', 'work', 'insights', 'expenses', 'overview', 'budgets', 'goals', 'shopping']
  const mobileSections = quickNavigationOrder.filter((module) => currentSpace.modules.includes(module)).slice(0, 3)
  return <div className="app-shell">
    <Sidebar current={section} onNavigate={navigate} onAssistant={() => setAssistantOpen(true)} profileName={preferences.displayName} avatar={preferences.avatar} spaces={preferences.spaces} currentSpaceId={currentSpace.id} onSelectSpace={selectSpace}/>
    <div className="main-column">
      <header className="topbar"><button className="mobile-menu-button" aria-label="Open navigation" onClick={() => setMobileMenuOpen(!mobileMenuOpen)}><Menu size={20}/></button><div className="breadcrumb"><span>PocketFlow</span><span className="breadcrumb-slash">/</span><strong>{sectionTitles[section]}</strong></div><div className="topbar-actions"><button className={`sync-status ${online ? 'online' : 'offline'}`} onClick={() => { if (!accountSession) setAccountDialog(true) }} aria-label={accountSession ? 'Account sync status' : 'Sign in to sync your account'}><span className="sync-indicator"/><span>{!online ? 'Offline mode' : !connected ? 'Service unavailable' : !accountSession ? 'Sign in to sync' : hasPendingChanges ? 'Saved on device' : 'Online sync ready'}</span><ChevronDown size={13}/></button><button className="topbar-icon theme-toggle" aria-label={`Switch to ${preferences.theme === 'dark' ? 'light' : 'dark'} theme`} title={`Switch to ${preferences.theme === 'dark' ? 'light' : 'dark'} theme`} onClick={() => changePreferences({ theme: preferences.theme === 'dark' ? 'light' : 'dark' })}>{preferences.theme === 'dark' ? <Sun size={18}/> : <Moon size={18}/>}</button><button className="topbar-icon" aria-label="Notifications"><Bell size={18}/><i/></button><button className="topbar-avatar" aria-label="Open settings" onClick={() => navigate('settings')}>{preferences.avatar ? <img src={preferences.avatar} alt=""/> : preferences.displayName.split(/\s+/).map((word) => word[0]).slice(0, 2).join('').toUpperCase()}</button></div></header>
      {releaseInfo && <div className="release-banner" role="status"><span><Download size={16}/><strong>{releaseInfo.mandatory ? 'Required PocketFlow update.' : 'A new PocketFlow update is ready.'}</strong> {releaseInfo.version && <span>v{installedVersion} → v{releaseInfo.version}</span>} {releaseInfo.notes || 'Your saved data stays right where it is.'} {updateSyncBlocked && <strong> Pending changes could not sync; they remain saved on this device.</strong>}</span><button onClick={() => void installUpdate()}>{updateSyncBlocked ? 'Retry sync' : 'Update now'} <ArrowRight size={14}/></button>{updateSyncBlocked && <button onClick={() => void installUpdate(true)}>Update with saved changes</button>}{!releaseInfo.mandatory && <button className="release-dismiss" aria-label="Dismiss update notice" onClick={() => setReleaseInfo(null)}><X size={15}/></button>}</div>}
      {mobileMenuOpen && <div className="mobile-nav-backdrop" onClick={() => setMobileMenuOpen(false)}><nav className="mobile-nav" aria-label="Mobile navigation" onClick={(event) => event.stopPropagation()}><div className="mobile-nav-head"><strong>{currentSpace.name}</strong><button onClick={() => setMobileMenuOpen(false)} aria-label="Close menu"><X size={18}/></button></div>{currentSpace.modules.map((item) => <button key={item} aria-current={section === item ? 'page' : undefined} onClick={() => navigate(item)}>{sectionTitles[item]}<ArrowRight size={15}/></button>)}<button onClick={() => navigate('spaces')}>Manage spaces<ArrowRight size={15}/></button><button onClick={() => navigate('settings')}>Settings<ArrowRight size={15}/></button></nav></div>}
      <main className="main-content">{section === 'spaces' ? <SpacesWorkspace spaces={preferences.spaces} activeSpaceId={currentSpace.id} onChange={changeSpaces} onSelectSpace={selectSpace}/> : section === 'settings' ? <Settings preferences={preferences} onChange={changePreferences} syncState={syncState} onSignIn={() => setAccountDialog(true)} accountEmail={accountSession?.email} onSignOut={() => void signOutAccount()}/> : section === 'work' ? <WorkLogWorkspace entries={preferences.workEntries} onChange={(workEntries) => changePreferences({ workEntries })} onSignIn={() => setAccountDialog(true)} syncState={syncState}/> : section === 'overview' ? <Dashboard onNavigate={navigate} onAssistant={() => setAssistantOpen(true)} displayName={preferences.displayName} currency={preferences.currency} onSignIn={() => setAccountDialog(true)}/> : section === 'insights' ? <Suspense fallback={<section className="finance-empty panel" aria-live="polite"><p>Opening your reports…</p></section>}><InsightsWorkspace currency={preferences.currency} onSignIn={() => setAccountDialog(true)} onNavigate={navigate}/></Suspense> : section === 'shopping' ? <ShoppingWorkspace onSignIn={() => setAccountDialog(true)}/> : <FinanceWorkspace resource={section === 'expenses' ? 'transactions' : section as 'accounts' | 'transactions' | 'budgets' | 'goals'} kindFilter={section === 'expenses' ? 'expense' : undefined} currency={preferences.currency} onSignIn={() => setAccountDialog(true)} onOpenAccounts={() => navigate('accounts')}/>}</main>
      <footer className="app-footer"><span>Made for a little more peace of mind.</span><span><i className={`footer-dot ${online ? '' : 'is-offline'}`}/>{!online ? 'Changes stay on this device' : !connected ? 'Waiting for the service' : !accountSession ? 'Sign in to sync' : hasPendingChanges ? 'Saved on this device' : 'You’re up to date'}</span></footer>
    </div>
    <nav className="mobile-bottom-nav" aria-label="Quick navigation">{mobileSections.map((item) => { const Icon = moduleIcons[item]; return <button key={item} className={section === item ? 'selected' : ''} onClick={() => navigate(item)}><Icon size={19}/><span>{sectionTitles[item]}</span></button> })}<button className={section === 'spaces' ? 'selected' : ''} onClick={() => navigate('spaces')} aria-current={section === 'spaces' ? 'page' : undefined}><BriefcaseBusiness size={19}/><span>Spaces</span></button></nav>
    {releaseInfo?.mandatory && <div className="mandatory-update-backdrop" role="alertdialog" aria-modal="true" aria-labelledby="mandatory-update-title"><section className="mandatory-update-card"><div className="modal-icon"><Download size={21}/></div><p className="eyebrow">IMPORTANT UPDATE</p><h2 id="mandatory-update-title">Update PocketFlow to continue</h2><p>{releaseInfo.notes || 'A required security or compatibility update is ready. Your saved preferences and offline changes remain on this device.'}</p>{updateSyncBlocked && <p role="status">Pending changes could not sync. They are still saved on this device.</p>}<button className="button button-primary" onClick={() => void installUpdate()}>{updateSyncBlocked ? 'Retry sync' : 'Update now'} <ArrowRight size={15}/></button>{updateSyncBlocked && <button className="button button-secondary" onClick={() => void installUpdate(true)}>Update with saved changes</button>}</section></div>}
    {assistantOpen && <AssistantPanel onClose={() => setAssistantOpen(false)}/>}
    {accountDialog && <AccountDialog onClose={() => setAccountDialog(false)} onAuthenticated={async (user) => { await setFinanceOwner(user.id); void mutateSWR('/api/auth/me', user, { revalidate: false }); window.dispatchEvent(new Event('pocketflow:account-authenticated')); const financeResult = await replayFinanceOutbox(true); let saved: Partial<Preferences> = {}; try { const response = await apiFetch('/api/preferences', { credentials: 'include' }); if (response.ok) saved = await response.json() as Partial<Preferences> } catch { /* Keep local preferences when the service is offline. */ } const updated = normalizePreferences({ ...preferences, ...saved, email: user.email, displayName: user.displayName || preferences.displayName }); setPreferences(updated); await savePreferences(updated); const preferencesResult = await syncPreferences(updated); const result = financeResult !== 'synced' ? financeResult : preferencesResult; setSyncState(result); setHasPendingChanges(await pendingChanges()) }}/>}
  </div>
}
