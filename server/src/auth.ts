import bcrypt from 'bcryptjs'
import { Router, type NextFunction, type Request, type Response } from 'express'
import jwt from 'jsonwebtoken'
import { taxPercent, timeZone, type Role } from './settings'
import { wrap } from './wrap'

const fails = new Map<string, { n: number; until: number }>()

let adminHash = ''
let staffHash = ''

export function setPinHashes(admin: string, staff: string): void {
  adminHash = admin
  staffHash = staff
}

export function requireAuth(req: Request, res: Response, next: NextFunction): void {
  const header = req.header('authorization') ?? ''
  const token = header.startsWith('Bearer ') ? header.slice(7) : ''
  try {
    const payload = jwt.verify(token, secret()) as { role?: string }
    res.locals.role = payload.role === 'staff' ? 'staff' : 'admin'
    next()
  } catch {
    res.status(401).json({ error: 'Sign in again' })
  }
}

export function requireAdmin(_req: Request, res: Response, next: NextFunction): void {
  if (res.locals.role !== 'admin') {
    res.status(403).json({ error: 'Admin only' })
    return
  }
  next()
}

export function roleOf(res: Response): Role {
  return res.locals.role === 'staff' ? 'staff' : 'admin'
}

function signToken(role: Role): string {
  return jwt.sign({ role }, secret(), { expiresIn: '30d' })
}

function secret(): string {
  const value = process.env.JWT_SECRET
  if (!value) throw new Error('Set JWT_SECRET in server/.env')
  return value
}

export const loginRouter = Router()

loginRouter.post('/', wrap(async (req, res) => {
  const key = req.ip || 'local'
  const now = Date.now()
  const row = fails.get(key)
  if (row && row.until > now) {
    res.status(429).json({ error: 'Wait a moment' })
    return
  }

  const pin = String(req.body?.pin ?? '')
  let role: Role | null = null
  try {
    if (/^\d{4}$/.test(pin) && adminHash && await bcrypt.compare(pin, adminHash)) role = 'admin'
    else if (/^\d{4}$/.test(pin) && staffHash && await bcrypt.compare(pin, staffHash)) role = 'staff'
  } catch {
    role = null
  }

  if (!role) {
    const previous = row && row.until > now ? 0 : (row?.n ?? 0)
    const n = previous + 1
    fails.set(key, { n: n >= 8 ? 0 : n, until: n >= 8 ? now + 60_000 : 0 })
    res.status(401).json({ error: 'Wrong PIN' })
    return
  }

  fails.delete(key)
  res.json({
    token: signToken(role),
    role,
    taxPercent: taxPercent(),
    timeZone: timeZone(),
  })
}))
