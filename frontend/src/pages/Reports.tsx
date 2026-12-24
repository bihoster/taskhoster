import { useEffect, useState } from 'react'
import { api, type Report, type Workspace } from '../api.ts'
import PageTitle from '../components/PageTitle.tsx'
import { day } from '../format.ts'

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`

/** Tres perguntas de quem lidera: o que saiu, o que atrasou e quem esta carregado. */
export default function Reports({ areas }: { areas: Workspace[] }) {
  const [area, setArea] = useState('')
  const [report, setReport] = useState<Report>()
  const [error, setError] = useState('')

  useEffect(() => {
    // A resposta de uma area que ja nao esta escolhida e descartada
    let current = true
    api<Report>(area ? `/reports?workspace_id=${area}` : '/reports')
      .then((found) => { if (current) { setReport(found); setError('') } })
      .catch((e: Error) => { if (current) setError(e.message) })
    return () => { current = false }
  }, [area])

  const top = Math.max(1, ...(report?.weeks.map((w) => w.done) ?? []))
  const busiest = Math.max(1, ...(report?.people.map((p) => p.open) ?? []))

  return (
    <>
      <PageTitle icon="bar_chart" subtitle="Entregas, atrasos e carga das áreas de que você participa.">Relatórios</PageTitle>
      <label className="report-filter">Área de trabalho
        <select className="input" value={area} onChange={(e) => setArea(e.target.value)}>
          <option value="">Todas</option>
          {areas.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
        </select>
      </label>
      {error && <p className="auth-error" role="alert">{error}</p>}
      {report && (
        <>
          <dl className="report-tiles">
            <div><dt>Entregues nos últimos 7 dias</dt><dd>{report.delivered}</dd></div>
            <div><dt>Abertas</dt><dd>{report.open}</dd></div>
            <div><dt>Atrasadas</dt><dd className={report.late ? 'late' : undefined}>{report.late}</dd></div>
          </dl>
          <section className="report-card">
            <h2>Entregas por semana</h2>
            <ol className="report-weeks">
              {report.weeks.map((w) => (
                <li key={w.start} title={`Semana de ${day(w.start)}: ${plural(w.done, 'entrega', 'entregas')}`}>
                  <span className="report-value">{w.done}</span>
                  <span className="report-column" style={{ height: `${(w.done / top) * 100}px` }} />
                  <small>{day(w.start).slice(0, 5)}</small>
                </li>
              ))}
            </ol>
          </section>
          <section className="report-card">
            <h2>Carga por pessoa</h2>
            {report.people.length === 0 ? <p className="muted">Nenhuma tarefa aberta.</p> : (
              <>
                <p className="report-legend"><span className="on-time" />No prazo ou sem prazo<span className="late" />Atrasadas</p>
                <ul className="report-people">
                  {report.people.map((p) => (
                    <li key={p.name} title={`${p.name}: ${plural(p.open, 'aberta', 'abertas')}, ${plural(p.late, 'atrasada', 'atrasadas')}`}>
                      <span>{p.name}</span>
                      <span className="report-track">
                        {p.open > p.late && <span className="on-time" style={{ width: `${((p.open - p.late) / busiest) * 100}%` }} />}
                        {p.late > 0 && <span className="late" style={{ width: `${(p.late / busiest) * 100}%` }} />}
                      </span>
                      <span className="report-numbers">{plural(p.open, 'aberta', 'abertas')}{p.late > 0 && <em> · {plural(p.late, 'atrasada', 'atrasadas')}</em>}</span>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </section>
        </>
      )}
    </>
  )
}
