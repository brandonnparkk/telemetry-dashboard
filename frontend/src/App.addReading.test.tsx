import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import App from './App'
import { json, mockApi, page } from './test/api'

describe('add reading toggle', () => {
  it('hides the form on load', async () => {
    mockApi(() => json(200, page([])))
    render(<App />)

    expect(await screen.findByText('No telemetry yet')).toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'Add reading' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Add Reading' })).toHaveAttribute('aria-expanded', 'false')
  })

  it('shows the form when "Add Reading" is clicked', async () => {
    mockApi(() => json(200, page([])))
    render(<App />)

    await userEvent.click(screen.getByRole('button', { name: 'Add Reading' }))

    expect(screen.getByRole('region', { name: 'Add reading' })).toBeInTheDocument()
    const toggle = screen.getByRole('button', { name: 'Close Form' })
    expect(toggle).toHaveAttribute('aria-expanded', 'true')
    expect(toggle).toHaveAttribute('aria-controls', 'add-reading')
  })

  it('hides the form again when "Close Form" is clicked', async () => {
    mockApi(() => json(200, page([])))
    render(<App />)

    await userEvent.click(screen.getByRole('button', { name: 'Add Reading' }))
    await userEvent.click(screen.getByRole('button', { name: 'Close Form' }))

    expect(screen.queryByRole('region', { name: 'Add reading' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Add Reading' })).toHaveAttribute('aria-expanded', 'false')
  })
})
