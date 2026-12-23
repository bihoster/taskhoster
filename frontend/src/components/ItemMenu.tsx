import { useDropdownMenu } from '../hooks/useDropdownMenu.ts'
import Icon from './Icon.tsx'

type Props = { name: string; onAdd?: () => void; onRename?: () => void; onDelete?: () => void; onLeft?: () => void; onRight?: () => void }

/** Menu de tres pontos de uma coluna ou raia. So aparece o que a pessoa pode fazer. */
export default function ItemMenu({ name, onAdd, onRename, onDelete, onLeft, onRight }: Props) {
  const { open, setOpen, containerRef, triggerRef } = useDropdownMenu()
  return (
    <div ref={containerRef} className="topbar-menu item-menu">
      <button ref={triggerRef} type="button" className="add" onClick={() => setOpen((v) => !v)}
        title={`Opções de ${name}`} aria-label={`Opções de ${name}`} aria-haspopup="true" aria-expanded={open}>
        <Icon name="more_horiz" size={18} />
      </button>
      {open && (
        <div className="topbar-menu-dropdown">
          {onAdd && (
            <button type="button" className="topbar-menu-item" onClick={() => { setOpen(false); onAdd() }}>
              <Icon name="add" size={18} />Nova tarefa
            </button>
          )}
          {onRename && (
            <button type="button" className="topbar-menu-item" onClick={() => { setOpen(false); onRename() }}>
              <Icon name="edit" size={18} />Renomear
            </button>
          )}
          {onLeft && (
            <button type="button" className="topbar-menu-item" onClick={() => { setOpen(false); onLeft() }}>
              <Icon name="arrow_back" size={18} />Mover para a esquerda
            </button>
          )}
          {onRight && (
            <button type="button" className="topbar-menu-item" onClick={() => { setOpen(false); onRight() }}>
              <Icon name="arrow_forward" size={18} />Mover para a direita
            </button>
          )}
          {onDelete && (
            <button type="button" className="topbar-menu-item" onClick={() => { setOpen(false); onDelete() }}>
              <Icon name="delete" size={18} />Excluir
            </button>
          )}
        </div>
      )}
    </div>
  )
}
