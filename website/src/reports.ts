import { api } from './api'

export type ItemTotal = { name: string; qty: number; total: number }

export type DayReport = {
  date: string
  orders: number
  total: number
  cash: number
  card: number
  hours: { hour: number; total: number }[]
  items: ItemTotal[]
}

export type MonthReport = {
  month: string
  orders: number
  total: number
  cash: number
  card: number
  average: number
  bestDay: number | null
  days: { day: number; total: number; orders: number }[]
  items: ItemTotal[]
}

export function loadDay(date: string): Promise<DayReport> {
  return api<DayReport>(`/api/reports/day?date=${date}`)
}

export function loadMonth(month: string): Promise<MonthReport> {
  return api<MonthReport>(`/api/reports/month?month=${month}`)
}

export function barChart(rows: { label: string; value: number }[], label: string): string {
  const width = 640
  const height = 196
  const max = Math.max(1, ...rows.map((row) => row.value))
  const gap = rows.length > 20 ? 4 : 8
  const barWidth = Math.max(2, (width - gap * (rows.length - 1)) / rows.length)
  const bars = rows.map((row, index) => {
    const barHeight = row.value ? Math.max(3, Math.round((row.value / max) * 140)) : 0
    const x = index * (barWidth + gap)
    const y = 152 - barHeight
    return `<rect x="${x.toFixed(2)}" y="${y}" width="${barWidth.toFixed(2)}" height="${barHeight}" rx="2" fill="#111827"><title>${escapeTitle(row.label)}</title></rect>`
  }).join('')
  const labels = rows.map((row, index) => {
    if (rows.length > 16 && index % 5 !== 0 && index !== rows.length - 1) return ''
    if (rows.length <= 16 && rows.length > 8 && index % 3 !== 0) return ''
    const x = index * (barWidth + gap) + barWidth / 2
    return `<text x="${x.toFixed(2)}" y="180" text-anchor="middle" fill="#6b7280" font-size="18">${escapeTitle(row.label)}</text>`
  }).join('')
  return `<svg class="chart" viewBox="0 0 ${width} ${height}" role="img" aria-label="${escapeTitle(label)}">${bars}${labels}</svg>`
}

function escapeTitle(value: string): string {
  return value.replace(/[&<>"']/g, (char) => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char] ?? char
  ))
}
