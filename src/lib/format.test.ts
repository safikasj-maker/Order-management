import { describe, expect, it } from 'vitest'
import { formatMoney, formatPhone, normalizePhone, parseMoney, roundMoney } from './format'
import { PHONE_VECTORS } from './phone-vectors'

describe('normalizePhone', () => {
  it.each(PHONE_VECTORS)('%j -> %j', (input, expected) => {
    expect(normalizePhone(input)).toBe(expected)
  })
  it('treats different formats of one number as equal', () => {
    const a = normalizePhone('012-345 6789')
    expect(a).toBe(normalizePhone('+6012 3456789'))
    expect(a).toBe(normalizePhone('0060123456789'))
  })
})

describe('formatPhone', () => {
  it('pretty-prints Malaysian mobile numbers', () => expect(formatPhone('60123456789')).toBe('+60 12-345 6789'))
  it('falls back to +digits', () => expect(formatPhone('6591234567')).toBe('+6591234567'))
  it('handles empty', () => expect(formatPhone(null)).toBe(''))
})

describe('money', () => {
  it('formats ringgit', () => {
    expect(formatMoney(18.5)).toBe('RM 18.50')
    expect(formatMoney('1234.5')).toBe('RM 1,234.50')
    expect(formatMoney(0)).toBe('RM 0.00')
    expect(formatMoney(-2)).toBe('-RM 2.00')
  })
  it('parses typed input', () => {
    expect(parseMoney('1,234.567')).toBe(1234.57)
    expect(parseMoney('RM 18')).toBe(18)
    expect(parseMoney('')).toBeNull()
    expect(parseMoney('.')).toBeNull()
  })
  it('rounds to cents without float drift', () => {
    expect(roundMoney(0.1 + 0.2)).toBe(0.3)
    expect(roundMoney(1.005)).toBe(1.01)
  })
})
