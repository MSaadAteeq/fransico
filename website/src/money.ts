export function parseRupees(raw: string): number | null {
  const text = raw.trim().replace(/,/g, '')
  if (!text) return 0
  if (!/^\d+(\.\d{1,2})?$/.test(text)) return null
  const [whole, frac = ''] = text.split('.')
  return Number(whole) * 100 + Number(frac.padEnd(2, '0'))
}

export function money(cents: number): string {
  const sign = cents < 0 ? '-' : ''
  const abs = Math.abs(Math.round(cents))
  const whole = Math.floor(abs / 100).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',')
  const frac = String(abs % 100).padStart(2, '0')
  return `${sign}Rs ${whole}.${frac}`
}

export function centsToInput(cents: number): string {
  if (!cents) return ''
  const whole = Math.floor(cents / 100)
  const frac = cents % 100
  return frac ? `${whole}.${String(frac).padStart(2, '0')}` : String(whole)
}

export function quote(items: { price: number; qty: number }[], extraCents: number, taxPercent: number) {
  const subtotal = items.reduce((sum, item) => sum + item.price * item.qty, extraCents)
  const tax = Math.round(subtotal * taxPercent / 100)
  return { subtotal, tax, total: subtotal + tax }
}
