import { useEffect, useState } from 'react'
import { api, type Notice } from '../api.ts'
import { moment } from '../format.ts'
import { useDropdownMenu } from '../hooks/useDropdownMenu.ts'
import Icon from './Icon.tsx'

export default function Notices({ onOpen }: { onOpen: (notice: Notice) => void }) {
  const [notices, setNotices] = useState<Notice[]>([])
  const { open, setOpen, containerRef, triggerRef } = useDropdownMenu()
  const unread = notices.filter((n) => !n.read).length

  const load = () => api<Notice[]>('/notifications').then(setNotices).catch(() => undefined)
  useEffect(() => {
    load()
    const timer = setInterval(load, 30000)
    return () => clearInterval(timer)
  }, [])

  async function markRead() {
    await api('/notifications/read', 'POST').catch(() => undefined)
    await load()
  }

  return (
    <div ref={containerRef} className="topbar-menu">
      <button ref={triggerRef} className="btn btn-ghost notice-trigger" onClick={() => setOpen((v) => !v)}
        title="Avisos" aria-label={unread ? `Avisos (${unread})` : 'Avisos'} aria-expanded={open}>
        <Icon name={unread ? 'notifications_active' : 'notifications'} />
        {unread > 0 && <span className="notice-count">{unread}</span>}
      </button>
      {open && (
        <div className="topbar-menu-dropdown notice-dropdown">
          {notices.length === 0 && <p className="search-bar-empty">Nenhum aviso.</p>}
          {unread > 0 && (
            <button className="topbar-menu-item" onClick={markRead}><Icon name="done_all" size={18} />Marcar como lidos</button>
          )}
          {notices.map((n) => (
            <button key={n.id} className={n.read ? 'topbar-menu-item notice' : 'topbar-menu-item notice new'}
              onClick={() => { setOpen(false); if (unread) markRead(); onOpen(n) }}>
              <span>{n.text}<small>{moment(n.at)}</small></span>
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
