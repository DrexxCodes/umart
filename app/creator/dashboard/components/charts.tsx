'use client'

import { Area, AreaChart, CartesianGrid, Cell, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'

const compact = (n: number) => `₦${Intl.NumberFormat('en', { notation: 'compact' }).format(n)}`
const tooltipStyle = { background: 'var(--card)', border: '1px solid var(--border)', borderRadius: 12, fontSize: 12, color: 'var(--foreground)' }

export function SalesChart({ data }: { data: { date: string; total: number }[] }) {
  return (
    <ResponsiveContainer width="100%" height={240}>
      <AreaChart data={data} margin={{ left: 0, right: 8, top: 8 }}>
        <defs>
          <linearGradient id="sales-fill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--primary)" stopOpacity={0.3} />
            <stop offset="100%" stopColor="var(--primary)" stopOpacity={0} />
          </linearGradient>
        </defs>
        <CartesianGrid vertical={false} stroke="var(--border)" />
        <XAxis dataKey="date" tickLine={false} axisLine={false} fontSize={11} stroke="var(--muted-foreground)" tickFormatter={(d) => d.slice(5).replace('-', '/')} />
        <YAxis width={52} tickLine={false} axisLine={false} fontSize={11} stroke="var(--muted-foreground)" tickFormatter={compact} />
        <Tooltip contentStyle={tooltipStyle} formatter={(v) => [`₦${Number(v).toLocaleString()}`, 'Payout']} />
        <Area type="monotone" dataKey="total" stroke="var(--primary)" strokeWidth={2} fill="url(#sales-fill)" />
      </AreaChart>
    </ResponsiveContainer>
  )
}

export const STATUS_COLORS: Record<string, string> = {
  paid: '#059669',
  pending: '#d97706',
  disputing: '#dc2626',
  refunded: '#7c3aed',
  failed: '#6b7280',
}

export function StatusDonut({ data }: { data: { status: string; count: number }[] }) {
  return (
    <ResponsiveContainer width="100%" height={170}>
      <PieChart>
        <Pie data={data} dataKey="count" nameKey="status" innerRadius={52} outerRadius={78} paddingAngle={2} strokeWidth={0}>
          {data.map((d) => (
            <Cell key={d.status} fill={STATUS_COLORS[d.status] ?? '#6b7280'} />
          ))}
        </Pie>
        <Tooltip contentStyle={tooltipStyle} />
      </PieChart>
    </ResponsiveContainer>
  )
}
