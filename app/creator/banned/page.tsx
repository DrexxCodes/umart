import { Metadata } from 'next'
import BannedClient from './client'

export const metadata: Metadata = {
  title: 'Account Restricted - U Mart',
  description: 'Your account has been restricted',
}

export default function BannedPage() {
  return <BannedClient />
}
