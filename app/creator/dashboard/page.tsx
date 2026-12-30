import { Metadata } from 'next'
import DashboardClient from './client'

export const metadata: Metadata = {
  title: 'Dashboard - U Mart Creator',
  description: 'Creator dashboard for U Mart',
}

export default function DashboardPage() {
  return <DashboardClient />
}
