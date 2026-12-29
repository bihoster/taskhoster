import { useEffect } from 'react'
import Icon from './Icon.tsx'

export type MenuItem = { icon: string; label: string; onSelect: () => void; divider?: boolean }

/** Painel "Menu" do quadro, na lateral direita. */
export default function BoardMenu({ items, onClose }: { items: MenuItem[]; onClose: () => void }) {
  useEffect(() => {
    const key = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose() }
    document.addEventListener('keydown', key)
    return () => document.removeEventListener('keydown', key)
  }, [onClose])

  return (
    <div className="filter-drawer board-menu" role="dialog" aria-label="Menu do projeto">
      <header>
        <strong>Menu</strong>
        <button type="button" className="add" autoFocus aria-label="Fechar o menu" title="Fechar" onClick={onClose}><Icon name="close" /></button>
      </header>
      {items.map((item) => (
        <button key={item.label} type="button" className={item.divider ? 'topbar-menu-item divided' : 'topbar-menu-item'}
          onClick={() => { onClose(); item.onSelect() }}>
          <Icon name={item.icon} size={18} />{item.label}
        </button>
      ))}
    </div>
  )
}
