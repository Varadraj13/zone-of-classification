import { POST } from './route'

const mockCreateSignedUrl = jest.fn()
const mockOrder = jest.fn()
const mockEq = jest.fn(() => ({ order: mockOrder }))
const mockSelect = jest.fn(() => ({ eq: mockEq }))
const mockDbFrom = jest.fn(() => ({ select: mockSelect }))

jest.mock('@/lib/supabase/server', () => ({
  createClient: jest.fn(() =>
    Promise.resolve({
      from: () => ({ select: mockSelect }),
      storage: { from: () => ({ createSignedUrl: mockCreateSignedUrl }) },
    })
  ),
}))

const mockInsertSelect = jest.fn()
const mockInsert = jest.fn(() => ({ select: mockInsertSelect }))

jest.mock('@/lib/supabase/admin', () => ({
  createAdminClient: jest.fn(() => ({
    from: () => ({ insert: mockInsert }),
  })),
}))

const mockCreate = jest.fn()
jest.mock('@anthropic-ai/sdk', () => {
  return jest.fn(() => ({
    messages: { create: mockCreate },
  }))
})

const mockJpeg = jest.fn()
const mockResize = jest.fn(() => ({ jpeg: mockJpeg }))
jest.mock('sharp', () => {
  return jest.fn(() => ({ resize: mockResize }))
})

// Mock global fetch for image downloads
const originalFetch = global.fetch
beforeEach(() => {
  jest.clearAllMocks()
  global.fetch = jest.fn()
})
afterAll(() => {
  global.fetch = originalFetch
})

function makeRequest(body: any) {
  return new Request('http://localhost/api/analyze', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
}

describe('POST /api/analyze', () => {
  describe('validation', () => {
    it('returns 400 if sessionId is missing', async () => {
      const response = await POST(makeRequest({}))
      const body = await response.json()

      expect(response.status).toBe(400)
      expect(body.error).toMatch(/sessionId/)
    })
  })

  describe('happy path', () => {
    const grammarResult = {
      visual_grammar: 'A pull toward quiet light falling on forgotten surfaces',
      qualities: [
        {
          name: 'Liminal Light',
          description: 'Light caught in transition between spaces',
          label: 'threshold glow',
        },
      ],
    }

    const compressedBuffer = Buffer.from('compressed-jpeg-data')

    function setupHappyPath() {
      // DB returns photos (mix of intentional and unintentional)
      mockOrder.mockResolvedValue({
        data: [
          { id: 'p1', storage_path: 'sess/img1.jpg', classification: 'intentional', answer: null },
          { id: 'p2', storage_path: 'sess/img2.jpg', classification: 'unintentional', answer: 'the light was soft' },
          { id: 'p3', storage_path: 'sess/img3.jpg', classification: 'unintentional', answer: '' },
        ],
        error: null,
      })

      // Signed URLs for unintentional photos only
      mockCreateSignedUrl
        .mockResolvedValueOnce({ data: { signedUrl: 'https://signed/img2' }, error: null })
        .mockResolvedValueOnce({ data: { signedUrl: 'https://signed/img3' }, error: null })

      // Fetch image data (returns fake binary)
      ;(global.fetch as jest.Mock).mockImplementation((url: string) => {
        const buffer = Buffer.from('fake-image-data')
        return Promise.resolve({
          ok: true,
          arrayBuffer: () => Promise.resolve(buffer.buffer),
          headers: { get: () => 'image/jpeg' },
        })
      })

      // Sharp returns compressed buffer
      mockJpeg.mockReturnValue({ toBuffer: () => Promise.resolve(compressedBuffer) })

      // Anthropic returns grammar result
      mockCreate.mockResolvedValue({
        content: [{ type: 'text', text: JSON.stringify(grammarResult) }],
      })

      // Supabase insert succeeds
      mockInsertSelect.mockResolvedValue({ error: null })
    }

    it('fetches unintentional photos, calls Anthropic, saves and returns result', async () => {
      setupHappyPath()

      const response = await POST(makeRequest({ sessionId: 'sess-123' }))
      const body = await response.json()

      // Should have queried photos
      expect(mockSelect).toHaveBeenCalledWith('*')
      expect(mockEq).toHaveBeenCalledWith('session_id', 'sess-123')

      // Should only generate signed URLs for unintentional photos (p2, p3)
      expect(mockCreateSignedUrl).toHaveBeenCalledTimes(2)
      expect(mockCreateSignedUrl).toHaveBeenCalledWith('sess/img2.jpg', 3600)
      expect(mockCreateSignedUrl).toHaveBeenCalledWith('sess/img3.jpg', 3600)

      // Should have fetched both image URLs
      expect(global.fetch).toHaveBeenCalledWith('https://signed/img2')
      expect(global.fetch).toHaveBeenCalledWith('https://signed/img3')

      // Should have called Anthropic with image content blocks
      expect(mockCreate).toHaveBeenCalledTimes(1)
      const claudeCall = mockCreate.mock.calls[0][0]
      expect(claudeCall.model).toBe('claude-sonnet-4-6')
      expect(claudeCall.max_tokens).toBeDefined()
      // Should have system prompt
      expect(claudeCall.system).toMatch(/visual grammar/)

      // Should have resized images via sharp
      const sharp = require('sharp')
      expect(sharp).toHaveBeenCalledTimes(2)
      expect(mockResize).toHaveBeenCalledWith(1024, 1024, { fit: 'inside' })
      expect(mockJpeg).toHaveBeenCalledWith({ quality: 80 })

      // Messages should contain image blocks and answer context
      const userMsg = claudeCall.messages[0]
      expect(userMsg.role).toBe('user')
      const imageBlocks = userMsg.content.filter((b: any) => b.type === 'image')
      expect(imageBlocks).toHaveLength(2)
      expect(imageBlocks[0].source.type).toBe('base64')
      // base64 should come from the compressed buffer, not the original
      expect(imageBlocks[0].source.data).toBe(compressedBuffer.toString('base64'))
      expect(imageBlocks[0].source.media_type).toBe('image/jpeg')

      // Answer context should be included as text
      const textBlocks = userMsg.content.filter((b: any) => b.type === 'text')
      expect(textBlocks.some((b: any) => b.text.includes('the light was soft'))).toBe(true)

      // Should save to grammar_results with correct column names
      expect(mockInsert).toHaveBeenCalledWith({
        session_id: 'sess-123',
        visual_grammar: grammarResult.visual_grammar,
        qualities: grammarResult.qualities,
      })

      // Should return the result
      expect(response.status).toBe(200)
      expect(body.result).toEqual(grammarResult)
    })
  })

  describe('error handling', () => {
    it('returns 500 if Anthropic API call fails', async () => {
      // Setup photos + signed URLs + fetch but make Anthropic fail
      mockOrder.mockResolvedValue({
        data: [
          { id: 'p1', storage_path: 'sess/img1.jpg', classification: 'unintentional', answer: 'test' },
        ],
        error: null,
      })
      mockCreateSignedUrl.mockResolvedValue({
        data: { signedUrl: 'https://signed/img1' },
        error: null,
      })
      ;(global.fetch as jest.Mock).mockResolvedValue({
        ok: true,
        arrayBuffer: () => Promise.resolve(Buffer.from('data').buffer),
        headers: { get: () => 'image/jpeg' },
      })
      mockCreate.mockRejectedValue(new Error('Rate limit exceeded'))

      const response = await POST(makeRequest({ sessionId: 'sess-123' }))
      const body = await response.json()

      expect(response.status).toBe(500)
      expect(body.error).toMatch(/Anthropic API error/)
      expect(body.error).toMatch(/Rate limit exceeded/)
    })

    it('returns 500 if database query fails', async () => {
      mockOrder.mockResolvedValue({
        data: null,
        error: { message: 'Connection refused' },
      })

      const response = await POST(makeRequest({ sessionId: 'sess-123' }))
      const body = await response.json()

      expect(response.status).toBe(500)
      expect(body.error).toMatch(/Failed to fetch photos/)
      expect(body.error).toMatch(/Connection refused/)
    })

    it('strips markdown code fences from Claude response before parsing', async () => {
      mockOrder.mockResolvedValue({
        data: [
          { id: 'p1', storage_path: 'sess/img1.jpg', classification: 'unintentional', answer: 'test' },
        ],
        error: null,
      })
      mockCreateSignedUrl.mockResolvedValue({
        data: { signedUrl: 'https://signed/img1' },
        error: null,
      })
      ;(global.fetch as jest.Mock).mockResolvedValue({
        ok: true,
        arrayBuffer: () => Promise.resolve(Buffer.from('data').buffer),
        headers: { get: () => 'image/jpeg' },
      })
      const mockJpegLocal = jest.fn().mockReturnValue({
        toBuffer: () => Promise.resolve(Buffer.from('compressed')),
      })
      mockResize.mockReturnValue({ jpeg: mockJpegLocal })

      // Claude returns JSON wrapped in markdown fences
      mockCreate.mockResolvedValue({
        content: [{ type: 'text', text: '```json\n{"visual_grammar":"test grammar","qualities":[]}\n```' }],
      })
      mockInsertSelect.mockResolvedValue({ error: null })

      const response = await POST(makeRequest({ sessionId: 'sess-123' }))
      const body = await response.json()

      expect(response.status).toBe(200)
      expect(body.result.visual_grammar).toBe('test grammar')
    })

    it('returns 500 if saving grammar result fails', async () => {
      mockOrder.mockResolvedValue({
        data: [
          { id: 'p1', storage_path: 'sess/img1.jpg', classification: 'unintentional', answer: 'test' },
        ],
        error: null,
      })
      mockCreateSignedUrl.mockResolvedValue({
        data: { signedUrl: 'https://signed/img1' },
        error: null,
      })
      ;(global.fetch as jest.Mock).mockResolvedValue({
        ok: true,
        arrayBuffer: () => Promise.resolve(Buffer.from('data').buffer),
        headers: { get: () => 'image/jpeg' },
      })
      mockCreate.mockResolvedValue({
        content: [{ type: 'text', text: '{"visual_grammar":"test","qualities":[]}' }],
      })
      mockInsertSelect.mockResolvedValue({ error: { message: 'Insert failed' } })

      const response = await POST(makeRequest({ sessionId: 'sess-123' }))
      const body = await response.json()

      expect(response.status).toBe(500)
      expect(body.error).toMatch(/Failed to save result/)
      expect(body.error).toMatch(/Insert failed/)
    })
  })
})
