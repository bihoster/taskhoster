import { useCallback, useEffect, useState } from 'react'
import { can } from '../access.ts'
import { api, type Access, type Project, type Workspace } from '../api.ts'
import NameModal from './NameModal.tsx'

type Props = { areas: Workspace[]; access: Access; onOpen: (areaId: number, projectId: number) => void }

/** Os quadros de todas as areas da pessoa, em blocos. */
export default function MyBoards({ areas, access, onOpen }: Props) {
  const [boards, setBoards] = useState<Record<number, Project[]>>({})
  const [error, setError] = useState('')
  const [creating, setCreating] = useState<number>()
  const ids = areas.map((a) => a.id).join()

  const load = useCallback(async () => {
    const found = await Promise.all(ids.split(',').filter(Boolean).map(async (id) => [Number(id), await api<Project[]>(`/workspaces/${id}/projects`)] as const))
    setBoards(Object.fromEntries(found))
  }, [ids])
  useEffect(() => { load().catch((e: Error) => setError(e.message)) }, [load])

  if (!areas.length) return null
  return (
    <section className="home-boards" aria-label="Seus quadros">
      <h2>Seus quadros</h2>
      {error && <p className="auth-error" role="alert">{error}</p>}
      {areas.map((area) => (
        <div key={area.id}>
          <h3>{area.name}</h3>
          <div className="home-tiles">
            {boards[area.id]?.map((p) => (
              <button key={p.id} type="button" className="home-tile" style={area.color ? { '--tile': area.color } as object : undefined}
                onClick={() => onOpen(area.id, p.id)}>
                {p.name}
                <small>{p.tasks === 1 ? '1 tarefa' : `${p.tasks ?? 0} tarefas`}</small>
              </button>
            ))}
            {can(access, 'projeto.criar', area.id) && (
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
