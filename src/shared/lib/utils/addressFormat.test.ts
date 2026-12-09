import { describe, expect, it } from 'vitest'
import {
  formatAddress,
  formatJibunAddress,
} from '@/shared/lib/utils/addressFormat'

describe('addressFormat', () => {
  it('상세 주소가 null 이어도 빈 값·"null" 없이 표시', () => {
    expect(
      formatAddress({
        fullAddress: '서울 강남구 테헤란로 1',
        detailAddress: null,
      })
    ).toBe('서울 강남구 테헤란로 1')
    expect(formatAddress({ fullAddress: '서울', detailAddress: '3층' })).toBe(
      '서울 3층'
    )
    expect(formatJibunAddress({ jibunAddress: null })).toBe('')
  })
  it('지번이 기본 주소와 같으면 지번 줄을 숨긴다', () => {
    expect(
      formatJibunAddress({
        fullAddress: '서울특별시 강남구 역삼동 737',
        jibunAddress: '서울특별시  강남구 역삼동 737',
      })
    ).toBe('')
    expect(
      formatJibunAddress({
        fullAddress: '서울특별시 강남구 테헤란로 152',
        jibunAddress: '서울특별시 강남구 역삼동 737',
      })
    ).toBe('서울특별시 강남구 역삼동 737')
  })
})
