import { useEffect, useState } from 'react'
import { api, type User, type Workspace as Area } from './api.ts'
import Board from './components/Board.tsx'
import Sidebar, { type Page } from './components/Sidebar.tsx'
import TaskPanel from './components/TaskPanel.tsx'
import { OTHER_TASKS, TASKS, type Task } from './data.ts'
import Areas from './pages/Areas.tsx'
import People from './pages/People.tsx'

const now = () =>
  new Date().toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })

export default function Workspace({ user, onLogout }: { user: User; onLogout: () => void }) {
  const [areas, setAreas] = useState<Area[]>([])
  const [chosenId, setChosenId] = useState<number>()
  // Cada area tem o proprio quadro de exemplo
  const [boards, setBoards] = useState<Record<number, Task[]>>({})
  const [openId, setOpenId] = useState<string | null>(null)
  const [page, setPage] = useState<Page>('board')
  const [dark, setDark] = useState(false)
  const area = areas.find((a) => a.id === chosenId) ?? areas[0]
  const sample = (id: number) => (id === 1 ? TASKS : OTHER_TASKS)
  const tasks = area ? (boards[area.id] ?? sample(area.id)) : []
  const open = tasks.find((t) => t.id === openId)

  const loadAreas = () => api<Area[]>('/workspaces').then(setAreas).catch(() => setAreas([]))
  useEffect(() => { loadAreas() }, [])

  function toggleTheme() {
    document.documentElement.dataset.theme = dark ? 'light' : 'dark'
    setDark(!dark)
  }

  function move(id: string, status: string) {
    if (!area) return
    const next = tasks.map((t) =>
      t.id === id && t.status !== status
        ? { ...t, status, history: [...t.history, { who: user.name, what: `moveu de "${t.status}" para "${status}"`, when: now() }] }
        : t,
    )
    setBoards((current) => ({ ...current, [area.id]: next }))
  }

  return (
    <div className="layout">
      <Sidebar
        page={page}
        isAdmin={user.is_admin}
        areas={areas}
        areaId={area?.id}
        onArea={(id) => { setChosenId(id); setOpenId(null); setPage('board') }}
        onPage={(next) => { setPage(next); setOpenId(null) }}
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
            <>
              <h1>{area.name}</h1>
              <p className="subtitle">Arraste um cartão entre as colunas, ou clique para ver os detalhes.</p>
              <Board tasks={tasks} onOpen={setOpenId} onMove={move} />
            </>
          )}
        </main>
      </div>
      {open && <TaskPanel task={open} onClose={() => setOpenId(null)} onMove={move} />}
    </div>
  )
}
