import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import type { Evaluation, Health } from '../api/types'
import { calls, json, mockApi, reading, type Call } from '../test/api'
import { AddReadingForm } from './AddReadingForm'

function evaluation(status: Health): Evaluation {
  return { status, pointHealth: { ...reading().pointHealth, altitude: status } }
}

async function fillValidForm() {
  const user = userEvent.setup()
  await user.type(screen.getByLabelText('Satellite ID'), 'SAT-100')
  const timestamp = screen.getByLabelText('Timestamp (UTC)')
  await user.clear(timestamp)
  await user.type(timestamp, '2026-12-05T12:00:00')
  for (const [label, value] of [
    ['Altitude (km)', '550'],
    ['Velocity (km/s)', '7.6'],
    ['Battery temp (°C)', '18'],
    ['Solar output (W)', '1200'],
    ['Signal (dBm)', '-95'],
    ['Contact window (min)', '10'],
  ]) {
    await user.type(screen.getByLabelText(label), value)
  }
  return user
}

const BODY = {
  satelliteId: 'SAT-100',
  timestamp: '2026-12-05T12:00:00Z',
  altitude: 550,
  velocity: 7.6,
  batteryTemperature: 18,
  solarPanelOutput: 1200,
  signalStrength: -95,
  contactWindow: 10,
}

describe('AddReadingForm (R19)', () => {
  it('shows inline errors and sends nothing when fields are invalid', async () => {
    const fetchMock = mockApi(() => json(500, {}))
    render(<AddReadingForm onCreated={vi.fn()} />)
    const user = userEvent.setup()

    await user.type(screen.getByLabelText('Altitude (km)'), '-5')
    await user.click(screen.getByRole('button', { name: 'Submit' }))

    expect(screen.getByLabelText('Altitude (km)')).toHaveAccessibleDescription('Must be greater than 0.')
    expect(screen.getByLabelText('Satellite ID')).toHaveAccessibleDescription('Enter a satellite ID.')
    expect(screen.getByLabelText('Velocity (km/s)')).toHaveAccessibleDescription('Enter a number.')
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('previews the status from /evaluate, then submits it', async () => {
    const onCreated = vi.fn()
    const seen: Call[] = []
    mockApi((call) => {
      seen.push(call)
      if (call.url.pathname === '/telemetry/evaluate') return json(200, evaluation('warning'))
      return json(201, reading({ ...BODY, status: 'warning' }))
    })
    render(<AddReadingForm onCreated={onCreated} />)

    const user = await fillValidForm()
    expect(await screen.findByText('warning')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Submit' }))

    await waitFor(() => expect(onCreated).toHaveBeenCalledOnce())
    // Debounced: one evaluate for the finished form, not one per keystroke.
    expect(seen.map((c) => `${c.method} ${c.url.pathname}`)).toEqual([
      'POST /telemetry/evaluate',
      'POST /telemetry',
    ])
    expect(seen[0].body).toEqual(BODY)
    expect(seen[1].body).toEqual({ ...BODY, status: 'warning' })
    expect(screen.getByLabelText('Satellite ID')).toHaveValue('') // the form clears
  })

  it('re-evaluates and asks to resubmit on a status mismatch', async () => {
    let status: Health = 'healthy'
    const fetchMock = mockApi(({ url }) => {
      if (url.pathname === '/telemetry/evaluate') return json(200, evaluation(status))
      status = 'critical' // another reading arrived in between
      return json(422, {
        detail: [{ type: 'status_mismatch', loc: ['body', 'status'], msg: "status must be 'critical' for these values." }],
      })
    })
    render(<AddReadingForm onCreated={vi.fn()} />)

    const user = await fillValidForm()
    await screen.findByText('healthy')
    await user.click(screen.getByRole('button', { name: 'Submit' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('The calculated status changed')
    expect(await screen.findByText('critical')).toBeInTheDocument()
    expect(calls(fetchMock).filter((c) => c.endsWith('/evaluate'))).toHaveLength(2)
  })

  it('says the reading already exists on a 409', async () => {
    mockApi(({ url }) =>
      url.pathname === '/telemetry/evaluate'
        ? json(200, evaluation('healthy'))
        : json(409, { detail: 'A reading for this satellite at this timestamp already exists.' }),
    )
    render(<AddReadingForm onCreated={vi.fn()} />)

    const user = await fillValidForm()
    await screen.findByText('healthy')
    await user.click(screen.getByRole('button', { name: 'Submit' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('already exists')
  })

  it('puts a server 422 on the matching field', async () => {
    mockApi(({ url }) =>
      url.pathname === '/telemetry/evaluate'
        ? json(200, evaluation('healthy'))
        : json(422, { detail: [{ type: 'string_too_short', loc: ['body', 'satelliteId'], msg: 'String should have at least 1 character' }] }),
    )
    render(<AddReadingForm onCreated={vi.fn()} />)

    const user = await fillValidForm()
    await screen.findByText('healthy')
    await user.click(screen.getByRole('button', { name: 'Submit' }))

    await waitFor(() =>
      expect(screen.getByLabelText('Satellite ID')).toHaveAccessibleDescription('String should have at least 1 character'),
    )
  })
})