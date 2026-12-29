import { timezone } from './branding.ts'

// A data do prazo vem como AAAA-MM-DD; converter com Date mudaria o dia por causa do fuso
export const day = (iso: string) => iso.split('-').reverse().join('/')

const MONTHS = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez']

// Data curta do cartao, como "31 de ago."; o ano so aparece quando nao e o atual
export function shortDay(iso: string) {
  const [year, month, date] = iso.split('-').map(Number)
  return `${date} de ${MONTHS[month - 1]}.${year === new Date().getFullYear() ? '' : ` de ${year}`}`
}

// Hoje no fuso do app, em AAAA-MM-DD, somando `days`
export const isoToday = (days = 0) =>
  new Date(Date.now() + days * 86400000).toLocaleDateString('en-CA', { timeZone: timezone() })

// Os horarios saem no fuso escolhido em Administracao, e nao no da maquina de quem olha
export const moment = (iso: string) =>
  new Date(iso).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', timeZone: timezone() })

export const fullDate = (iso: string) => new Date(iso).toLocaleDateString('pt-BR', { timeZone: timezone() })

// Ligacoes do nome (da, de, do) nao viram inicial
export const initials = (name: string) =>
  name.split(' ').filter((p) => p && !['da', 'das', 'de', 'do', 'dos', 'e'].includes(p.toLowerCase())).map((p) => p[0].toUpperCase()).slice(0, 2).join('')

// Para buscar sem diferenciar acento nem maiuscula
export const plain = (text: string) => text.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase()

/** Tempo trabalhado, curto: "45min", "3h", "3h 20min". */
export function duration(seconds: number): string {
  const sign = seconds < 0 ? '-' : ''
  const minutes = Math.round(Math.abs(seconds) / 60)
  const hours = Math.floor(minutes / 60)
  const rest = minutes % 60
  return sign + (hours ? `${hours}h${rest ? ` ${rest}min` : ''}` : `${rest}min`)
}
