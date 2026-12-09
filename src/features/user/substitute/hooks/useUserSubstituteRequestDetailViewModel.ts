import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import {
  acceptUserSubstituteRequest,
  cancelUserSubstituteRequest,
  fetchReceivedSubstituteRequestDetail,
  fetchSentSubstituteRequestDetail,
  rejectUserSubstituteRequest,
} from '@/features/user/substitute/api/userSubstituteRequests'
import {
  adaptReceivedSubstituteDetail,
  adaptSentSubstituteDetail,
  formatDetailMinutes,
  normalizeSentSubstituteDetailDto,
} from '@/features/user/substitute/lib/adaptUserSubstituteRequest'
import {
  USER_SUBSTITUTE_RESPOND_ERROR_FALLBACK,
  getUserSubstituteActionErrorMessage,
  isUserSubstituteConflictError,
} from '@/features/user/substitute/lib/substituteActionError'
import type {
  ReceivedSubstituteRequestDto,
  SubstituteRequestDirection,
} from '@/features/user/substitute/types'
import { isApiError } from '@/shared/lib/getApiErrorInfo'
import { getAxiosErrorMessage } from '@/shared/lib/getAxiosErrorMessage'
import { invalidateUserSubstituteRequest } from '@/features/user/substitute/lib/invalidateUserSubstituteRequest'
import { queryKeys } from '@/shared/lib/queryKeys'

function requireRequestId(requestId: number | null): number {
  if (requestId == null || !Number.isFinite(requestId) || requestId <= 0) {
    throw new Error('유효하지 않은 대타 요청 ID입니다.')
  }
  return requestId
}

function isActionableRequestId(requestId: number | null): requestId is number {
  return requestId != null && Number.isFinite(requestId) && requestId > 0
}

export function useUserSubstituteRequestDetailViewModel(
  requestId: number | null,
  direction: SubstituteRequestDirection,
  options?: {
    receivedFallback?: ReceivedSubstituteRequestDto | null
    onActionSuccess?: () => void
  }
) {
  const queryClient = useQueryClient()
  const isSent = direction === 'SENT'

  const {
    data: sentDetail,
    isPending: sentLoading,
    isError: sentError,
  } = useQuery({
    queryKey: queryKeys.userSubstitute.sentDetail(requestId ?? 0),
    queryFn: async () => {
      const response = await fetchSentSubstituteRequestDetail(requestId!)
      return normalizeSentSubstituteDetailDto(response.data)
    },
    enabled: isSent && requestId != null && requestId > 0,
  })

  const receivedQuery = useQuery({
    queryKey: queryKeys.userSubstitute.receivedDetail(requestId ?? 0),
    queryFn: async ({ signal }) => {
      const response = await fetchReceivedSubstituteRequestDetail(
        requireRequestId(requestId),
        signal
      )
      return response.data
    },
    enabled: !isSent && isActionableRequestId(requestId),
    retry: (failureCount, error) =>
      !isApiError(error, 404, 'B019') && failureCount < 3,
  })
  const isNotFound = !isSent && isApiError(receivedQuery.error, 404, 'B019')

  const invalidateRequest = () =>
    invalidateUserSubstituteRequest(
      queryClient,
      direction,
      requireRequestId(requestId)
    )

  // 실패 안내는 mutation이 끝나야 보이므로 재조회를 기다리지 않는다(기다리면 그동안 '처리 중'에 머문다).
  const refetchAfterFailure = () => {
    void invalidateRequest()
  }

  const canMutate = isActionableRequestId(requestId)

  const acceptMutation = useMutation({
    mutationFn: () => acceptUserSubstituteRequest(requireRequestId(requestId)),
    onSuccess: async () => {
      await invalidateRequest()
      options?.onActionSuccess?.()
    },
    onError: refetchAfterFailure,
  })

  const rejectMutation = useMutation({
    mutationFn: (targetRejectionReason: string) =>
      rejectUserSubstituteRequest(requireRequestId(requestId), {
        targetRejectionReason,
      }),
    onSuccess: async () => {
      await invalidateRequest()
      options?.onActionSuccess?.()
    },
    onError: refetchAfterFailure,
  })

  const cancelMutation = useMutation({
    mutationFn: () => cancelUserSubstituteRequest(requireRequestId(requestId)),
    onSuccess: async () => {
      await invalidateRequest()
      options?.onActionSuccess?.()
    },
  })

  const receivedDetail = receivedQuery.data
  const receivedFallback =
    options?.receivedFallback?.id === requestId
      ? options?.receivedFallback
      : undefined
  const baseDetail = isSent
    ? sentDetail != null
      ? adaptSentSubstituteDetail(sentDetail)
      : null
    : receivedDetail != null && !isNotFound
      ? adaptReceivedSubstituteDetail(
          receivedDetail,
          receivedFallback?.requestReason
        )
      : null
  const schedule = isSent ? sentDetail?.schedule : receivedDetail?.schedule
  const detail =
    baseDetail != null && schedule != null
      ? {
          ...baseDetail,
          startMinuteLabel: formatDetailMinutes(schedule.startDateTime),
          endMinuteLabel: formatDetailMinutes(schedule.endDateTime),
        }
      : null

  const respondError = acceptMutation.error ?? rejectMutation.error
  const respondErrorMessage =
    respondError != null
      ? getUserSubstituteActionErrorMessage(
          respondError,
          USER_SUBSTITUTE_RESPOND_ERROR_FALLBACK
        )
      : null
  const isRespondConflict =
    respondError != null && isUserSubstituteConflictError(respondError)

  // 충돌은 보던 요청 상태가 낡았다는 뜻이라 상세에 남기지 않고 확인 후 다시 조회된 목록으로 돌려보낸다.
  const conflictError = isRespondConflict ? respondErrorMessage : null
  const rejectError =
    !isRespondConflict && rejectMutation.isError ? respondErrorMessage : null
  const actionError = acceptMutation.isError
    ? isRespondConflict
      ? null
      : respondErrorMessage
    : cancelMutation.isError
      ? getAxiosErrorMessage(
          cancelMutation.error,
          USER_SUBSTITUTE_RESPOND_ERROR_FALLBACK
        )
      : null

  // 한 번에 한 동작의 오류만 보이도록 다른 동작의 이전 오류를 지운다.
  const resetActionErrors = () => {
    acceptMutation.reset()
    rejectMutation.reset()
    cancelMutation.reset()
  }

  return {
    detail,
    isLoading: isSent ? sentLoading : receivedQuery.isPending,
    isNotFound,
    isError:
      (isSent && sentError && sentDetail == null) ||
      (!isSent && receivedQuery.isError && detail == null),
    accept: () => {
      if (!canMutate || !detail?.canRespond) return
      resetActionErrors()
      acceptMutation.mutate()
    },
    reject: (reason: string) => {
      if (!canMutate || !detail?.canRespond) return
      resetActionErrors()
      rejectMutation.mutate(reason)
    },
    cancel: () => {
      if (!canMutate) return
      resetActionErrors()
      cancelMutation.mutate()
    },
    clearRejectError: () => rejectMutation.reset(),
    isAccepting: acceptMutation.isPending,
    isRejecting: rejectMutation.isPending,
    isCancelling: cancelMutation.isPending,
    actionError,
    rejectError,
    conflictError,
  }
}
