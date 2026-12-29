import { useCallback, useEffect, useState } from 'react'
import { can } from '../access.ts'
import { api, type Access, type Project, type Workspace } from '../api.ts'
import { plain } from '../format.ts'
import { readStars, toggleStar } from '../stars.ts'
import BoardAccess from './BoardAccess.tsx'
import Icon from './Icon.tsx'
import KebabMenu from './KebabMenu.tsx'
import NameModal from './NameModal.tsx'

type Props = {
  areas: Workspace[]; access: Access; onOpen: (areaId: number, projectId: number) => void; search?: boolean
  /** Na tela Quadros: o menu de cada quadro abre as permissões sem precisar entrar nele */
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

  const tile = (area: Workspace, p: Project) => {
    const on = stars.includes(p.id)
    const invite = can(access, 'area.participantes', area.id)
    const manage = p.manage ?? can(access, 'area.configurar', area.id)
    const menu = !!share && (invite || manage)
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
                  <button type="button" onClick={() => { close(); setSharing({ area, board: p }) }}><Icon name="person_add" size={18} />Gerenciar permissões</button>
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
      {sharing && share && (
        <BoardAccess areaId={sharing.area.id} projectId={sharing.board.id} name={sharing.board.name} me={share.me} isPublic={!!sharing.area.public}
          invite={can(access, 'area.participantes', sharing.area.id)} manage={sharing.board.manage ?? can(access, 'area.configurar', sharing.area.id)}
          onClose={() => setSharing(undefined)} onChange={async () => { await share.onAreas(); await load() }} />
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
