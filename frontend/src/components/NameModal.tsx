import { useState, type FormEvent } from 'react'
import Modal from './Modal.tsx'

type Props = { title: string; label: string; onClose: () => void; onSave: (name: string) => Promise<unknown>; maxLength?: number; initial?: string }

/** Janela de um campo so: novo projeto, nova coluna, nova area. */
export default function NameModal({ title, label, onClose, onSave, maxLength = 60, initial }: Props) {
  const [error, setError] = useState('')

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')
    try {
      await onSave(String(new FormData(event.currentTarget).get('name')))
      onClose()
    } catch (e) {
      setError((e as Error).message)
    }
  }

  return (
    <Modal title={title} onClose={onClose}>
      <form className="auth-form" onSubmit={submit}>
        <label className="field">{label}<input className="input" name="name" required minLength={2} maxLength={maxLength} defaultValue={initial} autoFocus /></label>
        {error && <p className="auth-error" role="alert">{error}</p>}
        <div className="form-actions">
          <button type="button" className="btn btn-ghost" onClick={onClose}>Cancelar</button>
          <button className="btn btn-primary">Salvar</button>
        </div>
      </form>
    </Modal>
  )
}
