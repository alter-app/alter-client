import type { QueryClient } from '@tanstack/react-query'
import type { SubstituteRequestDirection } from '@/features/user/substitute/types'
import { queryKeys } from '@/shared/lib/queryKeys'

export async function invalidateUserSubstituteRequest(
  queryClient: QueryClient,
  direction: SubstituteRequestDirection,
  requestId: number
) {
  const keys = queryKeys.userSubstitute
  await Promise.all([
    queryClient.invalidateQueries({ queryKey: keys.lists }),
    queryClient.invalidateQueries({
      queryKey:
        direction === 'RECEIVED'
          ? keys.receivedDetail(requestId)
          : keys.sentDetail(requestId),
    }),
  ])
}
