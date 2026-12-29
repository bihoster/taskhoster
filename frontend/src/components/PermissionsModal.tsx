import { useEffect, useState } from 'react'
import { can } from '../access.ts'
import { api, type Access, type Grants, type PermissionItem, type Workspace } from '../api.ts'
import { useToast } from '../toast.ts'
import Icon from './Icon.tsx'
import Modal from './Modal.tsx'
import ModalWho from './ModalWho.tsx'

type Props = {
  kind: 'user' | 'group'; id: number; name: string; detail?: string
  /** Com área, cuida só das permissões dela; sem área, das gerais do sistema */
  area?: Workspace
  /** O grupo de todos os usuários sempre mostra o padrão das áreas */
  isDefault?: boolean
  access: Access; onClose: () => void; onSaved: () => void
}
type Catalog = { items: PermissionItem[] }
type Section = { title: string; has: (item: PermissionItem) => boolean }

const AREA_SECTIONS: Section[] = [
  { title: 'Tarefas e quadros', has: (i) => i.scope === 'area' && /^(tarefa|projeto|quadro)\./.test(i.key) },
  { title: 'Área de trabalho', has: (i) => i.scope === 'area' && !/^(tarefa|projeto|quadro)\./.test(i.key) },
]
const SYSTEM_SECTION: Section = { title: 'Sistema', has: (i) => i.scope === 'system' }
const DEFAULT_SECTION: Section = { title: 'Padrão em todas as áreas', has: (i) => i.scope === 'area' }

export default function PermissionsModal({ kind, id, name, detail, area: workspace, isDefault, access, onClose, onSaved }: Props) {
  const toast = useToast()
  const [catalog, setCatalog] = useState<Catalog>()
  const [grants, setGrants] = useState<Grants>()
  const area = workspace?.id ?? null
  const [chosen, setChosen] = useState<string[]>([])
  const [error, setError] = useState('')
  // Dentro da área o pedido leva o alcance, para quem administra só ela
  const path = `/permissions/${kind}/${id}`
  const scoped = workspace ? `${path}?workspace_id=${workspace.id}` : path
  const fail = (e: Error) => setError(e.message)

  useEffect(() => {
    api<Catalog>('/permissions/catalog').then(setCatalog).catch(fail)
    api<Grants>(scoped).then(setGrants).catch(fail)
  }, [])
  useEffect(() => {
    if (grants) setChosen(grants.direct.filter((g) => g.workspace_id === area).map((g) => g.key))
  }, [grants, area])

  async function save() {
    setError('')
    try {
      await api(path, 'PUT', { workspace_id: area, keys: chosen })
      setGrants(await api<Grants>(scoped))
      toast('Permissões salvas.')
      onSaved()
    } catch (e) {
      fail(e as Error)
    }
  }

  const items = catalog?.items ?? []
  // De onde mais a permissao vem: grupo, ou o sistema todo quando se olha uma area
  function source(key: string) {
    const group = grants?.inherited.find((g) => g.key === key && (g.workspace_id === area || g.workspace_id === null))
    if (group) return `Grupo ${group.group}`
    if (area !== null && grants?.direct.some((g) => g.key === key && g.workspace_id === null)) return 'No sistema todo'
  }

  const saved = grants?.direct.filter((g) => g.workspace_id === area).map((g) => g.key) ?? []
  // Permissão de área que vale em todas só aparece na tela geral para quem já tem alguma, para dar para tirar
  const hasDefaults = isDefault || !!grants?.direct.some((g) => g.workspace_id === null && items.some((i) => i.key === g.key && i.scope === 'area'))
  const sections = (workspace ? AREA_SECTIONS : hasDefaults ? [SYSTEM_SECTION, DEFAULT_SECTION] : [SYSTEM_SECTION])
    .filter((section) => items.some(section.has))

  const changes = chosen.filter((k) => !saved.includes(k)).length + saved.filter((k) => !chosen.includes(k)).length

  return (
    <Modal title={workspace ? 'Permissões na área' : 'Permissões gerais'} onClose={onClose}>
      <ModalWho name={name} detail={detail} group={kind === 'group'} />
      <p className="muted modal-count">
        {workspace ? `Valem só na área ${workspace.name}, em todos os projetos dela.` : 'Valem no sistema todo. As de cada área ficam em Membros.'}
      </p>
      {sections.map((section, index) => {
        const list = items.filter(section.has)
        return (
          // Comeca com o primeiro topico aberto; os outros abrem no clique
          <details key={section.title} className="permission-section" open={index === 0}>
            <summary>
              <Icon name="expand_more" size={20} />
              <span>{section.title}</span>
              <small>{list.filter((i) => chosen.includes(i.key) || source(i.key)).length} de {list.length}</small>
            </summary>
            <ul className="switch-list">
              {list.map((item) => {
                const from = source(item.key)
                // O que vem de outro lugar ja vale: aparece ligado e travado, a nao ser que tambem tenha sido dado aqui
                const inherited = !!from && !chosen.includes(item.key)
                return (
                  <li key={item.key}>
                    <label className="switch-row">
                      <span className="switch-text">
                        <strong>{item.label}</strong>
                        <small>{item.description}</small>
                        {from && <em className="switch-badge">{from}</em>}
                      </span>
                      <input type="checkbox" role="switch" className="switch" aria-label={item.label} checked={inherited || chosen.includes(item.key)}
                        disabled={inherited || !can(access, item.key, area ?? undefined)}
                        onChange={(e) => setChosen((c) => (e.target.checked ? [...c, item.key] : c.filter((k) => k !== item.key)))} />
                    </label>
                  </li>
                )
              })}
            </ul>
          </details>
        )
      })}
      {error && <p className="auth-error" role="alert">{error}</p>}
      <div className="modal-foot">
        <span className="muted">{changes === 0 ? 'Nada alterado' : changes === 1 ? '1 alteração por salvar' : `${changes} alterações por salvar`}</span>
        <button type="button" className="btn btn-ghost" onClick={onClose}>Fechar</button>
        <button type="button" className="btn btn-primary" disabled={!grants || changes === 0} onClick={save}>Salvar</button>
      </div>
    </Modal>
  )
}
