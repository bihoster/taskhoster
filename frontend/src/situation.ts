import type { Project, Situation } from './api.ts'

export const SITUATIONS: { key: Situation; name: string }[] = [
  { key: 'planejado', name: 'Planejado' },
  { key: 'andamento', name: 'Em andamento' },
  { key: 'manutencao', name: 'Em manutenção' },
]
export const situationOf = (p: Project): Situation => p.situation ?? 'planejado'
export const situationName = (key: Situation) => SITUATIONS.find((s) => s.key === key)!.name
