import { useEffect, useState } from 'react'
import { useDropdownMenu } from '../hooks/useDropdownMenu.ts'
import { api, type Workspace } from '../api.ts'
import AreaIcon from './AreaIcon.tsx'
import Icon from './Icon.tsx'

type Props = {
  areas: Workspace[]
  areaId: number | undefined
  onArea: (id: number) => void
  onCreate?: () => void
  canRestore: (id: number) => boolean
  onRestored: () => unknown
}

/** Troca de area de trabalho, com a opcao de criar uma nova ali mesmo para quem pode. */
export default function AreaSwitcher({ areas, areaId, onArea, onCreate, canRestore, onRestored }: Props) {
  const { open, setOpen, containerRef, triggerRef } = useDropdownMenu()
  const current = areas.find((a) => a.id === areaId)
  const [archived, setArchived] = useState<Workspace[]>([])
  const [error, setError] = useState('')

  // As arquivadas so sao buscadas quando a lista abre
  useEffect(() => {
    if (!open) return
    setError('')
    api<Workspace[]>('/workspaces/all').then((all) => setArchived(all.filter((a) => a.archived))).catch(() => setArchived([]))
  }, [open])

  async function restore(id: number) {
    setError('')
    try {
      await api(`/workspaces/${id}/restore`, 'POST')
      setOpen(false)
      await onRestored()
      onArea(id)
    } catch (e) {
      setError((e as Error).message)
    }
  }

  const restorable = archived.filter((a) => canRestore(a.id))

  function pick(action: () => void) {
    setOpen(false)
    action()
  }

  return (
    <div ref={containerRef} className="topbar-menu area-switcher">
      <span className="area-switcher-label">Área de trabalho</span>
      <button ref={triggerRef} className="area-switcher-trigger" onClick={() => setOpen((v) => !v)}
        aria-haspopup="true" aria-expanded={open} aria-label={`Área de trabalho: ${current?.name ?? 'nenhuma'}`}>
        {current && <AreaIcon area={current} />}
        <span className="area-switcher-name">{current?.name ?? 'Nenhuma área'}</span>
        <Icon name="expand_more" size={18} />
      </button>
      {open && (
        <div className="topbar-menu-dropdown area-switcher-menu">
          <div className="area-switcher-list">
            {areas.map((a) => (
              <button key={a.id} className="topbar-menu-item" aria-current={a.id === areaId || undefined} onClick={() => pick(() => onArea(a.id))}>
                <AreaIcon area={a} />
                <span className="area-switcher-name">{a.name}</span>
                {a.id === areaId && <Icon name="check" size={18} />}
              </button>
            ))}
          </div>
          {restorable.length > 0 && (
            <div className="area-switcher-archived" role="group" aria-label="Arquivadas">
              <span className="area-switcher-label">Arquivadas</span>
              {restorable.map((a) => (
                <button key={a.id} className="topbar-menu-item" aria-label={`Restaurar ${a.name}`} onClick={() => void restore(a.id)}>
                  <AreaIcon area={a} />
                  <span className="area-switcher-name">{a.name}</span>
                  <span className="muted">Restaurar</span>
                </button>
              ))}
            </div>
          )}
          {error && <p className="auth-error" role="alert">{error}</p>}
          {onCreate && (
            <button className="topbar-menu-item area-switcher-create" onClick={() => pick(onCreate)}>
              <Icon name="add" size={18} />Criar área de trabalho
            </button>
          )}
        </div>
      )}
    </div>
  )
}
