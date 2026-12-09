import { useMemo } from 'react'
import { useWorkerCursorQuery } from '@/shared/hooks/useWorkerCursorQuery'
import { fetchWorkspaceWorkers } from '@/features/manager/api/worker'
import { adaptWorkerDto } from '@/features/manager/home/lib/worker'
import { queryKeys } from '@/shared/lib/queryKeys'

export function useWorkspaceWorkersViewModel(
  workspaceId: number | null,
  params?: { status?: string; name?: string },
  pageSize = 50
) {
  const {
    data,
    fetchNextPage,
    hasNextPage,
    isFetchingNextPage,
    isPending,
    isError,
  } = useWorkerCursorQuery({
    queryKey: queryKeys.managerWorkspace.workers(workspaceId ?? 0, {
      status: params?.status,
      name: params?.name,
      pageSize,
    }),
    queryFn: ({ pageParam }) =>
      fetchWorkspaceWorkers({
        workspaceId: workspaceId!,
        pageSize,
        cursor: pageParam,
        status: params?.status,
        name: params?.name,
      }),
    enabled: workspaceId !== null,
  })

  const workers = useMemo(() => {
    const all =
      data?.pages.flatMap(page => page.data.data.map(adaptWorkerDto)) ?? []
    return [...new Map(all.map(w => [w.id, w])).values()]
  }, [data])

  const totalCount = data?.pages[0]?.data.page.totalCount ?? 0

  return {
    workers,
    totalCount,
    fetchNextPage,
    hasNextPage: !!hasNextPage,
    isFetchingNextPage,
    isLoading: isPending && workspaceId !== null,
    isError,
  }
}
