import { useEffect, useState } from 'react'
import { api, type User, type Workspace } from '../api.ts'
import AreaIcon from './AreaIcon.tsx'
import Modal from './Modal.tsx'
import ModalWho from './ModalWho.tsx'

type PersonArea = Pick<Workspace, 'id' | 'name' | 'color' | 'symbol' | 'icon_url'> & { public: boolean; member: boolean; groups?: string[] }

/** Liga e desliga as áreas de uma pessoa; cada clique já vale */
export default function PersonAreas({ person, onClose, onChange }: { person: User; onClose: () => void; onChange: () => unknown }) {
  const [areas, setAreas] = useState<PersonArea[]>()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const load = () => api<PersonArea[]>(`/users/${person.id}/areas`).then(setAreas).catch((e: Error) => { setAreas([]); setError(e.message) })
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { load() }, [person.id])

  async function toggle(area: PersonArea) {
    setBusy(true)
    setError('')
    try {
      if (area.member) await api(`/workspaces/${area.id}/members/${person.id}`, 'DELETE')
      else await api(`/workspaces/${area.id}/members`, 'POST', { user_id: person.id })
      await load()
      await onChange()
    } catch (e) {
      setError((e as Error).message)
    }
    setBusy(false)
  }

  const inside = areas?.filter((a) => a.public || a.member || a.groups?.length).length ?? 0

  // O liga e desliga é o convite direto; o que vem de grupo se muda no grupo
  function situation(a: PersonArea) {
    if (a.public) return 'Pública: todos têm acesso'
    const group = a.groups?.length ? `pelo grupo ${a.groups.join(', ')}` : ''
    if (a.member) return group ? `Participa direto e ${group}` : 'Participa'
    return group ? `Participa ${group}. Ligue para dar acesso direto também` : 'Não participa'
  }

  return (
    <Modal title="Áreas em que participa" onClose={onClose}>
      <ModalWho name={person.name} detail={person.email} picture={person.picture_url} />
      {error && <p className="auth-error" role="alert">{error}</p>}
      {!areas && <p className="muted">Carregando...</p>}
      {areas && areas.length > 0 && <p className="muted modal-count">Participa de {inside} de {areas.length === 1 ? '1 área' : `${areas.length} áreas`}. A mudança vale na hora.</p>}
      <ul className="switch-list">
        {areas?.map((a) => (
          <li key={a.id}>
            <label className="switch-row">
              <AreaIcon area={a} />
              <span className="switch-text">
                <strong>{a.name}</strong>
                <small>{situation(a)}</small>
              </span>
              <input type="checkbox" role="switch" className="switch" aria-label={a.name} checked={a.public || a.member}
                disabled={a.public || busy} onChange={() => void toggle(a)} />
            </label>
          </li>
        ))}
      </ul>
    </Modal>
  )
}
