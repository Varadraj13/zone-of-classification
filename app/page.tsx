'use client'

import { useState, useEffect } from 'react'
import { useRouter } from 'next/navigation'

export default function Home() {
  const [sessionId, setSessionId] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const router = useRouter()

  useEffect(() => {
    fetch('/api/session', { method: 'POST' })
      .then((res) => res.json())
      .then((data) => {
        setSessionId(data.sessionId)
        setLoading(false)
      })
  }, [])

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-[#0f0f0f] font-mono text-white">
      <h1 className="text-4xl font-bold tracking-widest">
        THE ZONE OF CLASSIFICATION
      </h1>
      <p className="mt-4 text-lg text-zinc-400">
        upload your photos. classify your attention.
      </p>
      {loading ? (
        <p className="mt-8 text-sm text-zinc-500">initializing...</p>
      ) : (
        <button
          onClick={() => router.push(`/classify?session=${sessionId}`)}
          className="mt-8 border border-white px-8 py-3 text-sm tracking-widest transition-colors hover:bg-white hover:text-black"
        >
          BEGIN
        </button>
      )}
    </div>
  )
}
