import { useState, type FormEvent } from 'react'
import Modal from './Modal.tsx'

type Props = { name: string; initial: string; canEdit: boolean; onClose: () => void; onSave: (description: string) => Promise<void> }

/** Para que serve o quadro. Quem nao pode organizar o quadro so le. */
export default function AboutBoard({ name, initial, canEdit, onClose, onSave }: Props) {
  const [text, setText] = useState(initial)
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)

  async function save(event: FormEvent) {
    event.preventDefault()
    setSaving(true)
    try {
      await onSave(text.trim())
      onClose()
    } catch (e) {
      setError((e as Error).message)
      setSaving(false)
    }
  }

  return (
    <Modal title={`Sobre ${name}`} onClose={onClose}>
      {canEdit ? (
        <form className="about-board" onSubmit={save}>
          <textarea className="input" aria-label="Descrição do quadro" placeholder="Para que serve este quadro?" rows={6} maxLength={2000}
            value={text} onChange={(e) => setText(e.target.value)} />
          {error && <p className="auth-error" role="alert">{error}</p>}
          <button type="submit" className="btn btn-primary" disabled={saving}>Salvar</button>
        </form>
      ) : (
        <p className="about-text">{initial}</p>
      )}
    </Modal>
  )
}
