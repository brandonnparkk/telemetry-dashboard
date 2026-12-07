import { useState, type SubmitEvent } from 'react'
import { HEALTH_VALUES, type Health } from '../api/types'
import type { Filters } from '../hooks/useTelemetry'

type FilterBarProps = {
  onApply: (filters: Filters) => void,
}

// R18: satellite ID (exact match) and status.
export function FilterBar({ onApply }: FilterBarProps) {
  const [satelliteId, setSatelliteId] = useState('')
  const [status, setStatus] = useState<Health | ''>('')

  function apply(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault()
    onApply({
      satelliteId: satelliteId.trim() || undefined,
      status: status || undefined,
    })
  }

  function clear() {
    setSatelliteId('')
    setStatus('')
    // reset all the filters
    onApply({})
  }

  return (
    <form
      onSubmit={apply}
      aria-label="Filters"
      className="flex flex-col gap-3 sm:flex-row sm:items-end"
    >
      <label className="flex flex-col gap-1 text-sm">
        Satellite ID
        <input
          name="satelliteId"
          value={satelliteId}
          onChange={(e) => setSatelliteId(e.target.value)}
          placeholder="SAT-001"
          className="rounded-md border border-slate-300 px-3 py-2"
        />
      </label>
      <label className="flex flex-col gap-1 text-sm">
        Status
        {/* appearance-none hides the browser's arrow, which ignores padding and sits against the edge; we draw our own */}
        <span className="relative block">
          <select
            name="status"
            value={status}
            onChange={(e) => setStatus(e.target.value as Health | '')}
            className="w-full appearance-none rounded-md border border-slate-300 bg-white py-2 pr-9 pl-3"
          >
            <option value="">Any</option>
            {HEALTH_VALUES.map((h) => (
              <option key={h} value={h}>{h}</option>
            ))}
          </select>
          <svg
            aria-hidden="true"
            viewBox="0 0 16 16"
            className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 text-slate-500"
          >
            <path d="M4 6l4 4 4-4" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </span>
      </label>
      <div className="flex gap-2">
        <button
          type="submit"
          className="rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white"
        >Apply</button>
        <button
          type="button"
          onClick={clear}
          className="rounded-md border border-slate-300 px-4 py-2 text-sm"
        >Clear</button>
      </div>
    </form>
  )
}
