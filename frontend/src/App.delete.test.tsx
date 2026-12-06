import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import App from './App'
import { calls, json, listCalls, mockApi, page, reading } from './test/api'

describe('delete (R20)', () => {
  it('deletes after confirming, then refetches', async () => {
    const r = reading()
    let rows = [r]
    const fetchMock = mockApi(({ method }) => {
      if (method !== 'DELETE') return json(200, page(rows))
      rows = []
      return new Response(null, { status: 204 })
    })
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    render(<App />)

    await userEvent.click(await screen.findByRole('button', { name: /Delete SAT-001/ }))
    expect(await screen.findByText('No telemetry yet')).toBeInTheDocument()
    expect(calls(fetchMock)).toContain(`DELETE /telemetry/${r.id}`)
  })

  it('sends nothing when the prompt is canceled', async () => {
    const fetchMock = mockApi(() => json(200, page([reading()])))
    vi.spyOn(window, 'confirm').mockReturnValue(false)
    render(<App />)

    await userEvent.click(await screen.findByRole('button', { name: /Delete SAT-001/ }))
    expect(calls(fetchMock).some((c) => c.startsWith('DELETE'))).toBe(false)
  })

  it('treats a 404 as already gone: refetch, no error', async () => {
    const fetchMock = mockApi(({ method }) =>
      method === 'DELETE'
        ? json(404, { detail: 'Telemetry reading is not found.' })
        : json(200, page([reading()])),
    )
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    render(<App />)

    await userEvent.click(await screen.findByRole('button', { name: /Delete SAT-001/ }))
    await waitFor(() => expect(listCalls(fetchMock)).toHaveLength(2))
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it("shows the API's message next to the button when a delete fails (R22)", async () => {
    mockApi(({ method }) =>
      method === 'DELETE'
        ? json(422, { detail: [{ type: 'uuid_parsing', loc: ['path', 'reading_id'], msg: 'Input should be a valid UUID' }] })
        : json(200, page([reading()])),
    )
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    render(<App />)

    await userEvent.click(await screen.findByRole('button', { name: /Delete SAT-001/ }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Input should be a valid UUID')
  })
})
