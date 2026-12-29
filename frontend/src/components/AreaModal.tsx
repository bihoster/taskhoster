import { useEffect, useState, type FormEvent } from 'react'
import { api, type Person, type User, type Workspace } from '../api.ts'
import { useToast } from '../toast.ts'
import AreaIcon from './AreaIcon.tsx'
import Icon from './Icon.tsx'
import IconPicker, { DEFAULT_COLOR } from './IconPicker.tsx'
import Modal from './Modal.tsx'
import PeoplePicker from './PeoplePicker.tsx'

type Props = { onClose: () => void; onChange: (saved?: Workspace) => unknown }

/** Criar uma área de trabalho. Quem participa de uma que já existe se ajusta em Membros ou no Compartilhar do quadro. */
export default function AreaModal({ onClose, onChange }: Props) {
  const toast = useToast()
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [color, setColor] = useState(DEFAULT_COLOR)
  const [symbol, setSymbol] = useState('')
  const [picking, setPicking] = useState(false)
  const [people, setPeople] = useState<Person[]>([])
  const [members, setMembers] = useState<number[]>([])
  const [error, setError] = useState('')

  useEffect(() => {
    // Quem cria já entra na área, então não aparece na lista de convite
    Promise.all([api<Person[]>('/users/names'), api<User>('/auth/me')])
      .then(([all, user]) => setPeople(all.filter((p) => p.id !== user.id)))
      .catch(() => setPeople([]))
  }, [])

  async function create(event: FormEvent) {
    event.preventDefault()
    setError('')
    try {
      const saved = await api<Workspace>('/workspaces', 'POST', { name, description, color, symbol, member_ids: members })
      await onChange(saved)
      toast('Área criada.')
      onClose()
    } catch (e) {
      setError((e as Error).message)
    }
  }

  return (
    <Modal title="Criar área de trabalho" onClose={onClose}>
      <p className="settings-section-desc">Um espaço para uma equipe: só quem participa vê os projetos e tarefas.</p>
      <form className="auth-form" onSubmit={create}>
        <div className="area-heading">
          <button type="button" className="area-icon-button" aria-label="Escolher ícone e cor" title="Escolher ícone e cor"
            aria-expanded={picking} onClick={() => setPicking(!picking)}>
            <AreaIcon area={{ name, color, symbol }} />
            <span className="area-icon-edit" aria-hidden="true"><Icon name="edit" size={13} /></span>
          </button>
          <label className="field">Nome
            <input className="input" required minLength={2} maxLength={80} value={name} onChange={(e) => setName(e.target.value)}
              placeholder="Marketing, Financeiro, Projeto X" autoFocus />
          </label>
        </div>
        {picking && <IconPicker name={name} color={color} symbol={symbol} onColor={setColor} onSymbol={setSymbol} onClose={() => setPicking(false)} />}
        <label className="field">Descrição (opcional)
          <textarea className="input" rows={2} maxLength={300} value={description} onChange={(e) => setDescription(e.target.value)}
            placeholder="Para que serve esta área" />
        </label>
        {people.length > 0 && (
          <div className="field">Convidar pessoas (opcional)
            <PeoplePicker people={people} chosen={members} onAdd={(ids) => setMembers((now) => [...now, ...ids])} onRemove={(id) => setMembers((now) => now.filter((m) => m !== id))} />
          </div>
        )}
        {error && <p className="auth-error" role="alert">{error}</p>}
        <div className="form-actions">
          <button type="button" className="btn btn-ghost" onClick={onClose}>Cancelar</button>
          <button className="btn btn-primary">Criar área</button>
        </div>
      </form>
    </Modal>
  )
}
