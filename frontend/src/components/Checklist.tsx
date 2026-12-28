import { useEffect, useRef, useState, type FormEvent } from 'react'
import type { Act, CheckItem, CheckList } from '../api.ts'
import Icon from './Icon.tsx'

type ListProps = { taskId: number; list: CheckList; canEdit: boolean; act: Act; focus: boolean }

function List({ taskId, list, canEdit, act, focus }: ListProps) {
  const [text, setText] = useState('')
  const [name, setName] = useState<string>()
  const [removing, setRemoving] = useState(false)
  // O que acabou de ser clicado aparece marcado antes da resposta do servidor
  const [pending, setPending] = useState<Record<number, boolean>>({})
  const base = `/tasks/${taskId}/checklist`
  const items = list.items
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
    if (!(await act(base, 'POST', { text: value, checklist_id: list.id }))) setText((current) => current || value)
  }

  async function rename(event?: FormEvent) {
    event?.preventDefault()
    const value = name?.trim()
    setName(undefined)
    if (value && value !== list.name) await act(`${base}s/${list.id}`, 'PATCH', { name: value })
  }

  return (
    <section aria-label={list.name}>
      <div className="check-head">
        {name === undefined ? (
          <h3>
            <Icon name="checklist" size={18} />
            {canEdit ? <button type="button" title="Renomear" onClick={() => setName(list.name)}>{list.name}</button> : list.name}
          </h3>
        ) : (
          <form onSubmit={rename}>
            <input className="input" autoFocus aria-label="Nome do checklist" maxLength={80} value={name}
              onChange={(e) => setName(e.target.value)} onBlur={() => void rename()} />
          </form>
        )}
        {canEdit && (removing ? (
          <span>
            <button type="button" className="add danger" onClick={() => void act(`${base}s/${list.id}`, 'DELETE')}>Confirmar exclusão</button>
            <button type="button" className="add" onClick={() => setRemoving(false)}>Cancelar</button>
          </span>
        ) : (
          <button type="button" className="add" aria-label={`Excluir o checklist ${list.name}`} onClick={() => setRemoving(true)}>Excluir</button>
        ))}
      </div>
      {items.length > 0 && (
        <div className="check-progress">
          <span>{percent}%</span>
          <progress value={done} max={items.length} aria-label={`Progresso de ${list.name}`} />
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
          <input className="input" autoFocus={focus} aria-label={`Novo item de ${list.name}`} placeholder="Adicionar item e Enter" maxLength={200}
            value={text} onChange={(e) => setText(e.target.value)} />
        </form>
      )}
    </section>
  )
}

// `open` conta os cliques no botao Checklist do topo da janela
type Props = { taskId: number; lists: CheckList[]; canEdit: boolean; act: Act; open: number }

export default function Checklists({ taskId, lists, canEdit, act, open }: Props) {
  const [name, setName] = useState<string>()
  // So o checklist criado agora leva o cursor para o campo de item
  const [created, setCreated] = useState(false)
  const form = useRef<HTMLFormElement>(null)

  // Cada clique no botao pede o nome de um checklist novo
  useEffect(() => {
    if (!open) return
    setName('Checklist')
    setTimeout(() => {
      form.current?.scrollIntoView?.({ block: 'nearest' })
      form.current?.querySelector('input')?.select()
    })
  }, [open])

  async function create(event: FormEvent) {
    event.preventDefault()
    const value = name?.trim()
    if (!value) return
    setName(undefined)
    setCreated(true)
    if (!(await act(`/tasks/${taskId}/checklists`, 'POST', { name: value }))) setName(value)
  }

  return (
    <>
      {lists.map((list, i) => (
        <List key={list.id} taskId={taskId} list={list} canEdit={canEdit} act={act} focus={created && i === lists.length - 1} />
      ))}
      {canEdit && name !== undefined && (
        <form ref={form} className="check-new" onSubmit={create}>
          <input className="input" autoFocus aria-label="Nome do novo checklist" maxLength={80} value={name} onChange={(e) => setName(e.target.value)} />
          <button type="submit" className="btn btn-primary">Criar checklist</button>
          <button type="button" className="add" onClick={() => setName(undefined)}>Cancelar</button>
        </form>
      )}
    </>
  )
}
