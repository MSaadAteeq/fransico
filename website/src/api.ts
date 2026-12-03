const BASE = (import.meta.env.VITE_API_URL || '').replace(/\/$/, '')

let tokenGetter = (): string => ''
let onUnauthorized = (): void => {}

type Activity = 'off' | 'work' | 'soft'
let loud = 0
let soft = 0
let onActivity: (mode: Activity) => void = () => {}

export function setTokenGetter(fn: () => string): void {
  tokenGetter = fn
}

export function setUnauthorized(fn: () => void): void {
  onUnauthorized = fn
}

export function setActivity(fn: (mode: Activity) => void): void {
  onActivity = fn
}

function activity(): Activity {
  if (loud > 0) return 'work'
  if (soft > 0) return 'soft'
  return 'off'
}

export class ApiError extends Error {
  status: number

  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

export function errorText(err: unknown): string {
  if (err instanceof ApiError) return err.message
  return 'Try again'
}

export function media(path: string): string {
  if (!path) return ''
  if (path.startsWith('http')) return path
  return `${BASE}${path}`
}

export async function api<T>(path: string, opts: RequestInit = {}, quiet = false): Promise<T> {
  if (quiet) soft += 1
  else loud += 1
  onActivity(activity())

  const headers = new Headers(opts.headers)
  const token = tokenGetter()
  const isLogin = path === '/api/login'
  if (token && !isLogin) headers.set('Authorization', `Bearer ${token}`)
  if (opts.body && !(opts.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json')
  }

  try {
    let res: Response
    try {
      res = await fetch(`${BASE}${path}`, { ...opts, headers })
    } catch {
      throw new ApiError(0, 'Server is off')
    }

    if (res.status === 401) {
      if (!isLogin) onUnauthorized()
      const data = await res.json().catch(() => ({}))
      throw new ApiError(401, textFrom(data, isLogin ? 'Wrong PIN' : 'Sign in again'))
    }

    if (res.status === 204) return undefined as T

    const data = await res.json().catch(() => ({}))
    if (!res.ok) throw new ApiError(res.status, textFrom(data, 'Try again'))
    return data as T
  } finally {
    if (quiet) soft = Math.max(0, soft - 1)
    else loud = Math.max(0, loud - 1)
    onActivity(activity())
  }
}

function textFrom(data: unknown, fallback: string): string {
  if (data && typeof data === 'object' && 'error' in data && typeof data.error === 'string') {
    return data.error
  }
  return fallback
}
