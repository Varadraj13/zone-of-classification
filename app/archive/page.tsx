'use client'

import { useState, useEffect, Suspense } from 'react'
import { useSearchParams } from 'next/navigation'

type ArchivePhoto = {
  id: string
  signedUrl: string
  classification: 'intentional' | 'unintentional'
  answer: string
}

type Quality = {
  name: string
  description: string
  label: string
}

type GrammarResult = {
  visual_grammar: string
  qualities: Quality[]
}

function ArchiveContent() {
  const searchParams = useSearchParams()
  const sessionId = searchParams.get('session')

  const [photos, setPhotos] = useState<ArchivePhoto[]>([])
  const [loading, setLoading] = useState(true)
  const [intentionalExpanded, setIntentionalExpanded] = useState(false)
  const [analyzing, setAnalyzing] = useState(false)
  const [grammarResult, setGrammarResult] = useState<GrammarResult | null>(null)

  useEffect(() => {
    fetch(`/api/session/${sessionId}/photos`)
      .then((res) => res.json())
      .then((data) => {
        setPhotos(
          data.photos.map((p: any) => ({
            id: p.id,
            signedUrl: p.signedUrl,
            classification: p.classification,
            answer: p.answer || '',
          }))
        )
        setLoading(false)
      })
  }, [sessionId])

  async function analyze() {
    setAnalyzing(true)
    try {
      const res = await fetch('/api/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sessionId }),
      })
      if (!res.ok) {
        const text = await res.text()
        throw new Error(`Analysis failed: ${text}`)
      }
      const data = await res.json()
      setGrammarResult(data.result)
    } catch (err) {
      console.error(err)
    } finally {
      setAnalyzing(false)
    }
  }

  const intentional = photos.filter((p) => p.classification === 'intentional')
  const unintentional = photos.filter((p) => p.classification === 'unintentional')

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#0f0f0f] font-mono text-white">
        <p className="text-sm text-zinc-500">loading...</p>
      </div>
    )
  }

  return (
    <div className="flex min-h-screen flex-col bg-[#0f0f0f] px-6 py-12 font-mono text-white">
      <div className="flex w-full gap-6">
        {/* INTENTIONAL column */}
        <div style={{ width: intentionalExpanded ? '50%' : '25%', transition: 'width 0.3s ease' }}>
          <div className="mb-4 flex items-baseline gap-2">
            <h2 className="text-sm font-bold tracking-widest">INTENTIONAL</h2>
            <span className="text-xs text-zinc-500">({intentional.length} photos)</span>
            <button
              onClick={() => setIntentionalExpanded((v) => !v)}
              className="ml-auto text-xs text-zinc-400 hover:text-white"
            >
              {intentionalExpanded ? 'COLLAPSE \u2199' : 'EXPAND \u2197'}
            </button>
          </div>
          <div className="grid grid-cols-3 gap-2">
            {intentional.map((p) => (
              <img
                key={p.id}
                src={p.signedUrl}
                alt=""
                className="aspect-square w-full rounded object-cover opacity-60"
              />
            ))}
          </div>
        </div>

        {/* UNINTENTIONAL column */}
        <div style={{ width: intentionalExpanded ? '50%' : '75%', transition: 'width 0.3s ease' }}>
          <div className="mb-4 flex items-baseline gap-2">
            <h2 className="text-sm font-bold tracking-widest">UNINTENTIONAL</h2>
            <span className="text-xs text-zinc-500">({unintentional.length} photos)</span>
          </div>
          <div className="grid grid-cols-3 gap-4">
            {unintentional.map((p) => (
              <div key={p.id} className="flex flex-col gap-1">
                <img
                  src={p.signedUrl}
                  alt=""
                  className="aspect-square w-full rounded object-cover"
                />
                {p.answer && (
                  <p className="text-xs text-zinc-400">{p.answer}</p>
                )}
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="mt-12 flex flex-col items-center">
        <button
          disabled={analyzing}
          onClick={analyze}
          className="border border-white px-8 py-3 text-sm tracking-widest transition-colors hover:bg-white hover:text-black disabled:cursor-not-allowed disabled:opacity-50"
        >
          {analyzing ? 'analyzing...' : 'ANALYZE MY VISUAL GRAMMAR'}
        </button>

        <div data-testid="grammar-result">
          {grammarResult && (
            <div className="mt-10 flex flex-col items-center gap-8" style={{ animation: 'fadeIn 0.6s ease' }}>
              <p className="max-w-2xl text-center text-xl leading-relaxed text-zinc-200">
                {grammarResult.visual_grammar}
              </p>

              <div className="grid w-full max-w-3xl grid-cols-1 gap-4 sm:grid-cols-2">
                {grammarResult.qualities.map((q, i) => (
                  <div
                    key={i}
                    className="rounded border border-zinc-800 bg-zinc-900/50 p-5"
                    style={{ animation: `fadeIn 0.6s ease ${0.2 * (i + 1)}s both` }}
                  >
                    <h3 className="text-sm font-bold tracking-widest text-white">{q.name}</h3>
                    <p className="mt-2 text-sm leading-relaxed text-zinc-400">{q.description}</p>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

export default function ArchivePage() {
  return (
    <Suspense fallback={<div style={{background:'#0f0f0f', minHeight:'100vh', display:'flex', alignItems:'center', justifyContent:'center', color:'#666', fontFamily:'monospace'}}>loading...</div>}>
      <ArchiveContent />
    </Suspense>
  )
}
