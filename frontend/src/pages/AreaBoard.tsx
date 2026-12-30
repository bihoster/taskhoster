import { useCallback, useEffect, useRef, useState } from 'react'
import { can } from '../access.ts'
import { api, type Access, type Attachment, type CheckList, type Column, type Comment, type Entry, type Label, type Lane, type Project, type Rule, type Sprint, type Task, type BulkChange, type TaskChange, type User, type Workspace } from '../api.ts'
import Automations from '../components/Automations.tsx'
import BulkBar from '../components/BulkBar.tsx'
import { orderMoves, sortTasks, type SortKey } from '../sorting.ts'
import Board, { type BoardItem } from '../components/Board.tsx'
import ConfirmDialog from '../components/ConfirmDialog.tsx'
import Filters, { filterTasks, NO_FILTER } from '../components/Filters.tsx'
import Icon from '../components/Icon.tsx'
import ListView from '../components/ListView.tsx'
import MonthView from '../components/MonthView.tsx'
import Timeline from '../components/Timeline.tsx'
import Modal from '../components/Modal.tsx'
import NameModal from '../components/NameModal.tsx'
import BoardMenu from '../components/BoardMenu.tsx'
import DeleteBoard from '../components/DeleteBoard.tsx'
import AboutBoard from '../components/AboutBoard.tsx'
import BoardAccess from '../components/BoardAccess.tsx'
import MyBoards from '../components/MyBoards.tsx'
import UserAvatar from '../components/UserAvatar.tsx'
import { readStars, toggleStar } from '../stars.ts'
import Sprints, { CloseSprint, SprintBar } from '../components/Sprints.tsx'
import ProjectPicker from '../components/ProjectPicker.tsx'
import ViewTabs from '../components/ViewTabs.tsx'
import TaskPanel from '../components/TaskPanel.tsx'
import TaskTime from '../components/TaskTime.tsx'
import { useToast } from '../toast.ts'
import { isEditing, keep, useAutoRefresh } from '../hooks/useAutoRefresh.ts'

type Data = { columns: Column[]; lanes: Lane[]; labels?: Label[]; tasks: Task[] }

export type Target = { projectId: number; taskId?: number; seq: number }

const BOARD_KEYS = ['tarefa.criar', 'tarefa.editar', 'tarefa.comentar', 'tarefa.anexar', 'projeto.criar']

type Props = { area: Workspace; target?: Target; access: Access; userId: number
  areas: Workspace[]; onBoard: (areaId: number, projectId: number) => void; onMembers: () => unknown }

export default function AreaBoard({ area, target, access, userId, areas, onBoard, onMembers }: Props) {
  const base = `/workspaces/${area.id}`
  const [projects, setProjects] = useState<Project[] | null>(null)
  const [projectId, setProjectId] = useState<number | undefined>(() => target?.projectId ?? (Number(localStorage.getItem(`th_project_${area.id}`)) || undefined))
  const [data, setData] = useState<Data & { projectId: number }>()
  const [members, setMembers] = useState<User[]>([])
  const [openId, setOpenId] = useState<number | null>(target?.taskId ?? null)
  const [comments, setComments] = useState<{ taskId: number; items: Comment[] }>()
  const [history, setHistory] = useState<{ taskId: number; entries: Entry[] }>()
  const [files, setFiles] = useState<{ taskId: number; items: Attachment[] }>()
  const [error, setError] = useState('')
  const [checklist, setChecklist] = useState<{ taskId: number; lists: CheckList[] }>()
  const [showArchived, setShowArchived] = useState(false)
  const [rules, setRules] = useState<Rule[]>([])
  const [showRules, setShowRules] = useState(false)
  const [sprints, setSprints] = useState<Sprint[]>([])
  const [showSprints, setShowSprints] = useState(false)
  const [closing, setClosing] = useState(false)
  const [onlySprint, setOnlySprint] = useState(() => localStorage.getItem('th_only_sprint') === '1')
  const [filter, setFilter] = useState(NO_FILTER)
  // A visao escolhida fica guardada neste navegador
  const [view, setView] = useState(() => localStorage.getItem('th_view') ?? 'board')
  const toast = useToast()
  const [naming, setNaming] = useState<'task' | 'project' | 'column' | 'lane'>()
  const [cell, setCell] = useState<{ columnId: number; laneId: number | null }>()
  // Tarefa recem-criada: o painel abre com o titulo selecionado
  const [freshId, setFreshId] = useState<number>()
  // Recem-criada em que nada foi mexido: ao fechar, vai para o arquivo
  const untouched = useRef<number>(undefined)

  const [renaming, setRenaming] = useState<BoardItem>()
  const [copying, setCopying] = useState<Column>()
  const [removing, setRemoving] = useState<BoardItem>()
  const [emptying, setEmptying] = useState<{ id: number; name: string }>()
  // null fora do modo de selecao
  const [selected, setSelected] = useState<number[] | null>(null)
  const [menuOpen, setMenuOpen] = useState(false)
  const [switching, setSwitching] = useState(false)
  const [stars, setStars] = useState(readStars)
  const closeMenu = useCallback(() => setMenuOpen(false), [])
  const [projectAction, setProjectAction] = useState<'archive' | 'delete' | 'about' | 'share'>()
  const [archivedProjects, setArchivedProjects] = useState<Project[]>([])

  const project = projects?.find((p) => p.id === projectId) ?? projects?.[0]
  // Num quadro com acesso próprio, o que vale para as ações de quadro é o que o servidor mandou para ele
  const allowed = (key: string) => (BOARD_KEYS.includes(key) && project?.keys ? project.keys.includes(key) : can(access, key, area.id))
  const manages = project?.manage ?? allowed('area.configurar')
  const canShare = !!project && (manages || allowed('area.participantes'))
  // So mostra o quadro que pertence ao projeto escolhido, mesmo que uma resposta antiga chegue depois
  const board = data && data.projectId === project?.id ? data : undefined
  useEffect(() => { if (project) localStorage.setItem(`th_project_${area.id}`, String(project.id)) }, [area.id, project?.id])
  const open = board?.tasks.find((t) => t.id === openId)
  const archived = board?.tasks.filter((t) => t.archived) ?? []
  const fail = (e: Error) => setError(e.message)

  const loadProjects = () => api<Project[]>(`${base}/projects`).then(setProjects).catch(fail)
  const loadMembers = () => api<User[]>(`${base}/members`).then(setMembers).catch(fail)
  const loadArchived = () => api<Project[]>(`${base}/projects?archived=true`).then(setArchivedProjects).catch(fail)
  const loadBoard = (id: number) =>
    api<Data>(`${base}/projects/${id}/board`).then((d) => setData({ ...d, projectId: id })).catch(fail)
  const loadHistory = (id: number) =>
    api<Entry[]>(`${base}/tasks/${id}/history`).then((entries) => setHistory({ taskId: id, entries })).catch(fail)

  const loadFiles = (id: number) =>
    api<Attachment[]>(`${base}/tasks/${id}/attachments`).then((items) => setFiles({ taskId: id, items })).catch(fail)

  const loadComments = (id: number) =>
    api<Comment[]>(`${base}/tasks/${id}/comments`).then((items) => setComments({ taskId: id, items })).catch(fail)

  const loadChecklist = (id: number) =>
    api<CheckList[]>(`${base}/tasks/${id}/checklists`).then((lists) => setChecklist({ taskId: id, lists })).catch(fail)

  useEffect(() => {
    loadProjects()
    if (allowed('projeto.criar')) loadArchived()
    loadMembers()
  }, [])
  useEffect(() => { if (project) loadBoard(project.id) }, [project?.id])
  const rulesPath = `${base}/projects/${project?.id}/automations`
  const loadRules = () => api<Rule[]>(rulesPath).then(setRules).catch(fail)
  useEffect(() => { setRules([]); if (project) loadRules() }, [project?.id])
  const sprintsPath = `${base}/projects/${project?.id}/sprints`
  const loadSprints = () => api<Sprint[]>(sprintsPath).then(setSprints).catch(fail)
  useEffect(() => { setSprints([]); if (project) loadSprints() }, [project?.id])
  const sprint = sprints.find((s) => s.active)
  const chooseOnly = (only: boolean) => {
    setOnlySprint(only)
    localStorage.setItem('th_only_sprint', only ? '1' : '0')
  }
  const live = board?.tasks.filter((t) => !t.archived).length
  useEffect(() => { if (live !== undefined) loadProjects() }, [live])
  useEffect(() => {
    if (openId === null) return
    loadHistory(openId)
    loadFiles(openId)
    loadComments(openId)
    loadChecklist(openId)
  }, [openId])

  // Gravacoes em andamento, e quantas ja comecaram ou terminaram: resposta pedida antes de uma delas e velha
  const saving = useRef(0)
  const version = useRef(0)

  // Projeto na tela agora, para descartar a resposta de um que ja foi trocado
  const shown = useRef(project?.id)
  useEffect(() => { shown.current = project?.id }, [project?.id])

  // Traz o que outras pessoas mudaram. Falha aqui fica quieta: a proxima tentativa vem em segundos
  async function refresh() {
    if (!project || saving.current) return
    const id = project.id
    const asked = version.current
    const [found, planned] = await Promise.all([
      api<Data>(`${base}/projects/${id}/board`).catch(() => null),
      api<Sprint[]>(sprintsPath).catch(() => null),
    ])
    if (shown.current !== id || asked !== version.current || saving.current || isEditing()) return
    if (planned) setSprints(keep(planned))
    if (!found) return
    const next = { ...found, projectId: id }
    if (data?.projectId !== id || JSON.stringify(data) === JSON.stringify(next)) return
    const before = new Map(data.tasks.map((t) => [t.id, JSON.stringify(t)]))
    setData(next)
    setChanged(next.tasks.filter((t) => before.get(t.id) !== JSON.stringify(t)).map((t) => t.id))
    if (openId !== null) void Promise.all([loadHistory(openId), loadFiles(openId), loadComments(openId), loadChecklist(openId)])
  }
  useAutoRefresh(() => void refresh())

  // Tarefas que chegaram mudadas ficam contornadas por alguns segundos
  const [changed, setChanged] = useState<number[]>([])
  useEffect(() => {
    if (!changed.length) return
    const timer = setTimeout(() => setChanged([]), 4000)
    return () => clearTimeout(timer)
  }, [changed])

  async function save(action: () => Promise<unknown>) {
    untouched.current = undefined
    saving.current += 1
    version.current += 1
    setError('')
    let ok = true
    try {
      await action()
    } catch (e) {
      ok = false
      fail(e as Error)
    }
    saving.current -= 1
    version.current += 1
    if (project) await loadBoard(project.id)
    if (openId !== null) await Promise.all([loadHistory(openId), loadFiles(openId), loadComments(openId), loadChecklist(openId)])
    return ok
  }

  async function change(id: number, patch: TaskChange) {
    const task = board?.tasks.find((t) => t.id === id)
    const last = board?.columns.at(-1)?.id
    // Concluir uma que se repete faz nascer outra: avisa para ninguem estranhar
    const repeats = !!task?.recurrence && !task.done && task.column_id !== last && (patch.done || patch.column_id === last)
    const ok = await save(() => api(`${base}/tasks/${id}`, 'PATCH', patch))
    if (ok && repeats) toast('A próxima repetição foi criada.')
    else if (ok && patch.column_id !== task?.column_id && rules.some((r) => r.column_id === patch.column_id)) toast('Automação aplicada.')
    return ok
  }

  const act = (path: string, method: string, body?: unknown) => save(() => api(base + path, method, body))

  // Uma alteracao por tarefa, para cada uma ficar no historico e na auditoria
  async function changeMany(ids: number[], change: BulkChange) {
    let done = 0
    const ok = await save(async () => {
      for (const id of ids) {
        try {
          const task = board?.tasks.find((t) => t.id === id)
          await api(`${base}/tasks/${id}`, 'PATCH', typeof change === 'function' ? change(task!) : change)
        } catch (e) {
          throw new Error(`TH-${id}: ${(e as Error).message}. Alteradas ${done} de ${ids.length}.`)
        }
        done += 1
      }
    })
    if (ok) toast(ids.length === 1 ? '1 tarefa alterada.' : `${ids.length} tarefas alteradas.`)
  }

  // Marca na tela antes da resposta, como no arrasto
  function setDone(id: number, done: boolean) {
    setData((d) => d && { ...d, tasks: d.tasks.map((t) => (t.id === id ? { ...t, done } : t)) })
    void change(id, { done })
  }

  async function update(id: number, patch: TaskChange) {
    if (await change(id, patch) && patch.archived) {
      setOpenId(null)
      toast('Tarefa arquivada.')
    }
  }

  async function copy(id: number) {
    let created: Task | undefined
    if (await save(async () => { created = await api<Task>(`${base}/tasks/${id}/copy`, 'POST') })) {
      setOpenId(created!.id)
      toast('Tarefa duplicada.')
    }
  }

  // Levar um cartao sem responsavel para onde o tempo conta pergunta antes se a pessoa assume
  const [starting, setStarting] = useState<{ id: number; column_id: number; lane_id: number | null; before_id: number | null }>()
  function moveTask(id: number, column_id: number, lane_id: number | null, before_id: number | null) {
    const task = board?.tasks.find((t) => t.id === id)
    const starts = task && task.column_id !== column_id && !task.done && board?.columns.find((c) => c.id === column_id)?.timed
    if (starts && task.assignee_ids.length === 0) return setStarting({ id, column_id, lane_id, before_id })
    place(id, column_id, lane_id, before_id)
  }

  async function assumeAndMove() {
    const { id, column_id, lane_id, before_id } = starting!
    setStarting(undefined)
    if (await save(() => api(`${base}/tasks/${id}/assume`, 'POST'))) place(id, column_id, lane_id, before_id)
  }

  // A tela muda na hora; a resposta do servidor confirma em seguida
  function place(id: number, column_id: number, lane_id: number | null, before_id: number | null) {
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

  // Arquivar ou restaurar; o restaurado ja abre
  async function archiveProject(id: number, value: boolean) {
    setError('')
    try {
      await api(`${base}/projects/${id}`, 'PATCH', { archived: value })
      await Promise.all([loadProjects(), loadArchived()])
      setProjectId(value ? undefined : id)
      setOpenId(null)
      setFilter(NO_FILTER)
      toast(value ? 'Projeto arquivado.' : 'Projeto restaurado.')
    } catch (e) {
      fail(e as Error)
    }
  }

  async function changeProject(change: { name?: string; description?: string }) {
    await api(`${base}/projects/${project!.id}`, 'PATCH', change)
    await loadProjects()
  }

  async function copyColumn(name: string) {
    await api(`${base}/projects/${project!.id}/columns/${copying!.id}/copy`, 'POST', { name })
    await loadBoard(project!.id)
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

  async function createTask(columnId: number, laneId: number | null, title: string) {
    const created = await api<Task>(`${base}/projects/${project!.id}/tasks`, 'POST', { title, column_id: columnId, lane_id: laneId })
    // Criada olhando so o sprint, ela ja entra nele, senao sumiria da tela
    if (onlySprint && sprint && allowed('tarefa.editar')) await api(`${base}/tasks/${created.id}`, 'PATCH', { sprint_id: sprint.id })
    await loadBoard(project!.id)
    setFreshId(created.id)
    if (allowed('tarefa.editar')) untouched.current = created.id
    setOpenId(created.id)
  }

  const inColumn = (columnId: number) => board?.tasks.filter((t) => !t.archived && t.column_id === columnId) ?? []

  // Cada raia e ordenada por si; so muda de lugar quem esta fora de ordem
  async function sortColumn(columnId: number, by: SortKey) {
    const cards = inColumn(columnId)
    const ok = await save(async () => {
      for (const lane of new Set(cards.map((t) => t.lane_id))) {
        const cell = cards.filter((t) => t.lane_id === lane)
        for (const move of orderMoves(cell.map((t) => t.id), sortTasks(cell, by).map((t) => t.id))) {
          await api(`${base}/tasks/${move.id}`, 'PATCH', { before_id: move.before_id })
        }
      }
    })
    if (ok) toast('Lista ordenada.')
  }

  const toggleSelected = (id: number) => setSelected((now) => now && (now.includes(id) ? now.filter((x) => x !== id) : [...now, id]))

  // Criacao pelo rodape da lista: o cartao nasce com o titulo e a janela nao abre
  const quickAdd = (columnId: number, laneId: number | null, title: string) => save(async () => {
    const created = await api<Task>(`${base}/projects/${project!.id}/tasks`, 'POST', { title, column_id: columnId, lane_id: laneId })
    if (onlySprint && sprint && allowed('tarefa.editar')) await api(`${base}/tasks/${created.id}`, 'PATCH', { sprint_id: sprint.id })
  })

  function closeTask(id: number) {
    setOpenId(null)
    if (untouched.current === id) void change(id, { archived: true }).then((ok) => ok && toast('Cartão vazio arquivado.'))
  }

  // Como no Notion: a tarefa nasce e abre no painel. Quem nao pode editar precisa dar o titulo antes
  function startTask(columnId: number, laneId: number | null) {
    if (allowed('tarefa.editar')) return void createTask(columnId, laneId, 'Nova tarefa').catch(fail)
    setCell({ columnId, laneId })
    setNaming('task')
  }

  const forms = {
    task: { title: 'Nova tarefa', label: 'Título', save: (title: string) => createTask(cell!.columnId, cell!.laneId, title) },
    project: { title: 'Novo projeto', label: 'Nome', save: createProject },
    column: { title: 'Nova coluna', label: 'Nome', save: createColumn },
    lane: { title: 'Nova raia', label: 'Nome', save: createLane },
  }

  const filtered = board ? filterTasks(board.tasks.filter((t) => !t.archived), filter, board.columns.at(-1)?.id) : []
  const visible = onlySprint && sprint ? filtered.filter((t) => t.sprint_id === sprint.id) : filtered

  const chooseView = useCallback((value: string) => {
    setView(value)
    setSelected(null)
    localStorage.setItem('th_view', value)
  }, [])

  if (!projects) return error ? <p className="auth-error" role="alert">{error}</p> : <div className="page-loading"><div className="page-loading-spinner" /></div>

  return (
    <>
      <div className="board-screen">
        {changed.length > 0 && <style>{`${changed.map((id) => `[data-task="${id}"]`).join()} { animation: remote-change 4s ease-out; }`}</style>}
        <div className="board-bar">
          <h1 className="visually-hidden">{area.name}</h1>
          {project && (
            <>
              <ProjectPicker projects={projects} current={project}
                onPick={(id) => { setProjectId(id); setOpenId(null); setFilter(NO_FILTER); setSelected(null) }}
                onNew={can(access, 'quadro.criar', area.id) ? () => setNaming('project') : undefined}
                onAbout={() => setProjectAction('about')}
                onArchive={allowed('projeto.criar') ? () => setProjectAction('archive') : undefined}
                archived={archivedProjects} onRestore={allowed('projeto.criar') ? (id) => void archiveProject(id, false) : undefined} />
            </>
          )}
          <div className="board-bar-end">
            <span className="board-members" role="group" aria-label={`${members.length} participantes`}>
              {members.slice(0, 4).map((m) => <span key={m.id} title={m.name}><UserAvatar name={m.name} /></span>)}
              {members.length > 4 && <small>+{members.length - 4}</small>}
            </span>
            {board && allowed('projeto.criar') && (
              <button type="button" className="board-icon" title="Automação" aria-label="Automação" onClick={() => setShowRules(true)}><Icon name="bolt" size={18} /></button>
            )}
            {board && <Filters filter={filter} onChange={setFilter} userId={userId} members={members} labels={board.labels ?? []} />}
            {project && (
              <button type="button" className={stars.includes(project.id) ? 'board-icon on' : 'board-icon'} aria-pressed={stars.includes(project.id)}
                title="Marcar com estrela" aria-label="Marcar com estrela" onClick={() => setStars(toggleStar(project.id))}><Icon name="star" size={18} /></button>
            )}
            {canShare && (
              <button type="button" className="board-share" onClick={() => setProjectAction('share')}><Icon name="person_add" size={16} /><span className="wide-text">Compartilhar</span></button>
            )}
            {project && (
              <button type="button" className="board-icon" title="Menu do projeto" aria-label="Menu do projeto" aria-haspopup="true" aria-expanded={menuOpen}
                onClick={() => setMenuOpen((v) => !v)}><Icon name="more_horiz" size={18} /></button>
            )}
          </div>
        </div>
        <div className="board-canvas">
          {error && <p className="auth-error" role="alert">{error}</p>}
          {!project && (
            <div className="empty-state">
              <p>Esta área não tem projeto ativo. Crie um no botão Criar, no topo.</p>
              {archivedProjects.map((p) => (
                <button key={p.id} type="button" className="btn btn-secondary btn-sm" onClick={() => void archiveProject(p.id, false)}>Restaurar {p.name}</button>
              ))}
            </div>
          )}
          {board && sprint && <SprintBar sprint={sprint} tasks={board.tasks} doneColumn={board.columns.at(-1)?.id} only={onlySprint} onOnly={chooseOnly}
            onClose={allowed('projeto.criar') ? () => setClosing(true) : undefined} />}
          {board && view === 'list' && <ListView sprints={sprints} key={board.projectId} tasks={visible} all={board.tasks} labels={board.labels} columns={board.columns} members={members} onOpen={setOpenId}
            onBulk={allowed('tarefa.editar') ? changeMany : undefined}
            onChange={allowed('tarefa.editar') ? (id, patch) => void change(id, patch) : undefined} />}
          {board && view === 'month' && <MonthView key={board.projectId} tasks={visible} members={members} doneColumn={board.columns.at(-1)?.id} onOpen={setOpenId}
            onChange={allowed('tarefa.editar') ? (id, patch) => void change(id, patch) : undefined} />}
          {board && view === 'timeline' && <Timeline tasks={visible} lanes={board.lanes} canEdit={allowed('tarefa.editar')} onOpen={setOpenId}
            onChange={(id, dates) => void change(id, dates)} />}
          {board && view === 'board' && selected && selected.length > 0 && (
            <BulkBar count={selected.length} columns={board.columns} members={members} sprints={sprints}
              onApply={async (patch) => { await changeMany(selected, patch); setSelected([]) }} onClear={() => setSelected([])} />
          )}
          {board && view === 'board' && (
            <Board checklist={{ load: (id) => api<CheckList[]>(`${base}/tasks/${id}/checklists`), toggle: (id, item, done) => act(`/tasks/${id}/checklist/${item}`, 'PATCH', { done }) }} canManage={!selected && allowed('projeto.criar')} onRename={setRenaming} onDelete={setRemoving} onTimed={(column) => void act(`/projects/${project!.id}/columns/${column.id}/timed`, 'PUT', { timed: !column.timed })} canAdd={!selected && allowed('tarefa.criar')} canMove={!selected && allowed('tarefa.editar')} columns={board.columns} lanes={board.lanes} tasks={visible} all={board.tasks} labels={board.labels ?? []} onDone={setDone} onChange={(id, patch) => void change(id, patch)} members={members} onOpen={selected ? toggleSelected : setOpenId} marked={selected ?? undefined}
              onMoveAll={(from, target) => void changeMany(inColumn(from).map((t) => t.id), { column_id: target })}
              onSort={(columnId, by) => void sortColumn(columnId, by)} onCopyColumn={setCopying} onArchiveAll={setEmptying}
              onMove={moveTask} onMoveColumn={moveColumn}
              onAdd={startTask} onQuickAdd={quickAdd}
              onAddList={!selected && allowed('projeto.criar') ? (name) => save(() => api(`${base}/projects/${project!.id}/columns`, 'POST', { name })) : undefined} />
          )}
        </div>
        {project && (
          <div className="view-dock">
            <ViewTabs view={view} onChange={chooseView} />
            <button type="button" className="dock-button" title="Mudar de projeto" onClick={() => setSwitching(true)}>
              <Icon name="space_dashboard" size={18} /><span className="wide-text">Mudar de projeto</span>
            </button>
            {view === 'board' && allowed('tarefa.editar') && (
              <button type="button" className="dock-button" aria-pressed={!!selected} title="Selecionar cartões" onClick={() => setSelected(selected ? null : [])}>
                <Icon name="checklist_rtl" size={18} /><span className="wide-text">{selected ? 'Sair da seleção' : 'Selecionar cartões'}</span>
              </button>
            )}
          </div>
        )}
      </div>
      {starting && (
        <ConfirmDialog safe title="Assumir e iniciar" confirmLabel="Assumir e iniciar" onCancel={() => setStarting(undefined)}
          message="Assumir esta tarefa e começar a contar o tempo?" onConfirm={() => void assumeAndMove()} />
      )}
      {showRules && board && (
        <Automations columns={board.columns} members={members} rules={rules} onClose={() => setShowRules(false)}
          onSave={async (rule) => { await api(rulesPath, 'PUT', rule); await loadRules() }}
          onDelete={async (id) => { await api(`${rulesPath}/${id}`, 'DELETE'); await loadRules() }} />
      )}
      {showSprints && (
        <Sprints sprints={sprints} onClose={() => setShowSprints(false)}
          onSave={async ({ id, ...draft }) => { await api(id ? `${sprintsPath}/${id}` : sprintsPath, id ? 'PATCH' : 'POST', draft); await loadSprints() }}
          onDelete={async (id) => { await api(`${sprintsPath}/${id}`, 'DELETE'); await Promise.all([loadSprints(), loadBoard(project!.id)]) }} />
      )}
      {closing && sprint && board && (
        <CloseSprint sprint={sprint} sprints={sprints} tasks={board.tasks} doneColumn={board.columns.at(-1)?.id} onClose={() => setClosing(false)}
          onConfirm={async (move_to) => {
            await api(`${sprintsPath}/${sprint.id}/close`, 'POST', { move_to })
            await Promise.all([loadSprints(), loadBoard(project!.id)])
            setClosing(false)
            toast(`${sprint.name} encerrado.`)
          }} />
      )}
      {showArchived && (
        <Modal title="Tarefas arquivadas" onClose={() => setShowArchived(false)}>
          <ul className="archived-list">
            {archived.map((t) => (
              <li key={t.id}>
                <button type="button" className="link-button" onClick={() => { setShowArchived(false); setOpenId(t.id) }}>TH-{t.id} {t.title}</button>
                {allowed('tarefa.editar') && (
                  <button type="button" className="btn btn-secondary btn-sm" onClick={() => void change(t.id, { archived: false })}>Restaurar</button>
                )}
              </li>
            ))}
          </ul>
          {archived.length === 0 && <p className="muted">Nenhuma tarefa arquivada.</p>}
        </Modal>
      )}
      {naming && (
        <NameModal title={forms[naming].title} label={forms[naming].label} maxLength={naming === 'task' ? 200 : 60} onClose={() => setNaming(undefined)}
          onSave={forms[naming].save} />
      )}
      {copying && (
        <NameModal title="Copiar lista" label="Nome da nova lista" initial={`${copying.name.slice(0, 52)} (cópia)`} maxLength={60}
          onClose={() => setCopying(undefined)} onSave={copyColumn} />
      )}
      {renaming && (
        <NameModal title={renaming.kind === 'column' ? 'Renomear coluna' : 'Renomear raia'} label="Nome" initial={renaming.name}
          onClose={() => setRenaming(undefined)} onSave={(name) => rename(renaming, name)} />
      )}
      {project && projectAction === 'about' && (
        <AboutBoard key={project.id} project={project} area={area.name}
          canEdit={allowed('projeto.criar')} onClose={() => setProjectAction(undefined)} onSave={changeProject} />
      )}
      {project && projectAction === 'share' && (
        <BoardAccess areaId={area.id} projectId={project.id} name={project.name} me={userId} isPublic={!!area.public}
          invite={allowed('area.participantes')} manage={manages} onClose={() => setProjectAction(undefined)}
          onChange={async () => { await onMembers(); await Promise.all([loadProjects(), loadMembers()]) }} />
      )}
      {project && projectAction === 'delete' && (
        <DeleteBoard name={project.name} onClose={() => setProjectAction(undefined)}
          onDelete={async () => { await api(`${base}/projects/${project.id}`, 'DELETE'); setOpenId(null); await loadProjects() }} />
      )}
      {project && projectAction === 'archive' && (
        <ConfirmDialog title="Arquivar projeto" confirmLabel="Arquivar"
          message={`Arquivar o projeto "${project.name}"? Ele e as tarefas somem das telas. Nada é apagado, e dá para restaurar.`}
          onCancel={() => setProjectAction(undefined)}
          onConfirm={() => { setProjectAction(undefined); void archiveProject(project.id, true) }} />
      )}
      {menuOpen && project && (
        <BoardMenu onClose={closeMenu} items={[
          { icon: project.restricted ? 'lock' : 'person_add', label: 'Compartilhar', onSelect: () => setProjectAction('share'), show: canShare },
          { icon: 'star', label: stars.includes(project.id) ? 'Tirar a estrela' : 'Marcar com estrela', onSelect: () => setStars(toggleStar(project.id)), show: true },
          { icon: 'info', label: 'Sobre o projeto', onSelect: () => setProjectAction('about'), show: true },
          { icon: 'bolt', label: rules.length ? `Automação (${rules.length})` : 'Automação', onSelect: () => setShowRules(true), show: !!board && allowed('projeto.criar'), divider: true },
          { icon: 'sprint', label: 'Sprints', onSelect: () => setShowSprints(true), show: !!board && allowed('projeto.criar') },
          { icon: 'table_rows', label: 'Nova raia', onSelect: () => setNaming('lane'), show: allowed('projeto.criar') },
          { icon: 'inventory_2', label: `Cartões arquivados (${archived.length})`, onSelect: () => setShowArchived(true), show: archived.length > 0, divider: true },
          { icon: 'inventory_2', label: 'Arquivar projeto', onSelect: () => setProjectAction('archive'), show: allowed('projeto.criar') },
          { icon: 'delete_forever', label: 'Apagar projeto', onSelect: () => setProjectAction('delete'), show: manages },
        ].filter((item) => item.show)} />
      )}
      {switching && (
        <Modal title="Mudar de projeto" onClose={() => setSwitching(false)} wide>
          <MyBoards areas={areas} access={access} search onOpen={(areaId, id) => { setSwitching(false); onBoard(areaId, id) }} />
        </Modal>
      )}
      {emptying && (
        <ConfirmDialog title="Arquivar os cartões" confirmLabel="Arquivar"
          message={`Arquivar os ${inColumn(emptying.id).length} cartões de "${emptying.name}"? Eles somem do quadro, nada é apagado, e dá para restaurar em Arquivadas.`}
          onCancel={() => setEmptying(undefined)}
          onConfirm={() => { const ids = inColumn(emptying.id).map((t) => t.id); setEmptying(undefined); void changeMany(ids, { archived: true }) }} />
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
        <TaskPanel key={open.id} me={userId} sprints={sprints} error={error} fresh={open.id === freshId} canEdit={allowed('tarefa.editar')} canComment={allowed('tarefa.comentar')} canAttach={allowed('tarefa.anexar')}
          tasks={board.tasks} canCreate={allowed('tarefa.criar')} onOpen={setOpenId}
          time={<TaskTime path={`${base}/tasks/${open.id}/time`} me={userId} members={members} manage={manages} canEdit={allowed('tarefa.editar')}
            refresh={`${open.column_id}-${open.assignee_ids}-${open.seconds}`} onChange={() => loadBoard(project!.id)} />}
          task={open} columns={board.columns} lanes={board.lanes} members={members}
          history={history?.taskId === open.id ? history.entries : []}
          files={files?.taskId === open.id ? files.items : []}
          filesUrl={`/api${base}/tasks/${open.id}/attachments`}
          onClose={() => { setError(''); closeTask(open.id) }} onChange={(patch) => void update(open.id, patch)}
          labels={board.labels ?? []} projectId={board.projectId} canManage={allowed('projeto.criar')} act={act}
          checklists={checklist?.taskId === open.id ? checklist.lists : []}
          onCopy={allowed('tarefa.criar') ? () => void copy(open.id) : undefined}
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
