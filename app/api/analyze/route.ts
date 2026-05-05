import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import Anthropic from '@anthropic-ai/sdk'
import sharp from 'sharp'

const SYSTEM_PROMPT = `You are analyzing a set of photographs taken by the same person. They have classified these photos as UNINTENTIONAL — taken because something subconscious was pulling them, privately beautiful in a way others might not notice.

For each photo, the photographer has written why they think they took it. These written reasons are your most important signal.

Analyze ALL the unintentional photos together. Do not describe each one individually. Identify the shared visual grammar — the underlying qualities that connect them at the level of essence, not subject matter.

Return JSON only, no other text:
{
  "visual_grammar": "one precise sentence capturing the overall grammar",
  "qualities": [
    {
      "name": "precise quality name",
      "description": "what you see across the images",
      "label": "one short phrase"
    }
  ]
}

Return only the raw JSON object. No markdown, no code fences, no backticks, no explanation. Start your response with { and end with }.`

export async function POST(request: Request) {
  const { sessionId } = await request.json()
  console.log('[analyze] Starting analysis for session:', sessionId)

  if (!sessionId) {
    return NextResponse.json(
      { error: 'sessionId is required' },
      { status: 400 }
    )
  }

  const supabase = await createClient()

  // 1. Fetch all photos for the session
  const { data: photos, error: dbError } = await supabase
    .from('photos')
    .select('*')
    .eq('session_id', sessionId)
    .order('upload_order', { ascending: true })

  if (dbError) {
    console.error('[analyze] DB error fetching photos:', dbError)
    return NextResponse.json(
      { error: `Failed to fetch photos: ${dbError.message}` },
      { status: 500 }
    )
  }

  // 2. Filter to unintentional photos only
  const unintentional = photos.filter(
    (p: any) => p.classification === 'unintentional'
  )

  console.log(`[analyze] Found ${photos.length} total photos, ${unintentional.length} unintentional`)

  // 3. Generate signed URLs and fetch image data
  const imageBlocks: any[] = []
  const answerLines: string[] = []

  for (let i = 0; i < unintentional.length; i++) {
    const photo = unintentional[i]

    const { data: urlData, error: urlError } = await supabase.storage
      .from('photos')
      .createSignedUrl(photo.storage_path, 3600)

    if (urlError) {
      console.error(`[analyze] Signed URL error for photo ${i + 1} (${photo.storage_path}):`, urlError)
      return NextResponse.json(
        { error: `Failed to generate signed URL: ${urlError.message}` },
        { status: 500 }
      )
    }

    console.log(`[analyze] Signed URL ${i + 1}/${unintentional.length}: OK (${photo.storage_path})`)

    // 4. Fetch image and convert to base64
    const imageResponse = await fetch(urlData.signedUrl)
    const contentType = imageResponse.headers.get('content-type') || 'image/jpeg'

    console.log(`[analyze] Image fetch ${i + 1}/${unintentional.length}: status=${imageResponse.status}, content-type=${contentType}, size=${imageResponse.headers.get('content-length') || 'unknown'}`)

    if (!imageResponse.ok) {
      console.error(`[analyze] Image fetch failed for photo ${i + 1}: HTTP ${imageResponse.status}`)
      return NextResponse.json(
        { error: `Failed to fetch image ${i + 1}: HTTP ${imageResponse.status}` },
        { status: 500 }
      )
    }

    const arrayBuffer = await imageResponse.arrayBuffer()
    const originalBuffer = Buffer.from(arrayBuffer)

    console.log(`[analyze] Image ${i + 1} original size: ${originalBuffer.length} bytes`)

    // Resize to max 1024px on longest side, convert to JPEG quality 80
    const compressedBuffer = await sharp(originalBuffer)
      .resize(1024, 1024, { fit: 'inside' })
      .jpeg({ quality: 80 })
      .toBuffer()

    const base64 = compressedBuffer.toString('base64')

    console.log(`[analyze] Image ${i + 1} compressed size: ${compressedBuffer.length} bytes, base64 length: ${base64.length} chars`)

    imageBlocks.push({
      type: 'image',
      source: {
        type: 'base64',
        media_type: 'image/jpeg',
        data: base64,
      },
    })

    // Collect answer context
    const answer = photo.answer || ''
    answerLines.push(`Photo ${i + 1}: "${answer}"`)
  }

  // 5. Build Claude message
  const userContent = [
    ...imageBlocks,
    {
      type: 'text',
      text: `The photographer's written reasons for each photo:\n${answerLines.join('\n')}`,
    },
  ]

  console.log(`[analyze] Built Claude message: ${imageBlocks.length} image blocks, ${answerLines.length} answer lines`)
  console.log(`[analyze] Answer context:`, answerLines)

  const anthropic = new Anthropic()

  let claudeResponse
  try {
    console.log('[analyze] Calling Anthropic API (claude-sonnet-4-6)...')
    claudeResponse = await anthropic.messages.create({
      model: 'claude-sonnet-4-6',
      max_tokens: 1024,
      system: SYSTEM_PROMPT,
      messages: [{ role: 'user', content: userContent }],
    })
    console.log('[analyze] Anthropic response received:', JSON.stringify({
      id: claudeResponse.id,
      model: claudeResponse.model,
      stop_reason: claudeResponse.stop_reason,
      usage: claudeResponse.usage,
      content_types: claudeResponse.content.map((c: any) => c.type),
    }))
  } catch (err: any) {
    console.error('[analyze] Anthropic API error:', err.message)
    console.error('[analyze] Full error:', JSON.stringify(err, Object.getOwnPropertyNames(err)))
    return NextResponse.json(
      { error: `Anthropic API error: ${err.message}` },
      { status: 500 }
    )
  }

  // 6. Parse JSON response
  const responseText = claudeResponse.content[0].type === 'text'
    ? claudeResponse.content[0].text
    : ''

  console.log('[analyze] Raw Claude response text:', responseText)

  // Strip markdown code fences if present (e.g. ```json ... ```)
  const cleanedText = responseText
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/```\s*$/i, '')
    .trim()

  console.log('[analyze] Cleaned text:', cleanedText)

  let result
  try {
    result = JSON.parse(cleanedText)
    console.log('[analyze] Parsed result:', JSON.stringify(result))
  } catch (parseErr: any) {
    console.error('[analyze] JSON parse error:', parseErr.message)
    console.error('[analyze] Text that failed to parse:', responseText)
    return NextResponse.json(
      { error: `Failed to parse Claude response as JSON: ${parseErr.message}` },
      { status: 500 }
    )
  }

  // 7. Save to grammar_results table (use admin client to bypass RLS)
  const admin = createAdminClient()
  const { error: saveError } = await admin
    .from('grammar_results')
    .insert({
      session_id: sessionId,
      visual_grammar: result.visual_grammar,
      qualities: result.qualities,
    })
    .select()

  if (saveError) {
    console.error('[analyze] Save error:', saveError)
    return NextResponse.json(
      { error: `Failed to save result: ${saveError.message}` },
      { status: 500 }
    )
  }

  console.log('[analyze] Result saved to grammar_results. Done.')

  // 8. Return the result
  return NextResponse.json({ result }, { status: 200 })
}
