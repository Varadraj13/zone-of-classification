import { POST } from './route'

const mockSingle = jest.fn()
const mockSelect = jest.fn(() => ({ single: mockSingle }))
const mockInsert = jest.fn(() => ({ select: mockSelect }))
const mockFrom = jest.fn(() => ({ insert: mockInsert }))

jest.mock('@/lib/supabase/server', () => ({
  createClient: jest.fn(() => Promise.resolve({ from: mockFrom })),
}))

describe('POST /api/session', () => {
  beforeEach(() => {
    jest.clearAllMocks()
  })

  it('returns sessionId on successful insert', async () => {
    mockSingle.mockResolvedValue({
      data: { id: 'abc-123' },
      error: null,
    })

    const response = await POST()
    const body = await response.json()

    expect(mockFrom).toHaveBeenCalledWith('sessions')
    expect(mockInsert).toHaveBeenCalledWith({})
    expect(mockSelect).toHaveBeenCalledWith('id')
    expect(response.status).toBe(200)
    expect(body).toEqual({ sessionId: 'abc-123' })
  })

  it('returns 500 with error message on failure', async () => {
    mockSingle.mockResolvedValue({
      data: null,
      error: { message: 'Database connection failed' },
    })

    const response = await POST()
    const body = await response.json()

    expect(response.status).toBe(500)
    expect(body).toEqual({ error: 'Database connection failed' })
  })
})
