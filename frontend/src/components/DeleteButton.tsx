import { useState } from 'react'
import { ApiError } from '../api/client'
import type { Reading } from '../api/types'
import { formatUtc } from '../lib/format'

type DeleteButtonProps = {
  reading: Reading
  onDelete: (id: string) => Promise<void>
}

// R20: confirm, then delete. The row disappears when the list refetches.
export function DeleteButton(props: DeleteButtonProps) {
  const { reading, onDelete } = props
  const [deleting, setDeleting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const deleteMessage = `${reading.satelliteId} reading at ${formatUtc(reading.timestamp)} UTC`

  async function handleClick() {
    if (!window.confirm(`Delete the ${deleteMessage}?`)) return
    setDeleting(true)
    setError(null)

    try {
      await onDelete(reading.id)
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Delete failed.') // R22: show the error next to the button
      setDeleting(false)
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={handleClick}
        disabled={deleting}
        aria-label={`Delete ${deleteMessage}`}
        className="rounded-md px-2 py-1 text-red-700 hover:bg-red-50 disabled:opacity-40"
      >
        Delete
      </button>
      {error && (
        <span
          role="alert"
          className="ml-2 text-xs text-red-700"
        >
          {error}
        </span>
      )}
    </>
  )
}
