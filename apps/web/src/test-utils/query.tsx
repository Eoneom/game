import React from 'react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'

/** A fresh QueryClient without retries and the wrapper that provides it, for `renderHook` and `render`. */
export const createQueryWrapper = () => {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })
  const wrapper: React.FC<{ children: React.ReactNode }> = ({ children }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  )
  return { queryClient, wrapper }
}

/** API answers as the api-client returns them. */
export const ok = <T,>(data?: T) => ({ status: 'ok' as const, data })
export const nok = (error_code: string) => ({ status: 'nok' as const, error_code })
