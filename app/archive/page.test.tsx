/**
 * @jest-environment jsdom
 */
import { render, screen, fireEvent, act, waitFor } from '@testing-library/react'
import '@testing-library/jest-dom'
import ArchivePage from './page'

const mockPush = jest.fn()
const mockGet = jest.fn()

jest.mock('next/navigation', () => ({
  useRouter: () => ({ push: mockPush }),
  useSearchParams: () => ({ get: mockGet }),
}))

const mockPhotos = {
  ok: true,
  json: () =>
    Promise.resolve({
      photos: [
        { id: 'p1', classification: 'intentional', signedUrl: 'url1', answer: null },
        { id: 'p2', classification: 'intentional', signedUrl: 'url2', answer: null },
        { id: 'p3', classification: 'unintentional', signedUrl: 'url3', answer: 'nice light' },
        { id: 'p4', classification: 'unintentional', signedUrl: 'url4', answer: '' },
        { id: 'p5', classification: 'unintentional', signedUrl: 'url5', answer: 'cool shadow' },
      ],
    }),
}

beforeEach(() => {
  jest.clearAllMocks()
  mockGet.mockReturnValue('sess-123')
  global.fetch = jest.fn()
})

async function renderAndWaitForLoad(fetchResponse = mockPhotos) {
  ;(global.fetch as jest.Mock).mockResolvedValueOnce(fetchResponse)
  render(<ArchivePage />)
  await waitFor(() => {
    expect(screen.queryByText('loading...')).not.toBeInTheDocument()
  })
}

describe('ArchivePage', () => {
  describe('Slice 1 — loading and section labels', () => {
    it('shows loading, fetches photos, displays section labels with counts', async () => {
      ;(global.fetch as jest.Mock).mockResolvedValueOnce(mockPhotos)
      render(<ArchivePage />)

      expect(screen.getByText('loading...')).toBeInTheDocument()

      await waitFor(() => {
        expect(screen.queryByText('loading...')).not.toBeInTheDocument()
      })

      expect(global.fetch).toHaveBeenCalledWith('/api/session/sess-123/photos')

      expect(screen.getByText('INTENTIONAL')).toBeInTheDocument()
      expect(screen.getByText('(2 photos)')).toBeInTheDocument()

      expect(screen.getByText('UNINTENTIONAL')).toBeInTheDocument()
      expect(screen.getByText('(3 photos)')).toBeInTheDocument()
    })
  })

  describe('Slice 2 — photo grids', () => {
    it('shows intentional photos at opacity-60 without answers, unintentional at full opacity with answers', async () => {
      await renderAndWaitForLoad()

      const images = document.querySelectorAll('img')
      // 2 intentional + 3 unintentional = 5 total
      expect(images).toHaveLength(5)

      // Intentional photos should have opacity-60 class
      const intentionalImgs = Array.from(images).filter((img) =>
        img.classList.contains('opacity-60')
      )
      expect(intentionalImgs).toHaveLength(2)
      expect(intentionalImgs[0]).toHaveAttribute('src', 'url1')
      expect(intentionalImgs[1]).toHaveAttribute('src', 'url2')

      // Unintentional photos should NOT have opacity-60
      const fullOpacityImgs = Array.from(images).filter(
        (img) => !img.classList.contains('opacity-60')
      )
      expect(fullOpacityImgs).toHaveLength(3)

      // Answers should appear for unintentional photos that have them
      expect(screen.getByText('nice light')).toBeInTheDocument()
      expect(screen.getByText('cool shadow')).toBeInTheDocument()

      // No answers should be visible in the intentional section
      // (intentional photos have answer: null, so no text rendered)
    })
  })

  describe('Slice 3 — expand/collapse toggle', () => {
    it('shows EXPAND button that toggles to COLLAPSE on click', async () => {
      await renderAndWaitForLoad()

      const expandBtn = screen.getByText(/EXPAND/)
      expect(expandBtn).toBeInTheDocument()

      await act(async () => {
        fireEvent.click(expandBtn)
      })

      expect(screen.getByText(/COLLAPSE/)).toBeInTheDocument()
      expect(screen.queryByText(/EXPAND/)).not.toBeInTheDocument()

      await act(async () => {
        fireEvent.click(screen.getByText(/COLLAPSE/))
      })

      expect(screen.getByText(/EXPAND/)).toBeInTheDocument()
      expect(screen.queryByText(/COLLAPSE/)).not.toBeInTheDocument()
    })
  })

  describe('Slice 4 — analyze button and grammar placeholder', () => {
    it('shows ANALYZE button that disables and shows analyzing... while request is in-flight', async () => {
      await renderAndWaitForLoad()

      const analyzeBtn = screen.getByText('ANALYZE MY VISUAL GRAMMAR')
      expect(analyzeBtn).toBeInTheDocument()
      expect(analyzeBtn).not.toBeDisabled()

      // Use a pending promise so the request stays in-flight
      let resolveAnalyze!: (value: any) => void
      ;(global.fetch as jest.Mock).mockReturnValueOnce(
        new Promise((resolve) => { resolveAnalyze = resolve })
      )

      await act(async () => {
        fireEvent.click(analyzeBtn)
      })

      const analyzingBtn = screen.getByText('analyzing...')
      expect(analyzingBtn).toBeDisabled()
      expect(screen.queryByText('ANALYZE MY VISUAL GRAMMAR')).not.toBeInTheDocument()

      // Resolve to clean up
      await act(async () => {
        resolveAnalyze({
          ok: true,
          json: () => Promise.resolve({ result: { visual_grammar: '', qualities: [] } }),
        })
      })
    })

    it('has a grammar-result placeholder div', async () => {
      await renderAndWaitForLoad()

      expect(document.querySelector('[data-testid="grammar-result"]')).toBeInTheDocument()
    })
  })

  describe('Slice 5 — analyze flow and result display', () => {
    const grammarResult = {
      visual_grammar: 'A pull toward quiet light falling on forgotten surfaces',
      qualities: [
        {
          name: 'Liminal Light',
          description: 'Light caught in transition between spaces',
          label: 'threshold glow',
        },
        {
          name: 'Textural Intimacy',
          description: 'Surfaces that invite touch through the lens',
          label: 'close grain',
        },
      ],
    }

    it('handles non-ok API response without crashing, resets button', async () => {
      await renderAndWaitForLoad()

      ;(global.fetch as jest.Mock).mockResolvedValueOnce({
        ok: false,
        status: 500,
        text: () => Promise.resolve('{"error":"Anthropic API error: Rate limit exceeded"}'),
      })

      await act(async () => {
        fireEvent.click(screen.getByText('ANALYZE MY VISUAL GRAMMAR'))
      })

      // Button should reset to initial state (not stuck on analyzing)
      await waitFor(() => {
        expect(screen.getByText('ANALYZE MY VISUAL GRAMMAR')).toBeInTheDocument()
      })
      expect(screen.queryByText('analyzing...')).not.toBeInTheDocument()

      // Grammar result should not appear
      expect(document.querySelector('[data-testid="grammar-result"]')?.textContent).toBe('')
    })

    it('calls POST /api/analyze on click, shows result with visual_grammar and quality cards', async () => {
      await renderAndWaitForLoad()

      // Mock the analyze API call
      ;(global.fetch as jest.Mock).mockResolvedValueOnce({
        ok: true,
        json: () => Promise.resolve({ result: grammarResult }),
      })

      await act(async () => {
        fireEvent.click(screen.getByText('ANALYZE MY VISUAL GRAMMAR'))
      })

      // Verify the API was called correctly
      const analyzeCall = (global.fetch as jest.Mock).mock.calls.find(
        ([url]: [string]) => url === '/api/analyze'
      )
      expect(analyzeCall).toBeDefined()
      expect(analyzeCall[1].method).toBe('POST')
      expect(JSON.parse(analyzeCall[1].body)).toEqual({ sessionId: 'sess-123' })

      // Wait for result to appear
      await waitFor(() => {
        expect(screen.getByText(grammarResult.visual_grammar)).toBeInTheDocument()
      })

      // Button should reset after result
      expect(screen.queryByText('analyzing...')).not.toBeInTheDocument()

      // Quality cards should be shown
      expect(screen.getByText('Liminal Light')).toBeInTheDocument()
      expect(screen.getByText('Light caught in transition between spaces')).toBeInTheDocument()
      expect(screen.getByText('Textural Intimacy')).toBeInTheDocument()
      expect(screen.getByText('Surfaces that invite touch through the lens')).toBeInTheDocument()
    })
  })
})
