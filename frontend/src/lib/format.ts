const number = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 })

/** 1234.567 → "1,234.57" */
export function formatNumber(n: number): string {
  return number.format(n)
}

/** "2026-12-05T12:00:00Z" → "2026-12-05 12:00:00". Headers and labels say UTC. */
export function formatUtc(iso: string): string {
  return iso.slice(0, 19).replace('T', ' ')
}
