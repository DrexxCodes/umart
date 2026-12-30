import Image from 'next/image'
import Link from 'next/link'
import { Button } from '@/components/ui/button'

export default function NotAdminPage() {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-background p-6">
      <div className="max-w-sm text-center space-y-4">
        <Image
          src="/not-admin.webp"
          alt="A man at the wheel of a car giving a suspicious stare"
          width={224}
          height={224}
          priority
          className="mx-auto h-56 w-56 rounded-2xl object-cover"
        />
        <h1 className="text-2xl font-bold">Admins only</h1>
        <p className="text-base font-medium italic">&ldquo;You know something is here, but you just can&apos;t prove it.&rdquo;</p>
        <p className="text-sm text-muted-foreground">Your account doesn't have admin access.</p>
        <Button asChild>
          <Link href="/">Back to Umart</Link>
        </Button>
      </div>
    </div>
  )
}
