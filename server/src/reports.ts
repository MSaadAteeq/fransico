import { Router } from 'express'
import { getDb } from './db'
import { timeZone } from './settings'
import { daysInMonth, startOfZonedDay, zonedParts } from './time'
import { wrap } from './wrap'

type Snap = { name: string; qty: number; price: number }

type PaidOrder = {
  items?: Snap[]
  extra?: number
  total?: number
  payment?: 'cash' | 'card' | 'unpaid'
  paidAt?: Date
}

export const reportsRouter = Router()

reportsRouter.get('/day', wrap(async (req, res) => {
  const date = String(req.query.date ?? '')
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    res.status(400).json({ error: 'Pick a day' })
    return
  }
  const zone = timeZone()
  const start = startOfZonedDay(date, zone)
  const end = new Date(start.getTime() + 24 * 60 * 60 * 1000)
  const rows = await paidBetween(start, end)
  const hours = Array.from({ length: 24 }, (_, hour) => ({ hour, total: 0 }))
  const items = new Map<string, { name: string; qty: number; total: number }>()
  let cash = 0
  let card = 0
  let total = 0
  for (const row of rows) {
    const amount = row.total ?? 0
    total += amount
    if (row.payment === 'card') card += amount
    else cash += amount
    const hour = zonedParts(new Date(row.paidAt ?? start), zone).hour
    hours[hour].total += amount
    addItems(items, row)
  }
  res.json({
    date,
    orders: rows.length,
    total,
    cash,
    card,
    hours,
    items: topItems(items),
  })
}))

reportsRouter.get('/month', wrap(async (req, res) => {
  const month = String(req.query.month ?? '')
  if (!/^\d{4}-\d{2}$/.test(month)) {
    res.status(400).json({ error: 'Pick a month' })
    return
  }
  const zone = timeZone()
  const count = daysInMonth(month)
  const start = startOfZonedDay(`${month}-01`, zone)
  const [year, mon] = month.split('-').map(Number)
  const next = mon === 12 ? `${year + 1}-01-01` : `${year}-${String(mon + 1).padStart(2, '0')}-01`
  const end = startOfZonedDay(next, zone)
  const rows = await paidBetween(start, end)
  const days = Array.from({ length: count }, (_, index) => ({ day: index + 1, total: 0, orders: 0 }))
  const items = new Map<string, { name: string; qty: number; total: number }>()
  let cash = 0
  let card = 0
  let total = 0
  for (const row of rows) {
    const amount = row.total ?? 0
    total += amount
    if (row.payment === 'card') card += amount
    else cash += amount
    const day = Number(zonedParts(new Date(row.paidAt ?? start), zone).day)
    if (days[day - 1]) {
      days[day - 1].total += amount
      days[day - 1].orders += 1
    }
    addItems(items, row)
  }
  const best = days.reduce((top, day) => (day.total > top.total ? day : top), days[0])
  res.json({
    month,
    orders: rows.length,
    total,
    cash,
    card,
    average: rows.length ? Math.round(total / count) : 0,
    bestDay: best.total > 0 ? best.day : null,
    days,
    items: topItems(items),
  })
}))

async function paidBetween(start: Date, end: Date): Promise<PaidOrder[]> {
  return getDb().collection<PaidOrder>('orders').find({
    payment: { $in: ['cash', 'card'] as const },
    paidAt: { $gte: start, $lt: end },
  }).toArray()
}

function addItems(items: Map<string, { name: string; qty: number; total: number }>, row: PaidOrder): void {
  for (const item of row.items ?? []) {
    const key = item.name
    const current = items.get(key) ?? { name: item.name, qty: 0, total: 0 }
    current.qty += item.qty
    current.total += item.price * item.qty
    items.set(key, current)
  }
  if ((row.extra ?? 0) > 0) {
    const current = items.get('Extra') ?? { name: 'Extra', qty: 0, total: 0 }
    current.qty += 1
    current.total += row.extra ?? 0
    items.set('Extra', current)
  }
}

function topItems(items: Map<string, { name: string; qty: number; total: number }>) {
  return [...items.values()].sort((a, b) => b.total - a.total).slice(0, 8)
}
