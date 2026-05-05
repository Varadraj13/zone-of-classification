import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'

export async function GET(
  request: Request,
  { params }: { params: Promise<{ sessionId: string }> }
) {
  const { sessionId } = await params
  const supabase = await createClient()

  const { data: photos, error } = await supabase
    .from('photos')
    .select('*')
    .eq('session_id', sessionId)
    .order('upload_order', { ascending: true })

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 })
  }

  const photosWithUrls = []
  for (const photo of photos) {
    const { data: urlData, error: urlError } = await supabase.storage
      .from('photos')
      .createSignedUrl(photo.storage_path, 3600)

    if (urlError) {
      return NextResponse.json(
        { error: `Failed to generate signed URL: ${urlError.message}` },
        { status: 500 }
      )
    }

    photosWithUrls.push({ ...photo, signedUrl: urlData.signedUrl })
  }

  return NextResponse.json({ photos: photosWithUrls }, { status: 200 })
}
