import { describe, expect, it } from 'vitest'
import { type Call, json, mockApi } from '../test/api'
import {
  ApiError,
  createReading,
  deleteReading,
  evaluateReading,
  listTelemetry,
  UNREACHABLE,
} from './client'
import type { Measurements, TelemetryCreate } from './types'

const measurements: Measurements = {
  satelliteId: 'SAT-001',
  timestamp: '2026-12-05T12:00:00Z',
  altitude: 550,
  velocity: 7.6,
  batteryTemperature: 18,
  solarPanelOutput: 1200,
  signalStrength: -95,
  contactWindow: 10,
}

const newReading: TelemetryCreate = { ...measurements, status: 'healthy' }

describe('api client', () => {
  it('sends the query as camelCase params and leaves out unset filters', async () => {
    const fetchMock = mockApi(() =>
      json(200, { items: [], total: 0, limit: 50, offset: 0 }),
    )
    await listTelemetry({
      satelliteId: 'SAT-001',
      status: 'critical',
      sort: 'altitude',
      order: 'asc',
      limit: 50,
      offset: 100,
    })
    expect(fetchMock).toHaveBeenLastCalledWith(
      '/telemetry?satelliteId=SAT-001&status=critical&sort=altitude&order=asc&limit=50&offset=100',
      expect.anything(),
    )

    // An empty search box sends no satelliteId at all.
    await listTelemetry({
      satelliteId: '',
      sort: 'timestamp',
      order: 'desc',
      limit: 50,
      offset: 0,
    })
    expect(fetchMock).toHaveBeenLastCalledWith(
      '/telemetry?sort=timestamp&order=desc&limit=50&offset=0',
      expect.anything(),
    )
  })

  it('posts a reading as JSON and maps a FastAPI 422 to messages per body field', async () => {
    const seen: Call[] = []
    const fetchMock = mockApi((call) => {
      seen.push(call)
      return json(422, {
        detail: [
          {
            type: 'greater_than',
            loc: ['body', 'altitude'],
            msg: 'Input should be greater than 0',
          },
          { type: 'missing', loc: ['body', 'velocity'], msg: 'Field required' },
        ],
      })
    })
    const err = await createReading(newReading).catch((e: unknown) => e)

    expect(seen).toHaveLength(1)
    expect(seen[0].method).toBe('POST')
    expect(seen[0].url.pathname).toBe('/telemetry')
    expect(seen[0].body).toEqual(newReading)
    expect(fetchMock.mock.calls[0][1]?.headers).toEqual({
      'Content-Type': 'application/json',
    })

    expect(err).toBeInstanceOf(ApiError)
    expect(err).toMatchObject({
      status: 422,
      message: 'Input should be greater than 0; Field required',
      fieldErrors: {
        altitude: 'Input should be greater than 0',
        velocity: 'Field required',
      },
    })
  })

  it('uses the detail string for 404 and 409', async () => {
    mockApi(() => json(404, { detail: 'Telemetry reading is not found.' }))
    await expect(deleteReading('x')).rejects.toMatchObject({
      status: 404,
      message: 'Telemetry reading is not found.',
    })

    mockApi(() =>
      json(409, {
        detail: 'A reading for this satellite at this timestamp already exists.',
      }),
    )
    await expect(createReading(newReading)).rejects.toMatchObject({
      status: 409,
      message: 'A reading for this satellite at this timestamp already exists.',
    })
  })

  it('reports an unreachable API: network error, or a proxy 502/503/504 with no JSON', async () => {
    mockApi(() => {
      throw new TypeError('Failed to fetch')
    })
    await expect(deleteReading('x')).rejects.toMatchObject({
      status: 0,
      message: UNREACHABLE,
    })

    for (const status of [502, 503, 504]) {
      mockApi(() => new Response('', { status }))
      await expect(deleteReading('x')).rejects.toMatchObject({
        status,
        message: UNREACHABLE,
      })
    }
  })

  it('does not call a plain 500 with no JSON unreachable', async () => {
    mockApi(() => new Response('Internal Server Error', { status: 500 }))
    const err = await deleteReading('x').catch((e: unknown) => e)
    expect(err).toBeInstanceOf(ApiError)
    expect(err).toMatchObject({ status: 500, message: 'Request failed (500).' })
  })

  it('turns a 2xx with a non-JSON body into an ApiError', async () => {
    mockApi(
      () =>
        new Response('<!doctype html><html></html>', {
          status: 200,
          headers: { 'Content-Type': 'text/html' },
        }),
    )
    const err = await listTelemetry({
      sort: 'timestamp',
      order: 'desc',
      limit: 50,
      offset: 0,
    }).catch((e: unknown) => e)
    expect(err).toBeInstanceOf(ApiError)
    expect(err).toMatchObject({ status: 200, message: UNREACHABLE })
  })

  it('rethrows an AbortError as-is', async () => {
    const abort = new DOMException('The operation was aborted.', 'AbortError')
    mockApi(() => {
      throw abort
    })
    const err = await listTelemetry({
      sort: 'timestamp',
      order: 'desc',
      limit: 50,
      offset: 0,
    }).catch((e: unknown) => e)
    expect(err).toBe(abort)
    expect(err).not.toBeInstanceOf(ApiError)
  })

  it('posts measurements to /telemetry/evaluate as JSON', async () => {
    const seen: Call[] = []
    const fetchMock = mockApi((call) => {
      seen.push(call)
      return json(200, { status: 'healthy', pointHealth: {} })
    })
    await expect(evaluateReading(measurements)).resolves.toMatchObject({
      status: 'healthy',
    })
    expect(seen).toHaveLength(1)
    expect(seen[0].method).toBe('POST')
    expect(seen[0].url.pathname).toBe('/telemetry/evaluate')
    expect(seen[0].body).toEqual(measurements)
    expect(fetchMock.mock.calls[0][1]?.headers).toEqual({
      'Content-Type': 'application/json',
    })
  })

  it('resolves a 204 with no body', async () => {
    mockApi(() => new Response(null, { status: 204 }))
    await expect(deleteReading('x')).resolves.toBeUndefined()
  })
})
