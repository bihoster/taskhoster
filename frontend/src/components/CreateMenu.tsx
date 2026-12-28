import { useEffect, useState, type FormEvent } from 'react'
import { can } from '../access.ts'
import { api, type Access, type Column, type Project, type Task, type Workspace } from '../api.ts'
import { useDropdownMenu } from '../hooks/useDropdownMenu.ts'
import Icon from './Icon.tsx'
import Modal from './Modal.tsx'

type Props = {
  areas: Workspace[]
  access: Access
  /** Area que ja vem escolhida */
  areaId?: number
  onBoard: (areaId: number, projectId: number) => void
  onCard: (found: { workspace_id: number; project_id: number; task_id: number }) => void
}

/** Botao "Criar" do topo: cartao ou quadro, de qualquer tela. */
export default function CreateMenu({ areas, access, areaId, onBoard, onCard }: Props) {
  const { open, setOpen, containerRef, triggerRef } = useDropdownMenu()
  const [kind, setKind] = useState<'card' | 'board'>()
  const cardAreas = areas.filter((a) => can(access, 'tarefa.criar', a.id))
  const boardAreas = areas.filter((a) => can(access, 'projeto.criar', a.id))
  if (!cardAreas.length && !boardAreas.length) return null

  const option = (value: 'card' | 'board', icon: string, title: string, text: string) => (
    <button type="button" className="topbar-menu-item create-option" onClick={() => { setOpen(false); setKind(value) }}>
      <Icon name={icon} size={18} /><span><strong>{title}</strong><small>{text}</small></span>
    </button>
  )

  return (
    <div ref={containerRef} className="topbar-menu">
      <button ref={triggerRef} type="button" className="btn btn-primary btn-sm create-button" aria-haspopup="true" aria-expanded={open}
        onClick={() => setOpen((v) => !v)}><Icon name="add" size={16} /><span className="wide-text">Criar</span></button>
      {open && (
        <div className="topbar-menu-dropdown create-menu">
          {cardAreas.length > 0 && option('card', 'add_task', 'Criar cartão', 'Uma tarefa em uma lista')}
          {boardAreas.length > 0 && option('board', 'view_kanban', 'Criar quadro', 'Listas e cartões de um projeto')}
        </div>
      )}
      {kind && (
        <CreateForm kind={kind} areas={kind === 'card' ? cardAreas : boardAreas} areaId={areaId} onClose={() => setKind(undefined)}
          onBoard={onBoard} onCard={onCard} />
      )}
    </div>
  )
}

type FormProps = Pick<Props, 'areas' | 'areaId' | 'onBoard' | 'onCard'> & { kind: 'card' | 'board'; onClose: () => void }

function CreateForm({ kind, areas, areaId, onBoard, onCard, onClose }: FormProps) {
  const [area, setArea] = useState(areas.find((a) => a.id === areaId)?.id ?? areas[0].id)
  const [projects, setProjects] = useState<Project[]>([])
  const [project, setProject] = useState<number>()
  const [columns, setColumns] = useState<Column[]>([])
  const [column, setColumn] = useState<number>()
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const fail = (e: Error) => setError(e.message)

  // A area escolhe os quadros, e o quadro escolhe as listas
  useEffect(() => {
    if (kind !== 'card') return
    let current = true
    setProjects([])
    setProject(undefined)
    api<Project[]>(`/workspaces/${area}/projects`).then((found) => { if (current) { setProjects(found); setProject(found[0]?.id) } }).catch(fail)
    return () => { current = false }
  }, [kind, area])
  useEffect(() => {
    if (!project) return
    let current = true
    setColumns([])
    setColumn(undefined)
    api<{ columns: Column[] }>(`/workspaces/${area}/projects/${project}/board`)
      .then((found) => { if (current) { setColumns(found.columns); setColumn(found.columns[0]?.id) } }).catch(fail)
    return () => { current = false }
  }, [area, project])

  async function save(event: FormEvent) {
    event.preventDefault()
    setBusy(true)
    setError('')
    try {
      if (kind === 'board') {
        const created = await api<Project>(`/workspaces/${area}/projects`, 'POST', { name })
        onBoard(area, created.id)
      } else {
        const created = await api<Task>(`/workspaces/${area}/projects/${project}/tasks`, 'POST', { title: name, column_id: column, lane_id: null })
        onCard({ workspace_id: area, project_id: project!, task_id: created.id })
      }
      onClose()
    } catch (e) {
      fail(e as Error)
      setBusy(false)
    }
  }

  const pick = (label: string, value: number | undefined, set: (id: number) => void, options: { id: number; name: string }[]) => (
    <label className="field">{label}
      <select className="input" value={value ?? ''} onChange={(e) => set(Number(e.target.value))}>
        {options.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
      </select>
    </label>
  )

  return (
    <Modal title={kind === 'card' ? 'Criar cartão' : 'Criar quadro'} onClose={onClose}>
      <form className="create-form" onSubmit={save}>
        <label className="field">{kind === 'card' ? 'Título' : 'Nome'}
          <input className="input" required minLength={kind === 'card' ? 1 : 2} maxLength={kind === 'card' ? 200 : 60} value={name} onChange={(e) => setName(e.target.value)} />
        </label>
        {pick('Área de trabalho', area, setArea, areas)}
        {kind === 'card' && pick('Quadro', project, setProject, projects)}
        {kind === 'card' && pick('Lista', column, setColumn, columns)}
        {error && <p className="auth-error" role="alert">{error}</p>}
        <button type="submit" className="btn btn-primary" disabled={busy || !name.trim() || (kind === 'card' && !column)}>Criar</button>
      </form>
    </Modal>
  )
}
