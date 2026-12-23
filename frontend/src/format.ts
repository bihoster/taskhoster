// A data do prazo vem como AAAA-MM-DD; converter com Date mudaria o dia por causa do fuso
export const day = (iso: string) => iso.split('-').reverse().join('/')

export const moment = (iso: string) =>
  new Date(iso).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })

export const initials = (name: string) => name.split(' ').map((p) => p[0]).slice(0, 2).join('')
