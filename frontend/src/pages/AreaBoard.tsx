import { useEffect, useState, type FormEvent } from 'react'
import { api, type Attachment, type Column, type Comment, type Entry, type Project, type Task, type TaskChange, type User, type Workspace } from '../api.ts'
import Board from '../components/Board.tsx'
import TaskPanel from '../components/TaskPanel.tsx'

type Data = { columns: Column[]; tasks: Task[] }

export type Target = { projectId: number; taskId: number; seq: number }

export default function AreaBoard({ area, target }: { area: Workspace; target?: Target }) {
  const base = `/workspaces/${area.id}`
  const [projects, setProjects] = useState<Project[] | null>(null)
  const [projectId, setProjectId] = useState<number | undefined>(target?.projectId)
  const [data, setData] = useState<Data & { projectId: number }>()
  const [members, setMembers] = useState<User[]>([])
  const [openId, setOpenId] = useState<number | null>(target?.taskId ?? null)
  const [comments, setComments] = useState<{ taskId: number; items: Comment[] }>()
  const [history, setHistory] = useState<{ taskId: number; entries: Entry[] }>()
  const [files, setFiles] = useState<{ taskId: number; items: Attachment[] }>()
  const [error, setError] = useState('')

  const project = projects?.find((p) => p.id === projectId) ?? projects?.[0]
  // So mostra o quadro que pertence ao projeto escolhido, mesmo que uma resposta antiga chegue depois
  const board = data && data.projectId === project?.id ? data : undefined
  const open = board?.tasks.find((t) => t.id === openId)
  const fail = (e: Error) => setError(e.message)

  const loadProjects = () => api<Project[]>(`${base}/projects`).then(setProjects).catch(fail)
  const loadBoard = (id: number) =>
    api<Data>(`${base}/projects/${id}/board`).then((d) => setData({ ...d, projectId: id })).catch(fail)
  const loadHistory = (id: number) =>
    api<Entry[]>(`${base}/tasks/${id}/history`).then((entries) => setHistory({ taskId: id, entries })).catch(fail)

  const loadFiles = (id: number) =>
    api<Attachment[]>(`${base}/tasks/${id}/attachments`).then((items) => setFiles({ taskId: id, items })).catch(fail)

  const loadComments = (id: number) =>
    api<Comment[]>(`${base}/tasks/${id}/comments`).then((items) => setComments({ taskId: id, items })).catch(fail)

  useEffect(() => {
    loadProjects()
    api<User[]>(`${base}/members`).then(setMembers).catch(fail)
  }, [])
  useEffect(() => { if (project) loadBoard(project.id) }, [project?.id])
  useEffect(() => {
    if (openId === null) return
    loadHistory(openId)
    loadFiles(openId)
    loadComments(openId)
  }, [openId])

  async function save(action: () => Promise<unknown>) {
    setError('')
    let ok = true
    try {
      await action()
    } catch (e) {
      ok = false
      fail(e as Error)
    }
    if (project) await loadBoard(project.id)
    if (openId !== null) await Promise.all([loadHistory(openId), loadFiles(openId), loadComments(openId)])
    return ok
  }

  const change = (id: number, patch: TaskChange) => save(() => api(`${base}/tasks/${id}`, 'PATCH', patch))

  // Formularios de um campo so: novo projeto e nova coluna
  async function create(event: FormEvent<HTMLFormElement>, path: string, after: (created: Project) => Promise<unknown>) {
    event.preventDefault()
    const form = event.currentTarget
    setError('')
    try {
      const created = await api<Project>(path, 'POST', Object.fromEntries(new FormData(form)))
      form.reset()
      await after(created)
    } catch (e) {
      fail(e as Error)
    }
  }

  if (!projects) return error ? <p className="error" role="alert">{error}</p> : <p className="status">Carregando...</p>

  return (
    <>
      <h1>{area.name}</h1>
      <div className="chips">
        {projects.map((p) => (
          <button key={p.id} className={p.id === project?.id ? 'primary' : 'ghost'}
            onClick={() => { setProjectId(p.id); setOpenId(null) }}>{p.name}</button>
        ))}
        <form onSubmit={(e) => create(e, `${base}/projects`, async (p) => { await loadProjects(); setProjectId(p.id); setOpenId(null) })}>
          <input name="name" aria-label="Novo projeto" placeholder="Novo projeto e Enter" required maxLength={60} />
        </form>
      </div>
      {error && <p className="error" role="alert">{error}</p>}
      {!project && <p className="subtitle">Esta área ainda não tem projeto. Crie o primeiro acima.</p>}
      {board && (
        <>
          <Board columns={board.columns} tasks={board.tasks} members={members} onOpen={setOpenId}
            onMove={(id, column_id) => change(id, { column_id })}
            onAdd={(title, column_id) => save(() => api(`${base}/projects/${project!.id}/tasks`, 'POST', { title, column_id }))} />
          <form className="new-column" onSubmit={(e) => create(e, `${base}/projects/${project!.id}/columns`, () => loadBoard(project!.id))}>
            <input name="name" aria-label="Nova coluna" placeholder="Nova coluna e Enter" required maxLength={60} />
          </form>
        </>
      )}
      {open && board && (
        <TaskPanel task={open} columns={board.columns} members={members}
          history={history?.taskId === open.id ? history.entries : []}
          files={files?.taskId === open.id ? files.items : []}
          filesUrl={`/api${base}/tasks/${open.id}/attachments`}
          onClose={() => setOpenId(null)} onChange={(patch) => change(open.id, patch)}
          comments={comments?.taskId === open.id ? comments.items : []}
          onComment={(body) => save(() => api(`${base}/tasks/${open.id}/comments`, 'POST', { body }))}
          onUpload={(file) => {
            const form = new FormData()
            form.append('file', file)
            save(() => api(`${base}/tasks/${open.id}/attachments`, 'POST', form))
          }} />
      )}
    </>
  )
}
