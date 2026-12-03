import { ObjectId } from 'mongodb'
import { Router } from 'express'
import { requireAdmin } from './auth'
import { getDb } from './db'
import { lineTotal, rupeesToCents, taxOf } from './money'
import { taxPercent } from './settings'
import { wrap } from './wrap'

type Snap = { itemId: string; name: string; imagePath: string; qty: number; price: number }
type Payment = 'unpaid' | 'cash' | 'card'

type OrderDoc = {
  _id: ObjectId
  orderNumber: number
  customerName: string
  items: Snap[]
  description: string
  extra: number
  subtotal: number
  tax: number
  total: number
  status: 'open' | 'done'
  payment: Payment
  invoiceNumber: number | null
  createdAt: Date
  doneAt: Date | null
  paidAt: Date | null
}

export const ordersRouter = Router()

ordersRouter.get('/', wrap(async (req, res) => {
  const status = req.query.status === 'done' || req.query.status === 'paid' || req.query.status === 'all'
    ? req.query.status
    : 'open'
  const paid = ['cash', 'card'] as const
  const filter = status === 'all'
    ? {}
    : status === 'paid'
      ? { payment: { $in: paid } }
      : status === 'done'
        ? { status: 'done' as const }
        : { status: 'open' as const }
  const db = getDb()
  const [rows, openCount] = await Promise.all([
    db.collection<OrderDoc>('orders').find(filter).sort({ createdAt: -1 }).limit(200).toArray(),
    db.collection('orders').countDocuments({ status: 'open' }),
  ])
  res.json({ orders: rows.map(publish), openCount })
}))

ordersRouter.post('/', wrap(async (req, res) => {
  const customerName = cleanName(req.body?.customerName)
  const description = cleanNote(req.body?.description)
  const requested = cleanItems(req.body?.items)
  const extraText = String(req.body?.extra ?? '').trim()
  const extra = extraText ? rupeesToCents(extraText) : 0
  if (!customerName) {
    res.status(400).json({ error: 'Add a name' })
    return
  }
  if (extra === null) {
    res.status(400).json({ error: 'Check the extra price' })
    return
  }

  const db = getDb()
  const ids = requested.map((row) => new ObjectId(row.itemId))
  const menu = ids.length
    ? await db.collection('items').find({ _id: { $in: ids } }).toArray()
    : []
  const byId = new Map(menu.map((item) => [String(item._id), item]))
  const items: Snap[] = []
  for (const row of requested) {
    const item = byId.get(row.itemId)
    if (!item) continue
    items.push({
      itemId: row.itemId,
      name: String(item.name),
      imagePath: String(item.imagePath ?? ''),
      qty: row.qty,
      price: Number(item.price ?? 0),
    })
  }

  if (items.length === 0 && !description && extra === 0) {
    res.status(400).json({ error: 'Add an item or a note' })
    return
  }

  const subtotal = items.reduce((sum, item) => sum + lineTotal(item.price, item.qty), extra)
  const tax = taxOf(subtotal, taxPercent())
  const orderNumber = await nextNumber(db, 'order')
  const doc: OrderDoc = {
    _id: new ObjectId(),
    orderNumber,
    customerName,
    items,
    description,
    extra,
    subtotal,
    tax,
    total: subtotal + tax,
    status: 'open',
    payment: 'unpaid',
    invoiceNumber: null,
    createdAt: new Date(),
    doneAt: null,
    paidAt: null,
  }
  await db.collection<OrderDoc>('orders').insertOne(doc)
  res.status(201).json(publish(doc))
}))

ordersRouter.patch('/:id', wrap(async (req, res) => {
  const id = objectId(req.params.id)
  const payment = req.body?.payment
  if (!id || (payment !== 'cash' && payment !== 'card')) {
    res.status(400).json({ error: 'Choose cash or card' })
    return
  }
  const db = getDb()
  const invoiceNumber = await nextNumber(db, 'invoice')
  const now = new Date()
  const doc = await db.collection<OrderDoc>('orders').findOneAndUpdate(
    { _id: id, $or: [{ payment: 'unpaid' }, { payment: { $exists: false } }] },
    { $set: { status: 'done', payment, invoiceNumber, paidAt: now, doneAt: now } },
    { returnDocument: 'after' },
  )
  if (!doc) {
    const existing = await db.collection('orders').findOne({ _id: id })
    res.status(existing ? 400 : 404).json({ error: existing ? 'Already paid' : 'That order is gone' })
    return
  }
  res.json(publish(doc as OrderDoc))
}))

ordersRouter.delete('/:id', requireAdmin, wrap(async (req, res) => {
  const id = objectId(req.params.id)
  if (!id) {
    res.status(400).json({ error: 'Try again' })
    return
  }
  const result = await getDb().collection('orders').deleteOne({ _id: id })
  if (result.deletedCount === 0) {
    res.status(404).json({ error: 'That order is gone' })
    return
  }
  res.status(204).end()
}))

async function nextNumber(db: ReturnType<typeof getDb>, key: string): Promise<number> {
  const counter = await db.collection<{ _id: string; seq: number }>('counters').findOneAndUpdate(
    { _id: key },
    { $inc: { seq: 1 } },
    { upsert: true, returnDocument: 'after' },
  )
  return readSeq(counter)
}

function publish(doc: OrderDoc) {
  return {
    id: String(doc._id),
    orderNumber: doc.orderNumber,
    customerName: doc.customerName,
    items: (doc.items ?? []).map((item) => ({ ...item, price: item.price ?? 0 })),
    description: doc.description ?? '',
    extra: doc.extra ?? 0,
    subtotal: doc.subtotal ?? 0,
    tax: doc.tax ?? 0,
    total: doc.total ?? 0,
    status: doc.status,
    payment: doc.payment ?? 'unpaid',
    invoiceNumber: doc.invoiceNumber ?? null,
    createdAt: new Date(doc.createdAt).toISOString(),
    doneAt: doc.doneAt ? new Date(doc.doneAt).toISOString() : null,
    paidAt: doc.paidAt ? new Date(doc.paidAt).toISOString() : null,
  }
}

function objectId(value: string | undefined): ObjectId | null {
  if (!value || !ObjectId.isValid(value)) return null
  return new ObjectId(value)
}

function cleanName(raw: unknown): string {
  return String(raw ?? '').trim().replace(/\s+/g, ' ').slice(0, 60)
}

function cleanNote(raw: unknown): string {
  return String(raw ?? '').trim().slice(0, 400)
}

function cleanItems(raw: unknown): { itemId: string; qty: number }[] {
  if (!Array.isArray(raw)) return []
  const out: { itemId: string; qty: number }[] = []
  for (const row of raw) {
    if (!row || typeof row !== 'object') continue
    const itemId = String((row as { itemId?: unknown }).itemId ?? '')
    const qty = Number((row as { qty?: unknown }).qty)
    if (!ObjectId.isValid(itemId)) continue
    if (!Number.isInteger(qty) || qty < 1 || qty > 99) continue
    out.push({ itemId, qty })
  }
  return out
}

function readSeq(doc: unknown): number {
  if (doc && typeof doc === 'object') {
    if ('seq' in doc && typeof doc.seq === 'number') return doc.seq
    if ('value' in doc && doc.value && typeof doc.value === 'object' && 'seq' in doc.value) {
      const seq = (doc.value as { seq?: unknown }).seq
      if (typeof seq === 'number') return seq
    }
  }
  throw new Error('Could not number the order')
}
