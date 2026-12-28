import { useCallback, useEffect, useState } from 'react'
import { can } from '../access.ts'
import { api, type Access, type Project, type Workspace } from '../api.ts'
import { plain } from '../format.ts'
import { readStars, toggleStar } from '../stars.ts'
import Icon from './Icon.tsx'
import NameModal from './NameModal.tsx'

type Props = { areas: Workspace[]; access: Access; onOpen: (areaId: number, projectId: number) => void; search?: boolean }

/** Os quadros de todas as areas da pessoa, em blocos, com os marcados com estrela primeiro. */
export default function MyBoards({ areas, access, onOpen, search }: Props) {
  const [boards, setBoards] = useState<Record<number, Project[]>>({})
  const [error, setError] = useState('')
  const [creating, setCreating] = useState<number>()
  const [stars, setStars] = useState(readStars)
  const [query, setQuery] = useState('')
  const ids = areas.map((a) => a.id).join()

  const load = useCallback(async () => {
    const found = await Promise.all(ids.split(',').filter(Boolean).map(async (id) => [Number(id), await api<Project[]>(`/workspaces/${id}/projects`)] as const))
    setBoards(Object.fromEntries(found))
  }, [ids])
  useEffect(() => { load().catch((e: Error) => setError(e.message)) }, [load])

  if (!areas.length) return null
  const found = (area: Workspace) => (boards[area.id] ?? []).filter((p) => plain(p.name).includes(plain(query.trim())))
  const starred = areas.flatMap((area) => found(area).filter((p) => stars.includes(p.id)).map((p) => ({ area, p })))

  const tile = (area: Workspace, p: Project) => {
    const on = stars.includes(p.id)
    return (
      <div key={p.id} className="home-tile-box">
        <button type="button" className="home-tile" style={area.color ? { '--tile': area.color } as object : undefined} onClick={() => onOpen(area.id, p.id)}>
          {p.name}
          <small>{p.tasks === 1 ? '1 tarefa' : `${p.tasks ?? 0} tarefas`}</small>
        </button>
        <button type="button" className={on ? 'home-star on' : 'home-star'} aria-pressed={on} title={on ? 'Tirar a estrela' : 'Marcar com estrela'}
          aria-label={`Estrela em ${p.name}`} onClick={() => setStars(toggleStar(p.id))}><Icon name="star" size={18} /></button>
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
            {can(access, 'projeto.criar', area.id) && !query && (
              <button type="button" className="home-tile new" onClick={() => setCreating(area.id)}>Criar novo quadro</button>
            )}
          </div>
        </div>
      ))}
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
