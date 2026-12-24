import type { KeyboardEvent, ReactNode } from 'react'
import { useDropdownMenu } from '../hooks/useDropdownMenu.ts'

type Props = {
  // Nome da propriedade, lido por leitor de tela e mostrado na dica
  label: string
  value: string
  // Texto mostrado, quando e diferente do valor lido pelo leitor de tela
  text?: string
  icon?: ReactNode
  empty?: boolean
  tone?: string
  children: (close: () => void) => ReactNode
}

/** Propriedade da tarefa em forma de etiqueta: clica e escolhe, sem caixa de formulario. */
export default function Chip({ label, value, text, icon, empty, tone, children }: Props) {
  const { open, setOpen, containerRef, triggerRef } = useDropdownMenu()
  const close = () => { setOpen(false); triggerRef.current?.focus() }

  // Se o menu passar da borda direita, abre alinhado pela direita
  function place(el: HTMLDivElement | null) {
    if (!el) return
    el.classList.remove('flip')
    const edge = el.closest('.task-main')?.getBoundingClientRect().right ?? window.innerWidth
    if (el.getBoundingClientRect().right > edge) el.classList.add('flip')
    el.scrollIntoView?.({ block: 'nearest' })
  }

  // Setas andam pelas opcoes
  function keys(event: KeyboardEvent<HTMLDivElement>) {
    const step = event.key === 'ArrowDown' ? 1 : event.key === 'ArrowUp' ? -1 : 0
    if (!step) return
    const options = [...event.currentTarget.querySelectorAll<HTMLElement>('[role="option"]')]
    if (!options.length || event.target instanceof HTMLInputElement) return
    event.preventDefault()
    const at = options.indexOf(document.activeElement as HTMLElement)
    options[(at + step + options.length) % options.length].focus()
  }

  return (
    <div ref={containerRef} className="chip-box" onKeyDown={keys}>
      <button ref={triggerRef} type="button" className={`chip ${empty ? 'empty' : ''} ${tone ?? ''}`} title={label}
        aria-label={`${label}: ${value}`} aria-haspopup="true" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
        {icon}<span>{text ?? value}</span>
      </button>
      {/* Perto do fim da janela, rola ate o menu aparecer inteiro */}
      {open && <div className="chip-pop" ref={place}>{children(close)}</div>}
    </div>
  )
}
