import { useState } from 'react'
import type { Project } from '../api.ts'
import { plain } from '../format.ts'
import { useDropdownMenu } from '../hooks/useDropdownMenu.ts'
import Icon from './Icon.tsx'

type Props = { projects: Project[]; current: Project; onPick: (id: number) => void; onNew?: () => void }

/** Nome do projeto que abre a lista de todos, com busca. */
export default function ProjectPicker({ projects, current, onPick, onNew }: Props) {
  const { open, setOpen, containerRef, triggerRef } = useDropdownMenu()
  const [query, setQuery] = useState('')
  const found = projects.filter((p) => plain(p.name).includes(plain(query.trim())))

  function pick(id: number) {
    setOpen(false)
    onPick(id)
  }

  return (
    <div ref={containerRef} className="project-picker">
      <button ref={triggerRef} type="button" className="project-trigger" aria-haspopup="true" aria-expanded={open}
        aria-label={`Projeto: ${current.name}`} onClick={() => { setQuery(''); setOpen((v) => !v) }}>
        <span>{current.name}</span><Icon name="expand_more" size={20} />
      </button>
      {open && (
        <div className="project-panel">
          <input className="input" type="search" autoFocus aria-label="Buscar projeto" placeholder="Buscar projeto" value={query}
            onChange={(e) => setQuery(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && found[0]) pick(found[0].id) }} />
          <ul>
            {found.map((p) => (
              <li key={p.id}>
                <button type="button" aria-current={p.id === current.id ? 'page' : undefined} onClick={() => pick(p.id)}>
                  <span>{p.name}</span>
                  <small>{p.tasks === 1 ? '1 tarefa' : `${p.tasks ?? 0} tarefas`}</small>
                </button>
              </li>
            ))}
          </ul>
          {found.length === 0 && <p className="muted">Nenhum projeto encontrado</p>}
          {onNew && (
            <button type="button" className="add add-section" onClick={() => { setOpen(false); onNew() }}>
              <Icon name="add" size={18} />Novo projeto
            </button>
          )}
        </div>
      )}
    </div>
  )
}
