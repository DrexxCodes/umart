import type { Metadata } from 'next'
import Image from 'next/image'
import Link from 'next/link'
import { Button } from '@/components/ui/button'

export const metadata: Metadata = {
  title: 'Page not found - Umart',
}

export default function NotFound() {
  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-background">
      <div className="hero-glow" />
      <div className="relative flex min-h-full items-center justify-center p-6">
        <div className="fade-up max-w-sm space-y-4 text-center">
          <Image
            src="/404.jpg"
            alt="A man at the wheel of a car giving a suspicious stare"
            width={224}
            height={224}
            priority
            className="mx-auto h-56 w-56 rounded-2xl object-cover"
          />
          <p className="text-6xl font-black tracking-tight text-primary">404</p>
          <h1 className="text-2xl font-bold">Oga, where you dey go?</h1>
          {/* <p className="text-balance text-muted-foreground">
            This page doesn&apos;t exist. We checked the boot, the glovebox and under the seat.
            Nothing.
          </p> */}
          <p className="text-sm italic text-muted-foreground">
            Either the link is wrong, or somebody bought the page and didn&apos;t tell us.
          </p>
          <div className="flex flex-col gap-3 pt-2 sm:flex-row sm:justify-center">
            <Button size="lg" asChild>
              <Link href="/">Carry me home</Link>
            </Button>
            <Button size="lg" variant="outline" asChild>
              <Link href="/categories">Browse categories</Link>
            </Button>
          </div>
        </div>
      </div>
    </div>
  )
}
