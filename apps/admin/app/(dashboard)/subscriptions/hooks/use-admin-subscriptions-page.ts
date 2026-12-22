"use client"

import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useAdminDashboardContext } from '@/components/admin-dashboard-guard'
import { getSubscriptionPlanList } from '../../subscription-plans/api'
import { getSubscriptionUsersForPage } from '../api'

export function useAdminSubscriptionsPage() {
  const { profile, session } = useAdminDashboardContext()
  const [page, setPage] = useState(1)
  const pageSize = 10
  const key = ['subscription-management', profile.id, session.sessionId] as const
  const subscriptions = useQuery({ queryKey: [...key, 'subscriptions', page], queryFn: ({ signal }) => getSubscriptionUsersForPage({ page, pageSize }, signal) })
  const plans = useQuery({ queryKey: [...key, 'plans'], queryFn: ({ signal }) => getSubscriptionPlanList(signal) })
  return {
    subscriptions: subscriptions.data?.items ?? [], plans: plans.data?.items ?? [],
    page, setPage, total: subscriptions.data?.total ?? 0, totalPages: subscriptions.data?.totalPages ?? 0,
    isLoading: subscriptions.isPending || plans.isPending, isFetching: subscriptions.isFetching || plans.isFetching,
    error: subscriptions.error ?? plans.error,
    refetch: () => Promise.all([subscriptions.refetch(), plans.refetch()]),
  }
}
