import { useEffect, useState, type CSSProperties } from 'react'
import { SORTS, type SortKey } from '../sorting.ts'
import { useDropdownMenu } from '../hooks/useDropdownMenu.ts'
import Icon from './Icon.tsx'

type Props = { name: string; onAdd?: () => void; onRename?: () => void; onDelete?: () => void; onLeft?: () => void; onRight?: () => void; onCopy?: () => void
  // Acoes sobre os cartoes da lista
  targets?: { id: number; name: string }[]; onMoveAll?: (target: number) => void; onSort?: (by: SortKey) => void; onArchiveAll?: () => void
  /** Liga e desliga a contagem de tempo na coluna */
  timed?: { on: boolean; toggle: () => void } }

/** Menu de tres pontos de uma coluna ou raia. So aparece o que a pessoa pode fazer. */
export default function ItemMenu({ name, onAdd, onRename, onDelete, onLeft, onRight, onCopy, targets = [], onMoveAll, onSort, onArchiveAll, timed }: Props) {
  const [page, setPage] = useState<'main' | 'move' | 'sort'>('main')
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
    setPage('main')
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
          {page !== 'main' && (
            <button type="button" className="topbar-menu-item" onClick={() => setPage('main')}><Icon name="arrow_back" size={18} />Voltar</button>
          )}
          {page === 'move' && targets.map((t) => (
            <button key={t.id} type="button" className="topbar-menu-item" onClick={() => { setOpen(false); onMoveAll!(t.id) }}>Mover para {t.name}</button>
          ))}
          {page === 'sort' && SORTS.map(([by, label]) => (
            <button key={by} type="button" className="topbar-menu-item" onClick={() => { setOpen(false); onSort!(by) }}>{label}</button>
          ))}
          {page === 'main' && <>
          {onAdd && (
            <button type="button" className="topbar-menu-item" onClick={() => { setOpen(false); onAdd() }}>
              <Icon name="add" size={18} />Adicionar cartão
            </button>
          )}
          {onMoveAll && targets.length > 0 && (
            <button type="button" className="topbar-menu-item" onClick={() => setPage('move')}><Icon name="drive_file_move" size={18} />Mover todos os cartões</button>
          )}
          {onSort && (
            <button type="button" className="topbar-menu-item" onClick={() => setPage('sort')}><Icon name="sort" size={18} />Ordenar por</button>
          )}
          {onArchiveAll && (
            <button type="button" className="topbar-menu-item" onClick={() => { setOpen(false); onArchiveAll() }}><Icon name="inventory_2" size={18} />Arquivar todos os cartões</button>
          )}
          {timed && (
            <button type="button" className="topbar-menu-item" onClick={() => { setOpen(false); timed.toggle() }}>
              <Icon name={timed.on ? 'timer_off' : 'timer'} size={18} />{timed.on ? 'Não contar tempo aqui' : 'Contar tempo aqui'}
            </button>
          )}
          {onRename && (
            <button type="button" className="topbar-menu-item" onClick={() => { setOpen(false); onRename() }}>
              <Icon name="edit" size={18} />Renomear
            </button>
          )}
          {onCopy && (
            <button type="button" className="topbar-menu-item" onClick={() => { setOpen(false); onCopy() }}>
              <Icon name="content_copy" size={18} />Copiar lista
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
          </>}
        </div>
      )}
    </div>
  )
}
