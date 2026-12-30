'use client'

import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import { ArrowRight, Check, Eye, ImageOff, LayoutDashboard, MapPin, Plus, Share2 } from 'lucide-react'
import { useAuth } from '@/components/auth-provider'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'

interface CreatedProduct {
  title: string
  price: number
  images?: string[]
  condition?: string
  location?: string
  aiConfig?: { enabled?: boolean }
}

const CONFETTI_COLORS = ['#3b82f6', '#10b981', '#f59e0b', '#ef4444', '#8b5cf6']

function useConfetti() {
  const canvasRef = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const canvas = canvasRef.current
    const ctx = canvas?.getContext('2d')
    if (!canvas || !ctx || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return

    canvas.width = window.innerWidth
    canvas.height = window.innerHeight

    let particles = Array.from({ length: 120 }, () => ({
      x: Math.random() * canvas.width,
      y: -10 - Math.random() * 120,
      vx: (Math.random() - 0.5) * 6,
      vy: Math.random() * 3 + 2,
      color: CONFETTI_COLORS[Math.floor(Math.random() * CONFETTI_COLORS.length)],
      size: Math.random() * 6 + 3,
      rotation: Math.random() * Math.PI * 2,
      spin: (Math.random() - 0.5) * 0.2,
    }))
    let frame = 0

    const animate = () => {
      ctx.clearRect(0, 0, canvas.width, canvas.height)
      for (const p of particles) {
        p.x += p.vx
        p.y += p.vy
        p.vy += 0.08
        p.rotation += p.spin
        ctx.save()
        ctx.translate(p.x, p.y)
        ctx.rotate(p.rotation)
        ctx.fillStyle = p.color
        ctx.fillRect(-p.size / 2, -p.size / 4, p.size, p.size / 2)
        ctx.restore()
      }
      particles = particles.filter((p) => p.y <= canvas.height)
      if (particles.length) frame = requestAnimationFrame(animate)
    }
    animate()

    return () => cancelAnimationFrame(frame)
  }, [])

  return canvasRef
}

export default function SuccessClient() {
  const router = useRouter()
  const productId = useSearchParams().get('productId')
  const { user, loading: authLoading } = useAuth()
  const canvasRef = useConfetti()

  const [product, setProduct] = useState<CreatedProduct | null>(null)
  const [loading, setLoading] = useState(true)
  const [imageFailed, setImageFailed] = useState(false)
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    if (authLoading) return
    if (!user || !productId) {
      setLoading(false)
      return
    }
    let cancelled = false
    ;(async () => {
      try {
        const token = await user.getIdToken()
        const res = await fetch(`/api/creator/product/${encodeURIComponent(productId)}`, {
          headers: { Authorization: `Bearer ${token}` },
        })
        const result = await res.json()
        if (!cancelled && res.ok) setProduct(result.data)
      } catch (err) {
        console.error('[create/success] could not load product:', err)
      } finally {
        if (!cancelled) setLoading(false)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [authLoading, user, productId])

  const name = product?.title ?? 'Your product'
  const image = imageFailed ? undefined : product?.images?.[0]

  const share = async () => {
    const url = `${window.location.origin}/product/${productId}`
    try {
      if (navigator.share) {
        await navigator.share({ title: name, text: `${name} is on Umart`, url })
      } else {
        await navigator.clipboard.writeText(url)
        setCopied(true)
        setTimeout(() => setCopied(false), 2000)
      }
    } catch {
      // Share sheet dismissed or clipboard blocked: nothing to do
    }
  }

  const nextSteps = [
    product?.aiConfig?.enabled
      ? 'Clara will reply to buyers and handle price offers. You can take over any chat.'
      : "Reply quickly when buyers message you. We'll notify you.",
    'Share your listing link to reach buyers faster.',
    'Edit the price, photos or details any time from My Products.',
  ]

  return (
    <div className="relative flex min-h-screen items-center justify-center overflow-hidden bg-background px-4 py-10">
      <div className="hero-glow" />
      <canvas ref={canvasRef} className="pointer-events-none fixed inset-0 z-20" />

      <main className="relative z-10 w-full max-w-md space-y-6">
        <header className="fade-up space-y-3 text-center">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-green-500 text-white ring-8 ring-green-500/15">
            <Check className="h-7 w-7" strokeWidth={3} />
          </div>
          <h1 className="text-3xl font-bold tracking-tight">You're live!</h1>
          {loading ? (
            <div className="mx-auto h-5 w-64 animate-pulse rounded-full bg-muted" />
          ) : (
            <p className="text-balance text-muted-foreground">
              <span className="font-semibold text-foreground">{name}</span> has been created and buyers
              on Umart can now see it.
            </p>
          )}
        </header>

        <Card className="fade-up overflow-hidden p-0">
          <div className="relative aspect-[4/3] bg-muted">
            {loading ? (
              <div className="absolute inset-0 animate-pulse" />
            ) : image ? (
              // Plain img: listing photos can come from any host
              <img
                src={image}
                alt={name}
                onError={() => setImageFailed(true)}
                className="absolute inset-0 h-full w-full object-contain"
              />
            ) : (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-muted-foreground">
                <ImageOff className="h-8 w-8" />
                <span className="text-sm">No photo to show</span>
              </div>
            )}
          </div>

          {product && (
            <div className="space-y-2 p-5">
              <h2 className="break-words text-lg font-semibold leading-snug">{product.title}</h2>
              <p className="text-2xl font-bold text-price">
                ₦{Number(product.price).toLocaleString('en-NG')}
              </p>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground">
                {product.condition && <span className="capitalize">{product.condition}</span>}
                {product.location && (
                  <span className="flex items-center gap-1">
                    <MapPin className="h-3.5 w-3.5" />
                    {product.location}
                  </span>
                )}
              </div>
            </div>
          )}
        </Card>

        {productId && (
          <div className="grid grid-cols-2 gap-3">
            <Button size="lg" asChild>
              <Link href={`/product/${productId}`}>
                <Eye />
                View listing
              </Link>
            </Button>
            <Button size="lg" variant="outline" onClick={share}>
              {copied ? <Check /> : <Share2 />}
              {copied ? 'Link copied' : 'Share'}
            </Button>
          </div>
        )}

        <section className="space-y-3 rounded-2xl border border-border bg-card p-5">
          <h2 className="text-sm font-semibold">What happens now</h2>
          <ul className="space-y-2 text-sm text-muted-foreground">
            {nextSteps.map((step) => (
              <li key={step} className="flex gap-2">
                <ArrowRight className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                <span>{step}</span>
              </li>
            ))}
          </ul>
        </section>

        <div className="grid grid-cols-2 gap-3">
          <Button variant="ghost" onClick={() => router.push('/creator/product/create')}>
            <Plus />
            List another
          </Button>
          <Button variant="ghost" onClick={() => router.push('/creator/dashboard')}>
            <LayoutDashboard />
            Dashboard
          </Button>
        </div>
      </main>
    </div>
  )
}
