import type { Health } from '../api/types'
import { HEALTH_STYLE } from './health'

type StatusBadgeProps = {
  status: Health
}

export function StatusBadge({ status }: StatusBadgeProps) {
  const { icon, className } = HEALTH_STYLE[status]
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset ${className}`}
    >
      <span aria-hidden="true">{icon}</span>
      {status}
    </span>
  )
}
