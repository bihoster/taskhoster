import { useSyncExternalStore } from 'react'
import { api } from './api.ts'

export type Appearance = {
  company_name: string
  primary_color: string
  secondary_color: string
  logo_url: string | null
  favicon_url: string | null
  site_url: string | null
  support_email: string | null
  timezone: string
  force_https: boolean
  login_layout: 'centered' | 'split'
  login_image_url: string | null
  texts: Record<string, string>
  allow_registration: boolean
  google_enabled: boolean
  google_client_id: string | null
  google_domains: string | null
  password_reset?: boolean
}

export const DEFAULT: Appearance = {
  company_name: 'taskhoster', primary_color: '#1E3A6B', secondary_color: '#5B9BD5', logo_url: null, favicon_url: null,
  site_url: null, support_email: null, timezone: 'America/Sao_Paulo', force_https: false,
  login_layout: 'centered', login_image_url: null, texts: {},
  allow_registration: false, google_enabled: false, google_client_id: null, google_domains: null,
}

let current = DEFAULT
const listeners = new Set<() => void>()

function apply(next: Appearance) {
  current = next
  const style = document.documentElement.style
  // Com a cor padrao quem manda e o CSS, que tem um tom para cada tema
  for (const [name, value, standard] of [
    ['--color-primary', next.primary_color, DEFAULT.primary_color],
    ['--color-secondary', next.secondary_color, DEFAULT.secondary_color],
  ]) {
    if (value.toLowerCase() === standard.toLowerCase()) style.removeProperty(name)
    else style.setProperty(name, value)
  }
  document.title = next.company_name
  const icon = document.querySelector<HTMLLinkElement>("link[rel~='icon']")
  if (icon) {
    icon.removeAttribute('type')
    icon.href = next.favicon_url ?? '/icon.svg'
  }
  listeners.forEach((listener) => listener())
}

/** Se o servidor nao responder, a tela continua com a marca padrao. */
export function loadAppearance() {
  return api<Appearance>('/appearance').then((data) => data?.company_name && apply(data)).catch(() => undefined)
}

/** Fuso escolhido em Administracao, para formatar horarios fora de componentes. */
export const timezone = () => current.timezone

export function useAppearance() {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    () => current,
  )
}
