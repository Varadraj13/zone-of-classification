import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import crypto from 'crypto'

export async function POST(request: Request) {
  const formData = await request.formData()
  const file = formData.get('file') as File | null
  const sessionId = formData.get('sessionId') as string | null
  const classification = formData.get('classification') as string | null
  const uploadOrder = Number(formData.get('uploadOrder'))

  if (!sessionId) {
    return NextResponse.json({ error: 'sessionId is required' }, { status: 400 })
  }

  if (classification !== null && classification !== 'intentional' && classification !== 'unintentional') {
    return NextResponse.json(
      { error: 'classification must be "intentional" or "unintentional"' },
      { status: 400 }
    )
  }

  if (!file || !file.type.startsWith('image/')) {
    return NextResponse.json(
      { error: 'file is required and must be an image' },
      { status: 400 }
    )
  }

  const ext = file.name.split('.').pop()
  const storagePath = `${sessionId}/${crypto.randomUUID()}.${ext}`

  const supabase = await createClient()

  const { error: storageError } = await supabase.storage
    .from('photos')
    .upload(storagePath, file, { contentType: file.type })

  if (storageError) {
    return NextResponse.json(
      { error: `Storage upload failed: ${storageError.message}` },
      { status: 500 }
    )
  }

  const { data, error } = await supabase
    .from('photos')
    .insert({
      session_id: sessionId,
      storage_path: storagePath,
      original_filename: file.name,
      classification: classification,
      upload_order: uploadOrder,
    })
    .select('id')
    .single()

  if (error) {
    return NextResponse.json(
      { error: `Database insert failed: ${error.message}` },
      { status: 500 }
    )
  }

  return NextResponse.json({ photoId: data.id, storagePath }, { status: 200 })
}
