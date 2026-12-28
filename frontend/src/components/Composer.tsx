import { useState, type FormEvent } from 'react'
import Icon from './Icon.tsx'

type Props = { label: string; placeholder: string; submit: string; maxLength: number; onAdd: (text: string) => Promise<boolean> }

/** "+ Adicionar" que vira um campo no proprio lugar. Enter cria e o campo continua aberto para o proximo. */
export default function Composer({ label, placeholder, submit, maxLength, onAdd }: Props) {
  const [open, setOpen] = useState(false)
  const [text, setText] = useState('')

  async function add(event?: FormEvent) {
    event?.preventDefault()
    const value = text.replace(/\s+/g, ' ').trim()
    if (!value) return
    // O campo limpa na hora; se o servidor recusar, o texto volta
    setText('')
    if (!(await onAdd(value))) setText((current) => current || value)
  }

  const close = () => { setOpen(false); setText('') }

  if (!open) {
    return (
      <button type="button" className="composer-open" onClick={() => setOpen(true)}>
        <Icon name="add" size={18} />{label}
      </button>
    )
  }
  return (
    <form className="composer" onSubmit={add} onBlur={(e) => { if (!text.trim() && !e.currentTarget.contains(e.relatedTarget as Node)) close() }}>
      <textarea className="input" autoFocus rows={2} maxLength={maxLength} aria-label={placeholder} placeholder={placeholder} value={text}
        ref={(el) => el?.scrollIntoView?.({ block: 'nearest' })}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !e.shiftKey) void add(e)
          else if (e.key === 'Escape') { e.stopPropagation(); close() }
        }} />
      <div className="composer-actions">
        <button type="submit" className="btn btn-primary btn-sm">{submit}</button>
        <button type="button" className="add" aria-label="Fechar" title="Fechar" onClick={close}><Icon name="close" /></button>
      </div>
    </form>
  )
}
