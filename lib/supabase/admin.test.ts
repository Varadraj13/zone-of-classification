jest.mock('@supabase/supabase-js', () => ({
  createClient: jest.fn(() => ({})),
}))

describe('createAdminClient', () => {
  const originalEnv = process.env

  beforeEach(() => {
    jest.resetModules()
    process.env = { ...originalEnv }
  })

  afterAll(() => {
    process.env = originalEnv
  })

  it('throws if SUPABASE_SERVICE_ROLE_KEY is not set', () => {
    delete process.env.SUPABASE_SERVICE_ROLE_KEY
    const { createAdminClient } = require('./admin')
    expect(() => createAdminClient()).toThrow('SUPABASE_SERVICE_ROLE_KEY is not set')
  })

  it('creates client when SUPABASE_SERVICE_ROLE_KEY is set', () => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://example.supabase.co'
    process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-key'
    const { createAdminClient } = require('./admin')
    const { createClient } = require('@supabase/supabase-js')
    createAdminClient()
    expect(createClient).toHaveBeenCalledWith(
      'https://example.supabase.co',
      'test-key'
    )
  })
})
