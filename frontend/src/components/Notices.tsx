import { useEffect, useState } from 'react'
import { api, type Notice } from '../api.ts'
import { moment } from '../format.ts'

export default function Notices({ onOpen }: { onOpen: (notice: Notice) => void }) {
  const [notices, setNotices] = useState<Notice[]>([])
  const [show, setShow] = useState(false)
  const unread = notices.filter((n) => !n.read).length

  const load = () => api<Notice[]>('/notifications').then(setNotices).catch(() => undefined)
  useEffect(() => {
    load()
    const timer = setInterval(load, 30000)
    return () => clearInterval(timer)
  }, [])

  async function toggle() {
    setShow(!show)
    // Ao fechar, o que foi visto fica como lido
    if (show && unread > 0) {
      await api('/notifications/read', 'POST').catch(() => undefined)
      await load()
    }
  }

  return (
    <div className="notices">
      <button className={unread ? 'primary' : 'ghost'} onClick={toggle}>Avisos{unread ? ` (${unread})` : ''}</button>
      {show && (
        <ul>
          {notices.length === 0 && <li className="empty">Nenhum aviso.</li>}
          {notices.map((n) => (
            <li key={n.id}>
              <button className={n.read ? '' : 'new'} onClick={() => { toggle(); onOpen(n) }}>
                {n.text}
                <small>{moment(n.at)}</small>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
