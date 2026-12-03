const BASE = (import.meta.env.VITE_API_URL || '').replace(/\/$/, '')

let tokenGetter = (): string => ''
let onUnauthorized = (): void => {}

export function setTokenGetter(fn: () => string): void {
  tokenGetter = fn
}

export function setUnauthorized(fn: () => void): void {
  onUnauthorized = fn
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

export async function api<T>(path: string, opts: RequestInit = {}): Promise<T> {
  const headers = new Headers(opts.headers)
  const token = tokenGetter()
  const isLogin = path === '/api/login'
  if (token && !isLogin) headers.set('Authorization', `Bearer ${token}`)
  if (opts.body && !(opts.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json')
  }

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
}

function textFrom(data: unknown, fallback: string): string {
  if (data && typeof data === 'object' && 'error' in data && typeof data.error === 'string') {
    return data.error
  }
  return fallback
}
