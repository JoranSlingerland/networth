import { describe, expect, it } from 'vitest'
import { cents, formatEuro, parseEuro, sumCents } from './money'
import { addMonths, isMonth } from './month'

describe('parseEuro', () => {
  it.each([
    ['1234.56', 123456],
    ['1.234,56', 123456],
    ['€ 123.456', 12345600],
    ['123,456.00', 12345600],
    ['-250', -25000],
    ['0,5', 50],
  ])('parses %s', (input, expected) => {
    expect(parseEuro(input)).toBe(expected)
  })

  it('rejects garbage and sub-cent precision', () => {
    expect(() => parseEuro('abc')).toThrow('Invalid amount')
    expect(parseEuro('1.234')).toBe(123400)
    expect(() => parseEuro('1.2345')).toThrow('Invalid amount')
    expect(() => parseEuro('1,234,5')).toThrow('Invalid amount')
    expect(() => parseEuro('')).toThrow('Empty amount')
  })
})

describe('cents', () => {
  it('rejects floats', () => {
    expect(() => cents(1.5)).toThrow(RangeError)
  })

  it('sums without float drift', () => {
    expect(sumCents([cents(10), cents(20), cents(-5)])).toBe(25)
  })

  it('formats as Dutch euros', () => {
    expect(formatEuro(cents(12345600))).toMatch(/123\.456,00/)
  })
})

describe('month', () => {
  it('validates and adds months across years', () => {
    expect(isMonth('2026-12-01')).toBe(true)
    expect(isMonth('2026-12-02')).toBe(false)
    expect(addMonths('2026-12-01', 1)).toBe('2027-01-01')
    expect(addMonths('2020-01-01', -1)).toBe('2019-12-01')
  })
})
