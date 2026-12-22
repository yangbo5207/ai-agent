"use client"

import type { WebPasswordLoginRequest } from '@repo/contracts'
import { useMutation } from '@tanstack/react-query'
import { useRouter } from 'next/navigation'
import { loginByApi, redirectToGithubLogin } from '@/auth/login-client'
import { consumeAuthNext } from '@/lib/companion-entry'

export function useWebLogin() {
  const router = useRouter()

  const mutation = useMutation({
    mutationFn: (input: WebPasswordLoginRequest) => loginByApi(input),
    onSuccess: () => {
      router.replace(consumeAuthNext())
    },
  })
  const githubMutation = useMutation({
    mutationFn: () => redirectToGithubLogin(),
  })

  async function submit(input: WebPasswordLoginRequest) {
    mutation.reset()

    try {
      await mutation.mutateAsync(input)
      return true
    } catch {
      return false
    }
  }

  return {
    error: mutation.error instanceof Error
      ? mutation.error.message
      : githubMutation.error instanceof Error
        ? githubMutation.error.message
        : null,
    isGithubSubmitting: githubMutation.isPending,
    isSubmitting: mutation.isPending,
    loginWithGithub: () => {
      mutation.reset()
      githubMutation.reset()
      githubMutation.mutate()
    },
    submit,
  }
}
