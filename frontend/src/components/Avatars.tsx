import UserAvatar from './UserAvatar.tsx'

/** Ate tres avatares; o resto vira um numero. */
export default function Avatars({ names, className }: { names: string[]; className?: string }) {
  return (
    <span className={className ? 'card-owner' : 'avatars'} title={names.join(', ')}>
      {names.slice(0, 3).map((name) => <UserAvatar key={name} name={name} className={className} />)}
      {names.length > 3 && <small>+{names.length - 3}</small>}
    </span>
  )
}
