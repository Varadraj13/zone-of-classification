import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'

export async function PATCH(request: Request) {
  const body = await request.json()
  const { photoId, classification } = body

  if (!photoId) {
    return NextResponse.json(
      { error: 'photoId is required' },
      { status: 400 }
    )
  }

  if (classification !== 'intentional' && classification !== 'unintentional') {
    return NextResponse.json(
      { error: 'classification must be "intentional" or "unintentional"' },
      { status: 400 }
    )
  }

  const supabase = await createClient()

  const { error } = await supabase
    .from('photos')
    .update({ classification })
    .eq('id', photoId)

  if (error) {
    return NextResponse.json(
      { error: `Update failed: ${error.message}` },
      { status: 500 }
    )
  }

  return NextResponse.json({ success: true }, { status: 200 })
}
