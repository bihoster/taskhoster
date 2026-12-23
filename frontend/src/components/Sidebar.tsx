import { PROJECTS } from '../data.ts'

export default function Sidebar() {
  return (
    <aside className="sidebar">
      <p className="brand">taskhoster</p>
      <p className="section">Menu</p>
      <span className="item active">Quadro</span>
      <span className="item soon">Minhas tarefas</span>
      <span className="item soon">Auditoria</span>
      <p className="section">Projetos</p>
      {PROJECTS.map((name, i) => (
        <span key={name} className={i === 0 ? 'item active' : 'item soon'}>{name}</span>
      ))}
      <p className="note">Protótipo: dados fictícios, nada é salvo. Itens apagados ainda não abrem.</p>
    </aside>
  )
}
