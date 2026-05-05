/**
 * @jest-environment jsdom
 */
import { render, screen, act, waitFor, fireEvent } from '@testing-library/react'
import '@testing-library/jest-dom'
import Home from './page'

const mockPush = jest.fn()

jest.mock('next/navigation', () => ({
  useRouter: () => ({ push: mockPush }),
}))

beforeEach(() => {
  jest.clearAllMocks()
  global.fetch = jest.fn()
})

describe('Home page', () => {
  it('calls POST /api/session on mount and shows initializing', () => {
    ;(global.fetch as jest.Mock).mockReturnValue(new Promise(() => {}))

    render(<Home />)

    expect(global.fetch).toHaveBeenCalledWith('/api/session', { method: 'POST' })
    expect(screen.getByText('initializing...')).toBeInTheDocument()
    expect(screen.getByText('THE ZONE OF CLASSIFICATION')).toBeInTheDocument()
    expect(screen.getByText('upload your photos. classify your attention.')).toBeInTheDocument()
  })

  it('shows BEGIN button after session is created', async () => {
    ;(global.fetch as jest.Mock).mockResolvedValue({
      json: () => Promise.resolve({ sessionId: 'sess-xyz' }),
    })

    await act(async () => {
      render(<Home />)
    })

    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'BEGIN' })).toBeInTheDocument()
    })
    expect(screen.queryByText('initializing...')).not.toBeInTheDocument()
  })

  it('BEGIN button navigates to /classify?session={sessionId}', async () => {
    ;(global.fetch as jest.Mock).mockResolvedValue({
      json: () => Promise.resolve({ sessionId: 'sess-xyz' }),
    })

    await act(async () => {
      render(<Home />)
    })

    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'BEGIN' })).toBeInTheDocument()
    })

    fireEvent.click(screen.getByRole('button', { name: 'BEGIN' }))

    expect(mockPush).toHaveBeenCalledWith('/classify?session=sess-xyz')
  })
})
