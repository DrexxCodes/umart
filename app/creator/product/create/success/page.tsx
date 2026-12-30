import { Metadata } from 'next'
import SuccessClient from './client'
import { Suspense } from 'react'

export const metadata: Metadata = {
  title: 'Listing Live - Umart',
  description: 'Your product is now live on Umart.',
}

export default function SuccessPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center">
          Loading...
        </div>
      }
    >
      <SuccessClient />
    </Suspense>
  )
}
