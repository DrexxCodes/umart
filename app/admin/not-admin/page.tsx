import Link from 'next/link'
import { ShieldAlert } from 'lucide-react'
import { Button } from '@/components/ui/button'

export default function NotAdminPage() {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-background p-6">
      <div className="max-w-sm text-center space-y-4">
        <ShieldAlert className="w-12 h-12 mx-auto text-destructive" />
        <h1 className="text-2xl font-bold">Admins only</h1>
        <p className="text-sm text-muted-foreground">Your account doesn't have admin access.</p>
        <Button asChild>
          <Link href="/">Back to Umart</Link>
        </Button>
      </div>
    </div>
  )
}
