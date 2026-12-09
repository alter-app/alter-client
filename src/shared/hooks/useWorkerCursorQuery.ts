import { useEffect } from 'react'
import {
  useInfiniteQuery,
  useQueryClient,
  type QueryKey,
} from '@tanstack/react-query'
import { isApiError } from '@/shared/lib/getApiErrorInfo'

interface WorkerCursorQueryOptions<Page> {
  queryKey: QueryKey
  queryFn: (context: { pageParam: string | undefined }) => Promise<Page>
  enabled: boolean
}

export function useWorkerCursorQuery<
  Page extends { data: { page: { cursor: string | null } } },
>({ queryKey, queryFn, enabled }: WorkerCursorQueryOptions<Page>) {
  const queryClient = useQueryClient()
  const query = useInfiniteQuery({
    queryKey,
    queryFn,
    enabled,
    initialPageParam: undefined as string | undefined,
    getNextPageParam: lastPage => lastPage.data.page.cursor ?? undefined,
    retry: (failureCount, error) =>
      !isApiError(error, 400, 'B005') && failureCount < 3,
  })

  const { error } = query

  useEffect(() => {
    const state = queryClient.getQueryState(queryKey)
    if (
      enabled &&
      state?.data != null &&
      state.error === error &&
      isApiError(error, 400, 'B005')
    ) {
      // 기존 페이지를 비워 첫 페이지의 응답이 뒤에 붙지 않도록 한다.
      void queryClient.resetQueries({ queryKey, exact: true })
    }
  }, [enabled, error, queryClient, queryKey])

  return query
}
