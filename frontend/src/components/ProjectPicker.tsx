import { useState } from 'react'
import type { Project } from '../api.ts'
import { plain } from '../format.ts'
import { useDropdownMenu } from '../hooks/useDropdownMenu.ts'
import Icon from './Icon.tsx'

type Props = {
  projects: Project[]
  current: Project
  onPick: (id: number) => void
  onNew?: () => void
  // So aparecem para quem pode organizar o quadro
  onRename?: () => void
  onArchive?: () => void
  archived?: Project[]
  onRestore?: (id: number) => void
}

/** Nome do projeto que abre a lista de todos, com busca. */
export default function ProjectPicker({ projects, current, onPick, onNew, onRename, onArchive, archived = [], onRestore }: Props) {
  const { open, setOpen, containerRef, triggerRef } = useDropdownMenu()
  const [query, setQuery] = useState('')
  const found = projects.filter((p) => plain(p.name).includes(plain(query.trim())))

  const action = (icon: string, label: string, run: () => void) => (
    <button type="button" className="add add-section" onClick={() => { setOpen(false); run() }}>
      <Icon name={icon} size={18} />{label}
    </button>
  )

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
          {onNew && action('add', 'Novo projeto', onNew)}
          {onRename && action('edit', 'Renomear este projeto', onRename)}
          {onArchive && action('inventory_2', 'Arquivar este projeto', onArchive)}
          {onRestore && archived.length > 0 && (
            <details className="project-archived">
              <summary>Arquivados ({archived.length})</summary>
              {archived.map((p) => (
                <div key={p.id}>
                  <span>{p.name}</span>
                  <button type="button" className="btn btn-secondary btn-sm" aria-label={`Restaurar ${p.name}`}
                    onClick={() => { setOpen(false); onRestore(p.id) }}>Restaurar</button>
                </div>
              ))}
            </details>
          )}
        </div>
      )}
    </div>
  )
}
