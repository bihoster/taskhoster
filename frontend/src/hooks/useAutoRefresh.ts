import { useEffect, useRef } from 'react'

/** A pessoa esta no meio de um gesto ou preenchendo algo: melhor nao mexer na tela agora. */
export function isEditing() {
  const focused = document.activeElement
  if (focused instanceof HTMLTextAreaElement || focused instanceof HTMLSelectElement) return true
  // O filtro do quadro (busca) e as caixas de marcar podem ficar com o foco sem travar a atualizacao
  if (focused instanceof HTMLInputElement && focused.type !== 'search' && focused.type !== 'checkbox') return true
  return !!document.querySelector('.chip-pop, .quick-panel')
}

/** Chama `refresh` de tempos em tempos e quando a pessoa volta para a aba. */
export function useAutoRefresh(refresh: () => void, ms = 5000) {
  const latest = useRef(refresh)
  useEffect(() => { latest.current = refresh })
  useEffect(() => {
    // Mouse ou dedo apertado: pode ser um arrasto em andamento
    let holding = false
    const hold = () => { holding = true }
    const release = () => { holding = false }
    const tick = () => { if (!document.hidden && !holding && !isEditing()) latest.current() }
    const events = [['pointerdown', hold], ['dragstart', hold], ['pointerup', release], ['dragend', release], ['drop', release]] as const
    events.forEach(([name, fn]) => window.addEventListener(name, fn, true))
    document.addEventListener('visibilitychange', tick)
    const timer = setInterval(tick, ms)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', tick)
      events.forEach(([name, fn]) => window.removeEventListener(name, fn, true))
    }
  }, [ms])
}
