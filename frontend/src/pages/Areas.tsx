import { useEffect, useState } from 'react'
import { can } from '../access.ts'
import { api, type Access, type Person, type User, type Workspace } from '../api.ts'
import Icon from '../components/Icon.tsx'
import NameModal from '../components/NameModal.tsx'
import PageTitle from '../components/PageTitle.tsx'

export default function Areas({ access, onChange }: { access: Access; onChange: () => void }) {
  const [areas, setAreas] = useState<Workspace[]>([])
  const [people, setPeople] = useState<Person[]>([])
  const [selected, setSelected] = useState<number | null>(null)
  const [members, setMembers] = useState<number[]>([])
  const [adding, setAdding] = useState(false)
  const [error, setError] = useState('')

  const fail = (e: Error) => setError(e.message)
  const loadAreas = () => api<Workspace[]>('/workspaces/all').then(setAreas).catch(fail)

  useEffect(() => {
    loadAreas()
    api<Person[]>('/users/names').then(setPeople).catch(fail)
  }, [])

  // O administrador so le os participantes de areas de que participa
  async function choose(id: number) {
    setError('')
    setSelected(id)
    setMembers([])
    try {
      setMembers((await api<User[]>(`/workspaces/${id}/members`)).map((u) => u.id))
    } catch {
      setError('Você não participa desta área. Marque o seu nome para entrar.')
    }
  }

  async function toggle(userId: number, inside: boolean) {
    setError('')
    try {
      if (inside) await api(`/workspaces/${selected}/members/${userId}`, 'DELETE')
      else await api(`/workspaces/${selected}/members`, 'POST', { user_id: userId })
      await choose(selected!)
      onChange()
    } catch (e) {
      fail(e as Error)
    }
  }

  return (
    <>
      <PageTitle icon="folder_copy" subtitle="Cada equipe tem a sua. Quem não participa não vê.">Áreas de trabalho</PageTitle>
      <div className="toolbar end">
        {can(access, 'areas.criar') && (
          <button className="btn btn-primary" onClick={() => setAdding(true)}><Icon name="add" size={18} />Nova área</button>
        )}
      </div>
      {error && <p className="auth-error" role="alert">{error}</p>}
      <div className="settings-tabs">
        {areas.map((a) => (
          <button key={a.id} className={a.id === selected ? 'settings-tab settings-tab-active' : 'settings-tab'}
            onClick={() => choose(a.id)}>{a.name}</button>
        ))}
      </div>
      {selected !== null && (
        <div className="settings-section">
          <h2 className="settings-section-title">Quem participa</h2>
          {people.map((p) => (
            <label key={p.id} className="check">
              <input type="checkbox" checked={members.includes(p.id)} disabled={!can(access, 'area.participantes', selected)} onChange={() => toggle(p.id, members.includes(p.id))} />
              {p.name} ({p.email})
            </label>
          ))}
        </div>
      )}
      {adding && (
        <NameModal title="Nova área" label="Nome da área" onClose={() => setAdding(false)}
          onSave={async (name) => { await api('/workspaces', 'POST', { name }); await loadAreas(); onChange() }} />
      )}
    </>
  )
}
