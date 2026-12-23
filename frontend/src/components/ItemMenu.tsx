import { useEffect, useState, type CSSProperties } from 'react'
import { useDropdownMenu } from '../hooks/useDropdownMenu.ts'
import Icon from './Icon.tsx'

type Props = { name: string; onAdd?: () => void; onRename?: () => void; onDelete?: () => void; onLeft?: () => void; onRight?: () => void }

/** Menu de tres pontos de uma coluna ou raia. So aparece o que a pessoa pode fazer. */
export default function ItemMenu({ name, onAdd, onRename, onDelete, onLeft, onRight }: Props) {
  const { open, setOpen, containerRef, triggerRef } = useDropdownMenu()
  const [place, setPlace] = useState<CSSProperties>({})

  // O quadro rola de lado e cortaria o menu: ele fica fixo na tela, junto do botao
  function toggle() {
    const box = triggerRef.current!.getBoundingClientRect()
    const width = document.documentElement.clientWidth
    const height = document.documentElement.clientHeight
    setPlace({
      position: 'fixed',
      ...(box.right < 240 ? { left: box.left, right: 'auto' } : { right: width - box.right, left: 'auto' }),
      // Sem espaco embaixo, abre para cima
      ...(height - box.bottom < 240 && box.top > height - box.bottom ? { bottom: height - box.top + 4, top: 'auto' } : { top: box.bottom + 4 }),
    })
    setOpen((v) => !v)
  }

  // Ao rolar a tela o menu ficaria solto, entao fecha
  useEffect(() => {
    if (!open) return
    const close = () => setOpen(false)
    window.addEventListener('scroll', close, true)
    window.addEventListener('resize', close)
    return () => {
      window.removeEventListener('scroll', close, true)
      window.removeEventListener('resize', close)
    }
  }, [open, setOpen])
  return (
    <div ref={containerRef} className="topbar-menu item-menu">
      <button ref={triggerRef} type="button" className="add" onClick={toggle}
        title={`Opções de ${name}`} aria-label={`Opções de ${name}`} aria-haspopup="true" aria-expanded={open}>
        <Icon name="more_horiz" size={18} />
      </button>
      {open && (
        <div className="topbar-menu-dropdown" style={place}>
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
