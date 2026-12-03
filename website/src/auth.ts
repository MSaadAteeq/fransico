import { api } from './api'

const KEY = 'orders.token'
const ROLE = 'orders.role'
const TAX = 'orders.tax'
const ZONE = 'orders.zone'

export type Role = 'admin' | 'staff'

export function getToken(): string {
  return localStorage.getItem(KEY) ?? ''
}

export function getRole(): Role {
  return localStorage.getItem(ROLE) === 'staff' ? 'staff' : 'admin'
}

export function taxPercent(): number {
  const value = Number(localStorage.getItem(TAX) ?? 0)
  return Number.isFinite(value) ? value : 0
}

export function timeZone(): string {
  return localStorage.getItem(ZONE) || 'Asia/Karachi'
}

export function setToken(token: string): void {
  localStorage.setItem(KEY, token)
}

export function clearToken(): void {
  localStorage.removeItem(KEY)
  localStorage.removeItem(ROLE)
  localStorage.removeItem(TAX)
  localStorage.removeItem(ZONE)
}

export async function login(pin: string): Promise<Role> {
  const result = await api<{ token: string; role: Role; taxPercent: number; timeZone: string }>('/api/login', {
    method: 'POST',
    body: JSON.stringify({ pin }),
  })
  setToken(result.token)
  localStorage.setItem(ROLE, result.role)
  localStorage.setItem(TAX, String(result.taxPercent ?? 0))
  localStorage.setItem(ZONE, result.timeZone || 'Asia/Karachi')
  return result.role
}
