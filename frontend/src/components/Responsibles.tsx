import { useEffect, useState } from 'react'
import { api, type Project, type User } from '../api.ts'
import Icon from './Icon.tsx'
import Modal from './Modal.tsx'
import UserAvatar from './UserAvatar.tsx'

type Props = { areaId: number; project: Project; me: number; boss: boolean; onClose: () => void; onChange: () => Promise<unknown> }

/** Quem cuida do projeto. Dono e responsáveis incluem; tirar outra pessoa é só do dono e do gestor. */
export default function Responsibles({ areaId, project, me, boss, onClose, onChange }: Props) {
  const [members, setMembers] = useState<User[]>([])
  const [error, setError] = useState('')
  const people = project.responsibles ?? []
  const path = `/workspaces/${areaId}/projects/${project.id}/responsibles`

  useEffect(() => { api<User[]>(`/workspaces/${areaId}/members`).then(setMembers).catch((e: Error) => setError(e.message)) }, [areaId])

  async function run(call: () => Promise<unknown>) {
    setError('')
    try {
      await call()
      await onChange()
    } catch (e) {
      setError((e as Error).message)
    }
  }

  return (
    <Modal title={`Responsáveis: ${project.name}`} onClose={onClose}>
      <ul className="responsible-list">
        {people.map((p) => (
          <li key={p.id}>
            <UserAvatar name={p.name} />
            <span>{p.name}{p.id === project.owner_id && <small className="muted"> dono</small>}</span>
            {(boss || p.id === me) && (
              <button type="button" className="btn btn-ghost btn-sm" aria-label={p.id === me ? 'Liberar' : `Tirar ${p.name}`}
                onClick={() => void run(() => api(`${path}/${p.id}`, 'DELETE'))}>{p.id === me ? 'Liberar' : 'Tirar'}</button>
            )}
          </li>
        ))}
        {!people.length && <li className="muted"><Icon name="person_off" size={18} />Projeto livre</li>}
      </ul>
      <label className="field">Incluir responsável
        <select className="input" value="" onChange={(e) => { const id = Number(e.target.value); if (id) void run(() => api(path, 'POST', { user_id: id })) }}>
          <option value="">Escolha uma pessoa</option>
          {members.filter((m) => !people.some((p) => p.id === m.id)).map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
        </select>
      </label>
      {error && <p className="auth-error" role="alert">{error}</p>}
    </Modal>
  )
}
