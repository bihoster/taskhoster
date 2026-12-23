import { initials } from '../format.ts'

export default function UserAvatar({ name, large = false }: { name: string; large?: boolean }) {
  return <div className={large ? 'user-avatar user-avatar-large' : 'user-avatar'}>{initials(name)}</div>
}
