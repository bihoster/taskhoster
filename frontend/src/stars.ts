// Quadros marcados com estrela, guardados so neste navegador
const KEY = 'th_stars'

export function readStars(): number[] {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]')
    return Array.isArray(saved) ? saved.filter((id): id is number => typeof id === 'number') : []
  } catch {
    return []
  }
}

export function toggleStar(id: number): number[] {
  const now = readStars()
  const next = now.includes(id) ? now.filter((x) => x !== id) : [...now, id]
  localStorage.setItem(KEY, JSON.stringify(next))
  return next
}
