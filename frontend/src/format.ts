import { timezone } from './branding.ts'

// A data do prazo vem como AAAA-MM-DD; converter com Date mudaria o dia por causa do fuso
export const day = (iso: string) => iso.split('-').reverse().join('/')

// Os horarios saem no fuso escolhido em Administracao, e nao no da maquina de quem olha
export const moment = (iso: string) =>
  new Date(iso).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', timeZone: timezone() })

export const initials = (name: string) => name.split(' ').map((p) => p[0]).slice(0, 2).join('')

// Para buscar sem diferenciar acento nem maiuscula
export const plain = (text: string) => text.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase()
