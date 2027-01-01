'use client'

import * as Dialog from '@radix-ui/react-dialog'
import { LineChart as ChartIcon, X } from 'lucide-react'
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'

export interface PricePoint { price: number; at: number }

const naira = (n: number) => `₦${n.toLocaleString('en-NG')}`
const day = (at: number) => new Date(at).toLocaleDateString('en-NG', { day: 'numeric', month: 'short', year: '2-digit' })

export function PriceHistory({ price, history }: { price: number; history?: PricePoint[] }) {
  const points = [...(history ?? [])].sort((a, b) => a.at - b.at)
  // Carry the last price to today so the line reaches the present
  const data = points.length ? [...points, { price, at: Date.now() }] : []

  return (
    <Dialog.Root>
      <Dialog.Trigger className="mt-2 flex items-center gap-1.5 text-sm font-semibold text-primary hover:underline">
        <ChartIcon className="h-4 w-4" /> View price graph
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-[60] bg-black/60" />
        <Dialog.Content aria-describedby={undefined} className="fixed left-1/2 top-1/2 z-[70] w-[calc(100%-2rem)] max-w-lg -translate-x-1/2 -translate-y-1/2 rounded-3xl border border-border bg-background p-4">
          <div className="mb-3 flex items-center justify-between">
            <Dialog.Title className="font-bold">Price movement</Dialog.Title>
            <Dialog.Close aria-label="Close" className="flex h-10 w-10 items-center justify-center rounded-full hover:bg-muted">
              <X className="h-5 w-5" />
            </Dialog.Close>
          </div>
          {data.length ? (
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={data} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                  <CartesianGrid stroke="var(--border)" vertical={false} />
                  <XAxis dataKey="at" type="number" domain={['dataMin', 'dataMax']} tickFormatter={day} tick={{ fontSize: 11 }} minTickGap={32} />
                  <YAxis width={64} tick={{ fontSize: 11 }} domain={['auto', 'auto']} tickFormatter={(n: number) => `₦${Intl.NumberFormat('en', { notation: 'compact' }).format(n)}`} />
                  <Tooltip formatter={(n) => [naira(Number(n)), 'Price']} labelFormatter={(at) => day(Number(at))} />
                  <Line type="stepAfter" dataKey="price" stroke="var(--primary)" strokeWidth={2.5} dot={{ r: 3 }} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <p className="py-10 text-center text-sm text-muted-foreground">No price changes recorded yet. It’s {naira(price)} now.</p>
          )}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
