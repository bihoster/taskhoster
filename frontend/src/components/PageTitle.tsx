import type { ReactNode } from 'react'

/** Titulo grande das paginas, com o mesmo icone que o modulo tem no menu lateral. */
export default function PageTitle({ icon, subtitle, children }: { icon: string; subtitle?: string; children: ReactNode }) {
  return (
    <div className="settings-header">
      <h1 className="page-title">
        <span className="material-symbols-outlined page-title-icon" aria-hidden="true">{icon}</span>
        {children}
      </h1>
      {subtitle && <p>{subtitle}</p>}
    </div>
  )
}
