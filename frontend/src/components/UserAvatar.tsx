import { useContext, useState } from 'react'
import { initials } from '../format.ts'
import { Pictures } from '../pictures.ts'

type Props = { name?: string; pictureUrl?: string | null; large?: boolean; className?: string }

/** Foto da pessoa (guardada no BIHoster) ou, sem foto, as iniciais do nome. */
export default function UserAvatar({ name = '?', pictureUrl, large = false, className }: Props) {
  const known = useContext(Pictures)[name]
  const picture = pictureUrl || known
  const [failed, setFailed] = useState<string>()
  const classes = [className ?? 'user-avatar', large && 'user-avatar-large'].filter(Boolean).join(' ')

  if (picture && picture !== failed) {
    return <img src={picture} alt="" referrerPolicy="no-referrer" className={`${classes} user-avatar-img`} onError={() => setFailed(picture)} />
  }
  return <div className={classes}>{initials(name)}</div>
}
