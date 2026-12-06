import { useCallback, useEffect, useReducer } from 'react'
import { ApiError, deleteReading, isAbort, listTelemetry, UNREACHABLE } from '../api/client'
import type { Health, ListQuery, Reading, SortField, TelemetryPage } from '../api/types'

export const PAGE_SIZE = 50

export type Filters = { satelliteId?: string; status?: Health }
export type TelemetryState = {
  query: ListQuery
  items: Reading[]
  total: number
  phase: 'idle' | 'loading' | 'error'
  error: string | null
  reloads: number // bumped to refetch the same query: it's in the fetch effect's deps, so a change re-runs it
}

type Action =
  | { type: 'filter'; filters: Filters }
  | { type: 'sort'; field: SortField }
  | { type: 'page'; offset: number }
  | { type: 'reload' }
  | { type: 'loading' }
  | { type: 'loaded'; page: TelemetryPage }
  | { type: 'failed'; error: string }

export const initialState: TelemetryState = {
  // A6: show newest first as default
  query: {
    sort: 'timestamp',
    order: 'desc',
    limit: PAGE_SIZE,
    offset: 0,
  },
  items: [],
  total: 0,
  phase: 'loading',
  error: null,
  reloads: 0,
}

export function reducer(state: TelemetryState, action: Action): TelemetryState {
  const { query } = state
  switch (action.type) {
    case 'filter': {
      // R18: replace both filters (so Clear removes them) and go back to page 1.
      const { satelliteId, status } = action.filters
      return {
        ...state,
        query: { ...query, satelliteId, status, offset: 0 },
      }
    }
    case 'sort': {
      // R23: the same column flips direction
      const flip = query.order === 'asc' ? 'desc' : 'asc'
      const order = query.sort === action.field ? flip : action.field === 'timestamp' ? 'desc' : 'asc'
      return {
        ...state,
        query: { ...query, sort: action.field, order, offset: 0 },
      }
    }
    case 'page': {
      // R24: filters and sorts are kept
      return {
        ...state,
        query: { ...query, offset: action.offset },
      }
    }
    case 'reload': {
      return {
        ...state,
        reloads: state.reloads + 1,
      }
    }
    case 'loading': {
      return {
        ...state,
        phase: 'loading',
        error: null,
      }
    }
    case 'loaded': {
      const { items, total } = action.page
      // A delete emptied the last page: step back to the new last page.
      if (items.length === 0 && query.offset > 0) {
        const lastPage = Math.max(0, Math.floor((total - 1) / query.limit) * query.limit)
        return { ...state, query: { ...query, offset: lastPage } }
      }
      return {
        ...state,
        items,
        total,
        phase: 'idle',
      }
    }
    case 'failed': {
      return {
        ...state,
        phase: 'error',
        error: action.error,
      }
    }
  }
}

export function useTelemetry() {
  const [state, dispatch] = useReducer(reducer, initialState)
  const { query, reloads } = state

  // One GET per query change. We abort on cleanup, so we never have a slow/stale response overwrite a newer one.
  useEffect(() => {
    const controller = new AbortController()
    dispatch({ type: 'loading' })
    listTelemetry(query, controller.signal)
      .then((page) => dispatch({ type: 'loaded', page }))
      .catch((err: unknown) => {
        if (isAbort(err)) return
        dispatch({
          type: 'failed',
          error: err instanceof ApiError ? err.message : UNREACHABLE,
        })
      })
    return () => controller.abort()
  }, [query, reloads])

  const reload = useCallback(() => dispatch({ type: 'reload' }), [])

  // R20: refetch after a 204 or a 404 (the row is already gone).
  const remove = useCallback(async (id: string) => {
    try {
      await deleteReading(id)
    } catch (err) {
      if (!(err instanceof ApiError && err.status === 404)) throw err
    }
    dispatch({ type: 'reload' })
  }, [])

  return {
    state,
    setFilters: useCallback((filters: Filters) => dispatch({ type: 'filter', filters }), []),
    toggleSort: useCallback((field: SortField) => dispatch({ type: 'sort', field }), []),
    setOffset: useCallback((offset: number) => dispatch({ type: 'page', offset }), []),
    reload,
    remove,
  }
}
