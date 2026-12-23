import { useDropdownMenu } from '../hooks/useDropdownMenu.ts'
import Icon from './Icon.tsx'

export type NewOption = { key: string; label: string; icon: string; onSelect: () => void }

/** Botao "+ Novo" com a lista do que a pessoa pode criar. */
export default function NewMenu({ options }: { options: NewOption[] }) {
  const { open, setOpen, containerRef, triggerRef } = useDropdownMenu()
  if (!options.length) return null
  return (
    <div ref={containerRef} className="topbar-menu">
      <button ref={triggerRef} className="btn btn-primary btn-sm" onClick={() => setOpen((v) => !v)}
        aria-haspopup="true" aria-expanded={open}>
        <Icon name="add" size={16} />Novo<Icon name="expand_more" size={16} />
      </button>
      {open && (
        <div className="topbar-menu-dropdown">
          {options.map((o) => (
            <button key={o.key} className="topbar-menu-item" onClick={() => { setOpen(false); o.onSelect() }}>
              <Icon name={o.icon} size={18} />{o.label}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
