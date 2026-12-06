import { describe, expect, it } from 'vitest'
import { reading } from '../test/api'
import { initialState, reducer, type TelemetryState } from './useTelemetry'

const at = (offset: number): TelemetryState => ({
  ...initialState,
  query: { ...initialState.query, offset },
})

describe('useTelemetry reducer', () => {
  it('starts newest first on page 1 (A6)', () => {
    expect(initialState.query).toEqual({ sort: 'timestamp', order: 'desc', limit: 50, offset: 0 })
  })

  it('applies filters from page 1, and an empty filter set clears them (R18)', () => {
    const filtered = reducer(at(100), { type: 'filter', filters: { satelliteId: 'SAT-001', status: 'warning' } })
    expect(filtered.query).toMatchObject({ satelliteId: 'SAT-001', status: 'warning', offset: 0 })

    const cleared = reducer(filtered, { type: 'filter', filters: {} })
    expect(cleared.query.satelliteId).toBeUndefined()
    expect(cleared.query.status).toBeUndefined()
  })

  it('sorts a new column ascending, then flips it (R23)', () => {
    const asc = reducer(at(50), { type: 'sort', field: 'altitude' })
    expect(asc.query).toMatchObject({ sort: 'altitude', order: 'asc', offset: 0 })
    expect(reducer(asc, { type: 'sort', field: 'altitude' }).query.order).toBe('desc')
  })

  it('keeps filters and sort when paging (R24)', () => {
    const filtered = reducer(initialState, { type: 'filter', filters: { status: 'critical' } })
    const page2 = reducer(filtered, { type: 'page', offset: 50 })
    expect(page2.query).toMatchObject({ status: 'critical', sort: 'timestamp', offset: 50 })
  })

  it('steps back a page when a delete empties the last one', () => {
    const next = reducer(at(50), { type: 'loaded', page: { items: [], total: 50, limit: 50, offset: 50 } })
    expect(next.query.offset).toBe(0)
  })

  it('stores a page and goes idle', () => {
    const r = reading()
    const next = reducer(initialState, { type: 'loaded', page: { items: [r], total: 1, limit: 50, offset: 0 } })
    expect(next).toMatchObject({ items: [r], total: 1, phase: 'idle' })
  })
})