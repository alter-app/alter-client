import { useWorkerCursorQuery } from '@/shared/hooks/useWorkerCursorQuery'
import {
  getWorkspaceWorkers,
  adaptWorkerDto,
} from '@/features/user/home/workspace/api/workspaceMembers'
import { queryKeys } from '@/shared/lib/queryKeys'

export function useWorkspaceWorkersViewModel(
  workspaceId: number,
  pageSize = 10
) {
  const {
    data,
    fetchNextPage,
    hasNextPage,
    isFetchingNextPage,
    isPending,
    isError,
  } = useWorkerCursorQuery({
    queryKey: [...queryKeys.workspace.workers(workspaceId), { pageSize }],
    queryFn: ({ pageParam }) =>
      getWorkspaceWorkers(workspaceId, {
        pageSize,
        cursor: pageParam,
      }),
    enabled: workspaceId > 0,
  })

  const allWorkers =
    data?.pages.flatMap(page => page.data.data.map(adaptWorkerDto)) ?? []
  const workers = [
    ...new Map(allWorkers.map(worker => [worker.id, worker])).values(),
  ]

  const totalCount = data?.pages[0]?.data.page.totalCount ?? 0

  return {
    workers,
    totalCount,
    fetchNextPage,
    hasNextPage: !!hasNextPage,
    isFetchingNextPage,
    isLoading: isPending,
    isError,
  }
}
