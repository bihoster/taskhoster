import { useEffect, useState } from 'react'
import { can } from '../access.ts'
import { api, type Access, type Grants, type PermissionItem, type Workspace } from '../api.ts'
import { useToast } from '../toast.ts'
import Modal from './Modal.tsx'

type Props = { kind: 'user' | 'group'; id: number; name: string; access: Access; onClose: () => void; onSaved: () => void }
type Catalog = { items: PermissionItem[]; areas: Workspace[] }

/** Permissoes de uma pessoa ou grupo, no sistema todo ou em uma area. So da para mexer no que voce tambem tem. */
export default function PermissionsModal({ kind, id, name, access, onClose, onSaved }: Props) {
  const toast = useToast()
  const [catalog, setCatalog] = useState<Catalog>()
  const [grants, setGrants] = useState<Grants>()
  const [area, setArea] = useState<number | null>(null)
  const [chosen, setChosen] = useState<string[]>([])
  const [error, setError] = useState('')
  const fail = (e: Error) => setError(e.message)

  useEffect(() => {
    api<Catalog>('/permissions/catalog').then(setCatalog).catch(fail)
    api<Grants>(`/permissions/${kind}/${id}`).then(setGrants).catch(fail)
  }, [])
  useEffect(() => {
    if (grants) setChosen(grants.direct.filter((g) => g.workspace_id === area).map((g) => g.key))
  }, [grants, area])

  async function save() {
    setError('')
    try {
      await api(`/permissions/${kind}/${id}`, 'PUT', { workspace_id: area, keys: chosen })
      setGrants(await api<Grants>(`/permissions/${kind}/${id}`))
      toast('Permissões salvas.')
      onSaved()
    } catch (e) {
      fail(e as Error)
    }
  }

  const items = catalog?.items.filter((i) => area === null || i.scope === 'area') ?? []
  // De onde mais a permissao vem: grupo, ou o sistema todo quando se olha uma area
  function source(key: string) {
    const group = grants?.inherited.find((g) => g.key === key && (g.workspace_id === area || g.workspace_id === null))
    if (group) return `pelo grupo ${group.group}`
    if (area !== null && grants?.direct.some((g) => g.key === key && g.workspace_id === null)) return 'no sistema todo'
  }

  return (
    <Modal title={`Permissões de ${name}`} onClose={onClose}>
      <div className="auth-form">
        <label className="field">Onde vale
          <select className="input" value={area ?? ''} onChange={(e) => setArea(e.target.value ? Number(e.target.value) : null)}>
            <option value="">Sistema todo</option>
            {catalog?.areas.map((a) => <option key={a.id} value={a.id}>Área: {a.name}</option>)}
          </select>
        </label>
        <p className="muted">
          {area === null ? 'As permissões de área valem em todas as áreas de que a pessoa participa.' : 'Vale só nesta área.'}
          {' '}Ver o conteúdo depende de participar da área.
        </p>
        <div>
          {items.map((item) => (
            <label key={item.key} className="check permission">
              <input type="checkbox" checked={chosen.includes(item.key)} disabled={!can(access, item.key, area ?? undefined)}
                onChange={(e) => setChosen((c) => (e.target.checked ? [...c, item.key] : c.filter((k) => k !== item.key)))} />
              <span>
                <strong>{item.label}</strong>
                <small>{item.description}{source(item.key) ? `. Já tem ${source(item.key)}.` : ''}</small>
              </span>
            </label>
          ))}
        </div>
        {error && <p className="auth-error" role="alert">{error}</p>}
        <div className="form-actions">
          <button type="button" className="btn btn-ghost" onClick={onClose}>Fechar</button>
          <button type="button" className="btn btn-primary" disabled={!grants} onClick={save}>Salvar</button>
        </div>
      </div>
    </Modal>
  )
}
