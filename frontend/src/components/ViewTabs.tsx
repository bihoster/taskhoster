import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import Icon from './Icon.tsx'

const VIEWS = [['board', 'view_kanban', 'Quadro'], ['list', 'view_list', 'Lista'], ['month', 'calendar_month', 'Calendário'], ['timeline', 'view_timeline', 'Timeline']] as const

/** Abas das visoes, com um traco que desliza ate a escolhida. As teclas 1 a 4 tambem trocam. */
export default function ViewTabs({ view, onChange }: { view: string; onChange: (view: string) => void }) {
  const tabs = useRef<HTMLDivElement>(null)
  const [line, setLine] = useState({ left: 0, width: 0 })

  useLayoutEffect(() => {
    const measure = () => {
      const active = tabs.current?.querySelector<HTMLElement>('[aria-pressed="true"]')
      if (active) setLine({ left: active.offsetLeft, width: active.offsetWidth })
    }
    measure()
    // A aba muda de lugar quando a janela ou a fonte muda de tamanho
    if (typeof ResizeObserver === 'undefined' || !tabs.current) return
    const watcher = new ResizeObserver(measure)
    watcher.observe(tabs.current)
    return () => watcher.disconnect()
  }, [view])

  useEffect(() => {
    function key(event: KeyboardEvent) {
      const next = VIEWS[Number(event.key) - 1]
      if (!next || event.ctrlKey || event.metaKey || event.altKey) return
      // Quem esta digitando, ou com uma janela aberta, nao troca de visao
      if ((event.target as HTMLElement).closest('input, textarea, select, [contenteditable]')) return
      if (document.querySelector('[role="dialog"], .modal-overlay')) return
      onChange(next[0])
    }
    document.addEventListener('keydown', key)
    return () => document.removeEventListener('keydown', key)
  }, [onChange])

  return (
    <div ref={tabs} className="view-tabs" role="group" aria-label="Visão">
      {VIEWS.map(([key, icon, label], index) => (
        <button key={key} type="button" aria-pressed={view === key} title={`${label} (tecla ${index + 1})`} onClick={() => onChange(key)}>
          <Icon name={icon} size={16} />{label}
        </button>
      ))}
      <span className="view-line" style={line} aria-hidden="true" />
    </div>
  )
}
