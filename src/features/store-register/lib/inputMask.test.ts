import { describe, expect, it } from 'vitest'
import { maskContact } from '@/features/store-register/lib/inputMask'
import { isValidContact } from '@/features/store-register/lib/contact'

describe('maskContact', () => {
  it('휴대폰·지역번호를 하이픈으로 나눈다', () => {
    expect(maskContact('01012345678')).toBe('010-1234-5678')
    expect(maskContact('0212345678')).toBe('02-1234-5678')
    expect(maskContact('0311234567')).toBe('031-123-4567')
  })
  it('12자리 안심번호를 잘라 다른 번호로 바꾸지 않는다', () => {
    const masked = maskContact('050712345678')
    expect(masked).toBe('0507-1234-5678')
    // 서버 규칙(9~11자리) 밖이므로 형식 오류로 막힌다
    expect(isValidContact(masked)).toBe(false)
  })
  it('02 번호도 마지막 숫자를 잃지 않는다', () => {
    expect(maskContact('02123456789')).toBe('02-1234-56789')
  })
  it('12자리를 넘는 입력은 12자리까지만 받는다', () => {
    expect(maskContact('0507123456789')).toBe('0507-1234-5678')
  })
})
