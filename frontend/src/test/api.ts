import { vi } from 'vitest'
import type { Reading, TelemetryPage } from '../api/types'

export type Call = { method: string; url: URL; body: unknown }
type Handler = (call: Call) => Response | Promise<Response>

// Replace fetch with `handler`. Returns the mock, so tests can inspect the calls
export function mockApi(handler: Handler) {
  const fetchMock = vi.fn(async (input: RequestInfo | URL, init: RequestInit = {}) => {
    const url = new URL(String(input), 'http://localhost')
    const body = typeof init.body === 'string' ? JSON.parse(init.body) : undefined
    return handler({ method: init.method ?? 'GET', url, body })
  })

  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

// Every request the app made, as "METHOD /path?query"
export function calls(fetchMock: ReturnType<typeof mockApi>): string[] {
  return fetchMock.mock.calls.map(([input, init]) => `${init?.method ?? 'GET'} ${String(input)}`)
}

export function listCalls(fetchMock: ReturnType<typeof mockApi>): string[] {
  return calls(fetchMock).filter((c) => c.startsWith('GET /telemetry'))
}

export function json(status: number, data: unknown): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

export function page(items: Reading[], total = items.length, offset = 0): TelemetryPage {
  return { items, total, limit: 50, offset }
}

let next = 0
export function reading(overrides: Partial<Reading> = {}): Reading {
  next += 1
  return {
    id: `00000000-0000-4000-8000-${String(next).padStart(12, '0')}`,
    satelliteId: 'SAT-001',
    timestamp: '2026-12-05T12:00:00Z',
    altitude: 550,
    velocity: 7.6,
    batteryTemperature: 18,
    solarPanelOutput: 1200,
    signalStrength: -95,
    contactWindow: 10,
    status: 'healthy',
    pointHealth: {
      altitude: 'healthy',
      velocity: 'healthy',
      batteryTemperature: 'healthy',
      solarPanelOutput: 'healthy',
      signalStrength: 'healthy',
      contactWindow: 'healthy',
    },
    ...overrides,
  }
}
