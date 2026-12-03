import { existsSync } from 'fs'
import path from 'path'
import bcrypt from 'bcryptjs'
import cors from 'cors'
import dotenv from 'dotenv'
import express from 'express'
import { setPinHashes, loginRouter, requireAdmin, requireAuth } from './auth'
import { connectDb, stopDb } from './db'
import { itemsRouter } from './items'
import { ordersRouter } from './orders'
import { reportsRouter } from './reports'
import { serverRoot, uploadDir, webDir } from './paths'

dotenv.config({ path: path.join(serverRoot, '.env') })

const app = express()
app.disable('x-powered-by')
app.use(cors())
app.use(express.json({ limit: '1mb' }))
app.use('/uploads', express.static(uploadDir, { maxAge: '30d', immutable: true }))

app.use('/api/login', loginRouter)
app.use('/api/items', requireAuth, itemsRouter)
app.use('/api/orders', requireAuth, ordersRouter)
app.use('/api/reports', requireAuth, requireAdmin, reportsRouter)

const indexFile = path.join(webDir, 'index.html')
if (existsSync(indexFile)) {
  app.use(express.static(webDir, {
    setHeaders(res, filePath) {
      if (filePath.endsWith('index.html') || filePath.endsWith('sw.js') || filePath.endsWith('manifest.webmanifest')) {
        res.setHeader('Cache-Control', 'no-cache')
      }
    },
  }))
  app.use((req, res, next) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') return next()
    if (req.path.startsWith('/api') || req.path.startsWith('/uploads')) return next()
    if (!req.headers.accept?.includes('text/html')) return next()
    res.setHeader('Cache-Control', 'no-cache')
    res.sendFile(indexFile, (err) => {
      if (err) next()
    })
  })
}

app.use((err: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  const message = err instanceof Error ? err.message : ''
  if (message === 'Use a photo') {
    res.status(400).json({ error: 'Use a photo' })
    return
  }
  if (typeof err === 'object' && err && 'code' in err && err.code === 'LIMIT_FILE_SIZE') {
    res.status(400).json({ error: 'Photo is too big' })
    return
  }
  console.error(err)
  res.status(500).json({ error: 'Try again' })
})

async function pinHash(hashName: string, pinName: string, label: string): Promise<string> {
  if (process.env[hashName]) return process.env[hashName]
  const pin = process.env[pinName]
  if (pin && /^\d{4}$/.test(pin)) return bcrypt.hash(pin, 10)
  throw new Error(`Set ${label} in server/.env`)
}

async function main(): Promise<void> {
  if (!process.env.JWT_SECRET) throw new Error('Set JWT_SECRET in server/.env')
  setPinHashes(
    await pinHash('ADMIN_PIN_HASH', 'ADMIN_PIN', 'ADMIN_PIN_HASH'),
    await pinHash('STAFF_PIN_HASH', 'STAFF_PIN', 'STAFF_PIN'),
  )
  await connectDb()
  const port = Number(process.env.PORT || 3000)
  const server = app.listen(port, '0.0.0.0', () => {
    console.log(`Orders ready at http://localhost:${port}`)
    if (!existsSync(indexFile)) console.log('Website is not built yet. Run: npm run build --prefix website')
  })

  const shutdown = async () => {
    server.close()
    await stopDb()
    process.exit(0)
  }
  process.on('SIGINT', () => { void shutdown() })
  process.on('SIGTERM', () => { void shutdown() })
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err)
  process.exit(1)
})
