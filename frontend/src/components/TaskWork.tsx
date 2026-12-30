import type { Act, Task } from '../api.ts'
import Icon from './Icon.tsx'

type Props = { task: Task; me: number; act: Act; compact?: boolean }

/** Assumir, pausar ou retomar e liberar. Cada um mexe só no próprio tempo. */
export default function TaskWork({ task, me, act, compact }: Props) {
  const mine = task.assignee_ids.includes(me)
  const paused = !!task.paused_ids?.includes(me)
  const button = (icon: string, label: string, path: string) => (
    <button type="button" className={compact ? 'btn btn-ghost btn-sm' : 'btn btn-secondary btn-sm'} title={label}
      aria-label={compact ? `${label} TH-${task.id}` : undefined} onClick={() => void act(`/tasks/${task.id}/${path}`, 'POST')}>
      <Icon name={icon} size={16} />{!compact && label}
    </button>
  )
  return (
    <span className={compact ? 'work-icons' : 'task-work'}>
      {!mine && button('front_hand', 'Assumir', 'assume')}
      {mine && (paused ? button('play_circle', 'Retomar', 'resume') : button('pause_circle', 'Pausar', 'pause'))}
      {mine && button('logout', 'Liberar', 'release')}
    </span>
  )
}
