import { useState } from 'react'
import { ErrorBanner } from './components/ErrorBanner'
import { LoadingText } from './components/LoadingText'
import { Pagination } from './components/Pagination'
import { TelemetryTable } from './components/TelemetryTable'
import { FilterBar } from './components/FilterBar'
import { AddReadingForm } from './components/AddReadingForm'
import { useTelemetry } from './hooks/useTelemetry'

export default function App() {
  const { state, setFilters, toggleSort, setOffset, reload, remove } = useTelemetry()
  const { query, items, total, phase, error } = state
  const filtered = Boolean(query.satelliteId || query.status)
  const [showForm, setShowForm] = useState(false)

  return (
    <div className="mx-auto max-w-(--breakpoint-2xl) space-y-6 p-4 sm:p-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">Satellite Telemetry Dashboard</h1>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={reload}
            className="rounded-md border border-slate-300 px-3 py-1.5 text-sm"
          >
            Reload Data
          </button>
          <button
            type="button"
            aria-expanded={showForm}
            aria-controls="add-reading"
            onClick={() => setShowForm((open) => !open)}
            className="rounded-md bg-slate-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-slate-700"
          >
            {showForm ? 'Close Form' : 'Add Reading'}
          </button>
        </div>
      </header>

      {showForm && (
        <section
          id="add-reading"
          aria-labelledby="add-reading-title"
          className="rounded-md border border-slate-200 p-4 sm:p-6"
        >
          <AddReadingForm onCreated={reload} />
        </section>
      )}

      {phase === 'error' && error && <ErrorBanner message={error} onRetry={reload} />}

      <FilterBar onApply={setFilters} />

      <section aria-label="Telemetry" className="space-y-4">
        {phase === 'loading' && (
          <LoadingText loadingText="Loading telemetry…" />
        )}

        <TelemetryTable
          items={items}
          sort={query.sort}
          order={query.order}
          onSort={toggleSort}
          onDelete={remove}
          // R22: Says which kind of empty this is. Nothing while loading or failed.
          emptyMessage={
            phase !== 'idle' ? '' : filtered ? 'No readings match these filters' : 'No telemetry yet'
          }
        />
        <Pagination
          offset={query.offset}
          limit={query.limit}
          total={total}
          onChange={setOffset}
        />
      </section>
    </div>
  )
}
