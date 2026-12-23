import { useState } from 'react'
import type { Act, Attachment, CheckItem, Column, Comment, Entry, Label, Lane, Task, TaskChange, User } from '../api.ts'
import { moment } from '../format.ts'
import Attachments from './Attachments.tsx'
import Checklist from './Checklist.tsx'
import Comments from './Comments.tsx'
import Icon from './Icon.tsx'
import Labels from './Labels.tsx'
import TaskProps from './TaskProps.tsx'

type Props = {
  canEdit: boolean
  canComment: boolean
  canAttach: boolean
  canManage: boolean
  // Acabou de ser criada: o titulo vem selecionado para escrever por cima
  fresh: boolean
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
  labels: Label[]
  projectId: number
  checklist: CheckItem[]
  act: Act
  onCopy?: () => void
}

type Tab = 'details' | 'comments' | 'files' | 'history'

export default function TaskPanel({ canEdit, canComment, canAttach, canManage, fresh, task, columns, lanes, members, history, files, filesUrl, onClose, onChange, onUpload, comments, onComment, labels, projectId, checklist, act, onCopy }: Props) {
  const [tab, setTab] = useState<Tab>('details')
  const tabs: [Tab, string, string, number?][] = [
    ['details', 'Detalhes', 'subject'],
    ['comments', 'Comentários', 'chat_bubble', comments.length],
    ['files', 'Anexos', 'attach_file', files.length],
    ['history', 'Histórico', 'history'],
  ]
  return (
    <aside className="panel" aria-label={`Tarefa TH-${task.id}`}>
      <header>
        <small>TH-{task.id}</small>
        <div className="panel-tools">
          {onCopy && <button type="button" className="btn btn-ghost btn-sm" onClick={onCopy}><Icon name="content_copy" size={16} />Copiar</button>}
          {canEdit && !task.archived && (
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => onChange({ archived: true })}><Icon name="inventory_2" size={16} />Arquivar</button>
          )}
          <button type="button" className="btn btn-ghost" onClick={onClose} title="Fechar" aria-label="Fechar"><Icon name="close" /></button>
        </div>
      </header>
      {task.cover && <div className="panel-cover" style={{ background: task.cover }} />}
      {task.archived && (
        <div className="panel-archived" role="status">
          <Icon name="inventory_2" size={18} />Esta tarefa está arquivada.
          {canEdit && <button type="button" className="btn btn-secondary btn-sm" onClick={() => onChange({ archived: false })}>Restaurar</button>}
        </div>
      )}
      <fieldset className="plain" disabled={!canEdit}>
        <input className="input title" aria-label="Título" key={`t${task.title}`} defaultValue={task.title} maxLength={200}
          // So enquanto a tarefa ainda nao ganhou nome
          autoFocus={fresh && task.title === 'Nova tarefa'} onFocus={(e) => e.target.value === 'Nova tarefa' && e.target.select()}
          onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
          onBlur={(e) => {
            const title = e.target.value.trim()
            if (title && title !== task.title) onChange({ title })
            else e.target.value = task.title
          }} />
        <TaskProps task={task} columns={columns} lanes={lanes} members={members} onChange={onChange} />
      </fieldset>
      <div className="settings-tabs panel-tabs" role="tablist">
        {tabs.map(([id, label, icon, count]) => (
          <button key={id} type="button" role="tab" aria-selected={tab === id} className={tab === id ? 'settings-tab settings-tab-active' : 'settings-tab'}
            onClick={() => setTab(id)}>
            <Icon name={icon} size={16} />{label}{!!count && <span className="tab-count">{count}</span>}
          </button>
        ))}
      </div>
      {/* As abas ficam montadas para um comentario pela metade nao se perder */}
      <div role="tabpanel" hidden={tab !== 'details'}>
        <Labels task={task} labels={labels} projectId={projectId} canEdit={canEdit} canManage={canManage} act={act} />
        <fieldset className="plain" disabled={!canEdit}>
          <h3>Descrição</h3>
          <textarea className="input" aria-label="Descrição" rows={5} maxLength={10000} placeholder="Descrição"
            key={`d${task.description}`} defaultValue={task.description}
            onBlur={(e) => e.target.value !== task.description && onChange({ description: e.target.value })} />
        </fieldset>
        <Checklist taskId={task.id} items={checklist} canEdit={canEdit} act={act} />
      </div>
      <div role="tabpanel" hidden={tab !== 'comments'}>
        {comments.length === 0 && <p className="muted">Nenhum comentário ainda.</p>}
        <Comments comments={comments} members={members} onSend={onComment} canSend={canComment} />
      </div>
      <div role="tabpanel" hidden={tab !== 'files'}>
        {files.length === 0 && <p className="muted">Nenhum anexo ainda.</p>}
        <Attachments files={files} url={filesUrl} />
        {canAttach && (<>
          <label className="btn btn-secondary btn-sm attach">
            <Icon name="upload" size={16} />Anexar arquivo
            <input type="file" className="visually-hidden" aria-label="Anexar arquivo"
              onChange={(e) => {
                const file = e.target.files?.[0]
                if (file) onUpload(file)
                e.target.value = ''
              }} />
          </label>
          <p className="hint">Até 10 MB. Um anexo enviado não pode ser removido.</p>
        </>)}
      </div>
      <div role="tabpanel" hidden={tab !== 'history'}>
        <ul className="history">
          {history.map((h, i) => (
            <li key={i}>
              <strong>{h.who}</strong> {h.what}
              <small>{moment(h.at)}</small>
            </li>
          ))}
        </ul>
      </div>
    </aside>
  )
}
