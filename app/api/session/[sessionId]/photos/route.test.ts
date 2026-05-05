import { GET } from './route'

const mockCreateSignedUrl = jest.fn()
const mockOrder = jest.fn()
const mockEq = jest.fn(() => ({ order: mockOrder }))
const mockSelect = jest.fn(() => ({ eq: mockEq }))
const mockFrom = jest.fn(() => ({ select: mockSelect }))

jest.mock('@/lib/supabase/server', () => ({
  createClient: jest.fn(() =>
    Promise.resolve({
      from: mockFrom,
      storage: { from: () => ({ createSignedUrl: mockCreateSignedUrl }) },
    })
  ),
}))

function makeRequest() {
  return new Request('http://localhost/api/session/session-abc/photos')
}

function makeParams(sessionId: string) {
  return { params: Promise.resolve({ sessionId }) }
}

describe('GET /api/session/[sessionId]/photos', () => {
  beforeEach(() => {
    jest.clearAllMocks()
  })

  describe('successful fetch', () => {
    it('returns photos with signed URLs ordered by upload_order', async () => {
      mockOrder.mockResolvedValue({
        data: [
          { id: 'p1', storage_path: 'session-abc/img1.jpg', upload_order: 1 },
          { id: 'p2', storage_path: 'session-abc/img2.jpg', upload_order: 2 },
        ],
        error: null,
      })
      mockCreateSignedUrl
        .mockResolvedValueOnce({ data: { signedUrl: 'https://signed/img1' }, error: null })
        .mockResolvedValueOnce({ data: { signedUrl: 'https://signed/img2' }, error: null })

      const response = await GET(makeRequest(), makeParams('session-abc'))
      const body = await response.json()

      expect(mockFrom).toHaveBeenCalledWith('photos')
      expect(mockSelect).toHaveBeenCalledWith('*')
      expect(mockEq).toHaveBeenCalledWith('session_id', 'session-abc')
      expect(mockOrder).toHaveBeenCalledWith('upload_order', { ascending: true })
      expect(mockCreateSignedUrl).toHaveBeenCalledWith('session-abc/img1.jpg', 3600)
      expect(mockCreateSignedUrl).toHaveBeenCalledWith('session-abc/img2.jpg', 3600)
      expect(response.status).toBe(200)
      expect(body).toEqual({
        photos: [
          { id: 'p1', storage_path: 'session-abc/img1.jpg', upload_order: 1, signedUrl: 'https://signed/img1' },
          { id: 'p2', storage_path: 'session-abc/img2.jpg', upload_order: 2, signedUrl: 'https://signed/img2' },
        ],
      })
    })
  })

  describe('error handling', () => {
    it('returns 500 if database query fails', async () => {
      mockOrder.mockResolvedValue({
        data: null,
        error: { message: 'Connection refused' },
      })

      const response = await GET(makeRequest(), makeParams('session-abc'))
      const body = await response.json()

      expect(response.status).toBe(500)
      expect(body).toEqual({ error: 'Connection refused' })
    })

    it('returns 500 if signed URL generation fails', async () => {
      mockOrder.mockResolvedValue({
        data: [
          { id: 'p1', storage_path: 'session-abc/img1.jpg', upload_order: 1 },
        ],
        error: null,
      })
      mockCreateSignedUrl.mockResolvedValue({
        data: null,
        error: { message: 'Object not found' },
      })

      const response = await GET(makeRequest(), makeParams('session-abc'))
      const body = await response.json()

      expect(response.status).toBe(500)
      expect(body.error).toMatch(/Failed to generate signed URL/)
      expect(body.error).toMatch(/Object not found/)
    })
  })
})
