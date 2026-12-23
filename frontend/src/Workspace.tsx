import { useEffect, useState } from 'react'
import { api, type User, type Workspace as Area } from './api.ts'
import Sidebar, { type Page } from './components/Sidebar.tsx'
import AreaBoard from './pages/AreaBoard.tsx'
import Areas from './pages/Areas.tsx'
import People from './pages/People.tsx'

export default function Workspace({ user, onLogout }: { user: User; onLogout: () => void }) {
  const [areas, setAreas] = useState<Area[]>([])
  const [chosenId, setChosenId] = useState<number>()
  const [page, setPage] = useState<Page>('board')
  const [dark, setDark] = useState(false)
  const area = areas.find((a) => a.id === chosenId) ?? areas[0]

  const loadAreas = () => api<Area[]>('/workspaces').then(setAreas).catch(() => setAreas([]))
  useEffect(() => { loadAreas() }, [])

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
        onArea={(id) => { setChosenId(id); setPage('board') }}
        onPage={setPage}
      />
      <div className="content">
        <header className="topbar">
          <span>{user.name}</span>
          <button className="ghost" onClick={toggleTheme}>{dark ? 'Tema claro' : 'Tema escuro'}</button>
          <button className="ghost" onClick={onLogout}>Sair</button>
        </header>
        <main>
          {page === 'people' ? (
            <People me={user} />
          ) : page === 'areas' ? (
            <Areas onChange={loadAreas} />
          ) : !area ? (
            <p className="subtitle">Você ainda não participa de nenhuma área. Peça a um administrador para incluir você.</p>
          ) : (
            <AreaBoard key={area.id} area={area} />
          )}
        </main>
      </div>
    </div>
  )
}
