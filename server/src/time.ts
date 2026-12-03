export type Zoned = { year: string; month: string; day: string; hour: number }

export function zonedParts(date: Date, timeZone: string): Zoned {
  const bag: Record<string, string> = {}
  for (const part of new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(date)) {
    bag[part.type] = part.value
  }
  return {
    year: bag.year,
    month: bag.month,
    day: bag.day,
    hour: Number(bag.hour),
  }
}

export function startOfZonedDay(ymd: string, timeZone: string): Date {
  const [year, month, day] = ymd.split('-').map(Number)
  let utc = Date.UTC(year, month - 1, day)
  for (let i = 0; i < 4; i += 1) {
    const parts = zonedParts(new Date(utc), timeZone)
    const seen = Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day), parts.hour)
    const want = Date.UTC(year, month - 1, day)
    utc += want - seen
  }
  return new Date(utc)
}

export function daysInMonth(month: string): number {
  const [year, mon] = month.split('-').map(Number)
  return new Date(Date.UTC(year, mon, 0)).getUTCDate()
}
