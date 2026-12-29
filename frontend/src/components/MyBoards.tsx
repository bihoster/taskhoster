import { useCallback, useEffect, useState } from 'react'
import { can } from '../access.ts'
import { api, type Access, type Column, type Project, type Task, type User, type Workspace } from '../api.ts'
import { plain } from '../format.ts'
import { readStars, toggleStar } from '../stars.ts'
import AboutBoard from './AboutBoard.tsx'
import BoardAccess from './BoardAccess.tsx'
import ConfirmDialog from './ConfirmDialog.tsx'
import DeleteBoard from './DeleteBoard.tsx'
import Icon from './Icon.tsx'
import KebabMenu from './KebabMenu.tsx'
import NameModal from './NameModal.tsx'

type Props = {
  areas: Workspace[]; access: Access; onOpen: (areaId: number, projectId: number) => void; search?: boolean
  /** Na tela Quadros: o menu de cada quadro abre o Sobre e as permissões sem precisar entrar nele */
  share?: { me: number; onAreas: () => unknown }
}

/** Os quadros de todas as areas da pessoa, em blocos, com os marcados com estrela primeiro. */
export default function MyBoards({ areas, access, onOpen, search, share }: Props) {
  const [boards, setBoards] = useState<Record<number, Project[]>>({})
  const [error, setError] = useState('')
  const [creating, setCreating] = useState<number>()
  const [stars, setStars] = useState(readStars)
  const [query, setQuery] = useState('')
  const [sharing, setSharing] = useState<{ area: Workspace; board: Project }>()
  const [about, setAbout] = useState<{ area: Workspace; board: Project; columns: Column[]; tasks: Task[]; members: User[] }>()
  // Quadros restritos que o administrador nao ve: so o nome, para poder se incluir
  const [closed, setClosed] = useState<{ areaId: number; id: number; name: string }[]>([])
  const admin = can(access, 'sistema.administrar')
  const ids = areas.map((a) => a.id).join()

  const load = useCallback(async () => {
    const found = await Promise.all(ids.split(',').filter(Boolean).map(async (id) => [Number(id), await api<Project[]>(`/workspaces/${id}/projects`)] as const))
    setBoards(Object.fromEntries(found))
    if (!admin) return
    // Quem so tem a permissao de sistema, sem ser administrador, recebe recusa: a secao fica de fora
    const hidden = await Promise.all(found.map(([areaId]) => api<{ id: number; name: string }[]>(`/workspaces/${areaId}/restricted-boards`)
      .then((list) => list.map((b) => ({ ...b, areaId }))).catch(() => [])))
    setClosed(hidden.flat())
  }, [ids, admin])
  useEffect(() => { load().catch((e: Error) => setError(e.message)) }, [load])

  if (!areas.length) return null
  const found = (area: Workspace) => (boards[area.id] ?? []).filter((p) => plain(p.name).includes(plain(query.trim())))
  const starred = areas.flatMap((area) => found(area).filter((p) => stars.includes(p.id)).map((p) => ({ area, p })))

  async function join(areaId: number, id: number) {
    setError('')
    try {
      await api(`/workspaces/${areaId}/restricted-boards/${id}/join`, 'POST')
      await load()
    } catch (e) {
      setError((e as Error).message)
    }
  }

  async function openAbout(area: Workspace, board: Project) {
    setError('')
    try {
      const base = `/workspaces/${area.id}`
      const [data, members] = await Promise.all([api<{ columns: Column[]; tasks: Task[] }>(`${base}/projects/${board.id}/board`), api<User[]>(`${base}/members`)])
      setAbout({ area, board, columns: data.columns, tasks: data.tasks, members })
    } catch (e) {
      setError((e as Error).message)
    }
  }

  async function changeBoard(change: { name?: string; description?: string }) {
    const { area, board } = about!
    await api(`/workspaces/${area.id}/projects/${board.id}`, 'PATCH', change)
    setAbout((now) => now && { ...now, board: { ...now.board, ...change } })
    await load()
  }

  const [leaving, setLeaving] = useState<{ area: Workspace; board: Project; action: 'archive' | 'delete' }>()
  const manages = (area: Workspace, p: Project) => p.manage ?? can(access, 'area.configurar', area.id)

  const tile = (area: Workspace, p: Project) => {
    const on = stars.includes(p.id)
    const invite = can(access, 'area.participantes', area.id)
    const canShare = invite || manages(area, p)
    const organize = p.keys ? p.keys.includes('projeto.criar') : can(access, 'projeto.criar', area.id)
    const menu = !!share
    return (
      <div key={p.id} className="home-tile-box">
        <button type="button" className="home-tile" style={area.color ? { '--tile': area.color } as object : undefined} onClick={() => onOpen(area.id, p.id)}>
          <span>{p.restricted && <Icon name="lock" size={14} />} {p.name}</span>
          <small>{p.tasks === 1 ? '1 tarefa' : `${p.tasks ?? 0} tarefas`}</small>
        </button>
        <button type="button" className={`home-star${on ? ' on' : ''}${menu ? ' beside-menu' : ''}`} aria-pressed={on} title={on ? 'Tirar a estrela' : 'Marcar com estrela'}
          aria-label={`Estrela em ${p.name}`} onClick={() => setStars(toggleStar(p.id))}><Icon name="star" size={18} /></button>
        {menu && (
          <div className="home-menu" role="group" aria-label={`Opções de ${p.name}`}>
            <KebabMenu floating>
              {(close) => (
                <>
                  <button type="button" onClick={() => { close(); onOpen(area.id, p.id) }}><Icon name="open_in_new" size={18} />Abrir quadro</button>
                  <button type="button" onClick={() => { close(); void openAbout(area, p) }}><Icon name="info" size={18} />Sobre o quadro</button>
                  {canShare && <button type="button" onClick={() => { close(); setSharing({ area, board: p }) }}><Icon name="person_add" size={18} />Gerenciar permissões</button>}
                  {organize && <button type="button" className="divided" onClick={() => { close(); setLeaving({ area, board: p, action: 'archive' }) }}><Icon name="inventory_2" size={18} />Arquivar quadro</button>}
                  {manages(area, p) && <button type="button" className="danger" onClick={() => { close(); setLeaving({ area, board: p, action: 'delete' }) }}><Icon name="delete_forever" size={18} />Apagar quadro</button>}
                </>
              )}
            </KebabMenu>
          </div>
        )}
      </div>
    )
  }

  return (
    <section className="home-boards" aria-label="Seus quadros">
      <h2>Seus quadros</h2>
      {search && <input className="input home-search" type="search" autoFocus aria-label="Buscar quadro" placeholder="Buscar quadro" value={query} onChange={(e) => setQuery(e.target.value)} />}
      {error && <p className="auth-error" role="alert">{error}</p>}
      {starred.length > 0 && (
        <div>
          <h3>Com estrela</h3>
          <div className="home-tiles">{starred.map(({ area, p }) => tile(area, p))}</div>
        </div>
      )}
      {areas.map((area) => (
        <div key={area.id}>
          <h3>{area.name}</h3>
          <div className="home-tiles">
            {found(area).map((p) => tile(area, p))}
            {can(access, 'quadro.criar', area.id) && !query && (
              <button type="button" className="home-tile new" onClick={() => setCreating(area.id)}>Criar novo quadro</button>
            )}
          </div>
        </div>
      ))}
      {closed.length > 0 && !query && (
        <div className="home-closed">
          <h3>Restritos sem você</h3>
          <p className="muted">Só o nome aparece, porque você é administrador. Incluir-se fica registrado na auditoria.</p>
          <ul>
            {closed.map((b) => (
              <li key={b.id}>
                <Icon name="lock" size={16} /><span>{b.name}<small className="muted"> {areas.find((a) => a.id === b.areaId)?.name}</small></span>
                <button type="button" className="btn btn-secondary btn-sm" aria-label={`Incluir-me em ${b.name}`} onClick={() => void join(b.areaId, b.id)}>Incluir-me</button>
              </li>
            ))}
          </ul>
        </div>
      )}
      {about && (
        <AboutBoard key={about.board.id} project={about.board} area={about.area.name} columns={about.columns} tasks={about.tasks} members={about.members}
          canEdit={about.board.keys ? about.board.keys.includes('projeto.criar') : can(access, 'projeto.criar', about.area.id)}
          onClose={() => setAbout(undefined)} onSave={changeBoard}
          onShare={can(access, 'area.participantes', about.area.id) || manages(about.area, about.board)
            ? () => { setSharing({ area: about.area, board: about.board }); setAbout(undefined) } : undefined} />
      )}
      {sharing && share && (
        <BoardAccess areaId={sharing.area.id} projectId={sharing.board.id} name={sharing.board.name} me={share.me} isPublic={!!sharing.area.public}
          invite={can(access, 'area.participantes', sharing.area.id)} manage={manages(sharing.area, sharing.board)}
          onClose={() => setSharing(undefined)} onChange={async () => { await share.onAreas(); await load() }} />
      )}
      {leaving?.action === 'archive' && (
        <ConfirmDialog title="Arquivar quadro" confirmLabel="Arquivar" onCancel={() => setLeaving(undefined)}
          message={`Arquivar o quadro "${leaving.board.name}"? Ele e os cartões somem das telas. Nada é apagado, e dá para restaurar.`}
          onConfirm={() => {
            const { area, board } = leaving
            setLeaving(undefined)
            api(`/workspaces/${area.id}/projects/${board.id}`, 'PATCH', { archived: true }).then(load).catch((e: Error) => setError(e.message))
          }} />
      )}
      {leaving?.action === 'delete' && (
        <DeleteBoard name={leaving.board.name} onClose={() => setLeaving(undefined)}
          onDelete={async () => { await api(`/workspaces/${leaving.area.id}/projects/${leaving.board.id}`, 'DELETE'); await load() }} />
      )}
      {creating !== undefined && (
        <NameModal title="Novo quadro" label="Nome" maxLength={60} onClose={() => setCreating(undefined)}
          onSave={async (name) => {
            const created = await api<Project>(`/workspaces/${creating}/projects`, 'POST', { name })
            onOpen(creating, created.id)
          }} />
      )}
    </section>
  )
}
