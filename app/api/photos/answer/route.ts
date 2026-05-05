import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'

export async function PATCH(request: Request) {
  const body = await request.json()
  const { photoId, answer } = body

  console.log('[PATCH /api/photos/answer] Received:', { photoId, answer })

  if (!photoId) {
    return NextResponse.json(
      { error: 'photoId is required' },
      { status: 400 }
    )
  }

  const supabase = await createClient()

  const { data, error, count } = await supabase
    .from('photos')
    .update({ answer: answer })
    .eq('id', photoId)
    .select()

  console.log('[PATCH /api/photos/answer] Supabase response:', { data, error, count })

  if (error) {
    return NextResponse.json(
      { error: `Update failed: ${error.message}` },
      { status: 500 }
    )
  }

  if (!data || data.length === 0) {
    console.log('[PATCH /api/photos/answer] No rows updated — check RLS policies or photoId')
  }

  return NextResponse.json({ success: true }, { status: 200 })
}
