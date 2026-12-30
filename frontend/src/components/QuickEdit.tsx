import { useEffect, useState, type CSSProperties } from 'react'
import type { Task, TaskChange, User } from '../api.ts'
import { isoToday } from '../format.ts'
import { useDropdownMenu } from '../hooks/useDropdownMenu.ts'
import Icon from './Icon.tsx'

type Props = { task: Task; members: User[]; onChange: (change: TaskChange) => void }

/** Lapis do cartao: muda responsaveis, prazo e prioridade sem abrir a tarefa. */
export default function QuickEdit({ task, members, onChange }: Props) {
  const { open, setOpen, containerRef, triggerRef } = useDropdownMenu()
  const [place, setPlace] = useState<CSSProperties>({})

  // Fixo na tela, para a coluna nao cortar
  function toggle() {
    const box = triggerRef.current!.getBoundingClientRect()
    const width = document.documentElement.clientWidth
    const height = document.documentElement.clientHeight
    setPlace({
      left: box.right + 248 > width ? box.right - 240 : box.right + 8,
      top: Math.max(8, Math.min(box.top, height - 270)),
    })
    setOpen((v) => !v)
  }

  // Ao rolar o quadro o painel ficaria solto, entao fecha
  useEffect(() => {
    if (!open) return
    const close = (event: Event) => { if (!containerRef.current?.contains(event.target as Node)) setOpen(false) }
    window.addEventListener('scroll', close, true)
    return () => window.removeEventListener('scroll', close, true)
  }, [open, setOpen, containerRef])

  return (
    <div ref={containerRef} className="quick">
      <button ref={triggerRef} type="button" className="quick-button" aria-label={`Edição rápida de ${task.title}`} title="Edição rápida"
        aria-haspopup="true" aria-expanded={open} onClick={toggle}>
        <Icon name="edit" size={16} />
      </button>
      {open && (
        <div className="filter-panel quick-panel" style={place}>
          <fieldset className="filter-field">
            <legend>Responsáveis</legend>
            <div className="quick-people">
              {members.map((m) => (
                <label key={m.id}>
                  <input type="checkbox" checked={task.assignee_ids.includes(m.id)}
                    onChange={(e) => onChange({ assignee_ids: e.target.checked ? [...task.assignee_ids, m.id] : task.assignee_ids.filter((id) => id !== m.id) })} />
                  {m.name}
                </label>
              ))}
            </div>
          </fieldset>
          <label className="filter-field">
            <span>Prazo</span>
            <input className="input" type="date" autoFocus key={task.due} defaultValue={task.due ?? ''}
              onBlur={(e) => e.target.value !== (task.due ?? '') && onChange({ due: e.target.value || null })}
              onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()} />
          </label>
          <div className="calendar-shortcuts">
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => onChange({ due: isoToday() })}>Hoje</button>
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => onChange({ due: isoToday(1) })}>Amanhã</button>
          </div>
          <label className="filter-field">
            <span>Prioridade</span>
            <select className="input" value={task.priority} onChange={(e) => onChange({ priority: e.target.value as Task['priority'] })}>
              {['Alta', 'Média', 'Baixa'].map((p) => <option key={p}>{p}</option>)}
            </select>
          </label>
        </div>
      )}
    </div>
  )
}
