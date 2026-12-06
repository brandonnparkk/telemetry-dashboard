import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import App from './App'
import { json, listCalls, mockApi, page, reading } from './test/api'

const filters = () => within(screen.getByRole('form', { name: 'Filters' }))

describe('filters (R18)', () => {
  it('applies from page 1, and Clear shows everything again', async () => {
    const fetchMock = mockApi(({ url }) =>
      json(200, page([reading()], 120, Number(url.searchParams.get('offset')))),
    )
    render(<App />)
    await userEvent.click(await screen.findByRole('button', { name: 'Next' }))
    await screen.findByText('51–100 of 120')

    await userEvent.type(filters().getByLabelText('Satellite ID'), ' SAT-005 ')
    await userEvent.selectOptions(filters().getByLabelText('Status'), 'critical')
    await userEvent.click(filters().getByRole('button', { name: 'Apply' }))
    await screen.findByText('1–50 of 120')

    await userEvent.click(filters().getByRole('button', { name: 'Clear' }))
    await waitFor(() => expect(listCalls(fetchMock)).toHaveLength(4))
    expect(listCalls(fetchMock).slice(1)).toEqual([
      'GET /telemetry?sort=timestamp&order=desc&limit=50&offset=50',
      'GET /telemetry?sort=timestamp&order=desc&limit=50&offset=0&satelliteId=SAT-005&status=critical',
      'GET /telemetry?sort=timestamp&order=desc&limit=50&offset=0',
    ])
    expect(filters().getByLabelText('Satellite ID')).toHaveValue('')
    expect(filters().getByLabelText('Status')).toHaveValue('')
  })

  it('says when nothing matches (R22)', async () => {
    mockApi(() => json(200, page([])))
    render(<App />)
    await screen.findByText('No telemetry yet')

    await userEvent.selectOptions(filters().getByLabelText('Status'), 'critical')
    await userEvent.click(filters().getByRole('button', { name: 'Apply' }))
    expect(await screen.findByText('No readings match these filters')).toBeInTheDocument()
  })
})
