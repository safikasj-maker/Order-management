import { describe, expect, it } from 'vitest'
import { logoProblem } from './business'

describe('logo file check', () => {
  it('accepts PNG, JPG and WebP up to 1 MB', () => {
    expect(logoProblem({ type: 'image/png', size: 1_048_576 })).toBeNull()
    expect(logoProblem({ type: 'image/jpeg', size: 10 })).toBeNull()
    expect(logoProblem({ type: 'image/webp', size: 10 })).toBeNull()
  })
  it('refuses other types, including SVG, and big files', () => {
    expect(logoProblem({ type: 'image/svg+xml', size: 10 })).toMatch(/PNG, JPG or WebP/)
    expect(logoProblem({ type: 'application/pdf', size: 10 })).toMatch(/PNG, JPG or WebP/)
    expect(logoProblem({ type: 'image/png', size: 1_048_577 })).toMatch(/1 MB/)
  })
})
