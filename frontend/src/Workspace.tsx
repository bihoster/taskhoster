import { useEffect, useState } from 'react'
import { api, type User, type Workspace as Area } from './api.ts'
import AccountMenu from './components/AccountMenu.tsx'
import Icon from './components/Icon.tsx'
import Notices from './components/Notices.tsx'
import SearchBar from './components/SearchBar.tsx'
import Sidebar, { type Page } from './components/Sidebar.tsx'
import Account from './pages/Account.tsx'
import AreaBoard, { type Target } from './pages/AreaBoard.tsx'
import Areas from './pages/Areas.tsx'
import Audit from './pages/Audit.tsx'
import People from './pages/People.tsx'

type Props = { user: User; onUser: (user: User) => void; onLogout: () => void }

export default function Workspace({ user, onUser, onLogout }: Props) {
  const [areas, setAreas] = useState<Area[]>([])
  const [chosenId, setChosenId] = useState<number>()
  const [page, setPage] = useState<Page>('board')
  const [dark, setDark] = useState(() => document.documentElement.dataset.theme === 'dark')
  // Em tela estreita o menu comeca fechado e abre por cima do conteudo
  const [collapsed, setCollapsed] = useState(() => window.innerWidth < 768)
  // Tarefa pedida por um aviso ou pela busca; `seq` remonta o quadro mesmo se ja for a mesma area
  const [target, setTarget] = useState<Target>()
  const area = areas.find((a) => a.id === chosenId) ?? areas[0]

  const loadAreas = () => api<Area[]>('/workspaces').then(setAreas).catch(() => setAreas([]))
  useEffect(() => { loadAreas() }, [])

  function go(next: Page) {
    setTarget(undefined)
    setPage(next)
    if (window.innerWidth < 768) setCollapsed(true)
  }

  function openTask(found: { workspace_id: number; project_id: number; task_id: number }) {
    setChosenId(found.workspace_id)
    setTarget({ projectId: found.project_id, taskId: found.task_id, seq: (target?.seq ?? 0) + 1 })
    setPage('board')
  }

  function toggleTheme() {
    const theme = dark ? 'light' : 'dark'
    document.documentElement.setAttribute('data-theme', theme)
    try {
      localStorage.setItem('theme', theme)
    } catch {
      // Sem armazenamento o tema vale so ate recarregar
    }
    setDark(!dark)
  }

  const themeLabel = dark ? 'Mudar para modo claro' : 'Mudar para modo escuro'
  const sidebarLabel = collapsed ? 'Mostrar barra lateral' : 'Ocultar barra lateral'

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="flex-row gap-md">
          <button className="btn btn-ghost sidebar-toggle-btn" title={sidebarLabel} aria-label={sidebarLabel}
            onClick={() => setCollapsed(!collapsed)}>
            <span className="hamburger-icon"><span /><span /><span /></span>
          </button>
          <button className="topbar-brand" onClick={() => go('board')}>
            <img src="/icon.svg" alt="" className="topbar-logo" />
            <span className="topbar-brand-name">taskhoster</span>
          </button>
          <SearchBar onOpen={openTask} />
        </div>
        <div className="flex-row gap-sm">
          <Notices onOpen={openTask} />
          <button className="btn btn-ghost" onClick={toggleTheme} title={themeLabel} aria-label={themeLabel}>
            <Icon name={dark ? 'light_mode' : 'dark_mode'} />
          </button>
          <AccountMenu user={user} onAccount={() => go('account')} onLogout={onLogout} />
        </div>
      </header>

      <div className="app-body">
        {!collapsed && <div className="app-body-overlay" onClick={() => setCollapsed(true)} />}
        {!collapsed && (
          <Sidebar page={page} isAdmin={user.is_admin} areas={areas} areaId={area?.id} onPage={go}
            onArea={(id) => { setChosenId(id); go('board') }} />
        )}
        <main className="main">
          <div className="main-content">
            <div className="settings-page">
              {page === 'account' ? (
                <Account user={user} onUser={onUser} areas={areas} />
              ) : page === 'people' ? (
                <People me={user} />
              ) : page === 'areas' ? (
                <Areas onChange={loadAreas} />
              ) : page === 'audit' ? (
                <Audit isAdmin={user.is_admin} />
              ) : !area ? (
                <p className="empty-state">Você ainda não participa de nenhuma área. Peça a um administrador para incluir você.</p>
              ) : (
                <AreaBoard key={`${area.id}-${target?.seq ?? 0}`} area={area} target={target} />
              )}
            </div>
          </div>
        </main>
      </div>
    </div>
  )
}
