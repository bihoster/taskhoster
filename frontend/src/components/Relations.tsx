import { useState, type FormEvent } from 'react'
import type { Act, Column, Task } from '../api.ts'
import { plain } from '../format.ts'
import Icon from './Icon.tsx'
import TaskWork from './TaskWork.tsx'

type Props = { me: number; task: Task; tasks: Task[]; columns: Column[]; canEdit: boolean; canCreate: boolean; act: Act; onOpen: (id: number) => void }

/** Subtarefas e dependencias do cartao. */
export default function Relations({ me, task, tasks, columns, canEdit, canCreate, act, onOpen }: Props) {
  const [text, setText] = useState('')
  const [adding, setAdding] = useState(false)
  const [linking, setLinking] = useState(false)
  const [query, setQuery] = useState('')

  const done = (t: Task) => !!t.done || t.column_id === columns.at(-1)?.id
  const children = tasks.filter((t) => t.parent_id === task.id && !t.archived)
  const waits = tasks.filter((t) => task.depends?.includes(t.id))
  const blocks = tasks.filter((t) => t.depends?.includes(task.id) && !t.archived)
  const term = plain(query.trim())
  const options = tasks.filter((t) => t.id !== task.id && !t.archived && !task.depends?.includes(t.id)
    && (plain(t.title).includes(term) || `th-${t.id}`.includes(term))).slice(0, 8)

  async function add(event: FormEvent) {
    event.preventDefault()
    const title = text.trim()
    if (!title) return
    setText('')
    if (!(await act(`/tasks/${task.id}/subtasks`, 'POST', { title }))) setText((current) => current || title)
  }

  const item = (t: Task, remove?: () => void, work?: boolean) => (
    <li key={t.id}>
      <Icon name={done(t) ? 'check_circle' : 'radio_button_unchecked'} size={16} />
      <button type="button" className={done(t) ? 'related done' : 'related'} onClick={() => onOpen(t.id)}>
        <small>TH-{t.id}</small> {t.title}
      </button>
      <span className="muted">{columns.find((c) => c.id === t.column_id)?.name}</span>
      {work && canEdit && !done(t) && <TaskWork compact task={t} me={me} act={act} />}
      {remove && <button type="button" className="add" aria-label={`Tirar dependência ${t.title}`} title="Tirar" onClick={remove}><Icon name="close" size={16} /></button>}
    </li>
  )

  return (
    <>
      {!task.parent_id && (children.length || adding ? (
        <section>
          <h3><Icon name="account_tree" size={18} />Subtarefas {children.length > 0 && <small>{children.filter(done).length}/{children.length}</small>}</h3>
          <ul className="related-list">{children.map((t) => item(t, undefined, true))}</ul>
          {canCreate && (
            <form onSubmit={add}>
              <input className="input" autoFocus={adding} aria-label="Nova subtarefa" placeholder="Adicionar subtarefa e Enter" maxLength={200}
                value={text} onChange={(e) => setText(e.target.value)} />
            </form>
          )}
        </section>
      ) : canCreate && (
        <button type="button" className="add add-section" onClick={() => setAdding(true)}><Icon name="account_tree" size={18} />Adicionar subtarefa</button>
      ))}

      {waits.length > 0 && (
        <section>
          <h3><Icon name="block" size={18} />Depende de</h3>
          <ul className="related-list">{waits.map((t) => item(t, canEdit ? () => void act(`/tasks/${task.id}/depends/${t.id}`, 'DELETE') : undefined))}</ul>
        </section>
      )}
      {linking ? (
        <div className="link-picker" onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); setLinking(false) } }}>
          <input className="input" autoFocus aria-label="Buscar tarefa" placeholder="Qual tarefa precisa terminar antes?" value={query}
            onChange={(e) => setQuery(e.target.value)} />
          {options.map((t) => (
            <button key={t.id} type="button" className="chip-option" onClick={() => { setLinking(false); setQuery(''); void act(`/tasks/${task.id}/depends/${t.id}`, 'PUT') }}>
              <span><small>TH-{t.id}</small> {t.title}</span>
            </button>
          ))}
          {options.length === 0 && <p className="muted">Nenhuma tarefa encontrada</p>}
          <button type="button" className="add" onClick={() => setLinking(false)}><Icon name="close" size={16} />Cancelar</button>
        </div>
      ) : canEdit && (
        <button type="button" className="add add-section" onClick={() => setLinking(true)}><Icon name="link" size={18} />Adicionar dependência</button>
      )}

      {blocks.length > 0 && (
        <section>
          <h3><Icon name="hourglass_empty" size={18} />Esperando por esta</h3>
          <ul className="related-list">{blocks.map((t) => item(t))}</ul>
        </section>
      )}
    </>
  )
}
