import { useSyncExternalStore } from 'react'
import { api } from './api.ts'

export type Appearance = {
  company_name: string
  primary_color: string
  secondary_color: string
  logo_url: string | null
  favicon_url: string | null
}

export const DEFAULT: Appearance = {
  company_name: 'taskhoster', primary_color: '#1E3A6B', secondary_color: '#5B9BD5', logo_url: null, favicon_url: null,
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

export function useAppearance() {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    () => current,
  )
}
