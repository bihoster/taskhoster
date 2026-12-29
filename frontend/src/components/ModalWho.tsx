import Icon from './Icon.tsx'
import UserAvatar from './UserAvatar.tsx'

/** De quem é a janela: pessoa (com foto) ou grupo */
export default function ModalWho({ name, detail, group, picture }: { name: string; detail?: string; group?: boolean; picture?: string | null }) {
  return (
    <div className="modal-who">
      {group ? <span className="modal-who-group"><Icon name="group" size={22} /></span> : <UserAvatar name={name} pictureUrl={picture} />}
      <div>
        <strong>{name}</strong>
        {detail && <span className="muted">{detail}</span>}
      </div>
    </div>
  )
}
