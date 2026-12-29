import { useState, type FormEvent } from 'react'
import Modal from './Modal.tsx'

/** Apagar não tem volta, então só libera depois de a pessoa digitar o nome do quadro. */
export default function DeleteBoard({ name, onClose, onDelete }: { name: string; onClose: () => void; onDelete: () => Promise<unknown> }) {
  const [typed, setTyped] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const matches = typed.trim() === name

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (!matches) return
    setBusy(true)
    try {
      await onDelete()
      onClose()
    } catch (e) {
      setError((e as Error).message)
      setBusy(false)
    }
  }

  return (
    <Modal title="Apagar quadro" onClose={onClose}>
      <form className="narrow-form" onSubmit={submit}>
        <p>O quadro <strong>{name}</strong>, com os cartões dele, some para todos e <strong>não dá para restaurar</strong>. Se a ideia é só tirar da frente, use Arquivar.</p>
        <label className="field">Digite o nome do quadro para confirmar
          <input className="input" autoFocus value={typed} onChange={(e) => setTyped(e.target.value)} />
        </label>
        {error && <p className="auth-error" role="alert">{error}</p>}
        <div className="form-actions">
          <button type="button" className="btn btn-ghost" onClick={onClose}>Cancelar</button>
          <button type="submit" className="btn btn-danger" disabled={!matches || busy}>Apagar quadro</button>
        </div>
      </form>
    </Modal>
  )
}
