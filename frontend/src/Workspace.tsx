import { useEffect, useState } from 'react'
import { api, type Notice, type User, type Workspace as Area } from './api.ts'
import Notices from './components/Notices.tsx'
import Sidebar, { type Page } from './components/Sidebar.tsx'
import AreaBoard, { type Target } from './pages/AreaBoard.tsx'
import Areas from './pages/Areas.tsx'
import Audit from './pages/Audit.tsx'
import People from './pages/People.tsx'

export default function Workspace({ user, onLogout }: { user: User; onLogout: () => void }) {
  const [areas, setAreas] = useState<Area[]>([])
  const [chosenId, setChosenId] = useState<number>()
  const [page, setPage] = useState<Page>('board')
  const [dark, setDark] = useState(false)
  // Tarefa pedida por um aviso; `seq` remonta o quadro mesmo se ja for a mesma area
  const [target, setTarget] = useState<Target>()
  const area = areas.find((a) => a.id === chosenId) ?? areas[0]

  const loadAreas = () => api<Area[]>('/workspaces').then(setAreas).catch(() => setAreas([]))
  useEffect(() => { loadAreas() }, [])

  function openNotice(notice: Notice) {
    setChosenId(notice.workspace_id)
    setTarget({ projectId: notice.project_id, taskId: notice.task_id, seq: (target?.seq ?? 0) + 1 })
    setPage('board')
  }

  function toggleTheme() {
    document.documentElement.dataset.theme = dark ? 'light' : 'dark'
    setDark(!dark)
  }

  return (
    <div className="layout">
      <Sidebar
        page={page}
        isAdmin={user.is_admin}
        areas={areas}
        areaId={area?.id}
        onArea={(id) => { setChosenId(id); setTarget(undefined); setPage('board') }}
        onPage={(next) => { setTarget(undefined); setPage(next) }}
      />
      <div className="content">
        <header className="topbar">
          <Notices onOpen={openNotice} />
          <span>{user.name}</span>
          <button className="ghost" onClick={toggleTheme}>{dark ? 'Tema claro' : 'Tema escuro'}</button>
          <button className="ghost" onClick={onLogout}>Sair</button>
        </header>
        <main>
          {page === 'people' ? (
            <People me={user} />
          ) : page === 'areas' ? (
            <Areas onChange={loadAreas} />
          ) : page === 'audit' ? (
            <Audit />
          ) : !area ? (
            <p className="subtitle">Você ainda não participa de nenhuma área. Peça a um administrador para incluir você.</p>
          ) : (
            <AreaBoard key={`${area.id}-${target?.seq ?? 0}`} area={area} target={target} />
          )}
        </main>
      </div>
    </div>
  )
}
