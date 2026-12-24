import type { ReactNode } from 'react'
import type { User } from '../api.ts'

// Negrito, italico, link e citacao de pessoa. So http e https viram link
function inline(text: string, members: User[]): ReactNode[] {
  const names = members.map((m) => m.name).sort((a, b) => b.length - a.length)
    .map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
  const mention = names.length ? `|@(?:${names.join('|')})` : ''
  const pattern = new RegExp(`(\\*\\*[^*]+\\*\\*|\\*[^*\\s](?:[^*]*[^*\\s])?\\*|https?://[^\\s<>"]*[^\\s<>".,;:!?)]${mention})`, 'i')
  return text.split(pattern).map((part, i) => {
    if (!(i % 2)) return part
    if (part.startsWith('**')) return <strong key={i}>{part.slice(2, -2)}</strong>
    if (part.startsWith('*')) return <em key={i}>{part.slice(1, -1)}</em>
    if (part.startsWith('@')) return <span key={i} className="mention">{part}</span>
    return <a key={i} href={part} target="_blank" rel="noreferrer noopener">{part}</a>
  })
}

/** Texto com formatacao simples. Nada vira HTML cru: cada pedaco e um elemento do React. */
export default function RichText({ text, members = [] }: { text: string; members?: User[] }) {
  const blocks: { list: 'ul' | 'ol' | null; lines: string[] }[] = []
  for (const line of text.split('\n')) {
    const list = line.startsWith('- ') ? 'ul' : /^\d+\. /.test(line) ? 'ol' : null
    const last = blocks.at(-1)
    const content = list ? line.replace(/^(-|\d+\.) /, '') : line
    if (last && last.list === list) last.lines.push(content)
    else blocks.push({ list, lines: [content] })
  }
  return (
    <div className="rich">
      {blocks.map(({ list: List, lines }, i) => (List
        ? <List key={i}>{lines.map((line, j) => <li key={j}>{inline(line, members)}</li>)}</List>
        : <p key={i}>{inline(lines.join('\n'), members)}</p>))}
    </div>
  )
}
