// R24: Allow user to paginate using Previous and Next

type PaginationProps = {
  offset: number
  limit: number
  total: number
  onChange: (offset: number) => void
}

export function Pagination(props: PaginationProps) {
  const { offset, limit, total, onChange } = props

  if (total === 0) return null
  const first = offset + 1
  const last = Math.min(offset + limit, total)

  return (
    <nav
      aria-label="Pagination"
      className="flex items-center justify-between gap-3 py-3 text-sm"
    >
      <span>{first}–{last} of {total}</span>
      <div className="flex gap-2">
        <button
          type="button"
          disabled={offset === 0}
          onClick={() => onChange(Math.max(0, offset - limit))}
          className="rounded-md border border-slate-300 px-3 py-1.5 disabled:opacity-40"
        >
          Previous
        </button>
        <button
          type="button"
          disabled={last >= total}
          onClick={() => onChange(offset + limit)}
          className="rounded-md border border-slate-300 px-3 py-1.5 disabled:opacity-40"
        >
          Next
        </button>
      </div>
    </nav>
  )
}
