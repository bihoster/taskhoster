import { useEffect, useState } from 'react'
import Board from './components/Board.tsx'
import Sidebar from './components/Sidebar.tsx'
import TaskPanel from './components/TaskPanel.tsx'
import { ME, TASKS } from './data.ts'

const now = () =>
  new Date().toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })

export default function App() {
  const [tasks, setTasks] = useState(TASKS)
  const [openId, setOpenId] = useState<string | null>(null)
  const [dark, setDark] = useState(false)
  const open = tasks.find((t) => t.id === openId)

  useEffect(() => {
    document.documentElement.dataset.theme = dark ? 'dark' : 'light'
  }, [dark])

  function move(id: string, status: string) {
    setTasks((current) =>
      current.map((t) =>
        t.id === id && t.status !== status
          ? { ...t, status, history: [...t.history, { who: ME, what: `moveu de "${t.status}" para "${status}"`, when: now() }] }
          : t,
      ),
    )
  }

  return (
    <div className="layout">
      <Sidebar />
      <div className="content">
        <header className="topbar">
          <span>{ME}</span>
          <button className="ghost" onClick={() => setDark(!dark)}>{dark ? 'Tema claro' : 'Tema escuro'}</button>
        </header>
        <main>
          <h1>Site novo</h1>
          <p className="subtitle">Arraste um cartão entre as colunas, ou clique para ver os detalhes.</p>
          <Board tasks={tasks} onOpen={setOpenId} onMove={move} />
        </main>
      </div>
      {open && <TaskPanel task={open} onClose={() => setOpenId(null)} onMove={move} />}
    </div>
  )
}
