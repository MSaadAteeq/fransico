import { randomUUID } from 'crypto'
import { mkdir } from 'fs/promises'
import path from 'path'
import { Router } from 'express'
import multer from 'multer'
import { ObjectId } from 'mongodb'
import sharp from 'sharp'
import { requireAdmin } from './auth'
import { getDb } from './db'
import { rupeesToCents } from './money'
import { uploadDir } from './paths'
import { wrap } from './wrap'

// Older orders keep a copy of the picture path. The file stays after a menu
// item is removed so those orders still show the photo.

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 8 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const type = file.mimetype
    if (type.startsWith('image/') || type === 'application/octet-stream' || type === '') {
      cb(null, true)
      return
    }
    cb(new Error('Use a photo'))
  },
})

type ItemDoc = {
  _id: ObjectId
  name: string
  imagePath: string
  price: number
  createdAt: Date
}

export const itemsRouter = Router()

itemsRouter.get('/', wrap(async (_req, res) => {
  const rows = await getDb().collection<ItemDoc>('items').find().sort({ createdAt: 1 }).toArray()
  res.json(rows.map(publish))
}))

itemsRouter.post('/', requireAdmin, upload.single('photo'), wrap(async (req, res) => {
  const name = String(req.body?.name ?? '').trim().replace(/\s+/g, ' ').slice(0, 40)
  const price = rupeesToCents(req.body?.price)
  if (!name) {
    res.status(400).json({ error: 'Add a name' })
    return
  }
  if (price === null || price <= 0) {
    res.status(400).json({ error: 'Add a price' })
    return
  }
  if (!req.file) {
    res.status(400).json({ error: 'Add a photo' })
    return
  }

  await mkdir(uploadDir, { recursive: true })
  const filename = `${randomUUID()}.webp`
  try {
    await sharp(req.file.buffer)
      .rotate()
      .resize(400, 400, { fit: 'cover' })
      .webp({ quality: 80 })
      .toFile(path.join(uploadDir, filename))
  } catch {
    res.status(400).json({ error: 'Use a photo' })
    return
  }

  const doc: ItemDoc = {
    _id: new ObjectId(),
    name,
    imagePath: `/uploads/${filename}`,
    price,
    createdAt: new Date(),
  }
  await getDb().collection<ItemDoc>('items').insertOne(doc)
  res.status(201).json(publish(doc))
}))

itemsRouter.patch('/:id', requireAdmin, wrap(async (req, res) => {
  if (!ObjectId.isValid(req.params.id)) {
    res.status(400).json({ error: 'Try again' })
    return
  }
  const price = rupeesToCents(req.body?.price)
  if (price === null || price <= 0) {
    res.status(400).json({ error: 'Add a price' })
    return
  }
  const doc = await getDb().collection<ItemDoc>('items').findOneAndUpdate(
    { _id: new ObjectId(req.params.id) },
    { $set: { price } },
    { returnDocument: 'after' },
  )
  if (!doc) {
    res.status(404).json({ error: 'That item is gone' })
    return
  }
  res.json(publish(doc as ItemDoc))
}))

itemsRouter.delete('/:id', requireAdmin, wrap(async (req, res) => {
  if (!ObjectId.isValid(req.params.id)) {
    res.status(400).json({ error: 'Try again' })
    return
  }
  const result = await getDb().collection('items').deleteOne({ _id: new ObjectId(req.params.id) })
  if (result.deletedCount === 0) {
    res.status(404).json({ error: 'That item is gone' })
    return
  }
  res.status(204).end()
}))

function publish(doc: ItemDoc) {
  return {
    id: String(doc._id),
    name: doc.name,
    imagePath: doc.imagePath,
    price: doc.price ?? 0,
    createdAt: new Date(doc.createdAt).toISOString(),
  }
}
