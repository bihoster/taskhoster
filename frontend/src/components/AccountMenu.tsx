import type { User } from '../api.ts'
import { useDropdownMenu } from '../hooks/useDropdownMenu.ts'
import Icon from './Icon.tsx'
import UserAvatar from './UserAvatar.tsx'

type Props = {
  user: User; onAccount: () => void; onLogout: () => void
  /** So vem para quem pode gerenciar usuarios ou permissoes */
  onUsers?: () => void
}

export default function AccountMenu({ user, onAccount, onUsers, onLogout }: Props) {
  const { open, setOpen, containerRef, triggerRef } = useDropdownMenu()
  return (
    <div ref={containerRef} className="topbar-menu">
      <button ref={triggerRef} className="btn btn-ghost account-menu-trigger" onClick={() => setOpen((v) => !v)}
        title="Menu da conta" aria-label="Menu da conta" aria-haspopup="true" aria-expanded={open}>
        <UserAvatar name={user.name} pictureUrl={user.picture_url} />
      </button>
      {open && (
        <div className="topbar-menu-dropdown account-menu-dropdown">
          <div className="account-menu-header">
            <UserAvatar name={user.name} pictureUrl={user.picture_url} />
            <div style={{ minWidth: 0 }}>
              <div className="user-name" style={{ maxWidth: 200 }}>{user.name}</div>
              <div className="account-menu-email">{user.email}</div>
            </div>
          </div>
          <div className="topbar-menu-divider" />
          <button className="topbar-menu-item" onClick={() => { setOpen(false); onAccount() }}>
            <Icon name="manage_accounts" size={18} />Minha conta
          </button>
          {onUsers && (
            <button className="topbar-menu-item" onClick={() => { setOpen(false); onUsers() }}>
              <Icon name="group" size={18} />Gerenciar usuários
            </button>
          )}
          <button className="topbar-menu-item" onClick={() => { setOpen(false); onLogout() }}>
            <Icon name="logout" size={18} />Sair
          </button>
        </div>
      )}
    </div>
  )
}
