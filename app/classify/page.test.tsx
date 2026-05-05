/**
 * @jest-environment jsdom
 */
import { render, screen, fireEvent, act, waitFor } from '@testing-library/react'
import '@testing-library/jest-dom'
import ClassifyPage from './page'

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
  global.URL.createObjectURL = jest.fn(() => 'blob:mock-preview')
})

describe('ClassifyPage', () => {
  describe('Stage 1 — Upload', () => {
    it('renders upload zone with counter', () => {
      render(<ClassifyPage />)

      expect(screen.getByText('UPLOAD')).toBeInTheDocument()
      expect(screen.getByText('0 / 40 photos')).toBeInTheDocument()
      expect(screen.getByText('drag & drop or click to upload')).toBeInTheDocument()
      expect(screen.queryByText('CLASSIFY YOUR PHOTOS')).not.toBeInTheDocument()
    })

    it('uploads file without classification and shows thumbnail', async () => {
      let resolveUpload!: (value: any) => void
      ;(global.fetch as jest.Mock).mockReturnValue(
        new Promise((resolve) => { resolveUpload = resolve })
      )

      render(<ClassifyPage />)

      const file = new File(['pixels'], 'sunset.jpg', { type: 'image/jpeg' })
      await act(async () => {
        fireEvent.change(screen.getByTestId('photo-input'), {
          target: { files: [file] },
        })
      })

      expect(screen.getByText('uploading...')).toBeInTheDocument()
      expect(screen.getByText('1 / 40 photos')).toBeInTheDocument()

      // Verify FormData has no classification field
      const [url, opts] = (global.fetch as jest.Mock).mock.calls[0]
      expect(url).toBe('/api/photos/upload')
      expect(opts.method).toBe('POST')
      const body = opts.body as FormData
      expect(body.get('sessionId')).toBe('sess-123')
      expect(body.get('uploadOrder')).toBe('0')
      expect(body.get('file')).toBeInstanceOf(File)
      expect(body.get('classification')).toBeNull()

      await act(async () => {
        resolveUpload({
          ok: true,
          json: () => Promise.resolve({ photoId: 'p1', storagePath: 'x' }),
        })
      })

      await waitFor(() => {
        expect(screen.queryByText('uploading...')).not.toBeInTheDocument()
      })
    })

    it('shows CLASSIFY YOUR PHOTOS button after upload completes', async () => {
      ;(global.fetch as jest.Mock).mockResolvedValue({
        ok: true,
        json: () => Promise.resolve({ photoId: 'p1', storagePath: 'x' }),
      })

      render(<ClassifyPage />)

      await act(async () => {
        fireEvent.change(screen.getByTestId('photo-input'), {
          target: { files: [new File(['a'], 'a.jpg', { type: 'image/jpeg' })] },
        })
      })

      await waitFor(() => {
        expect(screen.getByText('CLASSIFY YOUR PHOTOS')).toBeInTheDocument()
      })
    })
  })

  describe('Stage 2 — Classify', () => {
    // Helper: upload N files and transition to classify stage
    async function enterClassifyStage(fileCount = 2) {
      let callIndex = 0
      ;(global.fetch as jest.Mock).mockImplementation(() =>
        Promise.resolve({
          ok: true,
          json: () => Promise.resolve({ photoId: `p${++callIndex}`, storagePath: 'x' }),
        })
      )

      render(<ClassifyPage />)

      const files = Array.from({ length: fileCount }, (_, i) =>
        new File([`data${i}`], `photo${i}.jpg`, { type: 'image/jpeg' })
      )

      await act(async () => {
        fireEvent.change(screen.getByTestId('photo-input'), {
          target: { files },
        })
      })

      await waitFor(() => {
        expect(screen.getByText('CLASSIFY YOUR PHOTOS')).toBeInTheDocument()
      })

      // Reset fetch mock for classify calls
      ;(global.fetch as jest.Mock).mockResolvedValue({
        ok: true,
        json: () => Promise.resolve({ success: true }),
      })

      await act(async () => {
        fireEvent.click(screen.getByText('CLASSIFY YOUR PHOTOS'))
      })
    }

    it('switches to classify stage and shows first photo with progress', async () => {
      await enterClassifyStage(3)

      expect(screen.getByText('1 / 3')).toBeInTheDocument()
      expect(screen.getByText('INTENTIONAL')).toBeInTheDocument()
      expect(screen.getByText('UNINTENTIONAL')).toBeInTheDocument()
      expect(screen.queryByText('UPLOAD')).not.toBeInTheDocument()
    })

    it('clicking INTENTIONAL sends PATCH and advances to next photo', async () => {
      await enterClassifyStage(2)

      expect(screen.getByText('1 / 2')).toBeInTheDocument()

      await act(async () => {
        fireEvent.click(screen.getByText('INTENTIONAL'))
      })

      // Verify PATCH was sent
      const classifyCall = (global.fetch as jest.Mock).mock.calls.find(
        ([url]: [string]) => url === '/api/photos/classify'
      )
      expect(classifyCall).toBeDefined()
      const patchBody = JSON.parse(classifyCall[1].body)
      expect(patchBody).toEqual({ photoId: 'p1', classification: 'intentional' })

      // Should advance to photo 2
      await waitFor(() => {
        expect(screen.getByText('2 / 2')).toBeInTheDocument()
      })
    })

    it('ArrowLeft classifies as intentional, ArrowRight as unintentional', async () => {
      await enterClassifyStage(3)

      expect(screen.getByText('1 / 3')).toBeInTheDocument()

      // ArrowLeft = intentional
      await act(async () => {
        fireEvent.keyDown(window, { key: 'ArrowLeft' })
      })

      await waitFor(() => {
        expect(screen.getByText('2 / 3')).toBeInTheDocument()
      })

      const firstCall = (global.fetch as jest.Mock).mock.calls.find(
        ([url]: [string]) => url === '/api/photos/classify'
      )
      expect(JSON.parse(firstCall[1].body).classification).toBe('intentional')

      // ArrowRight = unintentional
      ;(global.fetch as jest.Mock).mockResolvedValue({
        ok: true,
        json: () => Promise.resolve({ success: true }),
      })

      await act(async () => {
        fireEvent.keyDown(window, { key: 'ArrowRight' })
      })

      await waitFor(() => {
        expect(screen.getByText('3 / 3')).toBeInTheDocument()
      })

      const secondCall = (global.fetch as jest.Mock).mock.calls.find(
        ([url, opts]: [string, any]) =>
          url === '/api/photos/classify' &&
          JSON.parse(opts.body).classification === 'unintentional'
      )
      expect(secondCall).toBeDefined()
    })

    it('navigates to /answers after classifying last photo', async () => {
      await enterClassifyStage(1)

      expect(screen.getByText('1 / 1')).toBeInTheDocument()

      await act(async () => {
        fireEvent.click(screen.getByText('UNINTENTIONAL'))
      })

      await waitFor(() => {
        expect(mockPush).toHaveBeenCalledWith('/answers?session=sess-123')
      })
    })
  })
})
