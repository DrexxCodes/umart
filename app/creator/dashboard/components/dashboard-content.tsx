'use client'

import { Package, Clock, CheckCircle, ShoppingBag, TrendingUp, ArrowRight } from 'lucide-react'
import Link from 'next/link'
import dynamic from 'next/dynamic'
import { Greeting } from './Greeting'
import { StatCard } from './stat-card'

// Charts are heavy: load them after the numbers are on screen
const SalesChart = dynamic(() => import('./charts').then((m) => m.SalesChart), { ssr: false, loading: () => <div className="h-60 animate-pulse rounded-xl bg-muted" /> })
const StatusDonut = dynamic(() => import('./charts').then((m) => m.StatusDonut), { ssr: false, loading: () => <div className="h-[170px]" /> })

interface Product {
  id: string
  title: string
  price: number
  status: string
  category: string
  images: string[]
  createdAt: string | null
}

interface Transaction {
  refId: string
  grandPrice: number
  sellerPayout: number
  status: string
  buyerName: string | null
  createdAt: string | null
}

interface CreatorData {
  displayName: string | null
  username: string | null
  email: string | null
  photoURL: string | null
  productsUploaded: number
  pending: number
  pendingPayments: number
  totalEscrowPaid: number
  totalEscrowPaidCount: number
  recentProducts: Product[]
  recentTransactions: Transaction[]
  salesSeries?: { date: string; total: number }[]
  statusBreakdown?: { status: string; count: number }[]
}

const money = (n: number) => `₦${Number(n || 0).toLocaleString('en-NG', { maximumFractionDigits: 2 })}`
const day = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString('en-NG', { day: 'numeric', month: 'short' }) : '—')

const statusStyles: Record<string, string> = {
  active: 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400',
  paid: 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400',
  pending: 'bg-amber-500/10 text-amber-700 dark:text-amber-400',
  disputing: 'bg-red-500/10 text-red-700 dark:text-red-400',
}
const pill = (status: string) => `inline-block rounded-full px-2.5 py-0.5 text-xs font-semibold capitalize ${statusStyles[status] ?? 'bg-muted text-muted-foreground'}`

function Panel({ title, href, tour, className = '', children }: { title: string; href?: string; tour?: string; className?: string; children: React.ReactNode }) {
  return (
    <section data-tour={tour} className={`rounded-2xl bg-card p-5 ${className}`}>
      <div className="mb-4 flex items-center justify-between">
        <h2 className="font-bold">{title}</h2>
        {href && (
          <Link href={href} className="flex items-center gap-1 text-xs font-semibold text-primary hover:underline">
            View all <ArrowRight className="h-3 w-3" />
          </Link>
        )}
      </div>
      {children}
    </section>
  )
}

function Empty({ icon: Icon, text }: { icon: typeof Package; text: string }) {
  return (
    <div className="flex flex-col items-center gap-2 py-10 text-center text-sm text-muted-foreground">
      <Icon className="h-8 w-8 opacity-40" />
      {text}
    </div>
  )
}

export function DashboardContent({ data }: { data: CreatorData }) {
  const series = data.salesSeries ?? []
  const breakdown = data.statusBreakdown ?? []
  const fortnight = series.reduce((sum, d) => sum + d.total, 0)

  return (
    <div className="space-y-4">
      <section className="rounded-2xl bg-card px-6 py-5">
        <Greeting name={data.displayName} username={data.username} />
      </section>

      <section data-tour="stats" className="grid grid-cols-2 gap-4 xl:grid-cols-4">
        <StatCard label="Products Listed" value={data.productsUploaded} sub="total listings" icon={Package} accent="blue" />
        <StatCard label="Pending Escrow" value={money(data.pending)} sub={`${data.pendingPayments} unpaid invoice${data.pendingPayments !== 1 ? 's' : ''}`} icon={Clock} accent="amber" />
        <StatCard label="Total Earned" value={money(data.totalEscrowPaid)} sub="seller payout received" icon={TrendingUp} accent="green" />
        <StatCard label="Completed Sales" value={data.totalEscrowPaidCount} sub="paid transactions" icon={CheckCircle} accent="violet" />
      </section>

      <div className="grid gap-4 xl:grid-cols-3">
        <Panel title="Sales overview" tour="sales-chart" className="xl:col-span-2">
          <p className="-mt-2 mb-3 text-sm text-muted-foreground">{money(fortnight)} in the last 14 days</p>
          {fortnight > 0 ? <SalesChart data={series} /> : <Empty icon={TrendingUp} text="Paid sales will chart here." />}
        </Panel>

        <Panel title="Order status">
          {breakdown.length ? (
            <>
              <StatusDonut data={breakdown} />
              <ul className="mt-3 space-y-1.5 text-sm">
                {breakdown.map((b) => (
                  <li key={b.status} className="flex justify-between">
                    <span className={pill(b.status)}>{b.status}</span>
                    <span className="font-semibold tabular-nums">{b.count}</span>
                  </li>
                ))}
              </ul>
            </>
          ) : (
            <Empty icon={CheckCircle} text="No orders yet." />
          )}
        </Panel>
      </div>

      <Panel title="Recent orders" href="/creator/transactions">
        {data.recentTransactions.length === 0 ? (
          <Empty icon={TrendingUp} text="No sales yet." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[520px] text-sm">
              <thead>
                <tr className="border-b border-border text-left text-xs text-muted-foreground">
                  <th className="pb-2 font-medium">Buyer</th>
                  <th className="pb-2 font-medium">Reference</th>
                  <th className="pb-2 font-medium">Date</th>
                  <th className="pb-2 font-medium">Status</th>
                  <th className="pb-2 text-right font-medium">Payout</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {data.recentTransactions.map((tx) => (
                  <tr key={tx.refId}>
                    <td className="py-3 font-medium">{tx.buyerName ?? 'Anonymous buyer'}</td>
                    <td className="py-3 font-mono text-xs text-muted-foreground">{tx.refId}</td>
                    <td className="py-3 text-muted-foreground">{day(tx.createdAt)}</td>
                    <td className="py-3"><span className={pill(tx.status)}>{tx.status}</span></td>
                    <td className="py-3 text-right font-semibold tabular-nums">{money(tx.sellerPayout)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>

      <Panel title="Recent listings" href="/creator/product/my-products">
        {data.recentProducts.length === 0 ? (
          <div className="flex flex-col items-center gap-3 py-10 text-center">
            <ShoppingBag className="h-8 w-8 text-muted-foreground/40" />
            <p className="text-sm text-muted-foreground">No products yet</p>
            <Link href="/creator/product/create" className="rounded-full bg-ink px-4 py-2 text-sm font-semibold text-ink-foreground">
              Create your first listing
            </Link>
          </div>
        ) : (
          <ul className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
            {data.recentProducts.map((p, i) => (
              <li key={p.id ?? i} className="rounded-xl border border-border p-2">
                <div className="aspect-[4/3] overflow-hidden rounded-lg bg-muted">
                  {p.images[0] ? <img src={p.images[0]} alt={p.title} loading="lazy" className="h-full w-full object-cover" /> : <Package className="m-auto mt-8 h-5 w-5 text-muted-foreground" />}
                </div>
                <p className="mt-2 truncate text-sm font-semibold">{p.title}</p>
                <div className="mt-1 flex items-center justify-between gap-1">
                  <span className="text-sm font-bold text-price">{money(p.price)}</span>
                  <span className={pill(p.status)}>{p.status}</span>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </div>
  )
}
