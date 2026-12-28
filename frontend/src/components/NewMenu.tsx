import { Fragment } from 'react'
import { useDropdownMenu } from '../hooks/useDropdownMenu.ts'
import Icon from './Icon.tsx'

// `divider` abre um segundo grupo, separado por uma linha
export type NewOption = { key: string; label: string; icon: string; onSelect: () => void; divider?: boolean }

/** Botao "+ Novo" com o que a pessoa pode criar ou configurar no quadro. */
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
            <Fragment key={o.key}>
              {o.divider && <div className="topbar-menu-divider" />}
              <button className="topbar-menu-item" onClick={() => { setOpen(false); o.onSelect() }}>
                <Icon name={o.icon} size={18} />{o.label}
              </button>
            </Fragment>
          ))}
        </div>
      )}
    </div>
  )
}
