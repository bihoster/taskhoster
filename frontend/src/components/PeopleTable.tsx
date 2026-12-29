import type { User } from '../api.ts'
import Icon from './Icon.tsx'
import KebabMenu from './KebabMenu.tsx'
import UserAvatar from './UserAvatar.tsx'

export type RowAction = { label: string; icon: string; danger?: boolean; run: () => void }

type Props = {
  people: User[]; me: number
  /** Tipo e situacao da conta so aparecem para quem gerencia usuarios */
  details: boolean
  actions: (person: User) => RowAction[]
}

export default function PeopleTable({ people, me, details, actions }: Props) {
  return (
    <table className="table people-table">
      <thead><tr><th>Nome</th><th>E-mail</th>{details && <><th>Tipo</th><th>Situação</th></>}<th /></tr></thead>
      <tbody>
        {people.map((p) => {
          const options = actions(p)
          return (
            <tr key={p.id}>
              <td><div className="flex-row gap-sm"><UserAvatar name={p.name} pictureUrl={p.picture_url} />{p.name}{p.id === me && <span className="people-you">Você</span>}{p.via_groups?.map((g) => <span key={g} className="switch-badge" title="Participa por este grupo">Grupo {g}</span>)}</div></td>
              <td>{p.email}</td>
              {details && <>
                <td>{p.is_admin === undefined ? '' : p.is_admin ? 'Administrador' : 'Usuário'}</td>
                <td>{p.active === undefined ? '' : <span className="badge">{p.active ? 'Ativa' : 'Desativada'}</span>}</td>
              </>}
              <td className="row-actions">
                {options.length > 0 && (
                  <KebabMenu floating>
                    {(close) => (
                      <>
                        <div className="kebab-menu-head">
                          <strong>{p.name}</strong>
                          <span>{p.email}</span>
                        </div>
                        {options.map((o, i) => (
                          // As acoes que tiram acesso ficam separadas das outras por uma linha
                          <button key={o.label} type="button" className={`${o.danger ? 'danger' : ''}${o.danger && i > 0 && !options[i - 1].danger ? ' divided' : ''}`}
                            onClick={() => { close(); o.run() }}>
                            <Icon name={o.icon} size={18} />{o.label}
                          </button>
                        ))}
                      </>
                    )}
                  </KebabMenu>
                )}
              </td>
            </tr>
          )
        })}
      </tbody>
    </table>
  )
}
