// The admin backup: file names, when the next one is due, and the spreadsheet layout.

export type Row = Record<string, unknown>
export type Backup = { format: 'order-backup'; version: 1; created_at: string; tables: Record<string, Row[]> }

export const BACKUP_EVERY_DAYS = 7

export const backupDue = (last: string | null | undefined, now = new Date()) =>
  !last || now.getTime() - new Date(last).getTime() >= BACKUP_EVERY_DAYS * 86_400_000

export function fileStamp(d = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0')
  return `order-backup-${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}`
}

const cell = (v: unknown) => {
  if (v === null || v === undefined) return null
  if (typeof v === 'number') return { value: v, type: Number }
  if (typeof v === 'boolean') return { value: v ? 'yes' : 'no', type: String }
  // Excel refuses longer cells. Text is always written as text, never as a formula.
  return { value: (typeof v === 'object' ? JSON.stringify(v) : String(v)).slice(0, 32000), type: String }
}

/** One sheet per table. Order and customer names are added next to the ids so the sheets can be read. */
export function backupSheets(b: Backup) {
  const orderNo = new Map((b.tables.orders ?? []).map((o) => [o.id, o.order_no]))
  const customer = new Map((b.tables.customers ?? []).map((c) => [c.id, c.name]))
  return Object.entries(b.tables).map(([name, rows]) => {
    const readable = rows.map((r) => ({
      ...('order_id' in r ? { order_no: orderNo.get(r.order_id) } : {}),
      ...('customer_id' in r ? { customer: customer.get(r.customer_id) } : {}),
      ...r,
    }) as Row)
    const keys = [...new Set(readable.flatMap(Object.keys))]
    const header = (keys.length ? keys : ['(empty)']).map((k) => ({ value: k, type: String, fontWeight: 'bold' as const }))
    return {
      sheet: name,
      columns: header.map(() => ({ width: 20 })),
      data: [header, ...readable.map((r) => keys.map((k) => cell(r[k])))],
    }
  })
}
