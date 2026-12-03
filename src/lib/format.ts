// Business-wide formatting rules. Currency, phone country code and payment methods are decided in
// docs/phase-1-plan.md ("Decisions confirmed"); change them here only.

export const CURRENCY = { code: 'MYR', symbol: 'RM', locale: 'en-MY' } as const
export const PHONE_COUNTRY_CODE = '60'

export const PAYMENT_METHODS = [
  { value: 'cash', label: 'Cash' },
  { value: 'bank_transfer', label: 'Bank transfer' },
  { value: 'ewallet', label: 'E-wallet' },
] as const
export type PaymentMethod = (typeof PAYMENT_METHODS)[number]['value']

export const paymentMethodLabel = (v: string | null | undefined) =>
  PAYMENT_METHODS.find((m) => m.value === v)?.label ?? (v ?? '')

/** 18.5 -> "RM 18.50" */
export function formatMoney(amount: number | string | null | undefined): string {
  const n = Number(amount ?? 0)
  const abs = new Intl.NumberFormat(CURRENCY.locale, {
    minimumFractionDigits: 2, maximumFractionDigits: 2,
  }).format(Math.abs(n))
  return `${n < 0 ? '-' : ''}${CURRENCY.symbol} ${abs}`
}

/** Parse what a person typed into a money field ("18", "18.5", "1,234.50") -> number or null. */
export function parseMoney(input: string): number | null {
  const cleaned = input.replace(/[^\d.]/g, '')
  if (!cleaned || cleaned === '.') return null
  const n = Number(cleaned)
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : null
}

/** Round to cents; keeps client-side totals from drifting on floating point. */
export const roundMoney = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100

export const formatDate = (iso: string | Date | null | undefined) =>
  iso ? new Intl.DateTimeFormat('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }).format(new Date(iso)) : ''

export const formatTime = (iso: string | Date | null | undefined) =>
  iso ? new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(iso)) : ''

export const formatDateTime = (iso: string | Date | null | undefined) =>
  iso ? `${formatDate(iso)}, ${formatTime(iso)}` : ''

/**
 * Canonical phone form: digits only, with country code (e.g. "60123456789"). Mirrors the database function
 * private.normalize_phone; both are tested against the same vectors (src/lib/phone-vectors.ts).
 * Rules: "+" or "00" prefix = already international; leading "0" = local number, replace with the country code;
 * already starts with the country code = keep; anything else = treat as local and prepend the country code.
 * Returns null if the result is not 8-15 digits.
 */
export function normalizePhone(input: string | null | undefined): string | null {
  if (!input) return null
  let d = input.replace(/\D/g, '')
  if (!d) return null
  if (input.trim().startsWith('+')) {
    // international as typed
  } else if (d.startsWith('00')) {
    d = d.slice(2)
  } else if (d.startsWith('0')) {
    d = PHONE_COUNTRY_CODE + d.slice(1)
  } else if (d.startsWith(PHONE_COUNTRY_CODE)) {
    // already has the country code
  } else {
    d = PHONE_COUNTRY_CODE + d
  }
  return d.length >= 8 && d.length <= 15 ? d : null
}

/** "60123456789" -> "+60 12-345 6789" (best effort for Malaysian numbers; others shown as +digits). */
export function formatPhone(canonical: string | null | undefined): string {
  if (!canonical) return ''
  const m = canonical.match(/^60(1\d)(\d{3,4})(\d{4})$/)
  if (m) return `+60 ${m[1]}-${m[2]} ${m[3]}`
  return `+${canonical}`
}
