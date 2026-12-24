import { useEffect, useState } from 'react'
import { api, type Notice } from '../api.ts'
import { moment } from '../format.ts'
import { useDropdownMenu } from '../hooks/useDropdownMenu.ts'
import Icon from './Icon.tsx'

// Avisos de prazo do mesmo tipo viram um so; os outros continuam um a um, no topo
const GROUPS = [['late', 'schedule', 'tarefas suas estão atrasadas'], ['soon', 'event', 'tarefas suas vencem hoje ou amanhã']] as const

export default function Notices({ onOpen }: { onOpen: (notice: Notice) => void }) {
  const [notices, setNotices] = useState<Notice[]>([])
  const { open, setOpen, containerRef, triggerRef } = useDropdownMenu()
  const single: Notice[] = notices.filter((n) => !n.kind)
  const groups = GROUPS.flatMap(([kind, icon, label]) => {
    const items = notices.filter((n) => n.kind === kind)
    if (items.length === 1) single.push(items[0])
    return items.length > 1 ? [{ kind, icon, label, items }] : []
  })
  // O numero no sino conta o que aparece na lista, com cada grupo valendo um
  const unread = single.filter((n) => !n.read).length + groups.filter((g) => g.items.some((n) => !n.read)).length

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

  const item = (n: Notice) => (
    <button key={n.id} className={n.read ? 'topbar-menu-item notice' : 'topbar-menu-item notice new'}
      onClick={() => { setOpen(false); if (unread) markRead(); onOpen(n) }}>
      <span>{n.text}<small>{moment(n.at)}</small></span>
    </button>
  )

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
          {groups.map((g) => (
            <details key={g.kind} className="notice-group">
              <summary className={g.items.some((n) => !n.read) ? 'topbar-menu-item notice new' : 'topbar-menu-item notice'}>
                <Icon name={g.icon} size={18} />
                <span>{g.items.length} {g.label}</span>
                <Icon name="expand_more" size={18} />
              </summary>
              {g.items.map(item)}
            </details>
          ))}
          {single.map(item)}
        </div>
      )}
    </div>
  )
}
