import type { Appearance } from './branding.ts'

export type ScreenId = 'not_found' | 'error' | 'no_access'
export type ScreenTexts = { title: string; message: string; button: string }

// Os mesmos limites do servidor (backend/app/appearance.py)
export const TEXT_MAX = { title: 80, message: 300, button: 40 }

type Screen = { id: ScreenId; label: string; description: string; code: string; defaults: ScreenTexts }

export const SCREENS: Screen[] = [
  {
    id: 'not_found', code: '404', label: 'Página não encontrada',
    description: 'Aparece quando o endereço acessado não existe ou foi removido (erro 404).',
    defaults: { title: 'Página não encontrada', message: 'O endereço que você tentou acessar não existe ou foi removido.', button: 'Voltar para o início' },
  },
  {
    id: 'error', code: 'Ops', label: 'Algo deu errado',
    description: 'Aparece quando acontece um erro inesperado numa tela.',
    defaults: { title: 'Algo deu errado', message: 'Aconteceu um erro inesperado nesta tela. Você pode tentar voltar para o início.', button: 'Voltar para o início' },
  },
  {
    id: 'no_access', code: 'Oi', label: 'Sem acesso a nenhuma área',
    description: 'Aparece para quem entrou, mas ainda não participa de nenhuma área de trabalho.',
    defaults: { title: 'Bem-vindo', message: 'Você ainda não participa de nenhuma área. Peça a um administrador para incluir você.', button: 'Sair' },
  },
]

/** Os textos da marca onde o administrador preencheu, o padrao no resto. */
export function screenTexts(id: ScreenId, brand: Appearance): ScreenTexts {
  const { defaults } = SCREENS.find((s) => s.id === id)!
  const pick = (part: keyof ScreenTexts) => brand.texts?.[`${id}_${part}`] || defaults[part]
  return { title: pick('title'), message: pick('message'), button: pick('button') }
}
