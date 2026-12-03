export function rupeesToCents(raw: unknown): number | null {
  const text = String(raw ?? '').trim().replace(/,/g, '')
  if (!/^\d+(\.\d{1,2})?$/.test(text)) return null
  const [whole, frac = ''] = text.split('.')
  const cents = Number(whole) * 100 + Number(frac.padEnd(2, '0'))
  if (!Number.isSafeInteger(cents) || cents > 10_000_000_00) return null
  return cents
}

export function lineTotal(price: number, qty: number): number {
  return price * qty
}

export function taxOf(subtotal: number, percent: number): number {
  return Math.round(subtotal * percent / 100)
}
