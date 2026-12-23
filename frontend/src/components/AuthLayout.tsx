import type { ReactNode } from 'react'
import type { Appearance } from '../branding.ts'

/** Login centralizado ou dividido, com a imagem (ou um degrade com as cores) a direita. */
export default function AuthLayout({ layout, image, children }: { layout: Appearance['login_layout']; image: string | null; children: ReactNode }) {
  if (layout === 'split') {
    return (
      <div className="auth-split">
        <div className="auth-split-left"><div className="auth-card auth-card-flat">{children}</div></div>
        <div className="auth-split-right" style={image ? { backgroundImage: `url(${image})` } : undefined}>
          {!image && <div className="auth-split-right-fallback" />}
        </div>
      </div>
    )
  }
  return (
    <div className="auth-screen">
      <div className="auth-card card card-elevated">{children}</div>
    </div>
  )
}
