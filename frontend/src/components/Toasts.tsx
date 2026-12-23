import { useCallback, useState, type ReactNode } from 'react'
import { ToastContext } from '../toast.ts'

export default function Toasts({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<{ id: number; message: string; type: string }[]>([])

  const show = useCallback((message: string, type = 'success') => {
    const id = Date.now() + Math.random()
    setToasts((current) => [...current, { id, message, type }])
    setTimeout(() => setToasts((current) => current.filter((t) => t.id !== id)), 3000)
  }, [])

  return (
    <ToastContext.Provider value={show}>
      {children}
      <div className="toast-container">
        {toasts.map((t) => <div key={t.id} className={`toast toast-${t.type}`} role="status">{t.message}</div>)}
      </div>
    </ToastContext.Provider>
  )
}
