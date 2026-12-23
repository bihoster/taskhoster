import { COLUMNS, type Task } from '../data.ts'

type Props = { tasks: Task[]; onOpen: (id: string) => void; onMove: (id: string, status: string) => void }

export default function Board({ tasks, onOpen, onMove }: Props) {
  return (
    <div className="board">
      {COLUMNS.map((column) => {
        const inColumn = tasks.filter((t) => t.status === column)
        return (
          <section
            key={column}
            className="column"
            aria-label={column}
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault()
              onMove(e.dataTransfer.getData('text/plain'), column)
            }}
          >
            <h2>{column} <span>{inColumn.length}</span></h2>
            {inColumn.map((t) => (
              <button
                key={t.id}
                className="card"
                draggable
                onDragStart={(e) => e.dataTransfer.setData('text/plain', t.id)}
                onClick={() => onOpen(t.id)}
              >
                <small>{t.id}</small>
                <strong>{t.title}</strong>
                <span className="meta">
                  <em className={`priority ${t.priority === 'Alta' ? 'high' : ''}`}>{t.priority}</em>
                  <span>{t.due}</span>
                  <span className="avatar" title={t.owner}>{t.owner.split(' ').map((p) => p[0]).join('')}</span>
                </span>
              </button>
            ))}
          </section>
        )
      })}
    </div>
  )
}
