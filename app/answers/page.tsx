'use client'

import { useState, useEffect, Suspense } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'

type AnswerPhoto = {
  id: string
  signedUrl: string
  answer: string
}

function AnswersContent() {
  const searchParams = useSearchParams()
  const sessionId = searchParams.get('session')
  const router = useRouter()

  const [photos, setPhotos] = useState<AnswerPhoto[]>([])
  const [currentIndex, setCurrentIndex] = useState(0)
  const [loading, setLoading] = useState(true)
  const [inputValue, setInputValue] = useState('')

  useEffect(() => {
    fetch(`/api/session/${sessionId}/photos`)
      .then((res) => res.json())
      .then((data) => {
        const unintentional = data.photos
          .filter((p: any) => p.classification === 'unintentional')
          .map((p: any) => ({ id: p.id, signedUrl: p.signedUrl, answer: '' }))
        setPhotos(unintentional)
        setLoading(false)
      })
  }, [sessionId])

  async function submitAnswer() {
    const photo = photos[currentIndex]
    if (!photo) return

    await fetch('/api/photos/answer', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ photoId: photo.id, answer: inputValue }),
    })

    setPhotos((prev) =>
      prev.map((p, i) => (i === currentIndex ? { ...p, answer: inputValue } : p))
    )
    setInputValue('')
    setCurrentIndex((i) => i + 1)
  }

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#0f0f0f] font-mono text-white">
        <p className="text-sm text-zinc-500">loading...</p>
      </div>
    )
  }

  const allAnswered = currentIndex >= photos.length

  if (allAnswered) {
    return (
      <div className="flex min-h-screen flex-col items-center bg-[#0f0f0f] px-6 py-12 font-mono text-white">
        <h1 className="mb-8 text-2xl font-bold tracking-widest">YOUR ANSWERS</h1>
        <div className="grid w-full max-w-3xl grid-cols-2 gap-6 sm:grid-cols-3">
          {photos.map((p, i) => (
            <div key={i} className="flex flex-col items-center gap-2">
              <img
                src={p.signedUrl}
                alt=""
                className="aspect-square w-full rounded object-cover"
              />
              <p className="text-center text-sm text-zinc-300">{p.answer}</p>
            </div>
          ))}
        </div>
        <button
          onClick={() => router.push(`/archive?session=${sessionId}`)}
          className="mt-12 border border-white px-8 py-3 text-sm tracking-widest transition-colors hover:bg-white hover:text-black"
        >
          SEE YOUR ARCHIVE
        </button>
      </div>
    )
  }

  const photo = photos[currentIndex]

  return (
    <div className="flex min-h-screen flex-col items-center bg-[#0f0f0f] px-6 py-12 font-mono text-white">
      <div className="mb-4 self-end text-sm text-zinc-400">
        {currentIndex + 1} / {photos.length}
      </div>
      <img src={photo.signedUrl} alt="" className="max-h-[65vh] object-contain" />

      <p className="mt-8 text-lg text-zinc-300">why did you take this photo?</p>

      <input
        type="text"
        placeholder="your answer..."
        value={inputValue}
        onChange={(e) => setInputValue(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') submitAnswer()
        }}
        className="mt-4 w-full max-w-md border-b border-zinc-600 bg-transparent px-2 py-2 text-center text-white outline-none focus:border-white"
      />

      <button
        onClick={submitAnswer}
        className="mt-8 border border-white px-8 py-3 text-sm tracking-widest transition-colors hover:bg-white hover:text-black"
      >
        NEXT
      </button>
    </div>
  )
}

export default function AnswersPage() {
  return (
    <Suspense fallback={<div style={{background:'#0f0f0f', minHeight:'100vh', display:'flex', alignItems:'center', justifyContent:'center', color:'#666', fontFamily:'monospace'}}>loading...</div>}>
      <AnswersContent />
    </Suspense>
  )
}
