import { useMemo, useState } from 'react'
import {
  useMutation,
  useQuery,
  useQueryClient,
  type InfiniteData,
} from '@tanstack/react-query'
import { format, parse } from 'date-fns'

import type {
  CalendarEvent,
  CalendarViewData,
} from '@/features/home/common/schedule/types/calendarView'
import { DATE_KEY_FORMAT } from '@/features/home/common/schedule/constants/calendar'
import {
  adaptExchangeableSchedulesToCalendar,
  getExchangeableSchedules,
} from '@/features/user/substitute'
import {
  USER_SUBSTITUTE_CREATE_ERROR_FALLBACK,
  getUserSubstituteActionErrorMessage,
} from '@/features/user/substitute/lib/substituteActionError'
import { buildSubstituteCreateRefetchQueryKeys } from '@/features/user/substitute/lib/substituteRefetchQueryKeys'
import { getExchangeableWorkers } from '@/features/user/home/workspace/api/exchangeableWorkers'
import { createSubstituteRequest } from '@/features/user/home/workspace/api/substituteRequests'
import {
  retainAvailableCandidateKeys,
  workerIdFromCandidateKey,
} from '@/features/user/home/workspace/lib/substituteCandidateSelection'
import type { ExchangeableWorkersApiResponse } from '@/features/user/home/workspace/types/exchangeableWorkers'
import { WEEKDAY_LABELS } from '@/shared/constants/calendar'
import { splitClockToParts } from '@/shared/lib/clock'
import { useWorkerCursorQuery } from '@/shared/hooks/useWorkerCursorQuery'
import { queryKeys } from '@/shared/lib/queryKeys'

export type SubstituteRequestStepId = 1 | 2 | 3 | 4 | 5

const EXCHANGEABLE_WORKERS_PAGE_SIZE = 50

export function timeDigits(raw: string, maxLen: number) {
  return raw.replace(/\D/g, '').slice(0, maxLen)
}

export function normalizeHourInput(raw: string) {
  const d = timeDigits(raw, 2)
  if (d === '') return '00'
  const n = parseInt(d, 10)
  if (Number.isNaN(n)) return '00'
  return String(Math.min(23, Math.max(0, n))).padStart(2, '0')
}

export function normalizeMinuteInput(raw: string) {
  const d = timeDigits(raw, 2)
  if (d === '') return '00'
  const n = parseInt(d, 10)
  if (Number.isNaN(n)) return '00'
  return String(Math.min(59, Math.max(0, n))).padStart(2, '0')
}

function pickSelectedScheduleEvent(
  calendarData: CalendarViewData | null | undefined,
  selected: Date | null
): CalendarEvent | null {
  if (selected == null || !calendarData?.events?.length) return null
  const key = format(selected, DATE_KEY_FORMAT)
  const sameDay = calendarData.events.filter(e => e.dateKey === key)
  if (sameDay.length === 0) return null
  sameDay.sort(
    (a, b) =>
      new Date(a.startDateTime).getTime() - new Date(b.startDateTime).getTime()
  )
  return sameDay[0] ?? null
}

function scheduleTimeParts(event: CalendarEvent | null) {
  if (event == null) {
    return { startHour: '--', startMin: '--', endHour: '--', endMin: '--' }
  }
  const start = splitClockToParts(event.startTimeLabel)
  const end = splitClockToParts(event.endTimeLabel)
  return {
    startHour: start.hour,
    startMin: start.minute,
    endHour: end.hour,
    endMin: end.minute,
  }
}

interface UseSubstituteRequestFlowParams {
  /** workspaceId 없을 때만 사용 (레거시) */
  calendarData?: CalendarViewData | null
  initialMonth?: Date
  workspaceId?: number
  onClose: () => void
}

export function useSubstituteRequestFlow({
  calendarData,
  initialMonth,
  workspaceId,
  onClose,
}: UseSubstituteRequestFlowParams) {
  const queryClient = useQueryClient()
  const [step, setStep] = useState<SubstituteRequestStepId>(1)
  const [substituteReason, setSubstituteReason] = useState('')
  const [substituteSubmitLocalError, setSubstituteSubmitLocalError] = useState<
    string | null
  >(null)
  const [substituteCalendarBaseDate, setSubstituteCalendarBaseDate] = useState(
    () => initialMonth ?? new Date()
  )
  const [selectedCalendarDate, setSelectedCalendarDate] = useState<Date | null>(
    null
  )
  const [selectedCandidateKeys, setSelectedCandidateKeys] = useState<
    Set<string>
  >(new Set())

  const calendarQueryParams = useMemo(
    () => ({
      year: substituteCalendarBaseDate.getFullYear(),
      month: substituteCalendarBaseDate.getMonth() + 1,
    }),
    [substituteCalendarBaseDate]
  )

  const { data: exchangeableSchedulesResponse } = useQuery({
    queryKey:
      workspaceId != null && workspaceId > 0
        ? queryKeys.workspace.exchangeableSchedules(
            workspaceId,
            calendarQueryParams
          )
        : ['workspace', 'exchangeableSchedules', 'disabled'],
    queryFn: () => getExchangeableSchedules(workspaceId!, calendarQueryParams),
    enabled: workspaceId != null && workspaceId > 0,
  })

  const resolvedCalendarData = useMemo(() => {
    if (
      workspaceId != null &&
      workspaceId > 0 &&
      exchangeableSchedulesResponse
    ) {
      return adaptExchangeableSchedulesToCalendar(exchangeableSchedulesResponse)
    }
    return calendarData ?? null
  }, [workspaceId, exchangeableSchedulesResponse, calendarData])

  const selectedScheduleEvent = useMemo(
    () => pickSelectedScheduleEvent(resolvedCalendarData, selectedCalendarDate),
    [resolvedCalendarData, selectedCalendarDate]
  )

  const { startHour, startMin, endHour, endMin } = useMemo(
    () => scheduleTimeParts(selectedScheduleEvent),
    [selectedScheduleEvent]
  )

  const selectedWeekdayLabel = useMemo(() => {
    if (selectedCalendarDate == null) return null
    return WEEKDAY_LABELS[selectedCalendarDate.getDay()]
  }, [selectedCalendarDate])

  const summarySelectedTimeLabel = useMemo(() => {
    if (selectedScheduleEvent == null) return '—'
    return `${selectedScheduleEvent.startTimeLabel} ~ ${selectedScheduleEvent.endTimeLabel}`
  }, [selectedScheduleEvent])

  const substituteScheduleId = useMemo(() => {
    const shiftId = selectedScheduleEvent?.shiftId
    return shiftId != null && Number.isFinite(shiftId) ? shiftId : null
  }, [selectedScheduleEvent])

  const hasSelectedSchedule = selectedScheduleEvent != null

  const {
    data: exchangeableResponse,
    isPending: exchangeableLoading,
    isError: exchangeableError,
    refetch: refetchExchangeable,
    hasNextPage: hasMoreExchangeableWorkers,
    isFetching: isFetchingExchangeableWorkers,
    fetchNextPage: fetchMoreExchangeableWorkers,
  } = useWorkerCursorQuery({
    queryKey:
      substituteScheduleId != null
        ? queryKeys.workspace.exchangeableWorkers(
            substituteScheduleId,
            EXCHANGEABLE_WORKERS_PAGE_SIZE
          )
        : ['workspace', 'exchangeableWorkers', 'disabled'],
    queryFn: ({ pageParam }) =>
      getExchangeableWorkers({
        scheduleId: substituteScheduleId!,
        cursor: pageParam,
        pageSize: EXCHANGEABLE_WORKERS_PAGE_SIZE,
      }),
    // 5단계 제출이 실패하면 후보를 다시 조회해 선택을 정리하므로 5단계에서도 활성 상태로 둔다.
    enabled:
      step >= 4 && substituteScheduleId != null && substituteScheduleId > 0,
  })

  const allCandidates =
    exchangeableResponse?.pages.flatMap(page => page.data.data) ?? []
  const exchangeableWorkers = [
    ...new Map(allCandidates.map(worker => [worker.workerId, worker])).values(),
  ]

  const invalidateAfterCreate = (scheduleId: number) =>
    Promise.all(
      buildSubstituteCreateRefetchQueryKeys(scheduleId, workspaceId).map(
        queryKey => queryClient.invalidateQueries({ queryKey })
      )
    )

  const substituteRequestMutation = useMutation({
    mutationFn: (vars: {
      scheduleId: number
      targetId: number
      requestReason: string
    }) =>
      createSubstituteRequest({
        scheduleId: vars.scheduleId,
        body: {
          requestType: 'SPECIFIC',
          targetId: vars.targetId,
          requestReason: vars.requestReason,
        },
      }),
    onSuccess: async (_, vars) => {
      await invalidateAfterCreate(vars.scheduleId)
      onClose()
    },
    // 실패 문구를 먼저 보이도록 재조회를 기다리지 않고, 재조회가 끝나면 후보에서 빠진 근무자 선택을 해제한다.
    onError: (_, vars) => {
      void invalidateAfterCreate(vars.scheduleId).then(() => {
        const refreshed = queryClient.getQueryData<
          InfiniteData<ExchangeableWorkersApiResponse>
        >(
          queryKeys.workspace.exchangeableWorkers(
            vars.scheduleId,
            EXCHANGEABLE_WORKERS_PAGE_SIZE
          )
        )
        if (refreshed == null) return
        const availableIds = refreshed.pages.flatMap(page =>
          page.data.data.map(w => w.workerId)
        )
        setSelectedCandidateKeys(prev =>
          retainAvailableCandidateKeys(prev, availableIds)
        )
      })
    },
  })

  const goNext = () => {
    setStep(s => (s < 5 ? ((s + 1) as SubstituteRequestStepId) : s))
  }

  const goBack = () => {
    setStep(s => {
      if (s <= 1) return s
      return (s - 1) as SubstituteRequestStepId
    })
  }

  const clearSubstituteSubmitFeedback = () => {
    setSubstituteSubmitLocalError(null)
    substituteRequestMutation.reset()
  }

  const onSubstituteReasonChange = (value: string) => {
    setSubstituteReason(value)
    clearSubstituteSubmitFeedback()
  }

  const submitSubstituteRequest = () => {
    setSubstituteSubmitLocalError(null)
    substituteRequestMutation.reset()

    if (substituteScheduleId == null || substituteScheduleId <= 0) {
      setSubstituteSubmitLocalError('스케줄 정보를 찾을 수 없습니다.')
      return
    }

    const reasonTrim = substituteReason.trim()
    if (reasonTrim === '') {
      setSubstituteSubmitLocalError('대타 사유를 입력해 주세요.')
      return
    }

    if (selectedCandidateKeys.size !== 1) {
      setSubstituteSubmitLocalError(
        selectedCandidateKeys.size === 0
          ? '교환할 근무자를 선택해 주세요.'
          : '교환 근무자는 한 명만 선택해 주세요.'
      )
      return
    }

    const [onlyKey] = [...selectedCandidateKeys]
    const targetId =
      onlyKey != null ? workerIdFromCandidateKey(onlyKey) : undefined
    if (targetId == null) {
      setSubstituteSubmitLocalError('선택한 근무자 정보가 올바르지 않습니다.')
      return
    }

    substituteRequestMutation.mutate({
      scheduleId: substituteScheduleId,
      targetId,
      requestReason: reasonTrim,
    })
  }

  const substituteSubmitErrorDisplay =
    substituteSubmitLocalError ??
    (substituteRequestMutation.isError
      ? getUserSubstituteActionErrorMessage(
          substituteRequestMutation.error,
          USER_SUBSTITUTE_CREATE_ERROR_FALLBACK
        )
      : null)

  const toggleCandidate = (key: string) => {
    setSelectedCandidateKeys(prev => {
      const next = new Set(prev)
      if (next.has(key)) next.delete(key)
      else next.add(key)
      return next
    })
  }

  const modalMaxWidthClass =
    step === 1 ? 'max-w-[min(358px,calc(100vw-32px))]' : 'max-w-[318px]'

  const selectedDateKey =
    selectedCalendarDate == null
      ? ''
      : format(selectedCalendarDate, DATE_KEY_FORMAT)

  const onSubstituteCalendarDaySelect = (dateKey: string) => {
    setSelectedCalendarDate(parse(dateKey, DATE_KEY_FORMAT, new Date()))
  }

  const clearCandidatesAndGoNextFromSummary = () => {
    setSelectedCandidateKeys(new Set())
    goNext()
  }

  return {
    step,
    goNext,
    goBack,
    substituteReason,
    onSubstituteReasonChange,
    substituteCalendarBaseDate,
    setSubstituteCalendarBaseDate,
    selectedCalendarDate,
    selectedDateKey,
    onSubstituteCalendarDaySelect,
    startHour,
    startMin,
    endHour,
    endMin,
    hasSelectedSchedule,
    selectedWeekdayLabel,
    summarySelectedTimeLabel,
    substituteScheduleId,
    exchangeableWorkers,
    exchangeableLoading,
    exchangeableError,
    refetchExchangeable,
    hasMoreExchangeableWorkers,
    isFetchingExchangeableWorkers,
    fetchMoreExchangeableWorkers,
    selectedCandidateKeys,
    toggleCandidate,
    substituteSubmitErrorDisplay,
    substituteRequestPending: substituteRequestMutation.isPending,
    submitSubstituteRequest,
    modalMaxWidthClass,
    clearCandidatesAndGoNextFromSummary,
  }
}
