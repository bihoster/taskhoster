import { useDropdownMenu } from '../hooks/useDropdownMenu.ts'
import type { Workspace } from '../api.ts'
import AreaIcon from './AreaIcon.tsx'
import Icon from './Icon.tsx'

type Props = { areas: Workspace[]; areaId: number | undefined; onArea: (id: number) => void; onCreate?: () => void; onSettings?: () => void }

/** Troca de area de trabalho, com a opcao de criar uma nova ali mesmo para quem pode. */
export default function AreaSwitcher({ areas, areaId, onArea, onCreate, onSettings }: Props) {
  const { open, setOpen, containerRef, triggerRef } = useDropdownMenu()
  const current = areas.find((a) => a.id === areaId)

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
          {onSettings && (
            <button className="topbar-menu-item area-switcher-create" onClick={() => pick(onSettings)}>
              <Icon name="settings" size={18} />Configurações da área
            </button>
          )}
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
