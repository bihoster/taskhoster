import { useEffect, useState } from 'react'
import { can } from '../access.ts'
import { api, type Access, type Workspace } from '../api.ts'
import AreaIcon from '../components/AreaIcon.tsx'
import AreaModal from '../components/AreaModal.tsx'
import Icon from '../components/Icon.tsx'
import PageTitle from '../components/PageTitle.tsx'

export default function Areas({ access, onChange }: { access: Access; onChange: () => unknown }) {
  const [areas, setAreas] = useState<Workspace[]>([])
  // undefined: nenhuma janela; null: criando
  const [editing, setEditing] = useState<Workspace | null>()
  const [error, setError] = useState('')

  const fail = (e: Error) => setError(e.message)
  const loadAreas = () => api<Workspace[]>('/workspaces/all').then(setAreas).catch(fail)
  useEffect(() => { loadAreas() }, [])

  const changed = async () => { await loadAreas(); await onChange() }

  async function restore(id: number) {
    setError('')
    try {
      await api(`/workspaces/${id}/restore`, 'POST')
      await changed()
    } catch (e) {
      fail(e as Error)
    }
  }

  const row = (a: Workspace) => (
    <li key={a.id} className="area-row">
      <AreaIcon area={a} />
      <div className="area-row-text">
        <strong>{a.name}</strong>
        {a.description && <span className="muted">{a.description}</span>}
      </div>
      {a.archived ? (
        can(access, 'area.configurar', a.id) && <button className="btn btn-secondary btn-sm" onClick={() => restore(a.id)}>Restaurar</button>
      ) : (
        (can(access, 'area.configurar', a.id) || can(access, 'area.participantes', a.id)) && (
          <button className="btn btn-secondary btn-sm" aria-label={`Configurar ${a.name}`} onClick={() => setEditing(a)}>Configurar</button>
        )
      )}
    </li>
  )
  const archived = areas.filter((a) => a.archived)

  return (
    <>
      <PageTitle icon="folder_copy" subtitle="Cada equipe tem a sua. Quem não participa não vê.">Áreas de trabalho</PageTitle>
      <div className="toolbar end">
        {can(access, 'areas.criar') && (
          <button className="btn btn-primary" onClick={() => setEditing(null)}><Icon name="add" size={18} />Nova área</button>
        )}
      </div>
      {error && <p className="auth-error" role="alert">{error}</p>}
      <ul className="area-rows">{areas.filter((a) => !a.archived).map(row)}</ul>
      {archived.length > 0 && (
        <>
          <h2 className="settings-section-title field-spaced">Arquivadas</h2>
          <ul className="area-rows">{archived.map(row)}</ul>
        </>
      )}
      {editing !== undefined && <AreaModal area={editing ?? undefined} access={access} onClose={() => setEditing(undefined)} onChange={changed} />}
    </>
  )
}
