import { useEffect, useState, type KeyboardEvent } from 'react'
import type { Project } from '../api.ts'
import Icon from './Icon.tsx'

type Props = {
  project: Project; area: string; canEdit: boolean
  onClose: () => void
  onSave: (change: { name?: string; description?: string }) => Promise<void>
}

/** Sobre o quadro: nome e descrição (gravam ao sair do campo). */
export default function AboutBoard({ project, area, canEdit, onClose, onSave }: Props) {
  const [name, setName] = useState(project.name)
  const [text, setText] = useState(project.description ?? '')
  const [saved, setSaved] = useState(false)
  const [error, setError] = useState('')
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
      <aside className="rpt-drawer" role="dialog" aria-modal="true" aria-label={`Sobre o projeto ${project.name}`}>
        <header>
          <div>
            <h2>Sobre o projeto</h2>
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
                <textarea className="input about-text-input" rows={5} maxLength={2000} placeholder="Para que serve este projeto?"
                  value={text} onChange={(e) => setText(e.target.value)} onBlur={saveText} />
              </label>
              {saved && <p className="muted" role="status">Salvo.</p>}
            </>
          ) : (
            <p className="about-text">{project.description || 'Este projeto ainda não tem descrição.'}</p>
          )}
          {error && <p className="auth-error" role="alert">{error}</p>}
        </div>
      </aside>
    </>
  )
}
