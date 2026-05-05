import { PATCH } from './route'

const mockEq = jest.fn()
const mockUpdate = jest.fn(() => ({ eq: mockEq }))
const mockFrom = jest.fn(() => ({ update: mockUpdate }))

jest.mock('@/lib/supabase/server', () => ({
  createClient: jest.fn(() => Promise.resolve({ from: mockFrom })),
}))

function makeRequest(body: any) {
  return new Request('http://localhost/api/photos/classify', {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
}

describe('PATCH /api/photos/classify', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    mockEq.mockResolvedValue({ error: null })
  })

  describe('validation', () => {
    it('returns 400 if photoId is missing', async () => {
      const response = await PATCH(makeRequest({ classification: 'intentional' }))
      const body = await response.json()

      expect(response.status).toBe(400)
      expect(body.error).toMatch(/photoId/)
    })

    it('returns 400 if classification is invalid', async () => {
      const response = await PATCH(makeRequest({ photoId: 'p1', classification: 'maybe' }))
      const body = await response.json()

      expect(response.status).toBe(400)
      expect(body.error).toMatch(/classification/)
    })
  })

  describe('successful update', () => {
    it('updates classification and returns success', async () => {
      const response = await PATCH(makeRequest({
        photoId: 'photo-123',
        classification: 'unintentional',
      }))
      const body = await response.json()

      expect(mockFrom).toHaveBeenCalledWith('photos')
      expect(mockUpdate).toHaveBeenCalledWith({ classification: 'unintentional' })
      expect(mockEq).toHaveBeenCalledWith('id', 'photo-123')
      expect(response.status).toBe(200)
      expect(body).toEqual({ success: true })
    })
  })

  describe('error handling', () => {
    it('returns 500 if database update fails', async () => {
      mockEq.mockResolvedValue({ error: { message: 'Row not found' } })

      const response = await PATCH(makeRequest({
        photoId: 'photo-123',
        classification: 'intentional',
      }))
      const body = await response.json()

      expect(response.status).toBe(500)
      expect(body.error).toMatch(/Update failed/)
      expect(body.error).toMatch(/Row not found/)
    })
  })
})
