'use client'

import { useState, useRef, useEffect, useCallback, Suspense } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'

type PhotoEntry = {
  file: File
  photoId: string | null
  preview: string
  uploading: boolean
  error: string | null
}

function ClassifyContent() {
  const searchParams = useSearchParams()
  const sessionId = searchParams.get('session')
  const router = useRouter()

  const [stage, setStage] = useState<'upload' | 'classify'>('upload')
  const [photos, setPhotos] = useState<PhotoEntry[]>([])
  const [currentIndex, setCurrentIndex] = useState(0)

  const inputRef = useRef<HTMLInputElement>(null)
  const [dragOver, setDragOver] = useState(false)

  const anyUploading = photos.some((p) => p.uploading)
  const canClassify = photos.length > 0 && !anyUploading

  async function handleFiles(files: FileList) {
    const remaining = 40 - photos.length
    const toUpload = Array.from(files).slice(0, remaining)
    if (toUpload.length === 0) return

    const startIndex = photos.length
    const newEntries: PhotoEntry[] = toUpload.map((file) => ({
      file,
      photoId: null,
      preview: URL.createObjectURL(file),
      uploading: true,
      error: null,
    }))
    setPhotos((prev) => [...prev, ...newEntries])

    for (let i = 0; i < toUpload.length; i++) {
      const formData = new FormData()
      formData.append('file', toUpload[i])
      formData.append('sessionId', sessionId!)
      formData.append('uploadOrder', String(startIndex + i))

      try {
        const res = await fetch('/api/photos/upload', {
          method: 'POST',
          body: formData,
        })
        const data = await res.json()

        if (!res.ok) {
          setPhotos((prev) =>
            prev.map((p, idx) =>
              idx === startIndex + i
                ? { ...p, uploading: false, error: data.error }
                : p
            )
          )
          continue
        }

        setPhotos((prev) =>
          prev.map((p, idx) =>
            idx === startIndex + i
              ? { ...p, photoId: data.photoId, uploading: false }
              : p
          )
        )
      } catch {
        setPhotos((prev) =>
          prev.map((p, idx) =>
            idx === startIndex + i
              ? { ...p, uploading: false, error: 'Upload failed' }
              : p
          )
        )
      }
    }
  }

  const classify = useCallback(
    async (classification: 'intentional' | 'unintentional') => {
      const photo = photos[currentIndex]
      if (!photo?.photoId) return

      await fetch('/api/photos/classify', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ photoId: photo.photoId, classification }),
      })

      if (currentIndex + 1 >= photos.length) {
        router.push(`/answers?session=${sessionId}`)
      } else {
        setCurrentIndex((i) => i + 1)
      }
    },
    [photos, currentIndex, router, sessionId]
  )

  useEffect(() => {
    if (stage !== 'classify') return
    function handleKey(e: KeyboardEvent) {
      if (e.key === 'ArrowLeft') classify('intentional')
      if (e.key === 'ArrowRight') classify('unintentional')
    }
    window.addEventListener('keydown', handleKey)
    return () => window.removeEventListener('keydown', handleKey)
  }, [stage, classify])

  if (stage === 'classify') {
    const photo = photos[currentIndex]
    return (
      <div className="flex min-h-screen flex-col items-center bg-[#0f0f0f] px-6 py-12 font-mono text-white">
        <div className="mb-4 self-end text-sm text-zinc-400">
          {currentIndex + 1} / {photos.length}
        </div>
        <img
          src={photo.preview}
          alt=""
          className="max-h-[65vh] object-contain"
        />
        <div className="mt-8 flex gap-8">
          <button
            onClick={() => classify('intentional')}
            className="border border-white px-8 py-3 text-sm tracking-widest transition-colors hover:bg-white hover:text-black"
          >
            INTENTIONAL
          </button>
          <button
            onClick={() => classify('unintentional')}
            className="border border-white px-8 py-3 text-sm tracking-widest transition-colors hover:bg-white hover:text-black"
          >
            UNINTENTIONAL
          </button>
        </div>
      </div>
    )
  }

  return (
    <div className="flex min-h-screen flex-col items-center bg-[#0f0f0f] px-6 py-12 font-mono text-white">
      <h1 className="mb-8 text-3xl font-bold tracking-widest">UPLOAD</h1>

      <div
        onDragOver={(e) => {
          e.preventDefault()
          setDragOver(true)
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={(e) => {
          e.preventDefault()
          setDragOver(false)
          if (e.dataTransfer.files.length) handleFiles(e.dataTransfer.files)
        }}
        onClick={() => inputRef.current?.click()}
        className={`w-full max-w-2xl cursor-pointer rounded border-2 border-dashed p-8 text-center transition-colors ${
          dragOver
            ? 'border-white bg-white/10'
            : 'border-zinc-700 hover:border-zinc-500'
        }`}
      >
        <p className="text-sm text-zinc-500">
          drag & drop or click to upload
        </p>
        <p className="mt-1 text-xs text-zinc-600">
          {photos.length} / 40 photos
        </p>
        <input
          ref={inputRef}
          type="file"
          accept="image/*"
          multiple
          className="hidden"
          data-testid="photo-input"
          onChange={(e) => {
            if (e.target.files?.length) handleFiles(e.target.files)
            e.target.value = ''
          }}
        />
      </div>

      <div className="mt-6 grid w-full max-w-2xl grid-cols-6 gap-2">
        {photos.map((photo, i) => (
          <div
            key={i}
            className="relative aspect-square overflow-hidden rounded"
            style={{ width: 100 }}
          >
            <img
              src={photo.preview}
              alt=""
              className="h-full w-full object-cover"
            />
            {photo.uploading && (
              <div className="absolute inset-0 flex items-center justify-center bg-black/60">
                <span className="text-xs text-white">uploading...</span>
              </div>
            )}
            {photo.error && (
              <div className="absolute inset-0 flex items-center justify-center bg-red-900/60">
                <span className="text-xs text-red-300">error</span>
              </div>
            )}
          </div>
        ))}
      </div>

      {canClassify && (
        <button
          onClick={() => {
            setCurrentIndex(0)
            setStage('classify')
          }}
          className="mt-12 border border-white px-8 py-3 text-sm tracking-widest transition-colors hover:bg-white hover:text-black"
        >
          CLASSIFY YOUR PHOTOS
        </button>
      )}
    </div>
  )
}

export default function ClassifyPage() {
  return (
    <Suspense fallback={<div style={{background:'#0f0f0f', minHeight:'100vh', display:'flex', alignItems:'center', justifyContent:'center', color:'#666', fontFamily:'monospace'}}>loading...</div>}>
      <ClassifyContent />
    </Suspense>
  )
}
