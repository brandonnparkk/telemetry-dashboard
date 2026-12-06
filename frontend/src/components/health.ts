import type { Health } from '../api/types'

// Color, icon AND text together, so color is never the only signal (R16, R17).
// Full class strings, so Tailwind's scanner finds them.
export const HEALTH_STYLE: Record<Health, { icon: string; className: string }> = {
  healthy: { icon: '✓', className: 'bg-green-100 text-green-800 ring-green-600/30' },
  warning: { icon: '▲', className: 'bg-amber-100 text-amber-900 ring-amber-600/40' },
  critical: { icon: '✕', className: 'bg-red-100 text-red-800 ring-red-600/40' },
}
