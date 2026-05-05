/**
 * @jest-environment jsdom
 */
import { render, screen, fireEvent, act, waitFor } from '@testing-library/react'
import '@testing-library/jest-dom'
import AnswersPage from './page'

const mockPush = jest.fn()
const mockGet = jest.fn()

jest.mock('next/navigation', () => ({
  useRouter: () => ({ push: mockPush }),
  useSearchParams: () => ({ get: mockGet }),
}))

beforeEach(() => {
  jest.clearAllMocks()
  mockGet.mockReturnValue('sess-123')
  global.fetch = jest.fn()
})

const twoUnintentionalPhotos = {
  ok: true,
  json: () =>
    Promise.resolve({
      photos: [
        { id: 'p1', classification: 'intentional', signedUrl: 'url1' },
        { id: 'p2', classification: 'unintentional', signedUrl: 'url2' },
        { id: 'p3', classification: 'unintentional', signedUrl: 'url3' },
      ],
    }),
}

async function renderAndWaitForLoad(fetchResponse = twoUnintentionalPhotos) {
  ;(global.fetch as jest.Mock).mockResolvedValueOnce(fetchResponse)

  render(<AnswersPage />)

  await waitFor(() => {
    expect(screen.queryByText('loading...')).not.toBeInTheDocument()
  })
}

describe('AnswersPage', () => {
  describe('Slice 1 — fetch and filter', () => {
    it('shows loading, fetches photos, filters to unintentional, shows first photo with progress', async () => {
      ;(global.fetch as jest.Mock).mockResolvedValue({
        ok: true,
        json: () =>
          Promise.resolve({
            photos: [
              { id: 'p1', classification: 'intentional', signedUrl: 'url1' },
              { id: 'p2', classification: 'unintentional', signedUrl: 'url2' },
              { id: 'p3', classification: 'unintentional', signedUrl: 'url3' },
            ],
          }),
      })

      render(<AnswersPage />)

      expect(screen.getByText('loading...')).toBeInTheDocument()

      await waitFor(() => {
        expect(screen.queryByText('loading...')).not.toBeInTheDocument()
      })

      // Should have fetched with session id
      expect(global.fetch).toHaveBeenCalledWith('/api/session/sess-123/photos')

      // Should show progress: 1 / 2 (only unintentional photos)
      expect(screen.getByText('1 / 2')).toBeInTheDocument()

      // Should show the first unintentional photo
      const img = document.querySelector('img')
      expect(img).toHaveAttribute('src', 'url2')
    })
  })

  describe('Slice 2 — question UI', () => {
    it('shows question text, input with placeholder, and NEXT button', async () => {
      await renderAndWaitForLoad()

      expect(screen.getByText('why did you take this photo?')).toBeInTheDocument()
      expect(screen.getByPlaceholderText('your answer...')).toBeInTheDocument()
      expect(screen.getByText('NEXT')).toBeInTheDocument()
    })
  })

  describe('Slice 3 & 4 — typing, submitting, and Enter key', () => {
    it('typing answer and clicking NEXT sends PATCH and advances to next photo', async () => {
      await renderAndWaitForLoad()

      // Mock PATCH response for answer submission
      ;(global.fetch as jest.Mock).mockResolvedValue({
        ok: true,
        json: () => Promise.resolve({ success: true }),
      })

      const input = screen.getByPlaceholderText('your answer...')
      await act(async () => {
        fireEvent.change(input, { target: { value: 'I liked the light' } })
      })

      await act(async () => {
        fireEvent.click(screen.getByText('NEXT'))
      })

      // Verify PATCH was sent
      const patchCall = (global.fetch as jest.Mock).mock.calls.find(
        ([url]: [string]) => url === '/api/photos/answer'
      )
      expect(patchCall).toBeDefined()
      expect(patchCall[1].method).toBe('PATCH')
      const patchBody = JSON.parse(patchCall[1].body)
      expect(patchBody).toEqual({ photoId: 'p2', answer: 'I liked the light' })

      // Should advance to photo 2
      await waitFor(() => {
        expect(screen.getByText('2 / 2')).toBeInTheDocument()
      })

      // Should show next photo and cleared input
      const img = document.querySelector('img')
      expect(img).toHaveAttribute('src', 'url3')
      expect(screen.getByPlaceholderText('your answer...')).toHaveValue('')
    })

    it('pressing Enter on the input submits the answer', async () => {
      await renderAndWaitForLoad()

      ;(global.fetch as jest.Mock).mockResolvedValue({
        ok: true,
        json: () => Promise.resolve({ success: true }),
      })

      const input = screen.getByPlaceholderText('your answer...')
      await act(async () => {
        fireEvent.change(input, { target: { value: 'nice shadows' } })
      })

      await act(async () => {
        fireEvent.keyDown(input, { key: 'Enter' })
      })

      const patchCall = (global.fetch as jest.Mock).mock.calls.find(
        ([url]: [string]) => url === '/api/photos/answer'
      )
      expect(patchCall).toBeDefined()
      expect(JSON.parse(patchCall[1].body)).toEqual({ photoId: 'p2', answer: 'nice shadows' })

      await waitFor(() => {
        expect(screen.getByText('2 / 2')).toBeInTheDocument()
      })
    })
  })

  describe('Slice 5 — review grid', () => {
    async function answerAllPhotos() {
      const oneUnintentional = {
        ok: true,
        json: () =>
          Promise.resolve({
            photos: [
              { id: 'p1', classification: 'unintentional', signedUrl: 'url1' },
            ],
          }),
      }
      await renderAndWaitForLoad(oneUnintentional)

      ;(global.fetch as jest.Mock).mockResolvedValue({
        ok: true,
        json: () => Promise.resolve({ success: true }),
      })

      const input = screen.getByPlaceholderText('your answer...')
      await act(async () => {
        fireEvent.change(input, { target: { value: 'cool texture' } })
      })

      await act(async () => {
        fireEvent.click(screen.getByText('NEXT'))
      })
    }

    it('shows review grid with thumbnails, answers, and SEE YOUR ARCHIVE button', async () => {
      await answerAllPhotos()

      await waitFor(() => {
        expect(screen.getByText('SEE YOUR ARCHIVE')).toBeInTheDocument()
      })

      // Should show the thumbnail
      const img = document.querySelector('img')
      expect(img).toHaveAttribute('src', 'url1')

      // Should show the saved answer
      expect(screen.getByText('cool texture')).toBeInTheDocument()
    })

    it('clicking SEE YOUR ARCHIVE navigates to /archive?session={sessionId}', async () => {
      await answerAllPhotos()

      await waitFor(() => {
        expect(screen.getByText('SEE YOUR ARCHIVE')).toBeInTheDocument()
      })

      await act(async () => {
        fireEvent.click(screen.getByText('SEE YOUR ARCHIVE'))
      })

      expect(mockPush).toHaveBeenCalledWith('/archive?session=sess-123')
    })
  })
})
