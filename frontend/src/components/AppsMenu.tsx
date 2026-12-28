import { useDropdownMenu } from '../hooks/useDropdownMenu.ts'
import Icon from './Icon.tsx'

/** Quadrado de modulos do topo: volta para o BI ou abre os outros servicos do portal. */
export default function AppsMenu({ portal }: { portal: string }) {
  const { open, setOpen, containerRef, triggerRef } = useDropdownMenu()
  const base = portal.replace(/\/+$/, '')

  return (
    <div ref={containerRef} className="topbar-menu">
      <button ref={triggerRef} type="button" className="btn btn-ghost" title="Módulos" aria-label="Módulos"
        aria-haspopup="true" aria-expanded={open} onClick={() => setOpen((v) => !v)}><Icon name="apps" /></button>
      {open && (
        <div className="topbar-menu-dropdown">
          <a className="topbar-menu-item" href={base}><Icon name="bar_chart" size={18} />BI</a>
          <a className="topbar-menu-item" href={`${base}/services`}><Icon name="grid_view" size={18} />Outros serviços</a>
        </div>
      )}
    </div>
  )
}
