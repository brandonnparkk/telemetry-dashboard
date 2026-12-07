import { useCallback, useEffect, useState } from 'react'
import { ApiError, evaluateReading, isAbort } from '../api/client'
import type { Evaluation, Measurements } from '../api/types'

// wait for typing to pause, so we don't call /evaluate on every keystroke
const DEBOUNCE_MS = 300

type Result = {
  key: string
  evaluation: Evaluation | null
  error: string | null
}

/**
 * R19: ask POST /telemetry/evaluate for the status of a valid reading, 300 ms
 * after the user stops typing. Stale calls are aborted, and a result only
 * counts if it belongs to the current input, so an old answer never shows.
 */
export function useStatusPreview(measurements: Measurements | null) {
  const [attempt, setAttempt] = useState(0)
  const [result, setResult] = useState<Result | null>(null)
  // measurements is an object, so every render it would be considered 'new'. Using JSON value instead, so it only changes when the value changes.
  const body = measurements ? JSON.stringify(measurements) : null
  const key = body === null ? null : `${attempt}:${body}`

  useEffect(() => {
    if (key === null || body === null) return
    const controller = new AbortController()
    const timer = setTimeout(() => {
      evaluateReading(JSON.parse(body) as Measurements, controller.signal)
        .then((evaluation) => setResult({ key, evaluation, error: null }))
        .catch((err: unknown) => {
          if (isAbort(err)) return
          const error = err instanceof ApiError ? err.message : 'Could not calculate the status.'
          setResult({ key, evaluation: null, error })
        })
    }, DEBOUNCE_MS)
    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [key, body])

  const current = result !== null && result.key === key ? result : null
  return {
    evaluation: current?.evaluation ?? null,
    error: current?.error ?? null,
    pending: key !== null && current === null,
    // evaluate again, e.g. after the server says the status changed
    recheck: useCallback(() => setAttempt((n) => n + 1), []),
  }
}
