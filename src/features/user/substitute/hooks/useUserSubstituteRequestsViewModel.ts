import { useMemo } from 'react'
import { useInfiniteQuery } from '@tanstack/react-query'

import {
  fetchReceivedSubstituteRequests,
  fetchSentSubstituteRequests,
} from '@/features/user/substitute/api/userSubstituteRequests'
import { adaptUserSubstituteListItem } from '@/features/user/substitute/lib/adaptUserSubstituteRequest'
import { buildSubstituteListSections } from '@/features/user/substitute/lib/buildSubstituteListSections'
import { dedupeSubstituteListItems } from '@/features/user/substitute/lib/dedupeSubstituteListItems'
import {
  resolveApiStatuses,
  type SubstituteListFilters,
} from '@/features/user/substitute/lib/substituteListFilters'
import type {
  ReceivedSubstituteListApiResponse,
  SentSubstituteListApiResponse,
  SubstituteRequestDirection,
} from '@/features/user/substitute/types'

type SubstituteListPage =
  | ReceivedSubstituteListApiResponse
  | SentSubstituteListApiResponse
import { queryKeys } from '@/shared/lib/queryKeys'

const PAGE_LIMIT = 20

export function useUserSubstituteRequestsViewModel(
  direction: SubstituteRequestDirection,
  filters: SubstituteListFilters = { statusFilter: 'all' },
  enabled = true
) {
  const { statusFilter } = filters
  const apiStatuses = resolveApiStatuses(statusFilter)

  const {
    data,
    isPending,
    isError,
    refetch,
    fetchNextPage,
    hasNextPage,
    isFetchingNextPage,
  } = useInfiniteQuery<
    SubstituteListPage,
    Error,
    { pages: SubstituteListPage[]; pageParams: (string | undefined)[] },
    ReturnType<typeof queryKeys.userSubstitute.list>,
    string | undefined
  >({
    queryKey: queryKeys.userSubstitute.list({
      direction,
      pageSize: PAGE_LIMIT,
      statusFilter,
    }),
    queryFn: ({ pageParam }) => {
      const params = {
        pageSize: PAGE_LIMIT,
        cursor: pageParam as string | undefined,
        ...(apiStatuses.length > 0 && { status: apiStatuses }),
      }
      return direction === 'RECEIVED'
        ? fetchReceivedSubstituteRequests(params)
        : fetchSentSubstituteRequests(params)
    },
    enabled,
    initialPageParam: undefined as string | undefined,
    getNextPageParam: lastPage => lastPage?.data?.page?.cursor || undefined,
  })

  const items = useMemo(
    () =>
      dedupeSubstituteListItems(
        data?.pages.flatMap(
          page =>
            page.data.data.map(dto =>
              adaptUserSubstituteListItem(dto, direction)
            ) ?? []
        ) ?? []
      ),
    [data, direction]
  )

  const sections = useMemo(
    () => buildSubstituteListSections(items, statusFilter),
    [items, statusFilter]
  )

  const totalCount = data?.pages?.[0]?.data?.page?.totalCount ?? 0

  return {
    items,
    sections,
    totalCount,
    isLoading: isPending,
    isError,
    refetch,
    fetchNextPage,
    hasNextPage,
    isFetchingNextPage,
  }
}
