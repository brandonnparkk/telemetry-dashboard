import type {
  MeasurementField,
  Reading,
  SortField,
  SortOrder,
} from '../api/types'
import { formatNumber, formatUtc } from '../lib/format'
import { HEALTH_STYLE } from './health'
import { StatusBadge } from './StatusBadge'
import { DeleteButton } from './DeleteButton'

// R16: the nine columns, in order. Every column the API can sort by is sortable
const MEASUREMENT_COLUMNS: { field: MeasurementField; label: string }[] = [
  { field: 'altitude', label: 'Altitude (km)' },
  { field: 'velocity', label: 'Velocity (km/s)' },
  { field: 'batteryTemperature', label: 'Battery temp (°C)' },
  { field: 'solarPanelOutput', label: 'Solar output (W)' },
  { field: 'signalStrength', label: 'Signal (dBm)' },
  { field: 'contactWindow', label: 'Contact window (min)' },
]

type TelemetryTableProps = {
  items: Reading[]
  sort: SortField
  order: SortOrder
  onSort: (field: SortField) => void
  onDelete: (id: string) => Promise<void>
  emptyMessage: string
}

type TableHeadProps = {
  sort: SortField
  order: SortOrder
  onSort: (field: SortField) => void
}

function TableHead({ sort, order, onSort }: TableHeadProps) {
  function header(field: SortField, label: string) {
    const active = sort === field
    return (
      <th
        key={field}
        scope="col"
        aria-sort={
          active ? (order === 'asc' ? 'ascending' : 'descending') : 'none'
        }
        className="px-3 py-2 text-left font-medium whitespace-nowrap"
      >
        <button
          type="button"
          onClick={() => onSort(field)}
          className="inline-flex items-center gap-1 hover:underline"
        >
          {label}
          <span
            aria-hidden="true"
            className={active ? '' : 'invisible'}
            // Unicode arrows on purpose, to avoid adding a dependency. In a real project, use lucide-react's ArrowUp/ArrowDown (still aria-hidden).
          >
            {order === 'asc' ? '↑' : '↓'}
          </span>
        </button>
      </th>
    )
  }

  return (
    <thead className="bg-slate-50">
      <tr>
        <th
          scope="col"
          className="px-3 py-2 text-left font-medium whitespace-nowrap"
        >
          Satellite ID
        </th>
        {header('timestamp', 'Timestamp (UTC)')}
        <th
          scope="col"
          className="px-3 py-2 text-left font-medium whitespace-nowrap"
        >
          Health Status
        </th>
        {MEASUREMENT_COLUMNS.map((col) => header(col.field, col.label))}
        <th scope="col" className="px-3 py-2">
          <span className="sr-only">Actions</span>
        </th>
      </tr>
    </thead>
  )
}

type TableBodyProps = {
  items: Reading[]
  emptyMessage: string
  onDelete: (id: string) => Promise<void>
}

function TableBody({ items, emptyMessage, onDelete }: TableBodyProps) {
  return (
    <tbody className="divide-y divide-slate-100">
      {items.length === 0 && (
        <tr>
          <td colSpan={10} className="px-3 py-8 text-center text-slate-500">
            {emptyMessage}
          </td>
        </tr>
      )}
      {items.map((r) => (
        <tr key={r.id}>
          <td className="px-3 py-2 font-medium whitespace-nowrap">
            {r.satelliteId}
          </td>
          <td className="px-3 py-2 whitespace-nowrap tabular-nums">
            {formatUtc(r.timestamp)}
          </td>
          <td className="px-3 py-2">
            <StatusBadge status={r.status} />
          </td>
          {MEASUREMENT_COLUMNS.map(({ field }) => {
            const health = r.pointHealth[field]
            const flagged = health !== 'healthy'
            // R17: only warning/critical cells are highlighted, with icon and text.
            return (
              <td
                key={field}
                className={`px-3 py-2 whitespace-nowrap tabular-nums ${flagged ? HEALTH_STYLE[health].className : ''}`}
              >
                {formatNumber(r[field])}
                {flagged && (
                  <span className="text-xs font-medium">
                    {' '}
                    <span aria-hidden="true">{HEALTH_STYLE[health].icon}</span>{' '}
                    {health}
                  </span>
                )}
              </td>
            )
          })}
          <td className="px-3 py-2 text-right whitespace-nowrap">
            <DeleteButton reading={r} onDelete={onDelete} />
          </td>
        </tr>
      ))}
    </tbody>
  )
}

export function TelemetryTable({
  items,
  sort,
  order,
  onSort,
  onDelete,
  emptyMessage,
}: TelemetryTableProps) {
  return (
    // R21: the table scrolls sideways inside its own box for narrow screens, allows for responsiveness
    <div className="relative overflow-x-auto rounded-md border border-slate-200">
      <table className="min-w-full divide-y divide-slate-200 text-sm">
        <caption className="sr-only">Telemetry readings</caption>
        <TableHead sort={sort} order={order} onSort={onSort} />
        <TableBody
          items={items}
          emptyMessage={emptyMessage}
          onDelete={onDelete}
        />
      </table>
    </div>
  )
}
