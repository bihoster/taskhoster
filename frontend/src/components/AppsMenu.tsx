import { useEffect, useState } from 'react'
import { api } from '../api.ts'
import { useDropdownMenu } from '../hooks/useDropdownMenu.ts'
import Icon from './Icon.tsx'

type App = { name: string; url: string; icon: string; tab: boolean }

/** Quadrado de modulos do topo: volta para o BI ou abre os outros servicos do portal. */
export default function AppsMenu({ portal }: { portal: string }) {
  const { open, setOpen, containerRef, triggerRef } = useDropdownMenu()
  const base = portal.replace(/\/+$/, '')
  const [apps, setApps] = useState<App[]>([])

  // A lista vem do portal junto da identidade; e buscada quando o menu abre
  useEffect(() => {
    if (open) api<App[]>('/apps').then(setApps).catch(() => setApps([]))
  }, [open])

  return (
    <div ref={containerRef} className="topbar-menu">
      <button ref={triggerRef} type="button" className="btn btn-ghost apps-menu-trigger" title="Serviços" aria-label="Serviços"
        aria-haspopup="true" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
        <span className="account-menu-grid"><span /><span /><span /><span /></span>
      </button>
      {open && (
        <div className="topbar-menu-dropdown">
          <a className="topbar-menu-item" href={base}><Icon name="bar_chart" size={18} />BI</a>
          {apps.map((app) => (
            <a key={app.url} className="topbar-menu-item" href={app.url} target={app.tab ? '_blank' : undefined} rel="noopener noreferrer">
              <Icon name={app.icon || 'apps'} size={18} />{app.name}
            </a>
          ))}
          <a className="topbar-menu-item" href={`${base}/services`}><Icon name="grid_view" size={18} />Ver todos</a>
        </div>
      )}
    </div>
  )
}
