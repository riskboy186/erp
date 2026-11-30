import { describe, expect, it } from 'vitest'
import { today } from './today'

describe('today', () => {
  it('按本机时区写成 YYYY-MM-DD，月和日补零', () => {
    expect(today(new Date(2026, 0, 5, 23, 59))).toBe('2026-01-05')
    expect(today(new Date(2026, 10, 27, 0, 0))).toBe('2026-11-27')
  })
})
