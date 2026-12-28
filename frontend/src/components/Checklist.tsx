import { useEffect, useRef, useState, type FormEvent } from 'react'
import type { Act, CheckItem } from '../api.ts'
import Icon from './Icon.tsx'

// `open` conta os cliques no botao Checklist do topo da janela
type Props = { taskId: number; items: CheckItem[]; canEdit: boolean; act: Act; open: number }

export default function Checklist({ taskId, items, canEdit, act, open }: Props) {
  const [text, setText] = useState('')
  const field = useRef<HTMLInputElement>(null)
  // O que acabou de ser clicado aparece marcado antes da resposta do servidor
  const [pending, setPending] = useState<Record<number, boolean>>({})
  const base = `/tasks/${taskId}/checklist`
  const checked = (item: CheckItem) => pending[item.id] ?? item.done
  const done = items.filter(checked).length
  const percent = items.length ? Math.round((done / items.length) * 100) : 0

  async function toggle(item: CheckItem, value: boolean) {
    setPending((p) => ({ ...p, [item.id]: value }))
    await act(`${base}/${item.id}`, 'PATCH', { done: value })
    setPending((p) => {
      const rest = { ...p }
      delete rest[item.id]
      return rest
    })
  }

  async function add(event: FormEvent) {
    event.preventDefault()
    const value = text.trim()
    if (!value) return
    // O campo limpa na hora para dar para digitar o proximo; se falhar, o texto volta
    setText('')
    if (!(await act(base, 'POST', { text: value }))) setText((current) => current || value)
  }

  // Cada clique leva ao campo de novo item, mesmo com o checklist ja na tela
  useEffect(() => {
    if (!open) return
    field.current?.scrollIntoView?.({ block: 'nearest' })
    field.current?.focus()
  }, [open])

  // Sem item nenhum, o bloco so aparece quando a pessoa pede
  if (!items.length && !(open && canEdit)) return null

  return (
    <section>
      <h3><Icon name="checklist" size={18} />Checklist</h3>
      {items.length > 0 && (
        <div className="check-progress">
          <span>{percent}%</span>
          <progress value={done} max={items.length} aria-label="Progresso do checklist" />
        </div>
      )}
      <ul className="check-list">
        {items.map((item) => (
          <li key={item.id}>
            <label className={checked(item) ? 'check checked' : 'check'}>
              <input type="checkbox" checked={checked(item)} disabled={!canEdit} onChange={(e) => void toggle(item, e.target.checked)} />
              <span>{item.text}</span>
            </label>
            {canEdit && (
              <button type="button" className="add" aria-label={`Tirar item ${item.text}`} title="Tirar" onClick={() => void act(`${base}/${item.id}`, 'DELETE')}>
                <Icon name="close" size={16} />
              </button>
            )}
          </li>
        ))}
      </ul>
      {canEdit && (
        <form onSubmit={add}>
          <input ref={field} className="input" aria-label="Novo item do checklist" placeholder="Adicionar item e Enter" maxLength={200}
            value={text} onChange={(e) => setText(e.target.value)} />
        </form>
      )}
    </section>
  )
}
