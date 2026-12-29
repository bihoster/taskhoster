import { useState, type FormEvent } from 'react'
import type { Folder } from '../api.ts'
import Modal from './Modal.tsx'

type Props = { name: string; folders: Folder[]; current: number | null; onClose: () => void; onMove: (folderId: number | null) => Promise<unknown> }

/** Escolhe a pasta de um quadro. O quadro sem acesso próprio passa a seguir o acesso da pasta. */
export default function MoveBoard({ name, folders, current, onClose, onMove }: Props) {
  const [chosen, setChosen] = useState(String(current ?? ''))
  const [error, setError] = useState('')

  async function submit(event: FormEvent) {
    event.preventDefault()
    setError('')
    try {
      await onMove(chosen ? Number(chosen) : null)
      onClose()
    } catch (e) {
      setError((e as Error).message)
    }
  }

  return (
    <Modal title="Mover para pasta" onClose={onClose}>
      <form className="auth-form" onSubmit={submit}>
        <label className="field">Pasta de {name}
          <select className="input" value={chosen} onChange={(e) => setChosen(e.target.value)} autoFocus>
            <option value="">Sem pasta</option>
            {folders.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
          </select>
        </label>
        <p className="muted">Se o projeto não tiver acesso próprio, passa a valer o acesso da pasta.</p>
        {error && <p className="auth-error" role="alert">{error}</p>}
        <div className="form-actions">
          <button type="button" className="btn btn-ghost" onClick={onClose}>Cancelar</button>
          <button className="btn btn-primary">Mover</button>
        </div>
      </form>
    </Modal>
  )
}
