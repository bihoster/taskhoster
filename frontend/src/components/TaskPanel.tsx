import { useEffect, useRef, useState } from 'react'
import type { Act, Attachment, CheckItem, Column, Comment, Entry, Label, Lane, Task, TaskChange, User } from '../api.ts'
import Attachments from './Attachments.tsx'
import Checklist from './Checklist.tsx'
import Comments from './Comments.tsx'
import Icon from './Icon.tsx'
import Labels from './Labels.tsx'
import Relations from './Relations.tsx'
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
  tasks: Task[]
  canCreate: boolean
  onOpen: (id: number) => void
}

export default function TaskPanel({ canEdit, canComment, canAttach, canManage, fresh, task, columns, lanes, members, history, files, filesUrl, onClose, onChange, onUpload, comments, onComment, labels, projectId, checklist, act, onCopy, tasks, canCreate, onOpen }: Props) {
  const pressed = useRef(false)
  const [labeling, setLabeling] = useState(false)
  const [describing, setDescribing] = useState(false)
  const [dropping, setDropping] = useState(false)
  const attachable = canAttach && !task.archived

  // Colar uma imagem anexa; colar texto continua como sempre
  useEffect(() => {
    function paste(event: ClipboardEvent) {
      const pasted = [...(event.clipboardData?.files ?? [])]
      if (!attachable || !pasted.length) return
      event.preventDefault()
      // Toda imagem colada chega como image.png; a hora no nome distingue uma da outra
      const stamp = new Date().toISOString().slice(0, 19).replace(/[-:T]/g, '')
      pasted.forEach((file, i) => onUpload(file.name === 'image.png' ? new File([file], `colado-${stamp}-${i + 1}.png`, { type: file.type }) : file))
    }
    document.addEventListener('paste', paste)
    return () => document.removeEventListener('paste', paste)
  })

  // Fechar tira o foco antes, para o que estava sendo digitado ser gravado
  function close() {
    (document.activeElement as HTMLElement | null)?.blur()
    onClose()
  }

  // Esc fecha a janela, mas so quando nao ha menu, busca ou outra janela aberta por cima
  useEffect(() => {
    function keys(event: KeyboardEvent) {
      if (event.key === 'Escape' && !document.querySelector('.chip-pop, .mention-options, .viewer, .label-picker, .modal-overlay, .topbar-menu-dropdown')) close()
    }
    document.addEventListener('keydown', keys, true)
    return () => document.removeEventListener('keydown', keys, true)
  })

  return (
    <div className="task-overlay" onMouseDown={(e) => { pressed.current = e.target === e.currentTarget }}
      onClick={(e) => pressed.current && e.target === e.currentTarget && close()}>
      <div className={dropping ? 'task-window panel dropping' : 'task-window panel'} role="dialog" aria-modal="true" aria-label={`Tarefa TH-${task.id}`}
        onDragOver={(e) => {
          if (!e.dataTransfer.types.includes('Files')) return
          // Sem isto o navegador abriria o arquivo no lugar do app
          e.preventDefault()
          if (attachable) setDropping(true)
        }}
        onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setDropping(false) }}
        onDrop={(e) => {
          if (!e.dataTransfer.files.length) return
          e.preventDefault()
          setDropping(false)
          if (attachable) [...e.dataTransfer.files].forEach(onUpload)
        }}>
        {dropping && <div className="drop-hint"><Icon name="upload_file" size={28} />Solte para anexar</div>}
        <header>
          <small>
            {task.parent_id && <button type="button" className="link-button parent-link" onClick={() => onOpen(task.parent_id!)}>TH-{task.parent_id} /</button>}
            TH-{task.id} em {columns.find((c) => c.id === task.column_id)?.name}
          </small>
          <div className="panel-tools">
            {onCopy && <button type="button" className="btn btn-ghost btn-sm" onClick={onCopy}><Icon name="content_copy" size={16} />Duplicar</button>}
            {canEdit && !task.archived && (
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => onChange({ archived: true })}><Icon name="inventory_2" size={16} />Arquivar</button>
            )}
            <button type="button" className="btn btn-ghost" onClick={close} title="Fechar" aria-label="Fechar"><Icon name="close" /></button>
          </div>
        </header>
        {task.archived && (
          <div className="panel-archived" role="status">
            <Icon name="inventory_2" size={18} />Esta tarefa está arquivada.
            {canEdit && <button type="button" className="btn btn-secondary btn-sm" onClick={() => onChange({ archived: false })}>Restaurar</button>}
          </div>
        )}
        <div className="task-columns">
          <div className="task-main">
            <fieldset className="plain" disabled={!canEdit}>
              <div className="task-title">
                <button type="button" className={task.done ? 'task-done on' : 'task-done'} aria-pressed={!!task.done}
                  aria-label={task.done ? 'Reabrir tarefa' : 'Marcar como concluída'} title={task.done ? 'Reabrir' : 'Concluir'}
                  onClick={() => onChange({ done: !task.done })}>
                  <Icon name={task.done ? 'check_circle' : 'radio_button_unchecked'} size={24} />
                </button>
                {/* Titulo selecionado so enquanto a tarefa nao ganhou nome */}
                <input className="input title" aria-label="Título" key={`t${task.title}`} defaultValue={task.title} maxLength={200}
                  autoFocus={fresh && task.title === 'Nova tarefa'} onFocus={(e) => e.target.value === 'Nova tarefa' && e.target.select()}
                  onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
                  onBlur={(e) => {
                    const title = e.target.value.trim()
                    if (title && title !== task.title) onChange({ title })
                    else e.target.value = task.title
                  }} />
              </div>
              <TaskProps task={task} columns={columns} lanes={lanes} members={members} onChange={onChange} canEdit={canEdit} labels={labels} labeling={labeling} onLabeling={setLabeling}
                createdBy={history.find((h) => h.what.startsWith('criou a tarefa'))?.who} />
            </fieldset>
            <Labels task={task} labels={labels} projectId={projectId} canManage={canManage} act={act} picking={labeling} onPicking={setLabeling} />
            {task.description || describing ? (
              <fieldset className="plain" disabled={!canEdit}>
                <h3><Icon name="subject" size={18} />Descrição</h3>
                <textarea className="input" aria-label="Descrição" rows={4} maxLength={10000} placeholder="Adicione uma descrição"
                  autoFocus={describing && !task.description} key={`d${task.description}`} defaultValue={task.description}
                  onBlur={(e) => {
                    if (e.target.value !== task.description) onChange({ description: e.target.value })
                    else if (!e.target.value) setDescribing(false)
                  }} />
              </fieldset>
            ) : canEdit && (
              <button type="button" className="add add-section" onClick={() => setDescribing(true)}><Icon name="subject" size={18} />Adicionar descrição</button>
            )}
            <Relations task={task} tasks={tasks} columns={columns} canEdit={canEdit} canCreate={canCreate} act={act} onOpen={onOpen} />
            <Checklist taskId={task.id} items={checklist} canEdit={canEdit} act={act} />
            <section>
              <h3><Icon name="attach_file" size={18} />Anexos</h3>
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
                <p className="hint">Arraste para cá ou cole com Ctrl+V. Até 10 MB. Um anexo enviado não pode ser removido.</p>
              </>)}
            </section>
          </div>
          <div className="task-side">
            <Comments comments={comments} history={history} members={members} onSend={onComment} canSend={canComment} />
          </div>
        </div>
      </div>
    </div>
  )
}
