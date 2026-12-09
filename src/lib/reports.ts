// Date ranges and exports for Reports. Dates are plain "YYYY-MM-DD" strings in Malaysia time,
// matching the day boundaries the database report functions use.

export type Range = { from: string; to: string }
export type Preset = 'today' | 'week' | 'month' | 'custom'
export type Bucket = 'day' | 'week' | 'month'

export const BUSINESS_TZ = 'Asia/Kuala_Lumpur'

export const businessToday = (now = new Date()): string =>
  new Intl.DateTimeFormat('en-CA', { timeZone: BUSINESS_TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now)

const utc = (day: string) => new Date(`${day}T00:00:00Z`)
const iso = (d: Date) => d.toISOString().slice(0, 10)

export function presetRange(preset: Exclude<Preset, 'custom'>, today: string): Range {
  if (preset === 'today') return { from: today, to: today }
  if (preset === 'month') return { from: `${today.slice(0, 7)}-01`, to: today }
  const d = utc(today)
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7)) // back to Monday
  return { from: iso(d), to: today }
}

export const rangeProblem = ({ from, to }: Range): string | null => {
  if (!from || !to) return 'Choose both dates.'
  if (to < from) return 'The end date is before the start date.'
  if ((utc(to).getTime() - utc(from).getTime()) / 86_400_000 > 1830) return 'Choose a range of 5 years or less.'
  return null
}

/** A grouping that keeps the chart readable for the length of the range. */
export function defaultBucket({ from, to }: Range): Bucket {
  const days = (utc(to).getTime() - utc(from).getTime()) / 86_400_000 + 1
  return days <= 31 ? 'day' : days <= 182 ? 'week' : 'month'
}

/** "03 Dec" for days and weeks, "Dec 2026" for months. */
export function periodLabel(day: string, bucket: Bucket): string {
  const opts: Intl.DateTimeFormatOptions = bucket === 'month' ? { month: 'short', year: 'numeric' } : { day: '2-digit', month: 'short' }
  return new Intl.DateTimeFormat('en-GB', { ...opts, timeZone: 'UTC' }).format(utc(day))
}

// ───────── export ─────────

export type ColumnKind = 'text' | 'int' | 'money' | 'date'
export type Column<T> = { header: string; kind: ColumnKind; value: (row: T) => string | number }

/** One CSV field. Text that a spreadsheet would run as a formula gets a leading apostrophe. */
export function csvField(value: string | number): string {
  let s = String(value)
  if (typeof value === 'string' && /^[=+\-@\t\r]/.test(s)) s = `'${s}`
  return /[",\r\n]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s
}

export function toCsv<T>(columns: Column<T>[], rows: T[]): string {
  const lines = [columns.map((c) => csvField(c.header)).join(',')]
  for (const r of rows) {
    lines.push(columns.map((c) => {
      const v = c.value(r)
      return csvField(c.kind === 'money' ? Number(v).toFixed(2) : v)
    }).join(','))
  }
  // The byte-order mark makes Excel read the file as UTF-8 (Chinese and Malay names).
  return '﻿' + lines.join('\r\n') + '\r\n'
}

function saveBlob(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = fileName
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export function downloadCsv<T>(fileName: string, columns: Column<T>[], rows: T[]) {
  // toCsv turns money values into fixed 2-decimal numbers, so negative amounts stay numbers.
  saveBlob(new Blob([toCsv(columns, rows)], { type: 'text/csv;charset=utf-8' }), `${fileName}.csv`)
}

/** Typed cells for the Excel file. Text cells are stored as text, never as formulas. */
export function sheetData<T>(columns: Column<T>[], rows: T[]) {
  const header = columns.map((c) => ({ value: c.header, type: String, fontWeight: 'bold' as const }))
  const body = rows.map((r) => columns.map((c) => {
    const v = c.value(r)
    if (c.kind === 'money') return { value: Number(v), type: Number, format: '#,##0.00' }
    if (c.kind === 'int') return { value: Number(v), type: Number }
    if (c.kind === 'date' && v) return { value: utc(String(v)), type: Date, format: 'yyyy-mm-dd' }
    return { value: String(v), type: String }
  }))
  return [header, ...body]
}

export async function downloadXlsx<T>(fileName: string, columns: Column<T>[], rows: T[]) {
  // Loaded only when someone exports, to keep it out of the main bundle.
  const { default: writeXlsxFile } = await import('write-excel-file/browser')
  await writeXlsxFile(sheetData(columns, rows), {
    columns: columns.map((c) => ({ width: c.kind === 'text' ? 28 : 16 })),
  }).toFile(`${fileName}.xlsx`)
}
