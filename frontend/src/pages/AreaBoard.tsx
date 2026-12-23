import { useEffect, useState } from 'react'
import { can } from '../access.ts'
import { api, type Access, type Attachment, type Column, type Comment, type Entry, type Lane, type Project, type Task, type TaskChange, type User, type Workspace } from '../api.ts'
import Board, { type BoardItem } from '../components/Board.tsx'
import ConfirmDialog from '../components/ConfirmDialog.tsx'
import NameModal from '../components/NameModal.tsx'
import NewMenu from '../components/NewMenu.tsx'
import PageTitle from '../components/PageTitle.tsx'
import TaskPanel from '../components/TaskPanel.tsx'

type Data = { columns: Column[]; lanes: Lane[]; tasks: Task[] }

export type Target = { projectId: number; taskId: number; seq: number }

export default function AreaBoard({ area, target, access }: { area: Workspace; target?: Target; access: Access }) {
  const allowed = (key: string) => can(access, key, area.id)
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
  const [naming, setNaming] = useState<'task' | 'project' | 'column' | 'lane'>()

  const [renaming, setRenaming] = useState<BoardItem>()
  const [removing, setRemoving] = useState<BoardItem>()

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

  // A tela muda na hora; a resposta do servidor confirma em seguida
  function moveTask(id: number, column_id: number, lane_id: number | null, before_id: number | null) {
    setData((d) => {
      const task = d?.tasks.find((t) => t.id === id)
      if (!d || !task) return d
      const rest = d.tasks.filter((t) => t.id !== id)
      const index = rest.findIndex((t) => t.id === before_id)
      rest.splice(index < 0 ? rest.length : index, 0, { ...task, column_id, lane_id })
      return { ...d, tasks: rest }
    })
    void change(id, { column_id, lane_id, before_id })
  }

  function moveColumn(id: number, index: number) {
    setData((d) => {
      const column = d?.columns.find((c) => c.id === id)
      if (!d || !column) return d
      const columns = d.columns.filter((c) => c.id !== id)
      columns.splice(index, 0, column)
      return { ...d, columns }
    })
    void save(() => api(`${base}/projects/${project!.id}/columns/${id}/move`, 'POST', { index }))
  }

  async function createProject(name: string) {
    const created = await api<Project>(`${base}/projects`, 'POST', { name })
    await loadProjects()
    setProjectId(created.id)
    setOpenId(null)
  }

  async function createColumn(name: string) {
    await api(`${base}/projects/${project!.id}/columns`, 'POST', { name })
    await loadBoard(project!.id)
  }

  async function createLane(name: string) {
    await api(`${base}/projects/${project!.id}/lanes`, 'POST', { name })
    await loadBoard(project!.id)
  }

  const itemPath = (item: BoardItem) => `${base}/projects/${project!.id}/${item.kind}s/${item.id}`

  async function rename(item: BoardItem, name: string) {
    await api(itemPath(item), 'PATCH', { name })
    await loadBoard(project!.id)
  }

  // Pelo botao "Novo" a tarefa entra na primeira coluna
  async function createTask(title: string) {
    await api(`${base}/projects/${project!.id}/tasks`, 'POST', { title, column_id: board!.columns[0].id })
    await loadBoard(project!.id)
  }

  const forms = {
    task: { title: 'Nova tarefa', label: 'Título', save: createTask },
    project: { title: 'Novo projeto', label: 'Nome', save: createProject },
    column: { title: 'Nova coluna', label: 'Nome', save: createColumn },
    lane: { title: 'Nova raia', label: 'Nome', save: createLane },
  }

  if (!projects) return error ? <p className="auth-error" role="alert">{error}</p> : <div className="page-loading"><div className="page-loading-spinner" /></div>

  return (
    <>
      <PageTitle icon="view_kanban" subtitle="Projetos e tarefas desta área de trabalho.">{area.name}</PageTitle>
      <div className="board-toolbar">
        <div className="settings-tabs">
          {projects.map((p) => (
            <button key={p.id} className={p.id === project?.id ? 'settings-tab settings-tab-active' : 'settings-tab'}
              onClick={() => { setProjectId(p.id); setOpenId(null) }}>{p.name}</button>
          ))}
        </div>
        <NewMenu options={[
          ...(board?.columns.length && allowed('tarefa.criar')
            ? [{ key: 'task', label: 'Tarefa', icon: 'add_task', onSelect: () => setNaming('task') }] : []),
          ...(allowed('projeto.criar')
            ? [{ key: 'project', label: 'Projeto', icon: 'create_new_folder', onSelect: () => setNaming('project') }] : []),
          ...(project && allowed('projeto.criar')
            ? [{ key: 'column', label: 'Coluna', icon: 'view_column', onSelect: () => setNaming('column') }] : []),
          ...(project && allowed('projeto.criar')
            ? [{ key: 'lane', label: 'Raia', icon: 'table_rows', onSelect: () => setNaming('lane') }] : []),
        ]} />
      </div>
      {error && <p className="auth-error" role="alert">{error}</p>}
      {!project && <p className="empty-state">Esta área ainda não tem projeto. Crie o primeiro.</p>}
      {board && (
        <Board canManage={allowed('projeto.criar')} onRename={setRenaming} onDelete={setRemoving} canAdd={allowed('tarefa.criar')} canMove={allowed('tarefa.editar')} columns={board.columns} lanes={board.lanes} tasks={board.tasks} members={members} onOpen={setOpenId}
          onMove={moveTask} onMoveColumn={moveColumn}
          onAdd={(title, column_id, lane_id) => save(() => api(`${base}/projects/${project!.id}/tasks`, 'POST', { title, column_id, lane_id }))} />
      )}
      {naming && (
        <NameModal title={forms[naming].title} label={forms[naming].label} maxLength={naming === 'task' ? 200 : 60} onClose={() => setNaming(undefined)}
          onSave={forms[naming].save} />
      )}
      {renaming && (
        <NameModal title={renaming.kind === 'column' ? 'Renomear coluna' : 'Renomear raia'} label="Nome" initial={renaming.name}
          onClose={() => setRenaming(undefined)} onSave={(name) => rename(renaming, name)} />
      )}
      {removing && (
        <ConfirmDialog title={removing.kind === 'column' ? 'Excluir coluna' : 'Excluir raia'} confirmLabel="Excluir"
          message={removing.kind === 'column'
            ? `Excluir a coluna "${removing.name}"? Ela precisa estar vazia.`
            : `Excluir a raia "${removing.name}"? As tarefas dela voltam para "Sem raia".`}
          onCancel={() => setRemoving(undefined)}
          onConfirm={() => { const item = removing; setRemoving(undefined); save(() => api(itemPath(item), 'DELETE')) }} />
      )}
      {open && board && (
        <TaskPanel canEdit={allowed('tarefa.editar')} canComment={allowed('tarefa.comentar')} canAttach={allowed('tarefa.anexar')}
          task={open} columns={board.columns} lanes={board.lanes} members={members}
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
