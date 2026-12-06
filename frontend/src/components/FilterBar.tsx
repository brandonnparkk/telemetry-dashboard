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
          value={satelliteId}
          onChange={(e) => setSatelliteId(e.target.value)}
          placeholder="SAT-001"
          className="rounded-md border border-slate-300 px-3 py-2"
        />
      </label>
      <label className="flex flex-col gap-1 text-sm">
        Status
        <select
          value={status}
          onChange={(e) => setStatus(e.target.value as Health | '')}
          className="rounded-md border border-slate-300 px-3 py-2"
        >
          <option value="">Any</option>
          {HEALTH_VALUES.map((h) => (
            <option key={h} value={h}>{h}</option>
          ))}
        </select>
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
