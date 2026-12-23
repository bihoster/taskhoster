import type { Attachment, Column, Comment, Entry, Lane, Priority, Task, TaskChange, User } from '../api.ts'
import { moment } from '../format.ts'
import Comments from './Comments.tsx'
import Icon from './Icon.tsx'

type Props = {
  canEdit: boolean
  canComment: boolean
  canAttach: boolean
  task: Task
  columns: Column[]
  lanes: Lane[]
  members: User[]
  history: Entry[]
  files: Attachment[]
  // Endereco da lista de anexos, para os links de baixar
  filesUrl: string
  onUpload: (file: File) => void
  comments: Comment[]
  onComment: (body: string) => Promise<boolean>
  onClose: () => void
  onChange: (change: TaskChange) => void
}

export default function TaskPanel({ canEdit, canComment, canAttach, task, columns, lanes, members, history, files, filesUrl, onClose, onChange, onUpload, comments, onComment }: Props) {
  const gone = task.assignee_id !== null && !members.some((m) => m.id === task.assignee_id)
  return (
    <aside className="panel" aria-label={`Tarefa TH-${task.id}`}>
      <header>
        <small>TH-{task.id}</small>
        <button className="btn btn-ghost" onClick={onClose} title="Fechar" aria-label="Fechar"><Icon name="close" /></button>
      </header>
      <fieldset className="plain" disabled={!canEdit}>
      <input className="input title" aria-label="Título" key={`t${task.id}${task.title}`} defaultValue={task.title} maxLength={200}
        onBlur={(e) => {
          const title = e.target.value.trim()
          if (title && title !== task.title) onChange({ title })
          else e.target.value = task.title
        }} />
      <textarea className="input" aria-label="Descrição" rows={5} maxLength={10000} placeholder="Descrição"
        key={`d${task.id}${task.description}`} defaultValue={task.description}
        onBlur={(e) => e.target.value !== task.description && onChange({ description: e.target.value })} />
      <dl>
        <dt>Situação</dt>
        <dd>
          <select className="input" aria-label="Situação" value={task.column_id} onChange={(e) => onChange({ column_id: Number(e.target.value) })}>
            {columns.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </dd>
        {lanes.length > 0 && (<>
        <dt>Raia</dt>
        <dd>
          <select className="input" aria-label="Raia" value={task.lane_id ?? ''}
            onChange={(e) => onChange({ lane_id: e.target.value ? Number(e.target.value) : null })}>
            <option value="">Sem raia</option>
            {lanes.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
          </select>
        </dd>
        </>)}
        <dt>Responsável</dt>
        <dd>
          <select className="input" aria-label="Responsável" value={task.assignee_id ?? ''}
            onChange={(e) => onChange({ assignee_id: e.target.value ? Number(e.target.value) : null })}>
            <option value="">Ninguém</option>
            {gone && <option value={task.assignee_id!}>Fora da área</option>}
            {members.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
          </select>
        </dd>
        <dt>Prazo</dt>
        <dd>
          <input className="input" type="date" aria-label="Prazo" key={`p${task.id}${task.due}`} defaultValue={task.due ?? ''}
            onBlur={(e) => e.target.value !== (task.due ?? '') && onChange({ due: e.target.value || null })} />
        </dd>
        <dt>Prioridade</dt>
        <dd>
          <select className="input" aria-label="Prioridade" value={task.priority} onChange={(e) => onChange({ priority: e.target.value as Priority })}>
            {['Alta', 'Média', 'Baixa'].map((p) => <option key={p}>{p}</option>)}
          </select>
        </dd>
      </dl>
      </fieldset>
      <Comments comments={comments} members={members} onSend={onComment} canSend={canComment} />
      <h3>Anexos</h3>
      <ul className="files">
        {files.map((f) => (
          <li key={f.id}>
            <a href={`${filesUrl}/${f.id}`} download>{f.name}</a>
            <small>{Math.max(1, Math.round(f.size / 1024))} KB</small>
          </li>
        ))}
      </ul>
      {canAttach && (<>
      <input type="file" aria-label="Anexar arquivo"
        onChange={(e) => {
          const file = e.target.files?.[0]
          if (file) onUpload(file)
          e.target.value = ''
        }} />
      <p className="hint">Até 10 MB. Um anexo enviado não pode ser removido.</p>
      </>)}
      <h3>Histórico</h3>
      <ul className="history">
        {history.map((h, i) => (
          <li key={i}>
            <strong>{h.who}</strong> {h.what}
            <small>{moment(h.at)}</small>
          </li>
        ))}
      </ul>
    </aside>
  )
}
