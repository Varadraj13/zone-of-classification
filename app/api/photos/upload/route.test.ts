import { POST } from './route'

// Mock crypto.randomUUID for deterministic paths
jest.mock('crypto', () => ({
  randomUUID: () => 'fixed-uuid-1234',
}))

const mockUpload = jest.fn()
const mockSingle = jest.fn()
const mockSelect = jest.fn(() => ({ single: mockSingle }))
const mockInsert = jest.fn(() => ({ select: mockSelect }))
const mockFrom = jest.fn(() => ({ insert: mockInsert }))

jest.mock('@/lib/supabase/server', () => ({
  createClient: jest.fn(() =>
    Promise.resolve({
      from: mockFrom,
      storage: { from: () => ({ upload: mockUpload }) },
    })
  ),
}))

function makeFormData(overrides: Record<string, any> = {}) {
  const defaults = {
    file: new File(['pixels'], 'photo.jpg', { type: 'image/jpeg' }),
    sessionId: 'session-abc',
    classification: 'intentional',
    uploadOrder: '1',
  }
  const merged = { ...defaults, ...overrides }

  const form = new FormData()
  if (merged.file !== null) form.append('file', merged.file)
  if (merged.sessionId !== null) form.append('sessionId', merged.sessionId)
  if (merged.classification !== null) form.append('classification', merged.classification)
  if (merged.uploadOrder !== null) form.append('uploadOrder', merged.uploadOrder)
  return form
}

function makeRequest(formData: FormData) {
  return new Request('http://localhost/api/photos/upload', {
    method: 'POST',
    body: formData,
  })
}

describe('POST /api/photos/upload', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    mockUpload.mockResolvedValue({ error: null })
    mockSingle.mockResolvedValue({ data: { id: 'photo-id-1' }, error: null })
  })

  describe('validation', () => {
    it('returns 400 if sessionId is missing', async () => {
      const form = makeFormData({ sessionId: null })
      const response = await POST(makeRequest(form))
      const body = await response.json()

      expect(response.status).toBe(400)
      expect(body.error).toMatch(/sessionId/i)
    })

    it('returns 400 if classification is invalid', async () => {
      const form = makeFormData({ classification: 'maybe' })
      const response = await POST(makeRequest(form))
      const body = await response.json()

      expect(response.status).toBe(400)
      expect(body.error).toMatch(/classification/)
    })

    it('returns 400 if file is missing', async () => {
      const form = makeFormData({ file: null })
      const response = await POST(makeRequest(form))
      const body = await response.json()

      expect(response.status).toBe(400)
      expect(body.error).toMatch(/file/)
    })

    it('returns 400 if file is not an image', async () => {
      const form = makeFormData({
        file: new File(['data'], 'doc.pdf', { type: 'application/pdf' }),
      })
      const response = await POST(makeRequest(form))
      const body = await response.json()

      expect(response.status).toBe(400)
      expect(body.error).toMatch(/image/)
    })
  })

  describe('successful upload', () => {
    it('accepts upload without classification (stores null)', async () => {
      const form = makeFormData({ classification: null })
      const response = await POST(makeRequest(form))
      const body = await response.json()

      expect(response.status).toBe(200)
      expect(mockInsert).toHaveBeenCalledWith(
        expect.objectContaining({ classification: null })
      )
      expect(body.photoId).toBe('photo-id-1')
    })

    it('uploads to storage with correct path and returns photoId', async () => {
      const form = makeFormData()
      const response = await POST(makeRequest(form))
      const body = await response.json()

      expect(mockUpload).toHaveBeenCalledWith(
        'session-abc/fixed-uuid-1234.jpg',
        expect.any(File),
        { contentType: 'image/jpeg' }
      )
      expect(mockFrom).toHaveBeenCalledWith('photos')
      expect(mockInsert).toHaveBeenCalledWith({
        session_id: 'session-abc',
        storage_path: 'session-abc/fixed-uuid-1234.jpg',
        original_filename: 'photo.jpg',
        classification: 'intentional',
        upload_order: 1,
      })
      expect(response.status).toBe(200)
      expect(body).toEqual({
        photoId: 'photo-id-1',
        storagePath: 'session-abc/fixed-uuid-1234.jpg',
      })
    })
  })

  describe('error handling', () => {
    it('returns 500 if storage upload fails', async () => {
      mockUpload.mockResolvedValue({ error: { message: 'Bucket full' } })

      const form = makeFormData()
      const response = await POST(makeRequest(form))
      const body = await response.json()

      expect(response.status).toBe(500)
      expect(body.error).toMatch(/Storage upload failed/)
      expect(body.error).toMatch(/Bucket full/)
    })

    it('returns 500 if database insert fails', async () => {
      mockSingle.mockResolvedValue({
        data: null,
        error: { message: 'Foreign key violation' },
      })

      const form = makeFormData()
      const response = await POST(makeRequest(form))
      const body = await response.json()

      expect(response.status).toBe(500)
      expect(body.error).toMatch(/Database insert failed/)
      expect(body.error).toMatch(/Foreign key violation/)
    })
  })
})
