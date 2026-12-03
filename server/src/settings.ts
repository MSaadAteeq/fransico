export type Role = 'admin' | 'staff'

export function taxPercent(): number {
  const value = Number(process.env.TAX_PERCENT ?? 0)
  if (!Number.isFinite(value) || value < 0 || value > 100) return 0
  return value
}

export function timeZone(): string {
  return process.env.REPORT_TZ?.trim() || 'Asia/Karachi'
}
