"use client"

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useAdminDashboardContext } from '@/components/admin-dashboard-guard'
import { createSubscriptionPlan, deleteSubscriptionPlan, disableSubscriptionPlan, enableSubscriptionPlan, getSubscriptionPlanList, updateSubscriptionPlan } from '../api'

export function useAdminSubscriptionPlansPage() {
  const { profile, session } = useAdminDashboardContext()
  const queryClient = useQueryClient()
  const key = ['subscription-management', profile.id, session.sessionId] as const
  const refresh = () => queryClient.invalidateQueries({ queryKey: key })
  const query = useQuery({ queryKey: [...key, 'plans'], queryFn: ({ signal }) => getSubscriptionPlanList(signal) })
  const create = useMutation({ mutationFn: createSubscriptionPlan, onSuccess: refresh })
  const update = useMutation({ mutationFn: updateSubscriptionPlan, onSuccess: () => Promise.all([
    refresh(),
    queryClient.invalidateQueries({ queryKey: ['billing-plan-report', profile.id, session.sessionId] }),
  ]) })
  const disable = useMutation({ mutationFn: disableSubscriptionPlan, onSuccess: refresh })
  const enable = useMutation({ mutationFn: enableSubscriptionPlan, onSuccess: refresh })
  const remove = useMutation({ mutationFn: deleteSubscriptionPlan, onSuccess: refresh })
  return {
    plans: query.data?.items ?? [], isLoading: query.isPending, isFetching: query.isFetching,
    error: query.error, refetch: query.refetch,
    createPlan: create.mutateAsync, updatePlan: update.mutateAsync,
    disablePlan: disable.mutateAsync, enablePlan: enable.mutateAsync, deletePlan: remove.mutateAsync,
    isCreatingPlan: create.isPending,
    updatingPlanId: update.isPending ? update.variables?.planId ?? null : null,
    disablingPlanId: disable.isPending ? disable.variables?.planId ?? null : null,
    enablingPlanId: enable.isPending ? enable.variables?.planId ?? null : null,
    deletingPlanId: remove.isPending ? remove.variables?.planId ?? null : null,
  }
}
