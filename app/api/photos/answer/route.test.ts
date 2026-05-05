import { PATCH } from './route'

const mockSelect = jest.fn()
const mockEq = jest.fn(() => ({ select: mockSelect }))
const mockUpdate = jest.fn(() => ({ eq: mockEq }))
const mockFrom = jest.fn(() => ({ update: mockUpdate }))

jest.mock('@/lib/supabase/server', () => ({
  createClient: jest.fn(() => Promise.resolve({ from: mockFrom })),
}))

function makeRequest(body: any) {
  return new Request('http://localhost/api/photos/answer', {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
}

describe('PATCH /api/photos/answer', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    mockSelect.mockResolvedValue({ data: [{}], error: null })
  })

  describe('validation', () => {
    it('returns 400 if photoId is missing', async () => {
      const response = await PATCH(makeRequest({ answer: 'yes' }))
      const body = await response.json()

      expect(response.status).toBe(400)
      expect(body.error).toMatch(/photoId/)
    })
  })

  describe('successful update', () => {
    it('updates the photo and returns success', async () => {
      const response = await PATCH(makeRequest({
        photoId: 'photo-123',
        answer: 'A building',
      }))
      const body = await response.json()

      expect(mockFrom).toHaveBeenCalledWith('photos')
      expect(mockUpdate).toHaveBeenCalledWith({ answer: 'A building' })
      expect(mockEq).toHaveBeenCalledWith('id', 'photo-123')
      expect(response.status).toBe(200)
      expect(body).toEqual({ success: true })
    })

    it('accepts empty string answer', async () => {
      const response = await PATCH(makeRequest({
        photoId: 'photo-123',
        answer: '',
      }))
      const body = await response.json()

      expect(response.status).toBe(200)
      expect(mockUpdate).toHaveBeenCalledWith({ answer: '' })
      expect(body).toEqual({ success: true })
    })
  })

  describe('error handling', () => {
    it('returns 500 if database update fails', async () => {
      mockSelect.mockResolvedValue({ data: null, error: { message: 'Row not found' } })

      const response = await PATCH(makeRequest({
        photoId: 'photo-123',
        answer: 'A building',
      }))
      const body = await response.json()

      expect(response.status).toBe(500)
      expect(body.error).toMatch(/Update failed/)
      expect(body.error).toMatch(/Row not found/)
    })
  })
})
