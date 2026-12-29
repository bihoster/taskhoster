import { useEffect, useState, type KeyboardEvent } from 'react'
import type { Column, Project, Task, User } from '../api.ts'
import Icon from './Icon.tsx'
import UserAvatar from './UserAvatar.tsx'

type Props = {
  project: Project; area: string; columns: Column[]; tasks: Task[]; members: User[]; canEdit: boolean
  onClose: () => void
  onSave: (change: { name?: string; description?: string }) => Promise<void>
  /** Abre as permissões; vazio para quem não pode mexer nelas */
  onShare?: () => void
}

/** Tudo sobre o quadro num lugar só: nome e descrição (gravam ao sair do campo), resumo dos cartões e quem participa. */
export default function AboutBoard({ project, area, columns, tasks, members, canEdit, onClose, onSave, onShare }: Props) {
  const [name, setName] = useState(project.name)
  const [text, setText] = useState(project.description ?? '')
  const [saved, setSaved] = useState(false)
  const [error, setError] = useState('')
  const live = tasks.filter((t) => !t.archived)
  const today = new Date().toLocaleDateString('sv')
  const numbers = [
    { label: 'Cartões', value: live.length },
    { label: 'Concluídos', value: live.filter((t) => t.done).length },
    { label: 'Atrasados', value: live.filter((t) => !t.done && t.due && t.due < today).length },
    { label: 'Sem responsável', value: live.filter((t) => !t.done && !t.assignee_id).length },
  ]

  useEffect(() => {
    const key = (event: globalThis.KeyboardEvent) => { if (event.key === 'Escape') onClose() }
    document.addEventListener('keydown', key)
    return () => document.removeEventListener('keydown', key)
  }, [onClose])

  async function save(change: { name?: string; description?: string }) {
    setError('')
    setSaved(false)
    try {
      await onSave(change)
      setSaved(true)
    } catch (e) {
      setError((e as Error).message)
    }
  }

  function saveName() {
    const next = name.trim()
    // Nome vazio volta ao que era
    if (!next) setName(project.name)
    else if (next !== project.name) void save({ name: next })
  }

  function saveText() {
    if (text.trim() !== (project.description ?? '')) void save({ description: text.trim() })
  }

  const enter = (event: KeyboardEvent<HTMLInputElement>) => { if (event.key === 'Enter') event.currentTarget.blur() }

  return (
    <>
      {/* Clicar fora tira o foco do campo primeiro, então a mudança é gravada antes de fechar */}
      <div className="rpt-drawer-backdrop" onClick={onClose} aria-hidden="true" />
      <aside className="rpt-drawer" role="dialog" aria-modal="true" aria-label={`Sobre o quadro ${project.name}`}>
        <header>
          <div>
            <h2>Sobre o quadro</h2>
            <div className="rpt-sub">{area}{project.created_at && ` · criado em ${new Date(project.created_at).toLocaleDateString('pt-BR')}`}</div>
          </div>
          <button type="button" className="btn btn-ghost btn-sm" aria-label="Fechar" title="Fechar" onClick={onClose}><Icon name="close" /></button>
        </header>
        <div className="rpt-drawer-body">
          {canEdit ? (
            <>
              <label className="field">Nome
                <input className="input" autoFocus maxLength={60} value={name} onChange={(e) => setName(e.target.value)} onBlur={saveName} onKeyDown={enter} />
              </label>
              <label className="field">Descrição
                <textarea className="input about-text-input" rows={5} maxLength={2000} placeholder="Para que serve este quadro?"
                  value={text} onChange={(e) => setText(e.target.value)} onBlur={saveText} />
              </label>
              {saved && <p className="muted" role="status">Salvo.</p>}
            </>
          ) : (
            <p className="about-text">{project.description || 'Este quadro ainda não tem descrição.'}</p>
          )}
          {error && <p className="auth-error" role="alert">{error}</p>}

          <dl className="about-numbers">
            {numbers.map((n) => <div key={n.label}><dt>{n.label}</dt><dd>{n.value}</dd></div>)}
          </dl>

          {columns.length > 0 && (
            <section>
              <h3>Listas</h3>
              <ul className="about-columns">
                {columns.map((column) => {
                  const count = live.filter((t) => t.column_id === column.id).length
                  return (
                    <li key={column.id}>
                      <span>{column.name}</span><strong>{count}</strong>
                      <span className="about-bar" aria-hidden="true"><span style={{ width: `${live.length ? (count / live.length) * 100 : 0}%` }} /></span>
                    </li>
                  )
                })}
              </ul>
            </section>
          )}

          <section>
            <h3>{project.restricted ? 'Quadro restrito' : 'Quem participa'}</h3>
            {project.restricted ? <p className="muted">Só entra quem recebeu um nível neste quadro.</p> : (
              <div className="about-people">
                {members.map((m) => <span key={m.id} title={m.name}><UserAvatar name={m.name} /></span>)}
              </div>
            )}
            {onShare && (
              <button type="button" className="btn btn-secondary btn-sm" onClick={onShare}><Icon name="person_add" size={16} /> Gerenciar permissões</button>
            )}
          </section>
        </div>
      </aside>
    </>
  )
}
