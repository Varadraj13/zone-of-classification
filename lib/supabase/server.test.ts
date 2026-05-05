import { createClient } from './server'

const mockCookieStore = {
  getAll: jest.fn(() => [{ name: 'session', value: 'abc123' }]),
}

jest.mock('next/headers', () => ({
  cookies: jest.fn(() => Promise.resolve(mockCookieStore)),
}))

jest.mock('@supabase/ssr', () => ({
  createServerClient: jest.fn(() => ({ mock: 'server-client' })),
}))

describe('server createClient', () => {
  beforeAll(() => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://test.supabase.co'
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'test-anon-key'
  })

  it('returns a Supabase server client configured with env vars and cookies', async () => {
    const { createServerClient } = require('@supabase/ssr')
    const client = await createClient()

    expect(createServerClient).toHaveBeenCalledWith(
      'https://test.supabase.co',
      'test-anon-key',
      {
        cookies: {
          getAll: expect.any(Function),
        },
      }
    )
    expect(client).toEqual({ mock: 'server-client' })
  })

  it('cookies.getAll delegates to the Next.js cookie store', async () => {
    const { createServerClient } = require('@supabase/ssr')
    await createClient()

    const cookiesConfig = createServerClient.mock.calls[0][2].cookies
    const result = cookiesConfig.getAll()

    expect(result).toEqual([{ name: 'session', value: 'abc123' }])
  })
})
