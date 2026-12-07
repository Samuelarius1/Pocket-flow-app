export function localDateKey(value: string | Date): string {
  const raw = value instanceof Date ? null : value
  if (raw && /^\d{4}-\d{2}-\d{2}$/.test(raw)) return raw
  const date = value instanceof Date ? value : new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

export function localTodayKey(): string {
  return localDateKey(new Date())
}

export function localDateTimeInput(value: string): string {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  const dateKey = localDateKey(date)
  const hours = String(date.getHours()).padStart(2, '0')
  const minutes = String(date.getMinutes()).padStart(2, '0')
  return `${dateKey}T${hours}:${minutes}`
}

export function formatLocalDate(value: string | Date, locale?: string): string {
  const raw = value instanceof Date ? null : value
  let date: Date
  if (raw && /^\d{4}-\d{2}-\d{2}$/.test(raw)) {
    const [year, month, day] = raw.split('-').map(Number)
    date = new Date(year, month - 1, day)
  } else {
    date = value instanceof Date ? value : new Date(value)
  }
  if (Number.isNaN(date.getTime())) return 'Invalid date'
  return new Intl.DateTimeFormat(locale, { year: 'numeric', month: 'numeric', day: 'numeric' }).format(date)
}
