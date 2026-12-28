import { useEffect, useState } from 'react'
import { api, type SprintReportRow } from '../api.ts'
import { keep } from '../hooks/useAutoRefresh.ts'
import { day } from '../format.ts'

const W = 560
const H = 220
const PAD = { left: 34, right: 10, top: 10, bottom: 22 }
const short = (iso: string) => day(iso).slice(0, 5)

/** Pontos que faltavam em cada dia contra o ritmo que terminaria tudo no prazo. */
function Burndown({ sprint }: { sprint: SprintReportRow }) {
  const { days, planned_points: total } = sprint
  const top = Math.max(1, total)
  const step = (W - PAD.left - PAD.right) / Math.max(1, days.length - 1)
  const x = (i: number) => PAD.left + i * step
  const y = (value: number) => PAD.top + (1 - value / top) * (H - PAD.top - PAD.bottom)
  const real = days.flatMap((d, i) => (d.left === null ? [] : [{ i, value: d.left }]))
  const end = real.at(-1)

  return (
    <>
      <svg className="burndown" viewBox={`0 0 ${W} ${H}`} role="img"
        aria-label={`Burndown de ${sprint.name}: ${end ? `faltam ${end.value} de ${total} pontos` : `${total} pontos, ainda não começou`}`}>
        {[...new Set([0, Math.round(top / 2), top])].map((value) => (
          <g key={value}>
            <line x1={PAD.left} x2={W - PAD.right} y1={y(value)} y2={y(value)} />
            <text x={PAD.left - 6} y={y(value) + 4} textAnchor="end">{value}</text>
          </g>
        ))}
        <text x={PAD.left} y={H - 6}>{short(days[0].day)}</text>
        <text x={W - PAD.right} y={H - 6} textAnchor="end">{short(days[days.length - 1].day)}</text>
        <polyline className="ideal" points={days.map((d, i) => `${x(i)},${y(d.ideal)}`).join(' ')} />
        <polyline className="left" points={real.map((p) => `${x(p.i)},${y(p.value)}`).join(' ')} />
        {end && <circle cx={x(end.i)} cy={y(end.value)} r={4.5} />}
        {days.map((d, i) => (
          <rect key={d.day} x={x(i) - step / 2} y={PAD.top} width={step} height={H - PAD.top - PAD.bottom}>
            <title>{`${day(d.day)}: ${d.left === null ? 'ainda sem dado' : `faltavam ${d.left}`} (ritmo: ${d.ideal})`}</title>
          </rect>
        ))}
      </svg>
      <p className="burndown-legend"><span>Faltando</span><span className="ideal">Ritmo para terminar no prazo</span></p>
    </>
  )
}

export default function SprintReport({ query, tick = 0 }: { query: string; tick?: number }) {
  const [rows, setRows] = useState<SprintReportRow[]>([])
  const [picked, setPicked] = useState<number>()

  useEffect(() => {
    let current = true
    api<SprintReportRow[]>(`/reports/sprints?${query}`)
      .then((found) => { if (current) setRows(keep(found)) })
      .catch(() => { if (current) setRows([]) })
    return () => { current = false }
  }, [query, tick])

  // Quem nao usa sprint nao ve o bloco
  if (!rows.length) return null
  const sprint = rows.find((r) => r.id === picked) ?? rows.find((r) => !r.closed) ?? rows[0]

  return (
    <div className="report-panels">
      <section className="audit-panel">
        <h3>Burndown: {sprint.name}</h3>
        <p className="audit-panel-hint">
          {sprint.project} · {sprint.done_points} de {sprint.planned_points} pontos entregues
          {sprint.unsized > 0 && ` · ${sprint.unsized} ${sprint.unsized === 1 ? 'tarefa sem pontos fica' : 'tarefas sem pontos ficam'} fora do gráfico`}
        </p>
        <Burndown sprint={sprint} />
      </section>
      <section className="audit-panel">
        <h3>Sprints</h3>
        <p className="audit-panel-hint">Pontos entregues do planejado. Clique para ver o gráfico.</p>
        <ul className="sprint-rows">
          {rows.map((r) => (
            <li key={r.id}>
              <button type="button" aria-pressed={r.id === sprint.id} onClick={() => setPicked(r.id)}>
                <span><strong>{r.name}</strong> <small>{r.project} · {r.closed ? `encerrado em ${short(r.closed)}` : 'em andamento'}</small></span>
                <b>{r.done_points}/{r.planned_points}</b>
                <span className="sprint-track"><span style={{ width: `${r.planned_points ? (r.done_points / r.planned_points) * 100 : 0}%` }} /></span>
              </button>
            </li>
          ))}
        </ul>
      </section>
    </div>
  )
}
