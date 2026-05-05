import { createClient } from './client'

jest.mock('@supabase/ssr', () => ({
  createBrowserClient: jest.fn(() => ({ mock: 'browser-client' })),
}))

describe('browser createClient', () => {
  beforeAll(() => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://test.supabase.co'
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'test-anon-key'
  })

  it('returns a Supabase browser client configured with env vars', () => {
    const { createBrowserClient } = require('@supabase/ssr')
    const client = createClient()

    expect(createBrowserClient).toHaveBeenCalledWith(
      'https://test.supabase.co',
      'test-anon-key'
    )
    expect(client).toEqual({ mock: 'browser-client' })
  })
})
