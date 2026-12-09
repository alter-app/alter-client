/** 사업자등록번호 마스킹 — 000-00-00000 (숫자 10자리) */
export function maskBrn(value: string): string {
  const digits = value.replace(/\D/g, '').slice(0, 10)
  const parts: string[] = []
  parts.push(digits.slice(0, 3))
  if (digits.length > 3) parts.push(digits.slice(3, 5))
  if (digits.length > 5) parts.push(digits.slice(5, 10))
  return parts.filter(Boolean).join('-')
}

/**
 * 연락처 마스킹 — 숫자만, 하이픈 포함 최대 14자 (휴대폰·유선 공용)
 * 12자리(0507 안심번호 등)도 자르지 않고 보여 줘서, 다른 번호로 바뀐 채
 * 통과하지 않고 형식 오류로 안내되게 한다.
 */
export function maskContact(value: string): string {
  const digits = value.replace(/\D/g, '').slice(0, 12)
  if (digits.length < 4) return digits

  // 02 지역번호(서울) 처리
  if (digits.startsWith('02')) {
    if (digits.length <= 5) return `${digits.slice(0, 2)}-${digits.slice(2)}`
    if (digits.length <= 9)
      return `${digits.slice(0, 2)}-${digits.slice(2, 5)}-${digits.slice(5)}`
    // 10자리를 넘어도 자르지 않는다 (규칙 밖이면 형식 오류로 안내)
    return `${digits.slice(0, 2)}-${digits.slice(2, 6)}-${digits.slice(6)}`
  }

  // 휴대폰·일반 지역번호(3자리)
  if (digits.length <= 7) return `${digits.slice(0, 3)}-${digits.slice(3)}`
  if (digits.length <= 10)
    return `${digits.slice(0, 3)}-${digits.slice(3, 6)}-${digits.slice(6)}`
  if (digits.length === 12)
    return `${digits.slice(0, 4)}-${digits.slice(4, 8)}-${digits.slice(8)}`
  return `${digits.slice(0, 3)}-${digits.slice(3, 7)}-${digits.slice(7, 11)}`
}
