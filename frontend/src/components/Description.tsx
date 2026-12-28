import { useRef, useState } from 'react'
import Icon from './Icon.tsx'
import RichText from './RichText.tsx'

type Props = { value: string; canEdit: boolean; onSave: (value: string) => void }

const TOOLS = [['format_bold', 'Negrito', '**', '**'], ['format_italic', 'Itálico', '*', '*'],
  ['format_list_bulleted', 'Lista', '- ', ''], ['link', 'Link', 'https://', '']] as const

/** Mostra o texto formatado; clicar passa para a edicao. */
export default function Description({ value, canEdit, onSave }: Props) {
  const [editing, setEditing] = useState(false)
  const field = useRef<HTMLTextAreaElement>(null)

  if (!value && !editing) {
    return canEdit ? (
      <section>
        <h3><Icon name="subject" size={18} />Descrição</h3>
        <button type="button" className="description-empty" onClick={() => setEditing(true)}>Adicione uma descrição mais detalhada...</button>
      </section>
    ) : null
  }

  // Envolve o trecho marcado, ou comeca a linha no caso da lista
  function apply(before: string, after: string) {
    const area = field.current!
    const { selectionStart: from, selectionEnd: to } = area
    const at = before === '- ' ? area.value.lastIndexOf('\n', from - 1) + 1 : from
    if (before === '- ') area.setRangeText(before, at, at, 'end')
    else area.setRangeText(before + area.value.slice(from, to) + after, from, to, 'end')
    const cursor = before === '- ' ? from + before.length : from + before.length + (to - from)
    area.focus()
    area.setSelectionRange(cursor, cursor)
  }

  return (
    <section>
      <h3><Icon name="subject" size={18} />Descrição</h3>
      {editing ? (
        <>
          <div className="format-bar" role="toolbar" aria-label="Formatação">
            {TOOLS.map(([icon, name, before, after]) => (
              // O mouse nao pode tirar o cursor do texto
              <button key={name} type="button" className="add" title={name} aria-label={name}
                onMouseDown={(e) => e.preventDefault()} onClick={() => apply(before, after)}>
                <Icon name={icon} size={18} />
              </button>
            ))}
          </div>
          <textarea ref={field} className="input" aria-label="Descrição" rows={6} maxLength={10000} autoFocus
            placeholder="Adicione uma descrição" defaultValue={value}
            onBlur={(e) => {
              setEditing(false)
              if (e.target.value !== value) onSave(e.target.value)
            }} />
          {/* Sair do campo ja grava; o Cancelar nao pode deixar o foco sair antes */}
          <div className="description-actions">
            <button type="button" className="btn btn-primary btn-sm">Salvar</button>
            <button type="button" className="btn btn-ghost btn-sm" onMouseDown={(e) => e.preventDefault()} onClick={() => setEditing(false)}>Cancelar</button>
          </div>
        </>
      ) : (
        <div className={canEdit ? 'description editable' : 'description'}
          onClick={(e) => canEdit && !(e.target as HTMLElement).closest('a') && setEditing(true)}>
          <RichText text={value} />
          {canEdit && <button type="button" className="add" onClick={() => setEditing(true)}><Icon name="edit" size={16} />Editar</button>}
        </div>
      )}
    </section>
  )
}
