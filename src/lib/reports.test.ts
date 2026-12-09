import { describe, expect, it } from 'vitest'
import { businessToday, csvField, defaultBucket, periodLabel, presetRange, rangeProblem, sheetData, toCsv, type Column } from './reports'

describe('report dates', () => {
  it('uses the Malaysian calendar day', () => {
    expect(businessToday(new Date('2026-12-08T15:59:59Z'))).toBe('2026-12-08')
    expect(businessToday(new Date('2026-12-08T16:00:00Z'))).toBe('2026-12-09')
  })
  it('builds the presets, with weeks starting on Monday', () => {
    expect(presetRange('today', '2026-12-09')).toEqual({ from: '2026-12-09', to: '2026-12-09' })
    expect(presetRange('week', '2026-12-09')).toEqual({ from: '2026-12-07', to: '2026-12-09' })
    expect(presetRange('week', '2026-12-13')).toEqual({ from: '2026-12-07', to: '2026-12-13' }) // a Sunday
    expect(presetRange('month', '2026-12-09')).toEqual({ from: '2026-12-01', to: '2026-12-09' })
  })
  it('refuses bad custom ranges', () => {
    expect(rangeProblem({ from: '', to: '2026-01-01' })).toMatch(/both/)
    expect(rangeProblem({ from: '2026-02-01', to: '2026-01-01' })).toMatch(/before/)
    expect(rangeProblem({ from: '2000-01-01', to: '2026-01-01' })).toMatch(/5 years/)
    expect(rangeProblem({ from: '2026-01-01', to: '2026-01-01' })).toBeNull()
  })
  it('picks a grouping and labels periods', () => {
    expect(defaultBucket({ from: '2026-12-01', to: '2026-12-31' })).toBe('day')
    expect(defaultBucket({ from: '2026-09-01', to: '2026-12-31' })).toBe('week')
    expect(defaultBucket({ from: '2026-01-01', to: '2026-12-31' })).toBe('month')
    expect(periodLabel('2026-12-03', 'day')).toBe('03 Dec')
    expect(periodLabel('2026-12-01', 'month')).toBe('Dec 2026')
  })
})

describe('report export', () => {
  type R = { name: string; n: number; total: number; day: string }
  const cols: Column<R>[] = [
    { header: 'Name', kind: 'text', value: (r) => r.name },
    { header: 'Orders', kind: 'int', value: (r) => r.n },
    { header: 'Total', kind: 'money', value: (r) => r.total },
    { header: 'Date', kind: 'date', value: (r) => r.day },
  ]

  it('stops text being read as a formula and quotes separators', () => {
    expect(csvField('=1+1')).toBe("'=1+1")
    expect(csvField('@cmd')).toBe("'@cmd")
    expect(csvField('Tan, "Ah" Kow')).toBe('"Tan, ""Ah"" Kow"')
    expect(csvField(-5)).toBe('-5')
  })
  it('writes CSV with a byte-order mark and 2-decimal money', () => {
    expect(toCsv(cols, [{ name: '陈大文', n: 2, total: 18.5, day: '2026-12-09' }]))
      .toBe('﻿Name,Orders,Total,Date\r\n陈大文,2,18.50,2026-12-09\r\n')
  })
  it('types the Excel cells', () => {
    const [head, row] = sheetData(cols, [{ name: '=HYPERLINK()', n: 2, total: 18.5, day: '2026-12-09' }])
    expect(head.map((c) => c.value)).toEqual(['Name', 'Orders', 'Total', 'Date'])
    expect(row[0]).toMatchObject({ value: '=HYPERLINK()', type: String })
    expect(row[2]).toMatchObject({ value: 18.5, type: Number })
    expect(row[3].value).toEqual(new Date('2026-12-09T00:00:00Z'))
  })
})
