import type { Project, Situation } from './api.ts'

export const SITUATIONS: { key: Situation; name: string }[] = [
  { key: 'planejado', name: 'Planejado' },
  { key: 'andamento', name: 'Em andamento' },
  { key: 'manutencao', name: 'Em manutenção' },
  { key: 'pausado', name: 'Pausado' },
  { key: 'encerrado', name: 'Encerrado' },
]
export const situationOf = (p: Project): Situation => p.situation ?? 'planejado'
export const situationName = (key: Situation) => SITUATIONS.find((s) => s.key === key)!.name

/** O que a pessoa pode neste projeto. O servidor confere de novo. */
export function standing(p: Project, me: number, manages: boolean) {
  const people = p.responsibles ?? []
  const mine = people.some((r) => r.id === me)
  const boss = manages || p.owner_id === me
  const free = people.length === 0
  return { people, mine, boss, free, inCharge: boss || mine, canAssume: free && !!p.edit && situationOf(p) !== 'encerrado' }
}
