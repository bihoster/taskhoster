import { useState } from 'react'
import Icon from './Icon.tsx'

const SECTIONS = [
  { title: 'Cartões', items: [
    { key: 'tarefa.comentar', label: 'Comentar', text: 'Escrever comentários e mencionar pessoas' },
    { key: 'tarefa.anexar', label: 'Anexar arquivos', text: 'Enviar anexos para os cartões' },
    { key: 'tarefa.criar', label: 'Criar cartões', text: 'Criar cartões novos no projeto' },
    { key: 'tarefa.editar', label: 'Editar cartões', text: 'Mudar título, situação, responsável, prazo e prioridade' },
  ] },
  { title: 'Quadro', items: [
    { key: 'projeto.criar', label: 'Organizar o projeto', text: 'Renomear e arquivar; cuidar de colunas, raias, automações e sprints' },
  ] },
]

/** A lista de "Personalizar", em seções que abrem e fecham (só a primeira vem aberta). */
export default function BoardKeys({ label, selected, busy, onChange }: {
  label: string; selected: string[]; busy: boolean; onChange: (next: string[]) => void
}) {
  const [open, setOpen] = useState<string[]>([SECTIONS[0].title])

  function setMany(keys: string[], on: boolean) {
    const rest = selected.filter((k) => !keys.includes(k))
    onChange(on ? [...rest, ...keys] : rest)
  }

  return (
    <div className="rpt-custom" role="group" aria-label={label}>
      {SECTIONS.map((section) => {
        const keys = section.items.map((i) => i.key)
        const marked = keys.filter((k) => selected.includes(k)).length
        const isOpen = open.includes(section.title)
        return (
          <section key={section.title} className="rpt-custom-section">
            <div className="rpt-custom-head">
              <button type="button" className="rpt-custom-toggle" aria-expanded={isOpen}
                onClick={() => setOpen(isOpen ? open.filter((t) => t !== section.title) : [...open, section.title])}>
                <Icon name={isOpen ? 'expand_more' : 'chevron_right'} size={20} />
                {section.title}
                <span className="rpt-custom-count">{marked} de {keys.length}</span>
              </button>
              {isOpen && (
                <span className="rpt-custom-bulk">
                  <button type="button" className="btn btn-ghost btn-sm" disabled={busy || marked === keys.length} onClick={() => setMany(keys, true)}>Marcar todos</button>
                  <button type="button" className="btn btn-ghost btn-sm" disabled={busy || marked === 0} onClick={() => setMany(keys, false)}>Limpar</button>
                </span>
              )}
            </div>
            {isOpen && (
              <div className="rpt-custom-items">
                {section.items.map((item) => (
                  <label key={item.key}>
                    <input type="checkbox" checked={selected.includes(item.key)} disabled={busy} onChange={(e) => setMany([item.key], e.target.checked)} />
                    <span><span className="rpt-custom-label">{item.label}</span><span className="rpt-custom-desc">{item.text}</span></span>
                  </label>
                ))}
              </div>
            )}
          </section>
        )
      })}
    </div>
  )
}
