import { useEffect, useState } from 'react'
import { canSomewhere, can, NO_ACCESS } from './access.ts'
import { api, type Access, type User, type Workspace as Area } from './api.ts'
import { useAppearance } from './branding.ts'
import AccountMenu from './components/AccountMenu.tsx'
import ScreenView from './components/ScreenView.tsx'
import { screenTexts } from './screens.ts'
import Icon from './components/Icon.tsx'
import AppsMenu from './components/AppsMenu.tsx'
import { Pictures } from './pictures.ts'
import AreaModal from './components/AreaModal.tsx'
import MyBoards from './components/MyBoards.tsx'
import PageTitle from './components/PageTitle.tsx'
import Notices from './components/Notices.tsx'
import SearchBar from './components/SearchBar.tsx'
import Sidebar, { type Page } from './components/Sidebar.tsx'
import Account from './pages/Account.tsx'
import Administration from './pages/Administration.tsx'
import AreaBoard, { type Target } from './pages/AreaBoard.tsx'
import AreaSettings from './pages/AreaSettings.tsx'
import MyTasks from './pages/MyTasks.tsx'
import Audit from './pages/Audit.tsx'
import People from './pages/People.tsx'
import Reports from './pages/Reports.tsx'

type Props = { user: User; onUser: (user: User) => void; onLogout: () => void }

export default function Workspace({ user, onUser, onLogout }: Props) {
  const brand = useAppearance()
  const [areas, setAreas] = useState<Area[]>([])
  const [pictures, setPictures] = useState<Record<string, string>>({})
  // So mostra o aviso de "sem area" depois que a lista chegou
  const [loaded, setLoaded] = useState(false)
  // A area escolhida continua a mesma depois de recarregar
  const [chosenId, setChosenId] = useState<number | undefined>(() => Number(localStorage.getItem('th_area')) || undefined)
  const [access, setAccess] = useState<Access>(NO_ACCESS)
  const [page, setPage] = useState<Page>('mine')
  const [creatingArea, setCreatingArea] = useState(false)
  const [dark, setDark] = useState(() => document.documentElement.dataset.theme === 'dark')
  // Em tela estreita o menu comeca fechado e abre por cima do conteudo
  const [collapsed, setCollapsed] = useState(() => window.innerWidth < 768)
  // Tarefa pedida por um aviso ou pela busca; `seq` remonta o quadro mesmo se ja for a mesma area
  const [target, setTarget] = useState<Target>()
  const area = areas.find((a) => a.id === chosenId) ?? areas[0]
  // Na pagina de quadros: so os de uma area, quando veio do menu dela
  const [boardsArea, setBoardsArea] = useState<number>()

  const loadAreas = () => api<Area[]>('/workspaces').then(setAreas).catch(() => setAreas([])).finally(() => setLoaded(true))
  // As permissoes so escondem botoes; quem barra de verdade e o servidor
  const loadAccess = () => api<Access>('/access/me').then(setAccess).catch(() => setAccess(NO_ACCESS))
  useEffect(() => { loadAreas(); loadAccess() }, [])
  useEffect(() => { api<Record<string, string>>('/pictures').then(setPictures).catch(() => undefined) }, [])
  useEffect(() => { if (chosenId) localStorage.setItem('th_area', String(chosenId)) }, [chosenId])

  function go(next: Page) {
    setTarget(undefined)
    setBoardsArea(undefined)
    show(next)
  }

  // O quadro ocupa a largura toda; o menu volta nas outras telas e pelo botao do topo
  function show(next: Page) {
    setPage(next)
    setCollapsed(next === 'board' || window.innerWidth < 768)
  }

  async function areaChanged(saved?: Area) {
    await Promise.all([loadAreas(), loadAccess()])
    // Area recem-criada ja abre
    if (saved && creatingArea) {
      setChosenId(saved.id)
      go('board')
    }
  }

  function openTask(found: { workspace_id: number; project_id: number; task_id: number }) {
    setChosenId(found.workspace_id)
    setTarget({ projectId: found.project_id, taskId: found.task_id, seq: (target?.seq ?? 0) + 1 })
    show('board')
  }

  function openBoard(areaId: number, projectId: number) {
    setChosenId(areaId)
    setTarget({ projectId, seq: (target?.seq ?? 0) + 1 })
    show('board')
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
    <Pictures.Provider value={pictures}>
    <div className="app-shell">
      <header className="topbar">
        <div className="flex-row gap-md">
          <button className="btn btn-ghost sidebar-toggle-btn" title={sidebarLabel} aria-label={sidebarLabel}
            onClick={() => setCollapsed(!collapsed)}>
            <span className="hamburger-icon"><span /><span /><span /></span>
          </button>
          <button className="topbar-brand" onClick={() => go('mine')}>
            <img src={brand.logo_url ?? '/icon.svg'} alt="" className="topbar-logo" />
            <span className="topbar-brand-name">{brand.company_name}</span>
          </button>
          <SearchBar onOpen={openTask} />
        </div>
        <div className="flex-row gap-sm">
          <Notices onOpen={openTask} />
          <button className="btn btn-ghost" onClick={toggleTheme} title={themeLabel} aria-label={themeLabel}>
            <Icon name={dark ? 'light_mode' : 'dark_mode'} />
          </button>
          {user.portal && <AppsMenu portal={user.portal} />}
          <AccountMenu user={user} onAccount={() => go('account')} onLogout={onLogout}
            onUsers={can(access, 'usuarios.gerenciar') || can(access, 'permissoes.editar') ? () => go('people') : undefined} />
        </div>
      </header>

      <div className="app-body">
        {!collapsed && <div className="app-body-overlay" onClick={() => setCollapsed(true)} />}
        {!collapsed && (
          <Sidebar page={page} access={access} areas={areas} areaId={area?.id} onPage={go}
            onArea={(id) => { setChosenId(id); go('boards'); setBoardsArea(id) }} onNewArea={() => setCreatingArea(true)} onRestored={() => Promise.all([loadAreas(), loadAccess()])} onAreaSettings={(id, tab) => { setChosenId(id); go(tab === 'people' ? 'members' : 'area-settings') }} />
        )}
        <main className="main">
          <div className="main-content">
            <div className="settings-page">
              {page === 'account' ? (
                <Account user={user} onUser={onUser} areas={areas} />
              ) : page === 'mine' ? (
                <MyTasks onOpen={openTask} canTeam={canSomewhere(access, 'relatorios.equipe')} />
              ) : page === 'boards' ? (
                <>
                  <PageTitle icon="view_kanban">Projetos</PageTitle>
                  <MyBoards key={boardsArea ?? 'all'} areas={boardsArea ? areas.filter((a) => a.id === boardsArea) : areas} access={access} onOpen={openBoard} search
                    share={{ me: user.id, onAreas: () => Promise.all([loadAreas(), loadAccess()]) }} />
                </>
              ) : page === 'reports' ? (
                <Reports onOpen={openTask} />
              ) : page === 'people' || (page === 'members' && area) ? (
                <People key={page === 'members' ? area?.id : 'all'} me={user} access={access} areas={areas} area={page === 'members' ? area : undefined}
                  onArea={(id) => { if (id) setChosenId(id); go(id ? 'members' : 'people') }}
                   onSaved={() => Promise.all([loadAreas(), loadAccess()])} onLeft={() => go('mine')} />
              ) : page === 'audit' ? (
                <Audit canEditDashboard={can(access, 'auditoria.painel')} />
              ) : page === 'admin' ? (
                <Administration portal={user.portal} isAdmin={user.is_admin} />
              ) : !area ? (
                loaded && <ScreenView style={{ minHeight: 0 }} logo={brand.logo_url} code="Oi" texts={screenTexts('no_access', brand)} onAction={onLogout} />
              ) : page === 'area-settings' ? (
                <AreaSettings key={area.id} area={area} onChange={() => Promise.all([loadAreas(), loadAccess()])} onArchived={() => go('mine')} />
              ) : (
                <AreaBoard key={`${area.id}-${target?.seq ?? 0}`} area={area} target={target} access={access} userId={user.id}
                  areas={areas} onBoard={openBoard} onMembers={() => Promise.all([loadAreas(), loadAccess()])} />
              )}
            </div>
          </div>
        </main>
      </div>
      {creatingArea && (
        <AreaModal onClose={() => setCreatingArea(false)} onChange={areaChanged} />
      )}
    </div>
    </Pictures.Provider>
  )
}
