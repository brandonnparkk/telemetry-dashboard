import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import App from './App'
import { json, listCalls, mockApi, page, reading } from './test/api'

describe('telemetry table', () => {
  it('shows a spinner, then the readings newest first (R16, R22)', async () => {
    const fetchMock = mockApi(() => json(200, page([reading({ satelliteId: 'SAT-002' })])))
    render(<App />)

    expect(screen.getByRole('status')).toHaveTextContent('Loading telemetry')
    expect(await screen.findByText('SAT-002')).toBeInTheDocument()
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
    expect(listCalls(fetchMock)).toEqual(['GET /telemetry?sort=timestamp&order=desc&limit=50&offset=0'])
  })

  it('highlights only unhealthy cells, with icon and text (R17)', async () => {
    const r = reading({
      batteryTemperature: 32,
      status: 'warning',
      pointHealth: { ...reading().pointHealth, batteryTemperature: 'warning' },
    })
    mockApi(() => json(200, page([r])))
    render(<App />)

    const cell = (await screen.findByText(/^32/)).closest('td')!
    expect(cell).toHaveTextContent('32 ▲ warning')
    expect(cell.className).toMatch(/bg-amber-100/)
    expect(screen.getByText('550').closest('td')!.className).not.toMatch(/bg-/)
    // The cell and the row's status badge both say "warning" (R16).
    expect(within(cell.closest('tr')!).getAllByText('warning')).toHaveLength(2)
  })

  it('says when there is no telemetry at all (R22)', async () => {
    mockApi(() => json(200, page([])))
    render(<App />)
    expect(await screen.findByText('No telemetry yet')).toBeInTheDocument()
  })
})

describe('sort and paging', () => {
  it('sorts on the server, and a second click flips the direction (R23)', async () => {
    const fetchMock = mockApi(() => json(200, page([reading()])))
    render(<App />)
    const altitude = await screen.findByRole('button', { name: /Altitude/ })

    await userEvent.click(altitude)
    await waitFor(() => expect(altitude.closest('th')).toHaveAttribute('aria-sort', 'ascending'))
    await userEvent.click(altitude)
    await waitFor(() => expect(altitude.closest('th')).toHaveAttribute('aria-sort', 'descending'))

    expect(listCalls(fetchMock).slice(1)).toEqual([
      'GET /telemetry?sort=altitude&order=asc&limit=50&offset=0',
      'GET /telemetry?sort=altitude&order=desc&limit=50&offset=0',
    ])
  })

  it('pages with Previous / Next and shows the range (R24)', async () => {
    mockApi(({ url }) => json(200, page([reading()], 120, Number(url.searchParams.get('offset')))))
    render(<App />)

    expect(await screen.findByText('1–50 of 120')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Previous' })).toBeDisabled()
    await userEvent.click(screen.getByRole('button', { name: 'Next' }))
    await userEvent.click(await screen.findByRole('button', { name: 'Next' }))
    expect(await screen.findByText('101–120 of 120')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Next' })).toBeDisabled()
  })
})

describe('API unreachable (R22)', () => {
  it('shows a banner, and Retry loads the list', async () => {
    let up = false
    mockApi(() => {
      if (!up) throw new TypeError('Failed to fetch')
      return json(200, page([reading({ satelliteId: 'SAT-003' })]))
    })
    render(<App />)

    const banner = await screen.findByRole('alert')
    expect(banner).toHaveTextContent("Can't reach the telemetry API")
    up = true
    await userEvent.click(within(banner).getByRole('button', { name: 'Retry' }))
    expect(await screen.findByText('SAT-003')).toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })
})
